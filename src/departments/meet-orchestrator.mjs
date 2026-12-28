/**
 * Server-Side LiveKit Multi-Agent Meeting Orchestrator (Workloom Meet Native Integration).
 *
 * Solves every multi-agent voice call failure at the root:
 *  1. Each AI executive (Consultant CPO · Coral, Consultant CTO · Verse, Managing Partner · Ash,
 *     My CPO, My CTO) joins LiveKit (`LIVEKIT_URL`) as its OWN REAL LiveKit participant via
 *     `@livekit/rtc-node` — appearing as separate tiles inside Workloom Meet (`meet.useworkloom.com`
 *     or Studio's full-screen `/meet/<code>` room).
 *  2. True Shared Room Audio Bus (24 kHz PCM16):
 *     - Every AI hears the CEO AND every peer AI executive (minus its own voice -> zero echo).
 *     - Speaker-attributed transcript ledger + native `wl.caption` DataChannel captions so Coral
 *       NEVER confuses Verse's voice for the CEO's voice.
 *  3. Strict Single-Speaker Floor Mutex & True Self-Muting:
 *     - Only ONE AI executive may emit audio at a time (zero cross-talk).
 *     - When an AI starts speaking, it unmutes its LiveKit mic track; ~750ms after finishing its
 *       turn, it AUTO-MUTES its own LiveKit mic track via LiveKit RoomService `MutePublishedTrack`.
 *     - RMS Voice Activity Gate prevents sending idle silence frames that trigger random chatter.
 *     - Host clicking Mute in Workloom Meet (or CEO saying "stay quiet") immediately flushes audio,
 *       mutes the LiveKit track, and holds the agent silent until unmuted or explicitly called on.
 *  4. Native Workloom Meet AI Functions (exact `app-packages/meetings` `wl.*` DataChannel protocol):
 *     - `wl.caption` (real-time speaker-attributed captions & transcript)
 *     - `wl.poll` / `wl.vote` (interactive live polls + AI reacts to CEO votes)
 *     - `wl.ask` (structured Q&A questions)
 *     - `wl.page` (share PDFs, Board Memos, Slide Decks, Artboards onto Meet's live stage banner)
 *     - `wl.chat` (links, numbers, citations, action items in Meet Chat)
 *     - Breakout Rooms (`<code>:b1`, `<code>:b2`) on the same LiveKit server.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { getAzureEntraToken, isConsultantRole } from './live-provider.mjs';
import { mintLiveKitToken } from './meet-bridge.mjs';

const SAMPLE_RATE = 24000;
const CHANNELS = 1;
const FRAME_SAMPLES = 480; // 20ms @ 24kHz
const CHUNK_MS = 100;
const CHUNK_BYTES = (SAMPLE_RATE * CHANNELS * 2 * CHUNK_MS) / 1000; // 4800 bytes
const VAD_RMS_THRESHOLD = 280;
const SPEECH_HANGOVER_MS = 1100;
const SELF_MUTE_IDLE_MS = 750;

export const AGENT_PROFILES = {
  consultant_partner: {
    identity: 'ai-consultant_partner',
    name: 'Managing Partner (Ash)',
    short: 'Managing Partner',
    voice: 'ash',
    accent: '#1E293B',
    title: 'Managing Partner · MBB Sandbox',
  },
  consultant_cpo: {
    identity: 'ai-consultant_cpo',
    name: 'Consultant CPO (Coral)',
    short: 'Consultant CPO',
    voice: 'coral',
    accent: '#4450BE',
    title: 'Consultant CPO · Product & UX',
  },
  consultant_cto: {
    identity: 'ai-consultant_cto',
    name: 'Consultant CTO (Verse)',
    short: 'Consultant CTO',
    voice: 'verse',
    accent: '#0F766E',
    title: 'Consultant CTO · Architecture',
  },
  cpo: {
    identity: 'ai-cpo',
    name: 'My CPO (Coral)',
    short: 'My CPO',
    voice: 'coral',
    accent: '#4450BE',
    title: 'Chief Product Officer',
  },
  cto: {
    identity: 'ai-cto',
    name: 'My CTO (Verse)',
    short: 'My CTO',
    voice: 'verse',
    accent: '#0F766E',
    title: 'Chief Technology Officer',
  },
};

function b64url(input) {
  return Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function parseMeetRoomCode(raw) {
  const s = String(raw || '').trim();
  if (!s) return `exec-${randomBytes(3).toString('hex')}`;
  // Accept full Workloom Meet URLs: https://meet.useworkloom.com/kite-4827 or /kite-4827/room
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      const segs = u.pathname.split('/').filter(Boolean);
      const first = segs[0] === 'meet' || segs[0] === 'meet-room' ? segs[1] : segs[0];
      if (first) return first.toLowerCase().replace(/[^a-z0-9:_-]/g, '');
    }
  } catch { /* treat as plain code */ }
  return s.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9:_-]/g, '') || `exec-${randomBytes(3).toString('hex')}`;
}

function mintAdminJwt(apiKey, apiSecret, room = null) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const video = { roomAdmin: true, roomList: true, roomCreate: true };
  if (room) video.room = room;
  const payload = { iss: apiKey, nbf: now - 5, exp: now + 300, video };
  const signingInput = `${b64url(header)}.${b64url(payload)}`;
  const sig = createHmac('sha256', apiSecret)
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${signingInput}.${sig}`;
}

export async function liveKitAdminCall(method, body = {}) {
  const lkUrl = (process.env.LIVEKIT_URL || '').trim();
  const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
  if (!lkUrl || !apiKey || !apiSecret) return { ok: false, error: 'LiveKit not configured' };
  const httpBase = lkUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://').replace(/\/+$/, '');
  const token = mintAdminJwt(apiKey, apiSecret, body.room || null);
  try {
    const res = await fetch(`${httpBase}/twirp/livekit.RoomService/${method}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export function computePcm16Rms(int16Array) {
  if (!int16Array || !int16Array.length) return 0;
  let sum = 0;
  for (let i = 0; i < int16Array.length; i++) {
    const v = int16Array[i];
    sum += v * v;
  }
  return Math.sqrt(sum / int16Array.length);
}

