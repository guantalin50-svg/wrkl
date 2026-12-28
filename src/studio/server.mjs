/**
 * wrkl Studio HTTP + MCP + SSE Control Room Server.
 * Powers both `wrkl up` (real repo orchestration) and `wrkl demo` (zero-key interactive demo).
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { ControlPlane, handleJsonRpc, handleJsonRpcAsync } from '../mcp/server.mjs';
import { createWorkerSupervisor } from './workers.mjs';
import { createRefinery } from './refinery.mjs';
import { createDeacon } from './deacon.mjs';
import { createOwnerAlerter } from './owner-alert.mjs';
import { createVirtualKeyProxy } from './vkey-proxy.mjs';
import { createCommentaryEngine } from './commentary.mjs';
import { createCtoNotifier } from './cto-notifier.mjs';
import { createDepartmentRoutes } from '../departments/http-routes.mjs';
import { attachTerminalWebSocket } from '../departments/terminal-bridge.mjs';

const PUBLIC_DIR = resolve(fileURLToPath(new URL('./public', import.meta.url)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readRawBody(req, maxBytes = 262144) {
  return new Promise((resolveBody, reject) => {
    let buf = '';
    req.on('data', (chunk) => {
      buf += chunk;
      if (buf.length > maxBytes) reject(new Error('Request body too large'));
    });
    req.on('end', () => resolveBody(buf));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 262144) {
  const raw = await readRawBody(req, maxBytes);
  return raw ? JSON.parse(raw) : {};
}

export function startStudioServer({ config, demoMode = false } = {}) {
  mkdirSync(config.dataDir, { recursive: true });
  const powMediaRoot = join(config.dataDir, 'pow-media');
  mkdirSync(powMediaRoot, { recursive: true });

  const mcpPlane = new ControlPlane({
    dataDir: join(config.dataDir, 'mcp'),
    regDir: config.registryDir,
    repoDir: config.repoDir,
    powMediaDir: powMediaRoot,
    artifactsDir: config.artifactsDir,
  });
  const ctoNotifier = createCtoNotifier({ mcpPlane });
  const deptRoutes = createDepartmentRoutes({ config, mcpPlane, repoDir: config.repoDir, artifactsDir: config.artifactsDir });

  const alerter = createOwnerAlerter({ dataDir: config.dataDir });
  mcpPlane.onOwnerAlert = (payload) => alerter.sendOwnerAlert(payload);

  const workerSupervisor = createWorkerSupervisor({ mcpPlane, config });
  mcpPlane.onWorkerControl = (args = {}) => {
    const action = String(args.action || 'list').toLowerCase();
    if (action === 'start' && args.workerId) {
      const snap = workerSupervisor.start(String(args.workerId));
      return { ok: true, action, workerId: args.workerId, workers: snap.workers };
    }
    if (action === 'stop' && args.workerId) {
      const snap = workerSupervisor.stop(String(args.workerId));
      return { ok: true, action, workerId: args.workerId, workers: snap.workers };
    }
    const snap = workerSupervisor.snapshot();
    return { ok: true, action: 'list', workers: snap.workers };
  };

  const vkeyProxy = createVirtualKeyProxy({ dataDir: config.dataDir });
  const refinery = demoMode
    ? {
        tick: async () => {},
        stop: () => {},
        status: () => ({
          branch: config.project?.integrationBranch || 'wrkl/integration',
          head: 'a1b2c3d',
          running: false,
          activeJob: null,
          queue: [],
          pending: 0,
          merged: (mcpPlane.load().tasks || []).filter((t) => t.status === 'closed').length,
          conflicts: 0,
          lastMessage: 'Demo mode: 1 task merged green on wrkl/integration @ a1b2c3d.',
          history: [],
        }),
      }
    : createRefinery({
        mcpPlane,
        config,
        repoDir: config.repoDir,
        worktreeDir: join(config.worktreesDir, 'refinery'),
        dataDir: config.dataDir,
        branchName: config.project?.integrationBranch || 'wrkl/integration',
        verifyCommand: config.refinery?.verifyCommand ?? null,
        rootPackagePatterns: config.refinery?.rootPackagePatterns,
        roles: config.roles,
      });

  const deacon = demoMode
    ? {
        patrol: async () => {},
        hygiene: async () => {},
        stop: () => {},
        status: () => ({ ok: true, active: false, alerts: [], recentEvents: [], totalHeals: 0, lastCheckAt: new Date().toISOString() }),
      }
    : createDeacon({
        mcpPlane,
        workerSupervisor,
        config,
        dataDir: config.dataDir,
        worktreesDir: config.worktreesDir,
      });

  const commentary = createCommentaryEngine({
    mcpPlane,
    workerSupervisor,
    refinery,
    deacon,
    dataDir: config.dataDir,
  });

  // Hourly auto-prune of Before/After PoW screenshots 48h after task merge
  function pruneMergedPowMedia() {
    try {
      if (!existsSync(powMediaRoot)) return;
      const state = mcpPlane.load();
      const tasksById = new Map((state.tasks || []).map((t) => [t.id, t]));
      const now = Date.now();
      const PRUNE_AFTER_MS = 48 * 3600_000;
      for (const dirName of readdirSync(powMediaRoot)) {
        const t = tasksById.get(dirName);
        if (t?.mergedAt && (now - Date.parse(t.mergedAt)) > PRUNE_AFTER_MS) {
          rmSync(join(powMediaRoot, dirName), { recursive: true, force: true });
        }
      }
    } catch { /* ignore */ }
  }
  const pruneTimer = setInterval(pruneMergedPowMedia, 3600_000);
  pruneTimer.unref?.();

  const sseClients = new Set();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = url.pathname;

      if (pathname.startsWith('/v1/')) {
        const handled = await vkeyProxy.handleRequest(req, res, pathname, readRawBody);
        if (handled) return;
      }

      if (await deptRoutes.handle(req, res, pathname, url, readJsonBody)) return;

      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'wrkl', demoMode, mcp: '/mcp', port: config.port, pushNotifier: ctoNotifier.status() });
      }

      if (req.method === 'POST' && pathname === '/mcp') {
        const rpc = await readJsonBody(req, 262144);
        const reply = await handleJsonRpcAsync(mcpPlane, rpc);
        if (!reply) { res.writeHead(204); return res.end(); }
        return sendJson(res, 200, reply);
      }

      if (req.method === 'GET' && pathname === '/api/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify({ type: 'connected', demoMode })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      if (req.method === 'GET' && pathname === '/api/memory') {
        const dec = mcpPlane.callTool('wl_decisions_list', {});
        const base = mcpPlane.callTool('wl_baselines_get', {});
        return sendJson(res, 200, { ok: true, decisions: dec.decisions || [], baselines: base.baselines || {}, recurringPitfalls: base.recurringPitfalls || [] });
      }

      if (req.method === 'GET' && pathname === '/api/virtual-keys') {
        return sendJson(res, 200, { ok: true, keys: vkeyProxy.listSafe() });
      }

      if (req.method === 'GET' && pathname === '/api/workers') {
        return sendJson(res, 200, workerSupervisor.snapshot());
      }

      const workerLog = pathname.match(/^\/api\/workers\/([a-z0-9._-]+)\/log$/i);
      if (req.method === 'GET' && workerLog) {
        const lines = Number(url.searchParams.get('lines') || 220);
        const out = workerSupervisor.readLog(workerLog[1], lines);
        return sendJson(res, out.ok ? 200 : 404, out);
      }

      const workerAct = pathname.match(/^\/api\/workers\/([a-z0-9._-]+)\/(start|stop)$/i);
      if (req.method === 'POST' && workerAct) {
        const snap = workerAct[2] === 'start' ? workerSupervisor.start(workerAct[1]) : workerSupervisor.stop(workerAct[1]);
        return sendJson(res, 200, snap);
      }

      const taskDetailMatch = pathname.match(/^\/api\/mcp\/tasks\/([^/]+)\/detail$/);
      if (req.method === 'GET' && taskDetailMatch) {
        const tid = decodeURIComponent(taskDetailMatch[1]);
        const st = mcpPlane.load();
        const task = (st.tasks || []).find((t) => t.id === tid);
        if (!task) return sendJson(res, 404, { error: `Unknown task: ${tid}` });
        const story = (st.stories || []).find((s) => s.id === task.storyId) || null;
        const mail = (st.mail || []).filter((m) => m.taskId === tid).slice(-30);
        return sendJson(res, 200, {
          ok: true,
          task,
          story,
          reviews: task.reviews || [],
          mail,
          pow: task.pow || null,
          events: task.history || [],
        });
      }

      const taskActionMatch = pathname.match(/^\/api\/mcp\/tasks\/([^/]+)\/(coach|hand-cto)$/);
      if (req.method === 'POST' && taskActionMatch) {
        const tid = decodeURIComponent(taskActionMatch[1]);
        const action = taskActionMatch[2];
        const body = await readJsonBody(req, 32768);
        const notes = String(body?.notes || '').trim();
        const st = mcpPlane.load();
        const task = (st.tasks || []).find((t) => t.id === tid);
        if (!task) return sendJson(res, 404, { error: `Unknown task: ${tid}` });
        const to = action === 'hand-cto' ? (st.fleet?.roles?.ctoAgentId || 'cto') : (task.claimedBy || 'cto');
        mcpPlane.mutate((fresh) => {
          const ft = (fresh.tasks || []).find((x) => x.id === tid);
          if (ft && action === 'hand-cto') {
            ft.status = 'needs_lead';
            ft.needsLeadReason = notes || 'Escalated to Lead from Studio';
          }
          fresh.mail = fresh.mail || [];
          fresh.mail.push({
            id: 'msg-' + randomBytes(4).toString('hex'),
            projectId: task.projectId || config.project?.id || 'main',
            threadId: `task-${tid}`,
            subject: action === 'hand-cto' ? `Escalated ${tid} to Lead` : `Coaching note on ${tid}`,
            type: action === 'hand-cto' ? 'ESCALATION' : 'COACH_NOTE',
            from: 'owner',
            to,
            taskId: tid,
            body: notes || (action === 'hand-cto' ? 'Escalated from Studio Agents & Queue.' : 'Please review and continue.'),
            at: new Date().toISOString(),
            acked: false,
          });
        });
        return sendJson(res, 200, { ok: true, taskId: tid, action });
      }

      if (req.method === 'GET' && pathname === '/api/projects') {
        const st = mcpPlane.load();
        return sendJson(res, 200, { projects: st.projects || [] });
      }

      if (req.method === 'POST' && pathname === '/api/projects') {
        const body = await readJsonBody(req, 32768);
        const project = mcpPlane.createProject(body || {});
        return sendJson(res, 200, { ok: true, project });
      }

      if (req.method === 'GET' && pathname === '/api/fleet') {
        const pid = url.searchParams.get('projectId') || undefined;
        const data = mcpPlane.callTool('wl_fleet_mode', { action: 'get', ...(pid && pid !== 'all' ? { projectId: pid } : {}) });
        return sendJson(res, 200, data);
      }

      if (req.method === 'POST' && pathname === '/api/fleet') {
        const body = await readJsonBody(req, 16384);
        const result = mcpPlane.callTool('wl_fleet_mode', { action: 'set', ...(body || {}), updatedBy: 'owner' });
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (req.method === 'GET' && pathname === '/api/mail/threads') {
        const state = mcpPlane.load();
        const reqPid = url.searchParams.get('projectId');
        const pid = reqPid && reqPid !== 'all' ? reqPid : null;
        const tasksById = new Map((state.tasks || []).map((t) => [t.id, t]));
        const map = new Map();
        for (const m of state.mail || []) {
          if (pid) {
            const linked = m.taskId ? tasksById.get(m.taskId) : null;
            const inferredPid = m.projectId || linked?.projectId || config.project?.id || 'main';
            if (inferredPid !== pid) continue;
          }
          const tid = m.threadId || (m.taskId ? `task-${m.taskId}` : `solo-${m.id}`);
          if (!map.has(tid)) {
            const tObj = m.taskId ? tasksById.get(m.taskId) : null;
            map.set(tid, {
              threadId: tid,
              subject: m.subject || (tObj ? `${tObj.id} · ${tObj.title.slice(0, 64)}` : 'Direct Thread'),
              taskId: m.taskId || null,
              participants: new Set(),
              messages: [],
              updatedAt: m.at || '',
            });
          }
          const th = map.get(tid);
          if (m.from) th.participants.add(m.from);
          if (m.to) th.participants.add(m.to);
          th.messages.push(m);
          if ((m.at || '') > th.updatedAt) th.updatedAt = m.at || '';
        }
        const threads = [...map.values()]
          .map((th) => ({ ...th, participants: [...th.participants] }))
          .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
        return sendJson(res, 200, { threads, roles: state.fleet?.roles || {}, workers: workerSupervisor.snapshot().workers });
      }

      if (req.method === 'POST' && pathname === '/api/mail/send') {
        const body = await readJsonBody(req, 65536);
        const state = mcpPlane.load();
        const activeCtoId = state.fleet?.roles?.ctoAgentId || 'cto';
        const rawTo = String(body?.to || activeCtoId).trim().slice(0, 60);
        const canonicalTo = /^cto-/i.test(rawTo) ? activeCtoId : rawTo;
        const rawText = String(body?.body || '').trim();
        if (!rawText) return sendJson(res, 400, { error: 'Message body is required' });
        const MAX_CHARS = 10000;
        const msg = {
          id: 'msg-' + randomBytes(4).toString('hex'),
          projectId: (body?.projectId && body.projectId !== 'all') ? String(body.projectId).trim() : (config.project?.id || 'main'),
          threadId: body?.threadId ? String(body.threadId).trim() : `thr-${randomBytes(4).toString('hex')}`,
          subject: String(body?.subject || 'Direct Message from Owner').slice(0, 140),
          replyTo: body?.replyTo || null,
          type: 'OWNER_NOTE',
          from: 'owner', // Strictly enforced: Studio UI always sends as owner
          to: canonicalTo,
          taskId: body?.taskId || null,
          body: rawText.slice(0, MAX_CHARS),
          at: new Date().toISOString(),
          acked: false,
        };
        mcpPlane.mutate((fresh) => {
          fresh.mail = fresh.mail || [];
          fresh.mail.push(msg);
        });
        return sendJson(res, 200, { ok: true, message: msg, ...(rawText.length > MAX_CHARS ? { truncated: true, maxChars: MAX_CHARS } : {}) });
      }

      if (req.method === 'GET' && pathname === '/api/overview') {
        const state = mcpPlane.load();
        const reqPid = url.searchParams.get('projectId');
        const pid = reqPid && reqPid !== 'all' ? reqPid : null;
        const tasks = (state.tasks || []).filter((t) => !pid || (t.projectId || 'default') === pid);
        const stories = (state.stories || []).filter((s) => !pid || (s.projectId || 'default') === pid);
        const mail = (state.mail || []).filter((m) => !pid || (m.projectId || 'default') === pid);
        return sendJson(res, 200, {
          ok: true,
          demoMode,
          projects: state.projects || [],
          stories: [],
          mcp: { stories, tasks, mail },
          fleet: state.fleet || { mode: 'focus', maxConcurrentWorkers: 6, roles: config.roles || {} },
          workers: workerSupervisor.snapshot().workers,
          refinery: refinery.status(),
          deacon: deacon.status(),
          quotas: [],
          backup: { ok: true, mode: demoMode ? 'demo' : 'local', lastSyncAt: new Date().toISOString() },
        });
      }

      if (req.method === 'GET' && pathname === '/api/threads') {
        return sendJson(res, 200, { threads: [] });
      }

      if (req.method === 'POST' && pathname === '/api/mail/ack') {
        const body = await readJsonBody(req, 32768);
        const ids = new Set(Array.isArray(body?.ids) ? body.ids : (body?.id ? [body.id] : []));
        const threadId = body?.threadId ? String(body.threadId) : null;
        let ackedCount = 0;
        mcpPlane.mutate((fresh) => {
          for (const m of fresh.mail || []) {
            if (m.acked) continue;
            if ((ids.size && ids.has(m.id)) || (threadId && m.threadId === threadId)) {
              m.acked = true;
              ackedCount++;
            }
          }
        });
        return sendJson(res, 200, { ok: true, ackedCount });
      }

      if (req.method === 'POST' && pathname === '/api/refinery/tick') {
        const body = await readJsonBody(req, 8192).catch(() => ({}));
        await refinery.tick({ forceVerify: Boolean(body?.forceVerify) });
        return sendJson(res, 200, { ok: true, refinery: refinery.status() });
      }

      if (req.method === 'GET' && pathname === '/api/brief') {
        const reqPid = url.searchParams.get('projectId');
        const pid = reqPid && reqPid !== 'all' ? reqPid : undefined;
        const brief = commentary.buildBrief(pid);
        return sendJson(res, 200, { ok: true, demoMode, ...brief });
      }

      if (req.method === 'POST' && pathname === '/api/brief/digest') {
        const digest = commentary.captureDigest();
        return sendJson(res, 200, { ok: true, digest });
      }

      const powMediaMatch = pathname.match(/^\/api\/pow-media\/([A-Za-z0-9._-]+)\/(before|after)\.(png|webp|jpg|jpeg)$/);
      if (req.method === 'GET' && powMediaMatch) {
        const filePath = join(powMediaRoot, powMediaMatch[1], `${powMediaMatch[2]}.${powMediaMatch[3]}`);
        if (!existsSync(filePath)) return sendJson(res, 404, { error: 'Screenshot not found (may have been auto-pruned 48h after merge).' });
        const ext = `.${powMediaMatch[3].toLowerCase()}`;
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'image/png', 'Cache-Control': 'private, max-age=300' });
        res.end(readFileSync(filePath));
        return;
      }

      // Static Studio UI files
      const relPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = resolve(PUBLIC_DIR, `.${relPath}`);
      if (safePath.startsWith(PUBLIC_DIR) && existsSync(safePath)) {
        const ext = extname(safePath).toLowerCase();
        const lkOrigin = (() => { try { return process.env.LIVEKIT_URL ? new URL(process.env.LIVEKIT_URL).origin : ''; } catch { return ''; } })();
        const lkHttps = lkOrigin.startsWith('wss://') ? lkOrigin.replace('wss://', 'https://') : '';
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Content-Security-Policy': `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self'; connect-src 'self' ws: wss: https://api.openai.com https://generativelanguage.googleapis.com ${lkOrigin} ${lkHttps}`.trim(),
        });
        res.end(readFileSync(safePath));
        return;
      }

      return sendJson(res, 404, { error: `Not found: ${pathname}` });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  });

  attachTerminalWebSocket(server, { defaultCwd: config.repoDir || process.cwd() });

  return new Promise((resolveStart) => {
    server.listen(config.port, config.host, () => {
      resolveStart({
        server,
        mcpPlane,
        workerSupervisor,
        refinery,
        deacon,
        url: `http://${config.host}:${server.address()?.port || config.port}`,
        close: () => {
          clearInterval(pruneTimer);
          refinery.stop?.();
          deacon.stop?.();
          ctoNotifier.stop();
          workerSupervisor.stopAll();
          for (const c of sseClients) try { c.end(); } catch {}
          server.closeAllConnections?.();
          return new Promise((r) => server.close(() => r()));
        },
      });
    });
  });
}
