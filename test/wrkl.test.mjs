import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  buildDefaultConfig,
  validateConfig,
  detectVerifyCommand,
} from '../src/config.mjs';
import { ControlPlane } from '../src/mcp/server.mjs';
import { startStudioServer } from '../src/studio/server.mjs';

function makeTmpDir(prefix = 'wrkl-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('ToS guardrail: validateConfig rejects duplicate local CLI runners for same provider', () => {
  const dir = makeTmpDir();
  try {
    const cfg = buildDefaultConfig(dir);
    cfg.localRunners = [
      { id: 'codex-1', provider: 'codex', binary: 'codex', enabled: true },
      { id: 'codex-2', provider: 'codex', binary: 'codex', enabled: true },
    ];
    assert.throws(
      () => validateConfig(cfg, dir),
      /ToS guardrail|duplicate localRunner/i,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ToS guardrail: validateConfig allows 1 local runner per provider + multiple cloud API backends', () => {
  const dir = makeTmpDir();
  try {
    const cfg = buildDefaultConfig(dir);
    cfg.localRunners = [
      { id: 'claude-local', provider: 'claude', binary: 'claude', enabled: true },
      { id: 'codex-local', provider: 'codex', binary: 'codex', enabled: true },
      { id: 'agy-local', provider: 'agy', binary: 'agy', enabled: true },
    ];
    cfg.cloudBackends = [
      { id: 'azure-1', provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017', authMode: 'entra-id', enabled: true },
      { id: 'azure-2', provider: 'azure-foundry', model: 'kimi-k3.1-pro', authMode: 'entra-id', enabled: true },
      { id: 'openai-1', provider: 'openai-api', model: 'gpt-5', authMode: 'api-key', enabled: true },
    ];
    const validated = validateConfig(cfg, dir);
    assert.equal(validated.localRunners.length, 3);
    assert.equal(validated.cloudBackends.length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('detectVerifyCommand auto-detects Turborepo, Go, and Python projects', () => {
  const turboDir = makeTmpDir('wrkl-turbo-');
  const goDir = makeTmpDir('wrkl-go-');
  const pyDir = makeTmpDir('wrkl-py-');
  try {
    fs.writeFileSync(path.join(turboDir, 'turbo.json'), '{}');
    fs.writeFileSync(path.join(turboDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0');
    assert.match(detectVerifyCommand(turboDir), /turbo run typecheck/);

    fs.writeFileSync(path.join(goDir, 'go.mod'), 'module example.com/test\n');
    assert.equal(detectVerifyCommand(goDir), 'go test ./...');

    fs.writeFileSync(path.join(pyDir, 'pyproject.toml'), '[project]\nname = "demo"\n');
    assert.equal(detectVerifyCommand(pyDir), 'pytest');
  } finally {
    fs.rmSync(turboDir, { recursive: true, force: true });
    fs.rmSync(goDir, { recursive: true, force: true });
    fs.rmSync(pyDir, { recursive: true, force: true });
  }
});

test('CLI `wrkl init` scaffolds wrkl.config.json, .env.example, and .wrkl/registry on a clean repo', () => {
  const dir = makeTmpDir('wrkl-init-');
  try {
    execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'sample-app', scripts: { test: 'echo ok' } }));

    const binPath = path.resolve(import.meta.dirname, '..', 'bin', 'wrkl.mjs');
    const out = execFileSync(process.execPath, [binPath, 'init', '--dir', dir], { encoding: 'utf8' });
    assert.match(out, /Initialized \.wrkl\/registry/);

    const cfgPath = path.join(dir, 'wrkl.config.json');
    assert.ok(fs.existsSync(cfgPath), 'wrkl.config.json should exist');
    assert.ok(fs.existsSync(path.join(dir, '.env.example')), '.env.example should exist');
    assert.ok(fs.existsSync(path.join(dir, '.wrkl', 'registry', 'decisions.json')), 'decisions.json should exist');

    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const validated = validateConfig(parsed, dir);
    assert.equal(validated.project.integrationBranch, 'wrkl/integration');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ControlPlane: 3-layer memory (Decision Ledger cap, Pitfall promotion, Mail cto-* alias & 10k truncation)', () => {
  const dir = makeTmpDir('wrkl-mcp-');
  try {
    const stateFile = path.join(dir, 'state.json');
    const regDir = path.join(dir, 'registry');
    fs.mkdirSync(regDir, { recursive: true });
    fs.writeFileSync(path.join(regDir, 'product.json'), JSON.stringify({ name: 'test-repo', invariants: [] }));

    const plane = new ControlPlane({
      repoDir: dir,
      dataDir: dir,
      regDir,
    });

    // 1. Decision Ledger hard-capped at 20 active rules
    for (let i = 1; i <= 22; i++) {
      plane.callTool('wl_decision_add', {
        scope: 'global',
        title: `Rule #${i}`,
        decision: `Always keep diffs scoped to claimed file paths (#${i}).`,
        rationale: 'Prevent unrelated edits',
      });
    }
    const listRes = plane.callTool('wl_decisions_list', {});
    assert.ok(listRes.count <= 20, `Expected <= 20 active decisions, got ${listRes.count}`);

    // 2. Pitfall recurrence promotion
    plane.callTool('wl_pitfall_add', {
      agentId: 'vp-1',
      title: 'Missing package typecheck',
      symptom: 'Refinery fails tsc after unit tests pass',
      rule: 'Run package typecheck before PoW',
      paths: ['src/'],
    });
    const pit2 = plane.callTool('wl_pitfall_add', {
      agentId: 'vp-1',
      title: 'Missing package typecheck',
      symptom: 'Refinery fails tsc after unit tests pass',
      rule: 'Run package typecheck before PoW',
      paths: ['src/'],
    });
    assert.ok(pit2 && pit2.id, 'addPitfall should return saved pitfall entry');
    const baselines = plane.callTool('wl_baselines_get', {});
    assert.ok(baselines.recurringPitfalls.length >= 1, 'Repeated pitfall should appear in recurringPitfalls');

    // 3. Mail cto-* aliasing + 10k body cap warning
    const bigBody = 'A'.repeat(10500);
    const mailRes = plane.callTool('wl_mail_send', {
      from: 'vp-1',
      to: 'cto-my-project',
      subject: 'Long report',
      body: bigBody,
    });
    assert.ok(mailRes.id, 'wl_mail_send should return message id');
    assert.equal(mailRes.truncated, true);
    assert.equal(mailRes.to, 'antigravity');

    // 4. wl_registry_update matches schema (`budgetPolicy`)
    const regRes = plane.callTool('wl_registry_update', {
      section: 'budgetPolicy',
      value: { softAlertUsd: 100, hardCapUsd: 300 },
    });
    assert.equal(regRes.budgetPolicy.hardCapUsd, 300);

    // 5. wl_verify_plan returns generic commands without hardcoded org packages
    const plan = plane.callTool('wl_verify_plan', { paths: ['packages/core/src/index.ts'] });
    assert.ok(Array.isArray(plan.commands) && plan.commands.length > 0);
    assert.ok(!plan.commands.some((c) => /@workloom-|engineering\/mcp/.test(c)));

    // 6. wl_task_review accepts CHANGES_REQUESTED (matching MCP schema)
    const story = plane.callTool('wl_story_create', {
      title: 'Schema alignment test',
      why: 'Verify CHANGES_REQUESTED verdict works end-to-end',
      tasks: [{ title: 'Add helper', paths: ['src/helper.js'] }],
    });
    const taskId = story.tasks[0].id;
    plane.callTool('wl_task_claim', { taskId, agentId: 'cloud-builder-1' });
    // Seed a valid awaiting_review state to test verdict handling directly
    plane.mutate((st) => {
      const t = st.tasks.find((x) => x.id === taskId);
      t.status = 'awaiting_review';
      t.pow = { author: 'cloud-builder-1', commitSha: 'abc1234', summary: 'Implemented helper' };
    });
    const rev = plane.callTool('wl_task_review', {
      taskId,
      reviewerAgentId: 'reviewer-vp',
      verdict: 'CHANGES_REQUESTED',
      notes: 'Please add edge-case handling for empty input arrays.',
    });
    assert.equal(rev.task.review.verdict, 'CHANGES_REQUESTED');
    assert.equal(rev.task.reviewRounds, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Studio HTTP Server: demo mode serves /api/health, /api/memory, owner-locked /api/mail/send, and /v1/*', async () => {
  const dir = makeTmpDir('wrkl-srv-');
  try {
    const rawCfg = buildDefaultConfig(dir);
    rawCfg.studio.port = 0; // Ephemeral port
    const cfg = validateConfig(rawCfg, dir);
    const started = await startStudioServer({ config: cfg, demoMode: true });
    const addr = started.server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = await healthRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.demoMode, true);

      const memRes = await fetch(`${baseUrl}/api/memory`);
      assert.equal(memRes.status, 200);
      const mem = await memRes.json();
      assert.ok(Array.isArray(mem.decisions));
      assert.ok(Array.isArray(mem.recurringPitfalls));

      // Owner-locked mail: spoofing `from: "vp-1"` must still send as `from: "owner"`
      const mailRes = await fetch(`${baseUrl}/api/mail/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'vp-1', to: 'antigravity', subject: 'Hello', body: 'Status?' }),
      });
      assert.equal(mailRes.status, 200);
      const mailJson = await mailRes.json();
      assert.equal(mailJson.ok, true);
      assert.equal(mailJson.message.from, 'owner');

      // Virtual key proxy endpoints
      const modelsRes = await fetch(`${baseUrl}/v1/models`);
      assert.equal(modelsRes.status, 200);

      const chatRes = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }] }),
      });
      assert.equal(chatRes.status, 401);
    } finally {
      await started.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Multi-Department Core: Artifact ledger, human-selected lane, max-2 skeptic breaker, and upstream wl_context_get injection', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrkl-dept-'));
  try {
    fs.writeFileSync(path.join(tmp, 'PRODUCT_BIBLE.md'), '# PRODUCT_BIBLE\nCustomer-first positioning.\n');
    fs.writeFileSync(path.join(tmp, 'DESIGN.md'), '# DESIGN\n--wl-action: #4450BE\n');
    fs.mkdirSync(path.join(tmp, 'reg'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'reg', 'product.json'), JSON.stringify({ name: 'demo', rules: [] }));
    const cp = new ControlPlane({ dataDir: path.join(tmp, 'mcp'), regDir: path.join(tmp, 'reg'), repoDir: tmp, artifactsDir: path.join(tmp, 'artifacts') });

    // 1. Upsert PRD with citations warning when empty, then add citations
    const prd1 = cp.callTool('wl_artifact_upsert', {
      kind: 'prd',
      title: 'Fast Import Flow',
      lane: 'full_prd_design',
      summary: 'Simplify CSV import to 2 steps.',
      body: '# PRD\nWHEN user uploads CSV, THE SYSTEM SHALL auto-map columns.',
    });
    assert.equal(prd1.ok, true);
    assert.equal(prd1.warnings.length, 1);
    assert.equal(prd1.artifact.lane, 'full_prd_design');

    // 2. Max-2 internal skeptic review cycles escalates cleanly to Owner (anti-ping-pong circuit breaker)
    const r1 = cp.callTool('wl_artifact_approve', { id: prd1.artifact.id, verdict: 'request_changes', actor: 'cpo_skeptic', notes: 'Cut scope' });
    assert.equal(r1.status, 'changes_requested');
    assert.equal(r1.escalatedToOwner, false);
    const r2 = cp.callTool('wl_artifact_approve', { id: prd1.artifact.id, verdict: 'request_changes', actor: 'cpo_skeptic', notes: 'Still bloated' });
    assert.equal(r2.escalatedToOwner, true);
    assert.equal(r2.status, 'in_review');

    // 3. Owner approves PRD -> automatically injected into wl_context_get for downstream Engineering
    const r3 = cp.callTool('wl_artifact_approve', { id: prd1.artifact.id, verdict: 'approve', actor: 'owner', notes: 'LGTM' });
    assert.equal(r3.status, 'approved');

    // 4. Human can also select fast_track even for a new feature story
    const st = cp.callTool('wl_story_create', {
      title: 'Quick Badge Feature',
      lane: 'fast_track',
      linkedArtifactIds: [prd1.artifact.id],
      tasks: [{ title: 'Build badge', paths: ['src/badge.ts'], verifyCmd: 'echo ok' }],
    });
    assert.equal(st.story.lane, 'fast_track');

    const ctx = cp.callTool('wl_context_get', { taskId: st.tasks[0].id });
    assert.ok(ctx.upstreamContext);
    assert.equal(ctx.upstreamContext.lane, 'fast_track');
    assert.ok(ctx.upstreamContext.contracts.productBible);
    assert.ok(ctx.upstreamContext.contracts.designSystem);
    assert.ok(ctx.upstreamContext.linkedArtifacts.some((a) => a.id === prd1.artifact.id));

    // 5. Phase 0 backport: waveWindow + audit-only lookahead guard
    const fm = cp.callTool('wl_fleet_mode', { activeWave: 1, waveWindow: 2 });
    assert.equal(fm.fleet.waveWindow, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Multi-Department HTTP Routes: DesignProvider (Stitch fallback + SVG sanitizer) & Unified LiveProvider (GPT-1.2 Live default + Gemini Duplex)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrkl-dept-http-'));
  const cfg = validateConfig({
    ...buildDefaultConfig(tmp),
    studio: { host: '127.0.0.1', port: 0, dataDir: '.wrkl/data', registryDir: '.wrkl/registry', artifactsDir: '.wrkl/artifacts' },
  }, tmp);
  const srv = await startStudioServer({ config: cfg, demoMode: true });
  try {
    // 1. Departments status shows GPT-1.2 Live default + Stitch v1
    const st = await fetch(`${srv.url}/api/departments/status`).then((r) => r.json());
    assert.equal(st.ok, true);
    assert.equal(st.liveProvider.defaultProvider, 'openai-realtime');
    assert.equal(st.liveProvider.providers['openai-realtime'].model, 'gpt-live-1.2');
    assert.equal(st.liveProvider.providers['gemini-live'].model, 'gemini-live-duplex-1');
    assert.equal(st.designProvider.activeProvider, 'stitch');

    // 2. Artboard generation (falls back cleanly to DESIGN.md HTML when STITCH_API_KEY unset) + preview serves HTML
    const ab = await fetch(`${srv.url}/api/design/artboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Onboarding Screen', prompt: 'Clean 2-step setup' }),
    }).then((r) => r.json());
    assert.equal(ab.ok, true);
    assert.ok(ab.artifact.htmlPreviewUrl);
    const previewHtml = await fetch(`${srv.url}${ab.artifact.htmlPreviewUrl}`).then((r) => r.text());
    assert.match(previewHtml, /Onboarding Screen/);

    // 3. SVG asset strips <script> & inline handlers
    const svgRes = await fetch(`${srv.url}/api/design/svg`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'empty-inbox', svg: '<svg viewBox="0 0 24 24" onclick="alert(1)"><script>evil()</script><circle cx="12" cy="12" r="8"/></svg>' }),
    }).then((r) => r.json());
    assert.equal(svgRes.ok, true);
    const servedSvg = await fetch(`${srv.url}${svgRes.asset.url}`).then((r) => r.text());
    assert.ok(!servedSvg.includes('<script>'));
    assert.ok(!servedSvg.includes('onclick='));

    // 4. Live Room DataChannel tool call executes cleanly into wl-mcp
    const tc = await fetch(`${srv.url}/api/live/tool-call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'wl_artifact_upsert', args: { kind: 'prd', title: 'Live Room PRD', lane: 'full_prd_design', summary: 'Created via DataChannel' } }),
    }).then((r) => r.json());
    assert.equal(tc.ok, true);
    assert.equal(tc.result.ok, true);

    // 5. Org Chart & Virtual File System Explorer
    const og = await fetch(`${srv.url}/api/org/graph`).then((r) => r.json());
    assert.equal(og.ok, true);
    assert.equal(og.departments.length, 5);
    assert.ok(og.folders.length >= 6);
    const of = await fetch(`${srv.url}/api/org/file?ref=ledger:decisions`).then((r) => r.json());
    assert.equal(of.ok, true);
  } finally {
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