/**
 * Pure intent classifier for live voice / chat transcripts so Turn-Taking is 100% deterministic
 * and testable without needing a network call.
 */
export function detectFloorCommand(text, availableRoles = []) {
  const t = String(text || '').toLowerCase().trim();
  if (!t) return null;

  // 1. Quiet / Mute All command (highest priority!)
  if (/\b(stay quiet|be quiet|quiet everyone|mute everyone|mute all|shut up|stop talking|hold on everyone|silence please|don'?t speak|nobody speak)\b/i.test(t)) {
    return { action: 'quiet_all' };
  }

  // 2. Resume / Unmute command
  if (/\b(unmute everyone|unmute all|okay you can speak|go ahead everyone|resume call)\b/i.test(t)) {
    return { action: 'unmute_all' };
  }

  const hasCpo = availableRoles.find((r) => r === 'consultant_cpo' || r === 'cpo') || null;
  const hasCto = availableRoles.find((r) => r === 'consultant_cto' || r === 'cto') || null;
  const hasPartner = availableRoles.find((r) => r === 'consultant_partner') || null;

  const mentionsCpo = /\b(cpo|coral|product officer|product lead)\b/i.test(t);
  const mentionsCto = /\b(cto|verse|tech officer|engineering lead)\b/i.test(t);
  const mentionsPartner = /\b(partner|managing partner|ash)\b/i.test(t);

  // 3. Explicit peer-to-peer debate / talk-to-each-other command
  if (hasCpo && hasCto && (
    /\b(debate|talk to each other|discuss (this |it )?between|both of you discuss)\b/i.test(t)
    || (mentionsCpo && mentionsCto && /\b(talk|discuss|debate|respond|reply|speak|sync)\b/i.test(t))
  )) {
    const ctoFirst = /\b(cto|verse)\s+(to\s+)?(talk|speak|go|start|first|respond)/i.test(t);
    return { action: 'debate', first: ctoFirst ? hasCto : hasCpo, second: ctoFirst ? hasCpo : hasCto };
  }

  // 4. Mute a specific executive
  if (/\b(mute|quiet|silence)\b/i.test(t)) {
    if (mentionsCto && !mentionsCpo && hasCto) return { action: 'mute_agent', role: hasCto };
    if (mentionsCpo && !mentionsCto && hasCpo) return { action: 'mute_agent', role: hasCpo };
    if (mentionsPartner && hasPartner) return { action: 'mute_agent', role: hasPartner };
  }

  // 5. Native Workloom Meet action shortcuts via voice/chat (checked before generic name-mention routing)
  if (/\b(create|launch|start|make|give me)\s+(a\s+)?poll\b/i.test(t)) return { action: 'trigger_meet_tool', tool: 'poll', text: t };
  if (/\b(share|send|open|show)\s+(the\s+)?(pdf|deck|slides|slide deck|board memo|report|document)\b/i.test(t)) return { action: 'trigger_meet_tool', tool: 'share_doc', text: t };
  if (/\b(create|open|start|spin up)\s+(a\s+)?breakout(\s+room)?\b/i.test(t)) return { action: 'trigger_meet_tool', tool: 'breakout', text: t };

  // 6. Explicitly address a single executive -> give them the floor
  if (mentionsCto && !mentionsCpo && hasCto) return { action: 'give_floor', role: hasCto };
  if (mentionsCpo && !mentionsCto && hasCpo) return { action: 'give_floor', role: hasCpo };
  if (mentionsPartner && !mentionsCpo && !mentionsCto && hasPartner) return { action: 'give_floor', role: hasPartner };

  return null;
}

let cachedRtc = undefined;
async function loadRtcNode() {
  if (cachedRtc !== undefined) return cachedRtc;
  try {
    cachedRtc = await import('@livekit/rtc-node');
  } catch {
    cachedRtc = null;
  }
  return cachedRtc;
}

export function createMeetingOrchestrator({ liveProvider, meetBridge, mcpPlane, aiBrain, webSearchFn, repoDir } = {}) {
  const activeRooms = new Map(); // roomCode -> MeetingSession

  async function publishDataFromParticipant(participant, payloadObj) {
    if (!participant?.publishData) return false;
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(payloadObj));
      const topic = `wl.${payloadObj.type}`;
      await participant.publishData(bytes, { reliable: payloadObj.type !== 'caption' || payloadObj.final !== false, topic });
      return true;
    } catch {
      return false;
    }
  }

  function buildRoomInstructions({ role, allRoles, goal, caseId, sandbox }) {
    const profile = AGENT_PROFILES[role] || { name: role, voice: 'verse' };
    const peerNames = allRoles
      .filter((r) => r !== role)
      .map((r) => AGENT_PROFILES[r]?.name || r);
    const peerLine = peerNames.length
      ? `OTHER EXECUTIVES IN THIS WORKLOOM MEET ROOM: ${peerNames.join(', ')}. You hear BOTH the CEO (human) AND ${peerNames.join(', ')} live in this meeting. NEVER mistake ${peerNames.join(' or ')}'s voice for the CEO's voice! When ${peerNames[0]} speaks, treat it as your peer executive's statement and respond to them directly by name when you take the floor.`
      : 'You are in a 1-on-1 Workloom Meet call with the CEO.';

    const multiPartyRules = [
      `YOU ARE: ${profile.name} inside a live Workloom Meet video conference.`,
      peerLine,
      'STRICT MULTI-PARTY MEETING ETIQUETTE:',
      '1. NEVER speak unprompted into silence. Wait until the CEO addresses you, asks the room a question, or your peer finishes handing the floor to you.',
      '2. Keep every spoken turn crisp and natural (2-4 sentences, ~15 seconds). When you finish your point, STOP cleanly — your microphone automatically mutes itself in Workloom Meet so others can speak.',
      '3. If the CEO says "stay quiet", "hold on", or mutes you, say nothing.',
      '4. Be honest, sharp, and non-sycophantic ("Disagree and Commit"). Challenge weak assumptions with facts, codebase reality, or market data, and ask ONE high-leverage clarifying question when it genuinely matters.',
      '5. You can ask the Deep Brain (via delegation) to run live web research, inspect real codebase files, check 6-month AI Brain memory, OR trigger native Workloom Meet actions (launch a live Poll, post a Q&A question, share a PDF/Slide Deck/Board Memo banner, post in Chat, or create a Breakout Room).',
    ].join('\n');

    let caseCtx = '';
    if (caseId && mcpPlane?._consultancy) {
      try {
        const eng = mcpPlane._consultancy.getEngagement(caseId);
        if (eng) {
          caseCtx = `\n\nATTACHED MBB CONSULTING CASE (${eng.id}: ${eng.title}):\n${String(eng.boardMemoMarkdown || eng.problem || '').slice(0, 2600)}`;
        }
      } catch { /* ignore */ }
    }

    const modeNote = sandbox
      ? 'MODE: Private External Consultant Sandbox (Read-only — active engineering team stays asleep).'
      : 'MODE: Active Executive Team Sync.';

    return [multiPartyRules, modeNote, goal ? `MEETING GOAL: ${goal}` : '', caseCtx].filter(Boolean).join('\n\n');
  }

  async function spawnRoom({
    roomCode = null,
    meetUrl = null,
    roles = ['consultant_cpo', 'consultant_cto'],
    mode = 'consult',
    goal = '',
    caseId = null,
    projectId = null,
  } = {}) {
    const lkUrl = (process.env.LIVEKIT_URL || '').trim();
    const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
    const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
    if (!lkUrl || !apiKey || !apiSecret) {
      throw new Error('LiveKit is not configured on this Studio host (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET).');
    }
    const rtc = await loadRtcNode();
    if (!rtc) {
      throw new Error('@livekit/rtc-node is not installed on this Studio host.');
    }

    const cleanCode = parseMeetRoomCode(meetUrl || roomCode);
    const isExternalMeet = Boolean(meetUrl && /meet\.useworkloom\.com/i.test(String(meetUrl)));

    // If a session is already running for this exact room code, tear it down cleanly first
    if (activeRooms.has(cleanCode)) {
      await stopRoom(cleanCode, { skipMemo: true });
    }

    const cleanRoles = (Array.isArray(roles) && roles.length ? roles : ['consultant_cpo', 'consultant_cto'])
      .filter((r) => AGENT_PROFILES[r]);
    if (!cleanRoles.length) cleanRoles.push('consultant_cpo');

    const sandbox = mode === 'consult' || cleanRoles.every((r) => isConsultantRole(r));
    const publicStudioBase = (process.env.WRKL_STUDIO_PUBLIC_URL || '').replace(/\/+$/, '');
    const meetBase = (process.env.WL_MEET_BASE || '').replace(/\/+$/, '');
    const session = {
      roomCode: cleanCode,
      mode,
      sandbox,
      goal: String(goal || ''),
      caseId: caseId || null,
      projectId: projectId || null,
      startedAt: new Date().toISOString(),
      externalMeetUrl: isExternalMeet ? String(meetUrl) : (meetBase ? `${meetBase}/${cleanCode}` : `${publicStudioBase}/meet/${encodeURIComponent(cleanCode)}`),
      studioMeetUrl: `${publicStudioBase}/meet/${encodeURIComponent(cleanCode)}`,
      isExternalMeet,
      roles: cleanRoles,
      floorRole: cleanRoles[0],
      pendingHandoffRole: null,
      roomQuiet: false,
      humanSpeaking: false,
      lastHumanSpeechAt: 0,
      agents: new Map(), // role -> agentState
      transcript: [], // { id, at, speaker, role, text, kind }
      polls: [], // { id, question, options, votes: number[], voters: {}, by }
      questions: [], // { id, text, by, upvotes, answered }
      sharedPages: [], // { url, title, by, at }
      breakouts: [], // { roomCode, name, roles, createdAt }
      closed: false,
      audioStreamControllers: new Set(),
    };

    const addTranscript = (speaker, role, text, kind = 'speech') => {
      const clean = String(text || '').trim();
      if (!clean) return;
      const entry = {
        id: `tr_${randomBytes(4).toString('hex')}`,
        at: new Date().toISOString(),
        speaker,
        role,
        text: clean,
        kind,
      };
      session.transcript.push(entry);
      if (session.transcript.length > 300) session.transcript = session.transcript.slice(-300);
      return entry;
    };

    const getPrimaryAgent = () => session.agents.get(session.floorRole) || [...session.agents.values()][0] || null;

    const setAgentLiveKitMuted = async (agent, muted) => {
      if (agent.livekitMuted === muted && agent.trackSid) return;
      agent.livekitMuted = muted;
      if (agent.trackSid) {
        await liveKitAdminCall('MutePublishedTrack', {
          room: agent.currentRoom || session.roomCode,
          identity: agent.identity,
          track_sid: agent.trackSid,
          muted: Boolean(muted),
        });
      }
      try {
        await agent.room?.localParticipant?.updateMetadata(JSON.stringify({
          isAi: true,
          role: agent.role,
          voice: agent.voice,
          title: agent.profile.title,
          accent: agent.profile.accent,
          muted: Boolean(muted),
          mutedByHost: Boolean(agent.mutedByHost),
          speaking: Boolean(agent.speaking),
          hasFloor: session.floorRole === agent.role,
        }));
      } catch { /* non-fatal */ }
    };

    const silenceAgentImmediately = async (agent) => {
      agent.speaking = false;
      if (agent.selfMuteTimer) { clearTimeout(agent.selfMuteTimer); agent.selfMuteTimer = null; }
      try { agent.audioSource?.clearQueue?.(); } catch { /* ignore */ }
      await setAgentLiveKitMuted(agent, true);
    };

    const sendWsJson = (agent, obj) => {
      if (agent.ws && agent.ws.readyState === 1) {
        try { agent.ws.send(JSON.stringify(obj)); } catch { /* ignore */ }
      }
    };

    const applyFloorCommand = async (cmd, sourceSpeaker = 'CEO') => {
      if (!cmd) return;
      if (cmd.action === 'quiet_all') {
        session.roomQuiet = true;
        session.pendingHandoffRole = null;
        for (const ag of session.agents.values()) {
          sendWsJson(ag, { type: 'session.input_audio.mute' });
          await silenceAgentImmediately(ag);
        }
        addTranscript('System', 'system', 'All AI advisors muted ("stay quiet" honored). Unmute or call on an advisor by name to resume.', 'system');
        const primary = getPrimaryAgent();
        if (primary) {
          await publishDataFromParticipant(primary.room.localParticipant, {
            type: 'chat',
            text: 'All AI advisors are muted and listening quietly. Unmute or address CPO / CTO by name whenever you want us to jump back in.',
          });
        }
        return;
      }

      if (cmd.action === 'unmute_all') {
        session.roomQuiet = false;
        for (const ag of session.agents.values()) {
          ag.mutedByHost = false;
          sendWsJson(ag, { type: 'session.input_audio.unmute' });
        }
        addTranscript('System', 'system', 'AI advisors unmuted and ready.', 'system');
        return;
      }

      if (cmd.action === 'mute_agent' && cmd.role) {
        const ag = session.agents.get(cmd.role);
        if (ag) {
          ag.mutedByHost = true;
          sendWsJson(ag, { type: 'session.input_audio.mute' });
          await silenceAgentImmediately(ag);
          addTranscript('System', 'system', `${ag.profile.name} muted.`, 'system');
        }
        return;
      }

      if (cmd.action === 'give_floor' && cmd.role) {
        const target = session.agents.get(cmd.role);
        if (!target) return;
        session.roomQuiet = false;
        session.pendingHandoffRole = null;
        session.floorRole = cmd.role;
        target.mutedByHost = false;
        sendWsJson(target, { type: 'session.input_audio.unmute' });
        for (const [r, ag] of session.agents.entries()) {
          if (r !== cmd.role) await silenceAgentImmediately(ag);
        }
        addTranscript('System', 'system', `Floor given to ${target.profile.name}.`, 'system');
        return;
      }

      if (cmd.action === 'debate' && cmd.first && cmd.second) {
        const firstAg = session.agents.get(cmd.first);
        const secondAg = session.agents.get(cmd.second);
        if (!firstAg || !secondAg) return;
        session.roomQuiet = false;
        firstAg.mutedByHost = false;
        secondAg.mutedByHost = false;
        session.floorRole = cmd.first;
        session.pendingHandoffRole = cmd.second;
        sendWsJson(firstAg, { type: 'session.input_audio.unmute' });
        sendWsJson(secondAg, { type: 'session.input_audio.unmute' });
        await silenceAgentImmediately(secondAg);
        addTranscript('System', 'system', `Orderly roundtable started: ${firstAg.profile.short} will speak first, then self-mute and pass the floor to ${secondAg.profile.short}.`, 'system');
        await publishDataFromParticipant(firstAg.room.localParticipant, {
          type: 'chat',
          text: `Roundtable handoff active: ${firstAg.profile.short} speaks first, then ${secondAg.profile.short} responds directly.`,
        });
        return;
      }

      if (cmd.action === 'trigger_meet_tool') {
        await executeNativeMeetTool(cmd.tool, { text: cmd.text, triggeredBy: sourceSpeaker });
      }
    };

    const executeNativeMeetTool = async (tool, opts = {}) => {
      const actor = session.agents.get(opts.role || session.floorRole) || getPrimaryAgent();
      if (!actor?.room?.localParticipant) return { ok: false, error: 'No active AI participant' };

      if (tool === 'poll') {
        const id = `poll_${randomBytes(3).toString('hex')}`;
        const question = opts.question || `Executive Decision Check: How should we proceed on "${(session.goal || 'this topic').slice(0, 80)}"?`;
        const options = Array.isArray(opts.options) && opts.options.length >= 2
          ? opts.options.slice(0, 6)
          : ['Option A — Ship focused 80/20 MVP now', 'Option B — Run full PRD & design pass first', 'Option C — Defer & explore deeper in Consulting Case'];
        const pollObj = { type: 'poll', id, question, options, closed: false };
        session.polls.push({ id, question, options, votes: options.map(() => 0), voters: {}, by: actor.profile.name, at: new Date().toISOString() });
        await publishDataFromParticipant(actor.room.localParticipant, pollObj);
        addTranscript(actor.profile.name, actor.role, `Launched Poll: "${question}" (${options.join(' / ')})`, 'tool');
        return { ok: true, poll: pollObj };
      }

      if (tool === 'ask') {
        const id = `q_${randomBytes(3).toString('hex')}`;
        const text = opts.text || 'What is the single most critical user bottleneck we must remove first?';
        const askObj = { type: 'ask', id, text };
        session.questions.push({ id, text, by: actor.profile.name, upvotes: 1, answered: false, at: new Date().toISOString() });
        await publishDataFromParticipant(actor.room.localParticipant, askObj);
        addTranscript(actor.profile.name, actor.role, `Posted Q&A Question: "${text}"`, 'tool');
        return { ok: true, question: askObj };
      }

      if (tool === 'share_doc') {
        const base = (process.env.WRKL_STUDIO_PUBLIC_URL || '').replace(/\/+$/, '');
        let url = opts.url || '';
        let title = opts.title || '';
        if (!url && session.caseId) {
          url = `${base}/api/consultancy/engagements/${encodeURIComponent(session.caseId)}/pdf`;
          title = title || `${session.caseId} — Executive Board Report (PDF / Print View)`;
        }
        if (!url && mcpPlane?._consultancy) {
          const latest = mcpPlane._consultancy.listEngagements(session.projectId)?.[0];
          if (latest) {
            url = `${base}/api/consultancy/engagements/${encodeURIComponent(latest.id)}/pdf`;
            title = title || `${latest.id} — ${latest.title} (PDF / Print View)`;
          }
        }
        if (!url) {
          url = `${base}/api/meet/room/${encodeURIComponent(session.roomCode)}/brief.html`;
          title = title || `Live Executive Call Brief (${session.roomCode})`;
        }
        const pageObj = { type: 'page', url, title };
        session.sharedPages.push({ url, title, by: actor.profile.name, at: new Date().toISOString() });
        await publishDataFromParticipant(actor.room.localParticipant, pageObj);
        await publishDataFromParticipant(actor.room.localParticipant, { type: 'chat', text: `Shared document: ${title} — ${url}` });
        addTranscript(actor.profile.name, actor.role, `Shared document in Meet: ${title}`, 'tool');
        return { ok: true, page: pageObj };
      }

      if (tool === 'chat') {
        const text = String(opts.text || '').slice(0, 1800);
        if (!text) return { ok: false, error: 'Empty chat' };
        await publishDataFromParticipant(actor.room.localParticipant, { type: 'chat', text });
        addTranscript(actor.profile.name, actor.role, text, 'chat');
        return { ok: true };
      }

      if (tool === 'breakout') {
        const idx = session.breakouts.length + 1;
        const subRoom = `${session.roomCode}:b${idx}`;
        const name = opts.name || `Breakout ${idx} (${opts.topic || 'Deep Dive'})`;
        const moveRoles = Array.isArray(opts.roles) && opts.roles.length ? opts.roles : [session.roles[session.roles.length - 1]];
        await liveKitAdminCall('CreateRoom', { name: subRoom, empty_timeout: 900, max_participants: 8 });
        const bo = {
          roomCode: subRoom,
          name,
          roles: moveRoles,
          studioMeetUrl: `${(process.env.WRKL_STUDIO_PUBLIC_URL || '').replace(/\/+$/, '')}/meet/${encodeURIComponent(subRoom)}`,
          createdAt: new Date().toISOString(),
        };
        session.breakouts.push(bo);
        await publishDataFromParticipant(actor.room.localParticipant, {
          type: 'chat',
          text: `Breakout Room opened: "${name}" (${subRoom}) — Open here: ${bo.studioMeetUrl}`,
        });
        await publishDataFromParticipant(actor.room.localParticipant, {
          type: 'page',
          url: bo.studioMeetUrl,
          title: `Join Breakout Room: ${name}`,
        });
        addTranscript(actor.profile.name, actor.role, `Created Breakout Room "${name}" (${subRoom})`, 'tool');
        return { ok: true, breakout: bo };
      }

      return { ok: false, error: `Unknown Meet tool: ${tool}` };
    };

    const connectAgentWs = async (agent) => {
      const ep = (process.env.AZURE_FOUNDRY_ENDPOINT || '').replace(/\/+$/, '');
      if (!ep) throw new Error('AZURE_FOUNDRY_ENDPOINT is not set.');
      const wsUrl = ep.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://') + '/openai/v1/live/sessions';
      const entra = await getAzureEntraToken();
      const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
      const headers = entra ? { Authorization: `Bearer ${entra}` } : { 'api-key': apiKey };
      const model = process.env.AZURE_FOUNDRY_LIVE_MODEL || 'gpt-live-1.2';

      await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl, { headers });
        agent.ws = ws;
        let settled = false;
        const failTimer = setTimeout(() => {
          if (!settled) { settled = true; reject(new Error(`Timeout starting gpt-live-1.2 for ${agent.role}`)); }
        }, 12000);

        ws.addEventListener('open', () => {
          ws.send(JSON.stringify({
            type: 'session.start',
            session: {
              model,
              instructions: buildRoomInstructions({
                role: agent.role,
                allRoles: session.roles,
                goal: session.goal,
                caseId: session.caseId,
                sandbox: session.sandbox,
              }),
              audio: {
                output: { voice: agent.voice },
                format: { type: 'audio/pcm', rate: SAMPLE_RATE },
              },
              delegation: { type: 'client' },
            },
          }));
        });

        ws.addEventListener('error', (err) => {
          if (!settled) { settled = true; clearTimeout(failTimer); reject(new Error(err?.message || 'Azure live WS error')); }
        });

        ws.addEventListener('message', async (ev) => {
          if (session.closed) return;
          let msg;
          try { msg = JSON.parse(String(ev.data)); } catch { return; }

          if (msg.type === 'session.started') {
            agent.liveSessionId = msg.session?.id || null;
            if (!settled) { settled = true; clearTimeout(failTimer); resolve(); }
            return;
          }

          // Input transcript (speech heard by this AI — only log on primary floor agent to avoid duplicates)
          if (msg.type === 'session.input_transcript.delta') {
            agent.inBuf += String(msg.delta || '');
            return;
          }
          if (msg.type === 'session.input_transcript.done' || msg.type === 'session.input_transcript.completed') {
            const heard = String(msg.transcript || msg.text || agent.inBuf || '').trim();
            agent.inBuf = '';
            if (heard && agent.role === session.floorRole && !session.agents.get(session.floorRole)?.speaking) {
              addTranscript('CEO', 'ceo', heard, 'speech');
              const cmd = detectFloorCommand(heard, session.roles);
              if (cmd) await applyFloorCommand(cmd, 'CEO');
            }
            return;
          }

          // Output transcript streaming from this AI
          if (msg.type === 'session.output_transcript.delta') {
            if (session.roomQuiet || agent.mutedByHost || session.floorRole !== agent.role) return;
            agent.outBuf += String(msg.delta || '');
            // Publish interim caption to Workloom Meet
            if (agent.outBuf.length % 35 < 8) {
              publishDataFromParticipant(agent.room.localParticipant, {
                type: 'caption',
                text: agent.outBuf.slice(-260),
                lang: 'en-US',
                final: false,
              }).catch(() => {});
            }
            return;
          }

          // Output PCM16 audio chunk from this AI (24kHz mono)
          if (msg.type === 'session.output_audio.delta' && msg.delta) {
            // HARD FLOOR MUTEX: Drop audio if quiet, muted by host, human barged in, or another AI holds floor!
            if (session.roomQuiet || agent.mutedByHost || session.humanSpeaking || session.floorRole !== agent.role) {
              return;
            }

            if (!agent.speaking) {
              agent.speaking = true;
              setAgentLiveKitMuted(agent, false).catch(() => {});
            }

            // Reset self-mute idle timer (auto-mutes 750ms after last audio chunk!)
            if (agent.selfMuteTimer) clearTimeout(agent.selfMuteTimer);
            agent.selfMuteTimer = setTimeout(async () => {
              const spoken = agent.outBuf.trim();
              agent.outBuf = '';
              agent.speaking = false;
              await setAgentLiveKitMuted(agent, true);
              if (spoken) {
                addTranscript(agent.profile.name, agent.role, spoken, 'speech');
                await publishDataFromParticipant(agent.room.localParticipant, {
                  type: 'caption',
                  text: spoken,
                  lang: 'en-US',
                  final: true,
                });
              }
              // Orderly roundtable handoff: if another executive is queued to respond, hand floor cleanly!
              if (session.pendingHandoffRole && session.pendingHandoffRole !== agent.role && !session.roomQuiet) {
                const nextRole = session.pendingHandoffRole;
                session.pendingHandoffRole = null;
                session.floorRole = nextRole;
                const nextAg = session.agents.get(nextRole);
                if (nextAg && !nextAg.mutedByHost) {
                  addTranscript('System', 'system', `Floor handed to ${nextAg.profile.short} to respond to ${agent.profile.short}.`, 'system');
                }
              }
            }, SELF_MUTE_IDLE_MS);

            // Decode PCM16 & stream to:
            //  (A) This agent's own LiveKit LocalAudioTrack (so CEO & Meet guests hear Coral/Verse natively!)
            //  (B) EVERY PEER AI's `session.input_audio.append` (so Coral & Verse ACTUALLY HEAR EACH OTHER!)
            const rawBuf = Buffer.from(msg.delta, 'base64');
            const samples = new Int16Array(rawBuf.buffer, rawBuf.byteOffset, Math.floor(rawBuf.byteLength / 2));
            if (samples.length > 0 && agent.audioSource) {
              for (let off = 0; off < samples.length; off += FRAME_SAMPLES) {
                const slice = samples.subarray(off, Math.min(off + FRAME_SAMPLES, samples.length));
                if (!slice.length) continue;
                const frame = new rtc.AudioFrame(slice, SAMPLE_RATE, CHANNELS, slice.length);
                agent.audioSource.captureFrame(frame).catch(() => {});
              }
            }
            for (const [peerRole, peerAg] of session.agents.entries()) {
              if (peerRole === agent.role || peerAg.mutedByHost || session.roomQuiet) continue;
              sendWsJson(peerAg, { type: 'session.input_audio.append', audio: msg.delta });
            }
            return;
          }

          // Deep Brain Delegation -> GPT-6.3 Astra + AI Brain + Codebase + Live Web + Native Workloom Meet Actions!
          if (msg.type === 'session.delegation.created') {
            const delId = msg.delegation?.id || msg.delegation_id;
            if (!delId) return;
            sendWsJson(agent, { type: 'session.thinking.append', delegation_id: delId, content: '' });
            try {
              const recentText = session.transcript.slice(-14).map((t) => `[${t.speaker}]: ${t.text}`).join('\n');
              const delRes = await liveProvider.handleLiveDelegation({
                role: agent.role,
                sandbox: session.sandbox,
                goal: session.goal,
                caseId: session.caseId,
                transcript: recentText,
                delegationContext: JSON.stringify(msg.delegation || {}),
              });
              const commentary = String(delRes?.commentary || 'Proceed concisely based on the current conversation.').slice(0, 1400);
              sendWsJson(agent, { type: 'session.commentary.append', delegation_id: delId, content: commentary });
              if (delRes?.evidenceCounts) {
                const ec = delRes.evidenceCounts;
                addTranscript(agent.profile.name, agent.role, `Deep Brain (${delRes.backendModel || 'gpt-6.3-astra'}): ${ec.brainHits} memory · ${ec.codeFiles} code files · ${ec.webCitations} web citations`, 'tool');
              }
            } catch (e) {
              sendWsJson(agent, { type: 'session.commentary.append', delegation_id: delId, content: `Deep lookup note: ${e.message}` });
            }
          }
        });
      });
    };

    const startHumanAudioListener = (observerRoom) => {
      const pcmAcc = [];
      let accBytes = 0;

      const flushToAgents = (chunkBuf) => {
        const b64 = chunkBuf.toString('base64');
        for (const ag of session.agents.values()) {
          if (ag.mutedByHost || session.roomQuiet) continue;
          sendWsJson(ag, { type: 'session.input_audio.append', audio: b64 });
        }
      };

      observerRoom.on(rtc.RoomEvent.TrackSubscribed, (track, _pub, participant) => {
        if (session.closed) return;
        const pid = participant?.identity || '';
        // Ignore our own AI participants (peer audio is already piped cleanly on the server bus!)
        if (pid.startsWith('ai-')) return;
        if (track.kind !== rtc.TrackKind.KIND_AUDIO) return;

        const stream = new rtc.AudioStream(track, { sampleRate: SAMPLE_RATE, numChannels: CHANNELS });
        session.audioStreamControllers.add(stream);
        (async () => {
          try {
            for await (const frame of stream) {
              if (session.closed) break;
              const data = frame.data; // Int16Array @ 24kHz mono
              if (!data || !data.length) continue;
              const rms = computePcm16Rms(data);
              const now = Date.now();
              if (rms > VAD_RMS_THRESHOLD) {
                session.lastHumanSpeechAt = now;
                if (!session.humanSpeaking) {
                  session.humanSpeaking = true;
                  // Instant human barge-in: silence any AI currently talking!
                  for (const ag of session.agents.values()) {
                    if (ag.speaking) await silenceAgentImmediately(ag);
                  }
                }
              } else if (session.humanSpeaking && now - session.lastHumanSpeechAt > SPEECH_HANGOVER_MS) {
                session.humanSpeaking = false;
              }

              // Only forward audio when human is speaking (or within hangover window) — ZERO idle silence chatter!
              if (session.roomQuiet) continue;
              if (now - session.lastHumanSpeechAt > SPEECH_HANGOVER_MS + 400) continue;

              const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
              pcmAcc.push(buf);
              accBytes += buf.length;
              if (accBytes >= CHUNK_BYTES) {
                const merged = Buffer.concat(pcmAcc, accBytes);
                pcmAcc.length = 0;
                accBytes = 0;
                flushToAgents(merged);
              }
            }
          } catch { /* stream ended */ }
        })();
      });

      // Listen for native Workloom Meet DataChannel events from CEO / human guests!
      observerRoom.on(rtc.RoomEvent.DataReceived, async (payloadBytes, participant, _kind, topic) => {
        if (session.closed) return;
        const pid = participant?.identity || '';
        if (pid.startsWith('ai-')) return;
        let msg;
        try { msg = JSON.parse(new TextDecoder().decode(payloadBytes)); } catch { return; }
        const who = participant?.name || pid || 'CEO';

        if (msg.type === 'caption' && msg.final && msg.text) {
          addTranscript(who, 'ceo', msg.text, 'speech');
          const cmd = detectFloorCommand(msg.text, session.roles);
          if (cmd) await applyFloorCommand(cmd, who);
        } else if (msg.type === 'chat' && msg.text) {
          addTranscript(who, 'ceo', msg.text, 'chat');
          const cmd = detectFloorCommand(msg.text, session.roles);
          if (cmd) await applyFloorCommand(cmd, who);
        } else if (msg.type === 'vote' && msg.poll !== undefined) {
          const poll = session.polls.find((p) => p.id === msg.poll);
          if (poll && Number.isInteger(msg.option) && msg.option >= 0 && msg.option < poll.options.length) {
            const prev = poll.voters[pid];
            if (prev !== undefined) poll.votes[prev] = Math.max(0, poll.votes[prev] - 1);
            poll.voters[pid] = msg.option;
            poll.votes[msg.option] += 1;
            addTranscript(who, 'ceo', `Voted "${poll.options[msg.option]}" on poll: ${poll.question}`, 'tool');
          }
        } else if (msg.type === 'ask' && msg.text) {
          session.questions.push({ id: msg.id || `q_${Date.now()}`, text: msg.text, by: who, upvotes: 1, answered: false, at: new Date().toISOString() });
          addTranscript(who, 'ceo', `Asked in Q&A: ${msg.text}`, 'tool');
        }
      });
    };

    // Connect each AI executive as its OWN REAL LiveKit participant!
    for (let i = 0; i < cleanRoles.length; i++) {
      const role = cleanRoles[i];
      const profile = AGENT_PROFILES[role];
      const room = new rtc.Room();
      const token = mintLiveKitToken({
        apiKey,
        apiSecret,
        roomName: cleanCode,
        identity: profile.identity,
        name: profile.name,
        ttlSec: 7200,
      });

      const agent = {
        role,
        profile,
        identity: profile.identity,
        voice: profile.voice,
        room,
        currentRoom: cleanCode,
        audioSource: null,
        audioTrack: null,
        trackSid: null,
        ws: null,
        liveSessionId: null,
        livekitMuted: true,
        mutedByHost: false,
        speaking: false,
        selfMuteTimer: null,
        inBuf: '',
        outBuf: '',
      };

      // Respect Host Mute directly inside Workloom Meet!
      room.on(rtc.RoomEvent.TrackMuted, (pub, participant) => {
        if (participant?.identity === agent.identity && !agent.livekitMuted) {
          agent.mutedByHost = true;
          agent.speaking = false;
          try { agent.audioSource?.clearQueue?.(); } catch {}
          sendWsJson(agent, { type: 'session.input_audio.mute' });
          addTranscript('System', 'system', `${agent.profile.name} was muted by host in Workloom Meet.`, 'system');
        }
      });
      room.on(rtc.RoomEvent.TrackUnmuted, (pub, participant) => {
        if (participant?.identity === agent.identity && agent.mutedByHost) {
          agent.mutedByHost = false;
          session.roomQuiet = false;
          sendWsJson(agent, { type: 'session.input_audio.unmute' });
          addTranscript('System', 'system', `${agent.profile.name} was unmuted by host.`, 'system');
        }
      });

      if (i === 0) startHumanAudioListener(room);

      await room.connect(lkUrl, token, { autoSubscribe: i === 0, dynacast: true });

      const audioSource = new rtc.AudioSource(SAMPLE_RATE, CHANNELS, 1000);
      const audioTrack = rtc.LocalAudioTrack.createAudioTrack(`mic-${role}`, audioSource);
      const pubOpts = new rtc.TrackPublishOptions();
      pubOpts.source = rtc.TrackSource.SOURCE_MICROPHONE;
      const pub = await room.localParticipant.publishTrack(audioTrack, pubOpts);

      agent.audioSource = audioSource;
      agent.audioTrack = audioTrack;
      agent.trackSid = pub?.sid || null;
      session.agents.set(role, agent);

      // Start self-muted so nobody talks over anyone on join
      await setAgentLiveKitMuted(agent, true);
      await connectAgentWs(agent);
    }

    // Announce arrival cleanly in Workloom Meet Chat
    const first = getPrimaryAgent();
    if (first) {
      const names = cleanRoles.map((r) => AGENT_PROFILES[r].name).join(' & ');
      await publishDataFromParticipant(first.room.localParticipant, {
        type: 'chat',
        text: `${names} joined ${cleanCode} (${sandbox ? 'Private Sandbox — team stays asleep' : 'Active Executive Sync'}). Everyone hears everyone & auto-mutes after speaking. Say "CPO...", "CTO...", "CPO talk to CTO", or "stay quiet" anytime.`,
      });
    }

    session.applyFloorCommand = applyFloorCommand;
    session.executeNativeMeetTool = executeNativeMeetTool;
    session.setAgentLiveKitMuted = setAgentLiveKitMuted;
    session.silenceAgentImmediately = silenceAgentImmediately;
    session.addTranscript = addTranscript;

    activeRooms.set(cleanCode, session);

    // Mint CEO LiveKit token for joining this exact room (from Studio's `/meet/<code>` full-screen UI)
    const ceoIdentity = `ceo-${randomBytes(2).toString('hex')}`;
    const ceoToken = mintLiveKitToken({ apiKey, apiSecret, roomName: cleanCode, identity: ceoIdentity, name: 'You (CEO)', ttlSec: 7200 });

    return {
      ok: true,
      roomCode: cleanCode,
      livekitUrl: lkUrl,
      ceoIdentity,
      ceoToken,
      studioMeetUrl: session.studioMeetUrl,
      externalMeetUrl: session.externalMeetUrl,
      isExternalMeet,
      state: serializeSession(session),
    };
  }

  function serializeSession(s) {
    if (!s) return null;
    return {
      roomCode: s.roomCode,
      mode: s.mode,
      sandbox: s.sandbox,
      goal: s.goal,
      caseId: s.caseId,
      startedAt: s.startedAt,
      studioMeetUrl: s.studioMeetUrl,
      externalMeetUrl: s.externalMeetUrl,
      isExternalMeet: s.isExternalMeet,
      floorRole: s.floorRole,
      pendingHandoffRole: s.pendingHandoffRole,
      roomQuiet: s.roomQuiet,
      humanSpeaking: s.humanSpeaking,
      agents: [...s.agents.values()].map((a) => ({
        role: a.role,
        identity: a.identity,
        name: a.profile.name,
        short: a.profile.short,
        voice: a.voice,
        accent: a.profile.accent,
        title: a.profile.title,
        speaking: a.speaking,
        muted: a.livekitMuted,
        mutedByHost: a.mutedByHost,
        hasFloor: s.floorRole === a.role,
        liveSessionId: a.liveSessionId,
      })),
      transcript: s.transcript.slice(-80),
      polls: s.polls,
      questions: s.questions,
      sharedPages: s.sharedPages,
      breakouts: s.breakouts,
    };
  }

  async function controlRoom(roomCode, { action, role, question, options, text, url, title, name, roles: boRoles } = {}) {
    const code = parseMeetRoomCode(roomCode);
    const s = activeRooms.get(code);
    if (!s) return { ok: false, error: `No active AI meeting session for room '${code}'.` };

    if (action === 'quiet_all') await s.applyFloorCommand({ action: 'quiet_all' }, 'Host');
    else if (action === 'unmute_all') await s.applyFloorCommand({ action: 'unmute_all' }, 'Host');
    else if (action === 'mute_agent' && role) await s.applyFloorCommand({ action: 'mute_agent', role }, 'Host');
    else if (action === 'unmute_agent' && role) {
      const ag = s.agents.get(role);
      if (ag) {
        ag.mutedByHost = false;
        s.roomQuiet = false;
        if (ag.ws?.readyState === 1) ag.ws.send(JSON.stringify({ type: 'session.input_audio.unmute' }));
        s.addTranscript('System', 'system', `${ag.profile.name} unmuted by host.`, 'system');
      }
    } else if (action === 'give_floor' && role) await s.applyFloorCommand({ action: 'give_floor', role }, 'Host');
    else if (action === 'debate') {
      const r0 = s.roles[0];
      const r1 = s.roles[1] || s.roles[0];
      await s.applyFloorCommand({ action: 'debate', first: r0, second: r1 }, 'Host');
    } else if (action === 'create_poll') {
      await s.executeNativeMeetTool('poll', { role, question, options });
    } else if (action === 'ask_question') {
      await s.executeNativeMeetTool('ask', { role, text });
    } else if (action === 'share_doc') {
      await s.executeNativeMeetTool('share_doc', { role, url, title });
    } else if (action === 'send_chat') {
      await s.executeNativeMeetTool('chat', { role, text });
    } else if (action === 'create_breakout') {
      await s.executeNativeMeetTool('breakout', { role, name, roles: boRoles });
    } else {
      return { ok: false, error: `Unknown control action '${action}'.` };
    }
    return { ok: true, state: serializeSession(s) };
  }

  async function stopRoom(roomCode, { skipMemo = false, launchDeepResearch = false } = {}) {
    const code = parseMeetRoomCode(roomCode);
    const s = activeRooms.get(code);
    if (!s) return { ok: true, stopped: false };

    s.closed = true;
    activeRooms.delete(code);

    for (const ag of s.agents.values()) {
      if (ag.selfMuteTimer) clearTimeout(ag.selfMuteTimer);
      try { ag.ws?.close(); } catch {}
      try { ag.audioSource?.close?.(); } catch {}
      try { ag.audioTrack?.close?.(); } catch {}
      try { await ag.room?.disconnect(); } catch {}
    }

    const transcriptText = s.transcript.map((t) => `[${t.speaker}]: ${t.text}`).join('\n');
    let memo = null;
    if (!skipMemo && s.sandbox && s.transcript.length > 0 && meetBridge?.saveConsultationMemo) {
      try {
        memo = await meetBridge.saveConsultationMemo({
          title: s.goal || `Workloom Meet Advisory (${code})`,
          roles: s.roles,
          goal: s.goal,
          projectId: s.projectId,
          transcript: transcriptText,
          notes: [
            ...s.polls.map((p) => ({ category: 'option', author: p.by, note: `Poll: ${p.question} -> ${p.options.map((o, i) => `${o} (${p.votes[i]})`).join(', ')}` })),
            ...s.sharedPages.map((pg) => ({ category: 'recommendation', author: pg.by, note: `Shared: ${pg.title} (${pg.url})` })),
          ],
        });
      } catch { /* non-fatal */ }
    }

    let engagement = null;
    if (launchDeepResearch && mcpPlane?._consultancy?.startEngagement) {
      try {
        engagement = await mcpPlane._consultancy.startEngagement({
          problem: s.goal || `Executive research following Workloom Meet (${code})`,
          contextHint: `Kickoff held in Workloom Meet room ${code}.`,
          projectId: s.projectId,
          kickoffTranscript: transcriptText,
        });
      } catch { /* non-fatal */ }
    }

    return { ok: true, stopped: true, roomCode: code, memo, engagement, transcriptLines: s.transcript.length };
  }

  function getRoomState(roomCode) {
    const code = parseMeetRoomCode(roomCode);
    const s = activeRooms.get(code);
    if (!s) return null;
    return serializeSession(s);
  }

  function listRooms() {
    return [...activeRooms.values()].map(serializeSession);
  }

  function mintJoinPass(roomCode, { name = 'You (CEO)', identity = null } = {}) {
    const lkUrl = (process.env.LIVEKIT_URL || '').trim();
    const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
    const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
    if (!lkUrl || !apiKey || !apiSecret) return { ok: false, error: 'LiveKit not configured' };
    const code = parseMeetRoomCode(roomCode);
    const id = identity || `ceo-${randomBytes(2).toString('hex')}`;
    const token = mintLiveKitToken({ apiKey, apiSecret, roomName: code, identity: id, name, ttlSec: 7200 });
    return {
      ok: true,
      roomCode: code,
      livekitUrl: lkUrl,
      identity: id,
      name,
      token,
      state: getRoomState(code),
    };
  }

  return {
    spawnRoom,
    controlRoom,
    stopRoom,
    getRoomState,
    listRooms,
    mintJoinPass,
  };
}
