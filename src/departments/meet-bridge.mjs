/**
 * Workloom Meet (LiveKit) Room Bridge + Isolated External Consultant Sandbox Memos (80/20 Shared Core).
 *
 * - Native LiveKit HS256 JWT minting (zero npm dependencies!) using LIVEKIT_URL / LIVEKIT_API_KEY /
 *   LIVEKIT_API_SECRET / WL_MEET_BASE so every Executive & Consultant call connects directly to
 *   your LiveKit server (supporting both CEO + invited human guests + CPO & CTO roundtable audio).
 * - Strict Consultant Sandbox (`consultations.json`): Private Consultation Memos NEVER wake up the
 *   team, NEVER touch tasks/decisions, and ONLY cross into active workflows when the CEO explicitly
 *   clicks "Promote to My Team ->".
 */
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAzureEntraToken } from './live-provider.mjs';

export const CALL_TOOLS = [
  {
    name: 'wl_request_ceo_call',
    description: 'Proactively request a live voice + screen-share executive call (Workloom Meet / Studio LiveKit Room) with the CEO when a hard tradeoff, feasibility clash, or 6-month decision conflict needs real-time discussion.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', enum: ['cpo', 'cto', 'design_lead', 'product_qa'] },
        urgency: { type: 'string', enum: ['normal', 'high'] },
        topic: { type: 'string' },
        agenda: { type: 'array', items: { type: 'string' } },
        artifactIds: { type: 'array', items: { type: 'string' } },
        meetRoomUrl: { type: 'string', description: 'Optional existing Workloom Meet URL to join.' },
      },
      required: ['from', 'topic'],
    },
  },
];

function b64url(input) {
  return Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function mintLiveKitToken({ apiKey, apiSecret, roomName, identity, name, ttlSec = 3600 }) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: apiKey,
    sub: identity,
    name: name || identity,
    nbf: now - 5,
    exp: now + ttlSec,
    video: {
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  };
  const signingInput = `${b64url(header)}.${b64url(payload)}`;
  const sig = createHmac('sha256', apiSecret)
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${signingInput}.${sig}`;
}

async function synthesizeMemoMarkdown({ title, roles, goal, transcript, notes }) {
  const cleanTranscript = String(transcript || '').slice(-14000);
  const cleanNotes = Array.isArray(notes) ? notes : [];
  if (process.env.AZURE_FOUNDRY_ENDPOINT && (cleanTranscript.length > 40 || cleanNotes.length > 0)) {
    try {
      const entra = await getAzureEntraToken();
      const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
      if (entra || apiKey) {
        const ep = process.env.AZURE_FOUNDRY_ENDPOINT.replace(/\/+$/, '');
        const headers = { 'Content-Type': 'application/json' };
        if (entra) headers.Authorization = `Bearer ${entra}`;
        else headers['api-key'] = apiKey;
        const sys = [
          'You are writing a sharp, executive Consultation Memo for a CEO after a private sandbox advisory session with External Consultant CPO / CTO.',
          'Keep it crystal clear, zero fluff, customer-first. Structure in Markdown with these exact sections:',
          '1. **Problem & Pain** (2-3 bullets)',
          '2. **Consultant CPO Take (Product & UX)**',
          '3. **Consultant CTO Take (Architecture & Feasibility)**',
          '4. **Concrete Options (2-3 paths with Effort, Risk, Upside)**',
          '5. **Recommended Next Step** (ready to hand off to the active team if the CEO chooses)',
        ].join('\n');
        const usr = JSON.stringify({ title, roles, goal, notes: cleanNotes, transcript: cleanTranscript });
        for (const model of ['gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna']) {
          const res = await fetch(`${ep}/openai/v1/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              reasoning_effort: 'low',
              messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }],
              max_completion_tokens: 4000,
            }),
          });
          const d = await res.json().catch(() => ({}));
          const content = d?.choices?.[0]?.message?.content;
          if (res.ok && content) return { markdown: content, model: `azure-foundry/${model}` };
        }
      }
    } catch { /* fall back cleanly */ }
  }

  const noteLines = cleanNotes.length
    ? cleanNotes.map((n) => `- **[${String(n.category || 'note').toUpperCase()}]** (${n.author || 'consultant'}): ${n.note}`).join('\n')
    : '- Captured directly from live advisory conversation.';
  const excerpt = cleanTranscript ? `\n\n### Call Transcript Highlights\n\`\`\`\n${cleanTranscript.slice(-2400)}\n\`\`\`` : '';
  return {
    markdown: [
      `# Consultation Memo: ${title || goal || 'Executive Advisory Session'}`,
      '',
      `**Advisors:** ${(roles || ['consultant_cpo', 'consultant_cto']).join(', ')} · **Mode:** Private Sandbox (Team Not Notified)`,
      '',
      '## Key Takeaways & Options',
      noteLines,
      '',
      '## Next Step',
      'Review these options privately. When ready, click **Promote to My Team** to launch a Full PRD Flow, queue a Fast-Track Engineering task, or lock a permanent decision.',
      excerpt,
    ].join('\n'),
    model: 'structured-sandbox-summary',
  };
}

