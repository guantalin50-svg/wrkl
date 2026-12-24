/**
 * Compiles a bounded (<= 4,000 token / ~14,000 char) two-layer Context Pack
 * combining the Long-Term Product Registry, matching Anti-Pitfall Memory,
 * and Short-Term Task/Handoff State.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REG_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)));

export function loadProduct(regDir = REG_DIR) {
  return JSON.parse(readFileSync(join(regDir, 'product.json'), 'utf8'));
}

export function loadPitfalls(regDir = REG_DIR) {
  const p = join(regDir, 'pitfalls.json');
  if (!existsSync(p)) return { schemaVersion: 1, pitfalls: [] };
  return JSON.parse(readFileSync(p, 'utf8'));
}

export function loadDecisions(regDir = REG_DIR) {
  const p = join(regDir, 'decisions.json');
  if (!existsSync(p)) return { schemaVersion: 1, decisions: [] };
  return JSON.parse(readFileSync(p, 'utf8'));
}

export function addDecision({ scope = 'global', title, decision, rationale = '', neverReverse = true, decidedBy = 'owner' }, regDir = REG_DIR) {
  const data = loadDecisions(regDir);
  mkdirSync(regDir, { recursive: true });
  const cleanTitle = String(title || '').trim();
  const cleanDecision = String(decision || '').trim().slice(0, 240);
  if (!cleanTitle || !cleanDecision) {
    throw new Error('Decision requires non-empty title and decision text.');
  }
  const existing = (data.decisions || []).find((d) => String(d.title || '').toLowerCase() === cleanTitle.toLowerCase());
  if (existing) {
    existing.scope = String(scope || existing.scope || 'global').trim();
    existing.decision = cleanDecision;
    if (rationale) existing.rationale = String(rationale).trim();
    existing.neverReverse = Boolean(neverReverse);
    existing.updatedAt = new Date().toISOString();
    const p = join(regDir, 'decisions.json');
    const tmp = p + '.tmp';
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, p);
    return { updated: true, entry: existing };
  }
  if ((data.decisions || []).length >= 20) {
    return { ok: false, error: 'decision_ledger_full', maxDecisions: 20, message: 'Keep Decision Ledger crisp (<= 20 rules). Update/consolidate an existing decision title or move narrow lessons to pitfalls.json.' };
  }
  const id = `dec-${String((data.decisions || []).length + 1).padStart(3, '0')}`;
  const entry = {
    id,
    scope: String(scope || 'global').trim(),
    title: cleanTitle,
    decision: cleanDecision,
    rationale: String(rationale || '').trim(),
    neverReverse: Boolean(neverReverse),
    decidedBy: String(decidedBy || 'owner').trim(),
    decidedAt: new Date().toISOString(),
  };
  data.decisions.push(entry);
  const p = join(regDir, 'decisions.json');
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, p);
  return { updated: false, entry };
}

export function addPitfall({ scope, symptom, rootCause, rule }, regDir = REG_DIR) {
  const data = loadPitfalls(regDir);
  const normSymptom = String(symptom || '').trim();
  const normRule = String(rule || '').trim();
  if (!normSymptom || !normRule) {
    throw new Error('Pitfall requires non-empty symptom and rule.');
  }
  const existing = data.pitfalls.find(
    (p) => String(p.symptom || '').trim().toLowerCase() === normSymptom.toLowerCase()
      || String(p.rule || '').trim().toLowerCase() === normRule.toLowerCase(),
  );
  let saved;
  if (existing) {
    existing.occurrences = Number(existing.occurrences || 1) + 1;
    existing.promoteToGuardrail = existing.occurrences >= 2;
    existing.lastSeenAt = new Date().toISOString();
    saved = existing;
  } else {
    const id = `pit-${String(data.pitfalls.length + 1).padStart(3, '0')}`;
    const entry = {
      id,
      scope: String(scope || 'global').trim(),
      symptom: normSymptom,
      rootCause: String(rootCause || '').trim(),
      rule: normRule,
      occurrences: 1,
      promoteToGuardrail: false,
      recordedAt: new Date().toISOString(),
    };
    data.pitfalls.push(entry);
    saved = entry;
  }
  const p = join(regDir, 'pitfalls.json');
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, p);
  return saved;
}

export function updateProductRegistry(section, value, regDir = REG_DIR) {
  const data = loadProduct(regDir);
  const allowed = new Set(['modules', 'testingPolicy', 'budgetPolicy', 'sovereignty']);
  if (!allowed.has(section)) {
    throw new Error(`Unsupported registry section '${section}'. Allowed: ${[...allowed].join(', ')}`);
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    data[section] = { ...(data[section] || {}), ...value };
  } else {
    data[section] = value;
  }
  data.updatedAt = new Date().toISOString().slice(0, 10);
  const p = join(regDir, 'product.json');
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, p);
  return data;
}

export function compileContextPack({ scope = '', task = null, regDir = REG_DIR, maxChars = 14000 } = {}) {
  const product = loadProduct(regDir);
  const { pitfalls } = loadPitfalls(regDir);
  const { decisions } = loadDecisions(regDir);
  const needle = String(scope || '').toLowerCase();

  const matchedPitfalls = pitfalls
    .filter((p) => {
      if (!needle) return true;
      const ps = String(p.scope || 'global').toLowerCase();
      return ps === 'global' || needle.includes(ps) || ps.includes(needle);
    })
    .sort((a, b) => Number(Boolean(b.promoteToGuardrail)) - Number(Boolean(a.promoteToGuardrail)) || (Number(b.occurrences || 1) - Number(a.occurrences || 1)));

  const matchedDecisions = (decisions || []).filter((d) => {
    if (!needle) return true;
    const ds = String(d.scope || 'global').toLowerCase();
    return ds === 'global' || needle.includes(ds) || ds.includes(needle);
  });

  const matchedModules = {};
  for (const [k, v] of Object.entries(product.modules || {})) {
    if (!needle || k.toLowerCase().includes(needle) || needle.includes(k.toLowerCase())) {
      matchedModules[k] = v;
    }
  }

  const pack = {
    product: product.product || product.name || 'workspace',
    updatedAt: product.updatedAt || null,
    invariants: product.architecture?.invariants || product.invariants || [],
    testingPolicy: product.testingPolicy || null,
    budgetPolicy: product.budgetPolicy || null,
    modules: Object.keys(matchedModules).length ? matchedModules : (product.modules || {}),
    decisions: matchedDecisions,
    pitfalls: matchedPitfalls,
    activeTask: task || null,
  };

  let serialized = JSON.stringify(pack, null, 2);
  if (serialized.length > maxChars) {
    pack.pitfalls = matchedPitfalls.slice(0, 8);
    if (matchedDecisions.length > 10) pack.decisions = matchedDecisions.slice(-10);
    serialized = JSON.stringify(pack, null, 2);
  }
  return {
    estimatedTokens: Math.ceil(serialized.length / 4),
    pack,
  };
}
