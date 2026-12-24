/**
 * Workloom Meet (LiveKit) & Proactive CEO Call Bridge (80/20 Shared Core).
 *
 * - Native LiveKit HS256 JWT minting (zero npm dependencies!) using the exact
 *   LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET / WL_MEET_BASE env vars
 *   shared with Workloom Meet so CPO & CTO can join any multi-party Workloom Meet
 *   room as real participants with 2-way voice + 2-way screen share!
 * - Graceful zero-config fallback to Studio's built-in Executive Call Room (Live Room).
 * - Proactive CEO Call Summons (`wl_request_ceo_call`): CPO or CTO can summon the
 *   CEO with a structured agenda, conflicting artifact IDs, and ntfy push notification!
 */
import { createHmac, randomBytes } from 'node:crypto';

export const CALL_TOOLS = [
  {
    name: 'wl_request_ceo_call',
    description: 'Proactively request a live voice + screen-share executive call (Workloom Meet / Studio Live Room) with the CEO when a hard tradeoff, feasibility clash, or 6-month decision conflict needs real-time discussion.',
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

export function createMeetBridge({ mcpPlane } = {}) {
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
    const joinUrl = meetRoomUrl
      || (st.meetBase ? `${st.meetBase}/${roomName}` : `/#live?call=${encodeURIComponent(id)}&role=${encodeURIComponent(from)}`);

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

    // Also post to Owner Inbox mail so it is never missed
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
        reason: 'LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET not set on Studio host — using built-in Studio Live Room (2-way WebRTC + Shared Stage). Set LiveKit vars in departments.env to join external Workloom Meet rooms natively.',
        roomName,
      };
    }
    const labelMap = { cpo: 'Workloom CPO', cto: 'Workloom CTO', ui_ux_designer: 'Principal Designer', product_qa: 'Product QA Lead' };
    const identity = `wrkl-${role}-${randomBytes(2).toString('hex')}`;
    const agentToken = mintLiveKitToken({
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
      roomName,
      identity,
      name: participantName || labelMap[role] || 'Workloom Executive',
    });
    const ceoToken = mintLiveKitToken({
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
      roomName,
      identity: `ceo-${randomBytes(2).toString('hex')}`,
      name: 'CEO (Founder)',
    });
    return {
      ok: true,
      livekitReady: true,
      transport: 'workloom-meet-livekit',
      livekitUrl: st.livekitUrl,
      roomName,
      meetUrl: st.meetBase ? `${st.meetBase}/${roomName}` : null,
      agentIdentity: identity,
      agentToken,
      ceoToken,
    };
  }

  return {
    getStatus,
    createCallRequest,
    mintMeetParticipant,
    listCallRequests() {
      const state = mcpPlane.load();
      return (state.callRequests || []).slice(-20).reverse();
    },
  };
}