export function createMeetBridge({ mcpPlane, dataDir = null, aiBrain = null, cpoRunner = null } = {}) {
  const consultFile = dataDir ? join(dataDir, 'consultations.json') : null;

  function loadConsultations() {
    if (consultFile && existsSync(consultFile)) {
      try { return JSON.parse(readFileSync(consultFile, 'utf8')); } catch { /* ignore */ }
    }
    const st = mcpPlane?.load?.() || {};
    return Array.isArray(st._sandboxConsultations) ? st._sandboxConsultations : [];
  }

  function saveConsultations(list) {
    const bounded = list.slice(-50);
    if (consultFile) {
      mkdirSync(dataDir, { recursive: true });
      const tmp = `${consultFile}.tmp`;
      writeFileSync(tmp, JSON.stringify(bounded, null, 2) + '\n', 'utf8');
      renameSync(tmp, consultFile);
      return;
    }
    if (mcpPlane?.mutate) {
      mcpPlane.mutate((st) => { st._sandboxConsultations = bounded; });
    }
  }

  function getStatus() {
    const url = process.env.LIVEKIT_URL || '';
    const key = process.env.LIVEKIT_API_KEY || '';
    const secret = process.env.LIVEKIT_API_SECRET || '';
    const meetBase = (process.env.WL_MEET_BASE || '').replace(/\/+$/, '');
    return {
      livekitConfigured: Boolean(url && key && secret),
      livekitUrl: url || null,
      meetBase: meetBase || null,
      transport: url && key && secret ? 'workloom-meet-livekit' : 'studio-live-room',
    };
  }

  function createCallRequest({ from = 'cpo', urgency = 'normal', topic, agenda = [], artifactIds = [], meetRoomUrl = null, projectId = null }) {
    const state = mcpPlane.load();
    state.callRequests = Array.isArray(state.callRequests) ? state.callRequests : [];
    const id = `CALL-${randomBytes(3).toString('hex')}`;
    const roomName = `wrkl-exec-${id.toLowerCase()}`;
    const st = getStatus();
    const joinUrl = meetRoomUrl || `/#consult?call=${encodeURIComponent(id)}&role=${encodeURIComponent(from)}`;

    const reqObj = {
      id,
      projectId: projectId || state.fleet?.focusProjectId || 'default',
      from,
      urgency,
      topic: String(topic || 'Executive Alignment Call'),
      agenda: Array.isArray(agenda) ? agenda : [],
      artifactIds: Array.isArray(artifactIds) ? artifactIds : [],
      roomName,
      transport: st.transport,
      joinUrl,
      status: 'requested',
      createdAt: new Date().toISOString(),
    };
    state.callRequests.push(reqObj);
    if (state.callRequests.length > 40) state.callRequests = state.callRequests.slice(-40);

    state.mail = Array.isArray(state.mail) ? state.mail : [];
    state.mail.push({
      id: `msg-${randomBytes(4).toString('hex')}`,
      projectId: reqObj.projectId,
      threadId: `call-${id}`,
      subject: `[CALL REQUEST] ${from.toUpperCase()} wants to hop on a call: ${reqObj.topic}`,
      from,
      to: 'owner',
      body: `${from.toUpperCase()} is requesting a live call (${urgency.toUpperCase()}).\nTopic: ${reqObj.topic}\nAgenda:\n${(reqObj.agenda || []).map((a, i) => `${i + 1}. ${a}`).join('\n') || '- Review conflicting decisions & align'}\nArtifacts: ${(reqObj.artifactIds || []).join(', ') || '(none)'}\nJoin: ${joinUrl}`,
      at: reqObj.createdAt,
      acked: false,
    });
    mcpPlane.save(state);

    if (typeof mcpPlane.onOwnerAlert === 'function') {
      try {
        mcpPlane.onOwnerAlert({
          severity: urgency === 'high' ? 'critical' : 'warn',
          title: `${from.toUpperCase()} Requests Live Call: ${reqObj.topic}`,
          body: `Agenda: ${(reqObj.agenda || []).slice(0, 3).join(' · ') || reqObj.topic} — Join: ${joinUrl}`,
          key: `ceo_call:${id}`,
        });
      } catch { /* ignore */ }
    }
    return { ok: true, callRequest: reqObj };
  }

  function mintMeetParticipant({ roomName, role = 'cpo', participantName = null }) {
    const st = getStatus();
    if (!st.livekitConfigured) {
      return {
        ok: true,
        livekitReady: false,
        transport: 'studio-live-room',
        reason: 'Direct browser voice room is active and ready.',
        roomName,
      };
    }
    const labelMap = {
      cpo: 'Workloom CPO',
      cto: 'Workloom CTO',
      consultant_cpo: 'Consultant CPO (Sandbox)',
      consultant_cto: 'Consultant CTO (Sandbox)',
      ui_ux_designer: 'Principal Designer',
      product_qa: 'Product QA Lead',
    };
    const cleanRoom = String(roomName || `wrkl-${role}-${randomBytes(3).toString('hex')}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const identity = `wrkl-${role}-${randomBytes(2).toString('hex')}`;
    const agentToken = mintLiveKitToken({
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
      roomName: cleanRoom,
      identity,
      name: participantName || labelMap[role] || 'Workloom Executive',
    });
    const ceoToken = mintLiveKitToken({
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
      roomName: cleanRoom,
      identity: `ceo-${randomBytes(2).toString('hex')}`,
      name: 'CEO (Founder)',
    });
    const guestToken = mintLiveKitToken({
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
      roomName: cleanRoom,
      identity: `guest-${randomBytes(2).toString('hex')}`,
      name: 'Invited Guest',
    });
    return {
      ok: true,
      livekitReady: true,
      transport: 'workloom-meet-livekit',
      livekitUrl: st.livekitUrl,
      roomName: cleanRoom,
      meetBase: st.meetBase,
      meetUrl: st.meetBase ? `${st.meetBase}/${cleanRoom}` : null,
      agentIdentity: identity,
      agentToken,
      ceoToken,
      guestToken,
    };
  }

  function createLiveRoom({ mode = 'consult', roles = ['consultant_cpo', 'consultant_cto'], goal = '', roomName = null } = {}) {
    const cleanRoom = String(roomName || `wrkl-${mode}-${randomBytes(3).toString('hex')}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const primaryRole = Array.isArray(roles) && roles.length ? roles[0] : 'consultant_cpo';
    const minted = mintMeetParticipant({ roomName: cleanRoom, role: primaryRole });
    return {
      ...minted,
      mode,
      roles,
      goal: String(goal || ''),
      roundtable: Array.isArray(roles) && roles.length > 1,
    };
  }

  async function saveConsultationMemo({ title = '', roles = ['consultant_cpo', 'consultant_cto'], goal = '', transcript = '', notes = [], projectId = null } = {}) {
    const id = `CONS-${randomBytes(3).toString('hex')}`;
    const synth = await synthesizeMemoMarkdown({ title, roles, goal, transcript, notes });
    const memo = {
      id,
      projectId: projectId || 'default',
      title: String(title || goal || 'Executive Consultation').slice(0, 140),
      roles: Array.isArray(roles) ? roles : ['consultant_cpo'],
      goal: String(goal || ''),
      notes: Array.isArray(notes) ? notes : [],
      markdown: synth.markdown,
      model: synth.model,
      status: 'sandbox',
      promotedTo: null,
      createdAt: new Date().toISOString(),
    };
    const all = loadConsultations();
    all.push(memo);
    saveConsultations(all);
    return { ok: true, memo };
  }

  function listConsultations(projectId = null) {
    const all = loadConsultations().slice().reverse();
    if (!projectId || projectId === 'all') return all;
    return all.filter((m) => (m.projectId || 'default') === projectId);
  }

  function deleteConsultation(id) {
    const all = loadConsultations();
    const next = all.filter((m) => m.id !== id);
    saveConsultations(next);
    return { ok: true, removed: all.length - next.length };
  }

  async function promoteConsultationMemo({ id, target = 'cpo_full_flow', customGoal = null } = {}) {
    const all = loadConsultations();
    const memo = all.find((m) => m.id === id);
    if (!memo) return { ok: false, error: `Consultation memo '${id}' not found.` };

    const handoffGoal = String(customGoal || `${memo.title}\n\n--- Grounded in Sandbox Consultation Memo (${memo.id}) ---\n${memo.markdown.slice(0, 2400)}`);
    let result = null;

    if (target === 'cpo_full_flow' && cpoRunner?.startFullFlow) {
      result = cpoRunner.startFullFlow({
        goal: handoffGoal,
        contextHint: `Promoted by CEO from private Consultation Memo ${memo.id}.`,
        projectId: memo.projectId,
      });
    } else if (target === 'fast_track_story' && mcpPlane) {
      result = mcpPlane.callTool('wl_story_create', {
        title: memo.title,
        why: `Promoted from CEO Consultation Memo ${memo.id}: ${memo.goal || memo.title}`,
        lane: 'fast_track',
        tasks: [{ title: `Implement: ${memo.title}`, paths: ['src/'] }],
      });
      if (aiBrain) aiBrain.syncFromWorkspace();
    } else if (target === 'lock_decision' && mcpPlane) {
      result = mcpPlane.callTool('wl_decision_add', {
        scope: 'product',
        title: memo.title,
        decision: (memo.notes?.[0]?.note || memo.goal || memo.title).slice(0, 220),
        rationale: `Locked from CEO Consultation Memo ${memo.id}`,
        decidedBy: 'ceo',
      });
      if (aiBrain) aiBrain.syncFromWorkspace();
    } else {
      return { ok: false, error: `Unsupported promotion target '${target}'.` };
    }

    memo.status = 'promoted';
    memo.promotedTo = { target, at: new Date().toISOString(), ref: result?.run?.id || result?.story?.id || result?.entry?.id || 'created' };
    saveConsultations(all);
    return { ok: true, memo, promotion: memo.promotedTo, result };
  }

  return {
    getStatus,
    createCallRequest,
    mintMeetParticipant,
    createLiveRoom,
    saveConsultationMemo,
    listConsultations,
    deleteConsultation,
    promoteConsultationMemo,
    listCallRequests() {
      const state = mcpPlane.load();
      return (state.callRequests || []).slice(-20).reverse();
    },
  };
}
