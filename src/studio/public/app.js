/* global document, window, FileReader, navigator */
const state = { overview: null, threads: [], activeThreadId: null };

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else n.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return n;
}

function setView(view) {
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === `view-${view}`));
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
}

function currentThread() {
  return state.threads.find((t) => t.id === state.activeThreadId) || state.threads[0];
}

function renderLeadRoom() {
  const t = currentThread();
  if (!t) return;
  document.getElementById('thread-title').textContent = t.story.title || 'Lead Room';
  const box = document.getElementById('messages');
  box.innerHTML = '';
  for (const m of t.messages) {
    const div = el('div', { class: `msg ${m.role}` }, m.text);
    const meta = el('div', { class: 'msg-meta' }, m.role === 'founder' ? 'You' : (m.adapter || 'Lead'));
    div.appendChild(meta);
    box.appendChild(div);
  }
  box.scrollTop = box.scrollHeight;

  document.getElementById('sb-title').textContent = t.story.title;
  document.getElementById('sb-why').textContent = t.story.why;
  const stPill = document.getElementById('story-status');
  stPill.textContent = t.status === 'in_progress' ? 'Crew Building' : 'Discussing';
  stPill.className = `pill ${t.status === 'in_progress' ? 'ok' : ''}`;

  const decs = document.getElementById('sb-decisions');
  decs.innerHTML = '';
  if (!t.story.decisions.length) {
    decs.appendChild(el('li', {}, 'No decisions locked yet — share your goal in the Lead Room.'));
  } else {
    for (const d of t.story.decisions) decs.appendChild(el('li', {}, d));
  }

  const tasks = document.getElementById('sb-tasks');
  tasks.innerHTML = '';
  if (!t.story.plannedTasks.length) {
    tasks.appendChild(el('li', {}, 'Lead will draft Beads sub-tasks as you discuss the feature.'));
  } else {
    for (const tk of t.story.plannedTasks) {
      const li = el('li');
      li.appendChild(el('span', {}, tk.title));
      li.appendChild(el('span', { class: `pill ${tk.status === 'in_progress' ? 'ok' : ''}` }, `${tk.owner} · ${tk.status}`));
      tasks.appendChild(li);
    }
  }

  const btn = document.getElementById('approve-btn');
  btn.disabled = !t.story.plannedTasks.length || Boolean(t.story.approvedAt);
  btn.textContent = t.story.approvedAt ? 'Approved · Crew Active' : 'Approve Story & Start Crew';
}

function renderStories() {
  const ov = state.overview;
  if (!ov) return;
  const attn = document.getElementById('needs-you');
  attn.innerHTML = '';
  if (!ov.needsYou.length) {
    attn.appendChild(el('div', { class: 'attn-clear' }, 'All clear — no decisions waiting on you right now.'));
  } else {
    const filteredNeeds = (ov.needsYou || []).filter((item) => !/^F\d{2}[:\s]/.test(String(item.title || '')));
    if (filteredNeeds.length === 0) {
      attn.appendChild(el('div', { class: 'muted' }, 'Nothing waiting on you for this project right now.'));
    }
    for (const item of filteredNeeds) {
      const row = el('div', { class: 'attn-item' });
      const left = el('div');
      left.appendChild(el('strong', {}, item.title));
      left.appendChild(el('div', { class: 'muted' }, item.detail));
      row.appendChild(left);
      const right = el('div', { style: 'display:flex;align-items:center;gap:8px' });
      right.appendChild(el('span', { class: 'pill warn' }, 'Needs You'));
      if (item.kind === 'rework_cap') {
        const rb = el('button', { class: 'btn-secondary', type: 'button' }, 'Return to Queue');
        rb.addEventListener('click', async () => {
          rb.disabled = true;
          rb.textContent = 'Returning…';
          try {
            await api(`/api/mcp/tasks/${encodeURIComponent(item.id)}/reopen`, { method: 'POST' });
            await refresh();
          } finally {
            rb.disabled = false;
          }
        });
        right.appendChild(rb);
      }
      row.appendChild(right);
      attn.appendChild(row);
    }
  }

  const mcpStories = (state.workers?.mcp?.stories || []);
  const mcpTasks = (state.workers?.mcp?.tasks || []);
  const activePid2 = window.__activeProjectId || 'default';
  const showStories = mcpStories.length ? mcpStories.map((s) => {
    const sTasks = mcpTasks.filter((t) => t.storyId === s.id);
    const done = sTasks.filter((t) => t.status === 'closed').length;
    return { title: s.title, why: s.why, status: `${done}/${sTasks.length} closed`, ok: done === sTasks.length && sTasks.length > 0 };
  }) : (activePid2 === 'default' ? ov.stories.map((s) => ({ title: s.story.title, why: s.story.why, status: s.status, ok: s.status === 'in_progress' })) : []);

  document.getElementById('stories-meta').textContent = `${showStories.length} active stories`;
  const sl = document.getElementById('stories-list');
  sl.innerHTML = '';
  for (const s of showStories) {
    const card = el('div', { class: 'mini-card' });
    const top = el('div', { class: 'mini-card-top' });
    top.appendChild(el('strong', {}, s.title));
    top.appendChild(el('span', { class: `pill ${s.ok ? 'ok' : ''}` }, s.status));
    card.appendChild(top);
    card.appendChild(el('p', { class: 'muted' }, s.why || ''));
    sl.appendChild(card);
  }

  // Legacy F01-F25 Beads board removed.
}

function renderHealth() {
  const ov = state.overview;
  if (!ov) return;
  const bk = ov.backup || {};
  const bEl = document.getElementById('backup-card');
  if (bEl) {
    bEl.innerHTML = '';
    const syncText = bk.lastSyncAt
      ? new Date(bk.lastSyncAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
      : 'Waiting for first sync';
    bEl.appendChild(el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px' },
      el('span', { class: `pill ${bk.ok ? 'ok' : 'warn'}` }, bk.ok ? 'Encrypted Backup Active' : 'Backup Not Armed Yet'),
      el('span', { class: 'pill ok' }, 'Zero Vendor Lock-In'),
    ));
    bEl.appendChild(el('p', { style: 'margin:0 0 10px;font-size:14px;line-height:1.5' },
      bk.ok
        ? 'Your code, task board, agent mail, and 15-minute factory history are continuously encrypted with AES-256 and synced off-VM every 15 minutes. If this VM ever goes down, the entire studio can be restored on a fresh server in minutes.'
        : (bk.message || 'Encrypted off-VM backup is not yet armed.'),
    ));
    const grid = el('div', { class: 'health-kv-grid' });
    const items = [
      ['Destination', bk.target || 'Private GitHub Backup Repo (AES-256)'],
      ['Last Verified Sync', syncText],
      ['What Is Protected', 'Git repo, wl-mcp board, Agent Mail threads, 15-min digests, worker states'],
      ['Spend Circuit Breaker', 'Configurable daily soft/hard USD budget cap enforced across cloud API backends'],
    ];
    for (const [k, v] of items) {
      grid.appendChild(el('div', { class: 'health-kv' },
        el('div', { class: 'muted', style: 'font-size:11px;text-transform:uppercase;letter-spacing:.05em;font-weight:600' }, k),
        el('div', { style: 'font-size:13px;font-weight:500;margin-top:2px' }, v),
      ));
    }
    bEl.appendChild(grid);
  }

  const ul = document.getElementById('usage-list');
  if (!ul) return;
  ul.innerHTML = '';

  // 1. Antigravity (CTO + VP Lead) Quota & Telemetry Card
  const agy = ov.antigravityQuota || {
    authenticated: true,
    ctoModel: 'Gemini 4 Neon · Medium (CTO)',
    vpModel: 'Gemini 4 Neon · High (VP Lead)',
    telemetry: {},
    note: 'Google Antigravity OAuth active.',
  };
  const tel = agy.telemetry || {};
  const aq = tel.agyQuota || {};
  const fmtReset = (iso) => {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return iso; }
  };
  const WEEKLY_LOW_PCT = 10;
  const H5_LOW_PCT = 20;
  const renderQuotaBar = (parent, label, pct, resetIso) => {
    if (pct == null) return;
    const isWeekly = /week/i.test(String(label || ''));
    const row = el('div', { class: 'usage-row', style: 'margin-top:8px' });
    const top = el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12.5px;flex-wrap:wrap' });
    top.appendChild(el('strong', {}, `${label} window: ${pct}% left`));
    if (resetIso) top.appendChild(el('span', { class: 'muted', style: 'font-size:11px' }, `Resets ${fmtReset(resetIso)}`));
    row.appendChild(top);
    const bar = el('div', { class: 'bar' });
    const fill = el('span');
    fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (isWeekly ? pct <= WEEKLY_LOW_PCT : pct < H5_LOW_PCT) fill.style.background = 'var(--warn)';
    bar.appendChild(fill);
    row.appendChild(bar);
    parent.appendChild(row);
  };

  // 1a. Antigravity Ultra — Gemini Bucket (CTO + VP-1 + VP-2)
  const gq = aq.gemini || {};
  const gLow = (gq.h5 != null && gq.h5 < H5_LOW_PCT) || (gq.weekly != null && gq.weekly <= WEEKLY_LOW_PCT);
  const agyCard = el('div', { class: 'quota-card is-agy' });
  agyCard.appendChild(el('div', { class: 'quota-head' },
    el('strong', {}, `Antigravity Ultra · Gemini (Lead + ${tel.activeVps || 2} Runners)`),
    el('span', { class: `pill ${gLow ? 'warn' : 'ok'}` }, gLow ? 'Running Low' : 'Healthy'),
  ));
  agyCard.appendChild(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, `${agy.ctoModel} · ${agy.vpModel} · 5h runs: ${tel.runs5h ?? 0} · 7d runs: ${tel.runs7d ?? 0}`));
  renderQuotaBar(agyCard, '5h', gq.h5, gq.h5Reset);
  renderQuotaBar(agyCard, 'Weekly', gq.weekly, gq.weeklyReset);
  if (gq.h5 == null && gq.weekly == null) {
    agyCard.appendChild(el('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, 'Fetching live Antigravity Gemini quota…'));
  }
  ul.appendChild(agyCard);

  // 1b. Antigravity Ultra — Claude / GPT Bucket (Sonnet-1 + Sonnet-2)
  const cq = aq.claude || {};
  const cLow = (cq.h5 != null && cq.h5 < H5_LOW_PCT) || (cq.weekly != null && cq.weekly <= WEEKLY_LOW_PCT);
  const claudeCard = el('div', { class: 'quota-card is-agy' });
  claudeCard.appendChild(el('div', { class: 'quota-head' },
    el('strong', {}, `Antigravity Ultra · Claude Sonnet 5.5 (${tel.activeSonnet ?? 1} active)`),
    el('span', { class: `pill ${cLow ? 'warn' : 'ok'}` }, cLow ? 'Running Low' : 'Healthy'),
  ));
  claudeCard.appendChild(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, 'Separate Claude quota bucket (claude-sonnet-5-5-high)'));
  renderQuotaBar(claudeCard, '5h', cq.h5, cq.h5Reset);
  renderQuotaBar(claudeCard, 'Weekly', cq.weekly, cq.weeklyReset);
  if (cq.h5 == null && cq.weekly == null) {
    claudeCard.appendChild(el('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, 'Fetching live Antigravity Claude quota…'));
  }
  ul.appendChild(claudeCard);

  // 2. Cloud API & Local Provider Capacity
  const entries = Object.entries(ov.usage || {});
  if (!entries.length) {
    ul.appendChild(el('p', { class: 'muted', style: 'font-size:13px' }, 'Loading live 5-hour & weekly Cloud API workers quotas…'));
  } else {
    for (const [name, windows] of entries) {
      const card = el('div', { class: 'quota-card' });
      const isLow = windows.some((w) => (/week/i.test(String(w.label || '')) ? w.left <= WEEKLY_LOW_PCT : w.left < H5_LOW_PCT));
      card.appendChild(el('div', { class: 'quota-head' },
        el('strong', {}, `Cloud API workers · ${name}`),
        el('span', { class: `pill ${isLow ? 'warn' : 'ok'}` }, isLow ? 'Running Low' : 'Healthy'),
      ));
      for (const w of windows) {
        const isWeekly = /week/i.test(String(w.label || ''));
        const row = el('div', { class: 'usage-row', style: 'margin-top:8px' });
        const top = el('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12.5px;flex-wrap:wrap' });
        top.appendChild(el('strong', {}, `${w.label} window: ${w.left}% left`));
        if (w.reset) top.appendChild(el('span', { class: 'muted', style: 'font-size:11px' }, `Resets ${w.reset}`));
        row.appendChild(top);
        const bar = el('div', { class: 'bar' });
        const fill = el('span');
        fill.style.width = `${Math.max(0, Math.min(100, w.left))}%`;
        if (isWeekly ? w.left <= WEEKLY_LOW_PCT : w.left < H5_LOW_PCT) fill.style.background = 'var(--warn)';
        bar.appendChild(fill);
        row.appendChild(bar);
        card.appendChild(row);
      }
      ul.appendChild(card);
    }
  }
}

async function refresh() {
  const _saved = typeof localStorage !== 'undefined' ? localStorage.getItem('wl-user-project-filter') : null;
  const _pid = window.__activeProjectId || (_saved && _saved !== 'default' ? _saved : 'all');
  const wl = document.getElementById('workers-list');
  if (wl && !state.workers && !wl.children.length) {
    wl.innerHTML = '<div class="muted" style="padding:12px;font-size:13px">Loading runners and task queue…</div>';
  }
  const wkPromise = api(`/api/workers?projectId=${encodeURIComponent(_pid)}`).then((wk) => {
    state.workers = wk;
    renderWorkers();
    renderHealth();
    return wk;
  }).catch((err) => {
    if (wl && !state.workers) wl.innerHTML = `<div style="padding:12px;color:var(--v2-bad);font-size:13px">Could not load runners: ${err.message}</div>`;
    return null;
  });
  const ovPromise = Promise.all([
    api(`/api/overview?projectId=${encodeURIComponent(_pid)}`),
    api('/api/threads').catch(() => ({ threads: [], activeThreadId: null })),
  ]).then(([ov, th]) => {
    state.overview = ov;
    state.threads = th.threads || [];
    if (!state.activeThreadId) state.activeThreadId = th.activeThreadId;
    const sel = document.getElementById('lead-select');
    if (sel) {
      sel.innerHTML = '';
      for (const a of ov.adapters || []) {
        const opt = el('option', { value: a.id }, a.label);
        if (a.id === ov.activeLead) opt.selected = true;
        sel.appendChild(opt);
      }
    }
    if (document.getElementById('thread-title')) renderLeadRoom();
    renderStories();
    renderHealth();
    return ov;
  }).catch(() => null);

  const [wk, ov] = await Promise.all([wkPromise, ovPromise]);
  const pTasks = (wk || state.workers)?.mcp?.tasks || [];
  const pClosed = pTasks.filter((t) => t.status === 'closed').length;
  const pNeeds = ((ov || state.overview)?.needsYou || []).filter((i) => !/^F\d{2}[:\s]/.test(String(i.title || ''))).length;
  const pulseEl = document.getElementById('pulse-sub');
  if (pulseEl) pulseEl.textContent = `${pClosed}/${pTasks.length} project tasks closed · ${pNeeds} waiting`;
}

document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
document.getElementById('theme-btn').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', cur === 'dark' ? 'light' : 'dark');
});
document.getElementById('lead-select')?.addEventListener('change', async (e) => {
  await api('/api/lead', { method: 'POST', body: JSON.stringify({ leadId: e.target.value }) });
  await refresh();
});
document.getElementById('new-story-btn')?.addEventListener('click', async () => {
  const created = await api('/api/threads', { method: 'POST', body: JSON.stringify({ title: 'New Feature Story' }) });
  state.activeThreadId = created.id;
  await refresh();
});
document.getElementById('composer')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('prompt');
  const text = input.value.trim();
  if (!text) return;
  const btn = document.getElementById('send-btn');
  btn.disabled = true;
  input.value = '';
  try {
    await api(`/api/threads/${currentThread().id}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
    await refresh();
  } finally {
    btn.disabled = false;
    input.focus();
  }
});
document.getElementById('approve-btn')?.addEventListener('click', async () => {
  const t = currentThread();
  if (!t) return;
  await api(`/api/stories/${t.id}/approve`, { method: 'POST' });
  await refresh();
});

async function uploadShot(file) {
  const sub = document.getElementById('pulse-sub');
  const btn = document.getElementById('shot-btn');
  btn.disabled = true;
  sub.textContent = 'Uploading screenshot…';
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('Failed to read image'));
      r.readAsDataURL(file);
    });
    const res = await api('/api/upload', { method: 'POST', body: JSON.stringify({ filename: file.name || 'shot.png', dataUrl }) });
    try { await navigator.clipboard.writeText(res.path); } catch { /* ignore */ }
    sub.textContent = `Saved & copied: ${res.path}`;
  } catch (err) {
    sub.textContent = `Upload failed: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('shot-btn')?.addEventListener('click', () => document.getElementById('shot-input').click());
document.getElementById('shot-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) uploadShot(file);
  e.target.value = '';
});
window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type?.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) { e.preventDefault(); uploadShot(file); break; }
    }
  }
});

window.__refreshStudioWorkers = () => refresh().catch(() => {});
const _isStudioAppViewActive = () => {
  const s = document.getElementById('view-stories');
  const h = document.getElementById('view-health');
  return Boolean(s?.classList.contains('active') || h?.classList.contains('active'));
};
if (_isStudioAppViewActive()) {
  refresh().catch((err) => {
    const sub = document.getElementById('pulse-sub');
    if (sub) sub.textContent = `Offline: ${err.message}`;
  });
}
setInterval(() => { if (_isStudioAppViewActive()) refresh().catch(() => {}); }, 30000);


const workerBusy = new Set();

async function toggleWorker(id, action, btn) {
  const _actLabel = action === 'start' ? 'ON' : 'OFF';
  if (!window.confirm(`Do you really want to turn ${id} ${_actLabel}?`)) return;
  if (workerBusy.has(id)) return;
  workerBusy.add(id);
  if (btn) {
    btn.disabled = true;
    btn.textContent = action === 'start' ? 'Starting…' : 'Stopping…';
  }
  try {
    state.workers = await api(`/api/workers/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
    renderWorkers();
  } catch (err) {
    const meta = document.getElementById('workers-meta');
    if (meta) meta.textContent = `Could not ${action} ${id}: ${err.message}`;
  } finally {
    workerBusy.delete(id);
    if (btn) btn.disabled = false;
  }
}

let activeTaskFilter = 'all';
window.__setStudioTaskFilter = (k) => { activeTaskFilter = k; renderWorkers(); };
const expandedTaskIds = new Set();
const taskDetailCache = new Map();
let activeLogWorkerId = null;

async function openWorkerLog(id) {
  activeLogWorkerId = id;
  const drawer = document.getElementById('worker-log-drawer');
  const title = document.getElementById('worker-log-title');
  const body = document.getElementById('worker-log-body');
  if (!drawer || !body) return;
  drawer.style.display = 'block';
  if (title) title.textContent = `Live Log · ${id}`;
  body.textContent = 'Loading log…';
  try {
    const res = await api(`/api/workers/${encodeURIComponent(id)}/log?lines=120`);
    if (title) title.textContent = `Live Log · ${res.label || id} (${res.state}${res.pid ? ` · PID ${res.pid}` : ''})`;
    body.textContent = (res.lines || []).join('\n') || '(No log lines yet)';
    body.scrollTop = body.scrollHeight;
  } catch (err) {
    body.textContent = `Could not load log: ${err.message}`;
  }
}

async function loadTaskDetail(taskId, container) {
  container.innerHTML = '<div class="muted" style="font-size:12px">Loading code diff &amp; history…</div>';
  try {
    const d = await api(`/api/mcp/tasks/${encodeURIComponent(taskId)}/detail`);
    taskDetailCache.set(taskId, d);
    renderTaskDetail(d, container);
  } catch (err) {
    container.innerHTML = `<div class="muted" style="font-size:12px">Failed to load detail: ${err.message}</div>`;
  }
}


function openPowLightbox(task, ba) {
  const existing = document.getElementById('pow-lightbox-backdrop');
  if (existing) existing.remove();
  let mode = (ba.beforeUrl && ba.afterUrl) ? 'split' : (ba.afterUrl ? 'after' : 'before');
  const backdrop = el('div', { id: 'pow-lightbox-backdrop', class: 'pow-lightbox-backdrop' });
  const modal = el('div', { class: 'pow-lightbox-modal' });
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (ev) => { if (ev.target === backdrop) close(); });

  const hdr = el('div', { class: 'pow-lightbox-header' });
  const titleWrap = el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' });
  titleWrap.appendChild(el('strong', {}, task.id + ' · ' + (task.title || 'Visual Proof-of-Work')));
  if (ba.route) titleWrap.appendChild(el('span', { class: 'pill' }, ba.route));
  hdr.appendChild(titleWrap);

  const controls = el('div', { style: 'display:flex;align-items:center;gap:6px' });
  const body = el('div', { class: 'pow-lightbox-body' });

  const renderPane = (slot, url, note) => {
    const pane = el('div', { class: 'pow-lightbox-pane' });
    const tag = el('div', { class: 'pow-slot-label ' + (slot === 'before' ? 'is-before' : 'is-after') }, slot === 'before' ? 'BEFORE' : 'AFTER');
    pane.appendChild(tag);
    if (url) {
      const img = el('img', { src: url, alt: slot + ' screenshot', class: 'pow-lightbox-img' });
      img.addEventListener('error', () => {
        img.replaceWith(el('div', { class: 'pow-pruned-box' }, 'Screenshot expired (auto-pruned 48h after merge).'));
      });
      pane.appendChild(img);
    } else {
      pane.appendChild(el('div', { class: 'pow-pruned-box' }, 'No ' + slot + ' screenshot attached.'));
    }
    if (note) pane.appendChild(el('div', { class: 'pow-note' }, note));
    return pane;
  };

  const renderBody = () => {
    body.innerHTML = '';
    body.className = 'pow-lightbox-body ' + (mode === 'split' ? 'is-split' : 'is-single');
    if (mode === 'split' || mode === 'before') body.appendChild(renderPane('before', ba.beforeUrl, ba.beforeNote));
    if (mode === 'split' || mode === 'after') body.appendChild(renderPane('after', ba.afterUrl, ba.afterNote));
  };

  const modeBtns = [
    ['split', 'Side-by-Side'],
    ['before', 'Before'],
    ['after', 'After'],
  ];
  const btnRefs = [];
  for (const [m, label] of modeBtns) {
    const b = el('button', { type: 'button', class: mode === m ? 'btn-primary' : 'btn-secondary', style: 'padding:4px 10px;font-size:12px' }, label);
    b.addEventListener('click', () => {
      mode = m;
      for (const [bm, ref] of btnRefs) ref.className = bm === mode ? 'btn-primary' : 'btn-secondary';
      renderBody();
    });
    btnRefs.push([m, b]);
    controls.appendChild(b);
  }
  const closeBtn = el('button', { type: 'button', class: 'btn-secondary', style: 'padding:4px 10px;font-size:12px' }, 'Close (Esc)');
  closeBtn.addEventListener('click', close);
  controls.appendChild(closeBtn);
  hdr.appendChild(controls);

  modal.appendChild(hdr);
  modal.appendChild(body);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  renderBody();
}

function buildBeforeAfterBlock(task, ba, { compact = false } = {}) {
  if (!ba) return null;
  const wrap = el('div', { class: compact ? 'pow-ba-card is-compact' : 'pow-ba-card' });
  const top = el('div', { class: 'pow-ba-header' });
  const left = el('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap' });
  left.appendChild(el('strong', { style: 'font-size:12px' }, 'Visual PoW (Before → After)'));
  if (ba.route) left.appendChild(el('span', { class: 'pill', style: 'font-size:10px;padding:1px 6px' }, ba.route));
  top.appendChild(left);
  if (ba.beforeUrl || ba.afterUrl) {
    const cmpBtn = el('button', { type: 'button', class: 'btn-secondary', style: 'padding:2px 8px;font-size:11px' }, 'Expand Compare');
    cmpBtn.addEventListener('click', () => openPowLightbox(task, ba));
    top.appendChild(cmpBtn);
  }
  wrap.appendChild(top);

  const grid = el('div', { class: 'pow-ba-grid' });
  const makeSlot = (slot, url, note) => {
    const cell = el('div', { class: 'pow-ba-cell' });
    cell.appendChild(el('div', { class: 'pow-slot-label ' + (slot === 'before' ? 'is-before' : 'is-after') }, slot === 'before' ? 'BEFORE' : 'AFTER'));
    if (url) {
      const img = el('img', { src: url, alt: slot + ' PoW', class: 'pow-ba-thumb', loading: 'lazy' });
      img.addEventListener('click', () => openPowLightbox(task, ba));
      img.addEventListener('error', () => {
        img.replaceWith(el('div', { class: 'pow-pruned-box is-mini' }, 'Auto-pruned 48h after merge'));
      });
      cell.appendChild(img);
    } else if (!note) {
      cell.appendChild(el('div', { class: 'pow-pruned-box is-mini' }, 'No ' + slot + ' image'));
    }
    if (note) cell.appendChild(el('div', { class: 'pow-note' }, note));
    return cell;
  };
  grid.appendChild(makeSlot('before', ba.beforeUrl, ba.beforeNote));
  grid.appendChild(makeSlot('after', ba.afterUrl, ba.afterNote));
  wrap.appendChild(grid);
  return wrap;
}

function renderTaskDetail(d, container) {
  const t = d.task;
  container.innerHTML = '';
  const box = el('div', { style: 'margin-top:10px;padding-top:10px;border-top:1px solid #e4e4e7;display:flex;flex-direction:column;gap:8px;font-size:12px' });

  // Branch + Commit + Paths
  const metaParts = [];
  if (t.branch) metaParts.push(`Branch: ${t.branch}`);
  if (t.pow?.commitSha) metaParts.push(`Commit: ${t.pow.commitSha.slice(0, 10)}`);
  if (t.mergedSha) metaParts.push(`Integrated: ${t.mergedSha}`);
  if (t.paths?.length) metaParts.push(`Paths: ${t.paths.join(', ')}`);
  if (metaParts.length) {
    box.appendChild(el('div', { style: 'font-family:monospace;font-size:11px;color:#3f3f46;word-break:break-all' }, metaParts.join(' · ')));
  }

  // Git diff stat
  if (d.diffStat) {
    const pre = el('pre', { style: 'margin:0;padding:8px;background:#f4f4f5;border-radius:6px;font-size:11px;overflow:auto;max-height:150px;white-space:pre-wrap' }, d.diffStat);
    box.appendChild(pre);
  }

  // PoW summary & checks
  if (t.pow) {
    const powDiv = el('div', {});
    powDiv.appendChild(el('strong', {}, 'Latest PoW: '));
    powDiv.appendChild(el('span', {}, `${t.pow.summary || '(no summary)'} (by ${t.pow.author || '?'})`));
    if (Array.isArray(t.pow.checks) && t.pow.checks.length) {
      powDiv.appendChild(el('div', { class: 'muted', style: 'font-size:11px;margin-top:2px' }, `Checks: ${t.pow.checks.join(' | ')}`));
    }
    if (t.pow.beforeAfter) {
      const baEl = buildBeforeAfterBlock(t, t.pow.beforeAfter, { compact: false });
      if (baEl) powDiv.appendChild(baEl);
    }
    box.appendChild(powDiv);
  }

  // Review history
  const hist = Array.isArray(t.reviewHistory) && t.reviewHistory.length ? t.reviewHistory : (t.review ? [t.review] : []);
  if (hist.length) {
    const revWrap = el('div', {});
    revWrap.appendChild(el('strong', {}, `Review History (${hist.length}):`));
    for (const r of hist) {
      revWrap.appendChild(el('div', { style: 'margin-top:4px;padding:6px 8px;background:#fafafa;border-left:3px solid ' + (r.verdict === 'ACCEPT' ? '#16a34a' : '#d97706') },
        `R${r.round || '?'} · ${r.verdict} by ${r.reviewer}: ${r.notes || '(no notes)'}`
      ));
    }
    box.appendChild(revWrap);
  }

  // Lead interventions
  if (Array.isArray(t.leadHistory) && t.leadHistory.length) {
    const lh = el('div', {});
    lh.appendChild(el('strong', {}, `VP/Lead Actions (${t.leadHistory.length}):`));
    for (const l of t.leadHistory) {
      lh.appendChild(el('div', { style: 'margin-top:4px;padding:6px 8px;background:#eff6ff;border-left:3px solid #2563eb' },
        `${l.lead} → ${l.action}: ${l.notes || ''}`
      ));
    }
    box.appendChild(lh);
  }

  // Task mail thread
  if (Array.isArray(d.mail) && d.mail.length) {
    const mw = el('div', {});
    mw.appendChild(el('strong', {}, `Task Mail (${d.mail.length}):`));
    for (const m of d.mail) {
      mw.appendChild(el('div', { style: 'margin-top:4px;padding:5px 8px;background:#f8fafc;border-radius:6px;font-size:11px' },
        `[${m.type || 'MAIL'}] ${m.from} → ${m.to}: ${m.body}`
      ));
    }
    box.appendChild(mw);
  }

  // Quick owner actions (Coach & +2 Retries)
  if (['needs_human', 'needs_lead', 'handed_off'].includes(t.status)) {
    const formRow = el('div', { style: 'display:flex;gap:6px;margin-top:4px;flex-wrap:wrap' });
    const inp = el('input', { type: 'text', placeholder: 'Optional coaching hint for worker…', style: 'flex:1;min-width:180px;padding:5px 8px;border:1px solid #d4d4d8;border-radius:6px;font-size:12px' });
    const coachBtn = el('button', { class: 'btn-primary', type: 'button', style: 'padding:5px 10px;font-size:12px' }, 'Coach & +2 Retries');
    coachBtn.addEventListener('click', async () => {
      coachBtn.disabled = true;
      coachBtn.textContent = 'Sending…';
      try {
        await api(`/api/mcp/tasks/${encodeURIComponent(t.id)}/coach`, {
          method: 'POST',
          body: JSON.stringify({ notes: inp.value.trim() || 'Address the latest review feedback carefully and re-verify.', extraRetries: 2 }),
        });
        await refreshWorkers();
      } finally {
        coachBtn.disabled = false;
      }
    });
    formRow.appendChild(inp);
    formRow.appendChild(coachBtn);
    box.appendChild(formRow);
  }

  container.appendChild(box);
}

function renderWorkers() {
  const _ml = document.getElementById('mcp-tasks-list');
  const _ae = document.activeElement;
  const storiesTypingGuard = _ml && _ae && _ml.contains(_ae) && ["INPUT", "TEXTAREA", "SELECT"].includes(_ae.tagName);
  if (storiesTypingGuard) return;
  const data = state.workers;
  const wl = document.getElementById('workers-list');
  const meta = document.getElementById('workers-meta');
  if (!data || !wl) return;
  const activeCount = (data.workers || []).filter((w) => w.enabled).length;
  const workingCount = (data.workers || []).filter((w) => w.state === 'working').length;
  if (meta) meta.textContent = `${activeCount}/${data.workers.length} turned on · ${workingCount} actively running`;

  wl.innerHTML = '';
  for (const w of data.workers || []) {
    const card = el('div', { class: 'mini-card', style: w.isLead ? 'border-color:#2563eb' : '' });
    const top = el('div', { class: 'mini-card-top' });
    top.appendChild(el('strong', {}, w.label));
    const pillClass = w.state === 'working' ? 'pill ok' : w.state === 'watching' ? 'pill ok' : w.state === 'backoff' ? 'pill warn' : 'pill';
    const pillLabel = w.state === 'working' ? 'Working' : w.state === 'watching' ? 'Watching queue' : w.state === 'quota_standby' ? 'Quota standby' : w.state === 'backoff' ? 'Paused (backoff)' : 'Off';
    top.appendChild(el('span', { class: pillClass }, pillLabel));
    card.appendChild(top);
    const allTasks = data.mcp?.tasks || [];
    const nowMs = Date.now();
    const building = allTasks.find((t) => t.status === 'in_progress' && (t.owner === w.agentId || t.owner === w.id));
    const reviewing = allTasks.find((t) => t.status === 'awaiting_review' && (t.reviewingBy === w.agentId || t.reviewingBy === w.id) && (!t.reviewingUntil || Date.parse(t.reviewingUntil) > nowMs));
    if (reviewing) {
      const author = reviewing.pow?.author || reviewing.owner || 'unknown';
      card.appendChild(el('div', { style: 'margin-top:6px;padding:4px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:500' }, `Reviewing ${reviewing.id} (by ${author}) — ${reviewing.title.slice(0, 55)}`));
    } else if (building) {
      card.appendChild(el('div', { style: 'margin-top:6px;padding:4px 8px;border-radius:6px;background:#dcfce7;color:#166534;font-size:12px;font-weight:500' }, `Building ${building.id} — ${building.title.slice(0, 60)}`));
    }
    card.appendChild(el('p', { class: 'muted', style: 'margin:6px 0 10px;font-size:12px;word-break:break-word' }, w.lastLine || ''));
    const actRow = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap' });
    actRow.appendChild(el('span', { class: 'muted', style: 'font-size:11px' }, w.runs ? `Runs: ${w.runs}${w.pid ? ` · PID ${w.pid}` : ''}` : (w.available ? 'Ready' : 'Not configured')));
    const btns = el('div', { style: 'display:flex;gap:6px' });
    const logBtn = el('button', { class: 'btn-secondary', type: 'button', style: 'padding:4px 9px;font-size:12px' }, 'Logs');
    logBtn.addEventListener('click', () => openWorkerLog(w.id));
    btns.appendChild(logBtn);
    const btn = el('button', {
      class: `${w.enabled ? 'btn-secondary' : 'btn-primary'} worker-toggle-btn v2-write-only`,
      type: 'button',
      ...(w.available ? {} : { disabled: 'disabled' }),
    }, w.enabled ? 'Turn Off' : 'Turn On');
    btn.addEventListener('click', () => toggleWorker(w.id, w.enabled ? 'stop' : 'start', btn));
    btns.appendChild(btn);
    actRow.appendChild(btns);
    card.appendChild(actRow);
    wl.appendChild(card);
  }

  // Refinery status bar
  const rMeta = document.getElementById('refinery-meta');
  const rMsg = document.getElementById('refinery-msg');
  if (data.refinery && rMeta) {
    const r = data.refinery;
    const bar = document.getElementById('refinery-bar');
    const vTag = r.verifyStatus === 'passed' && r.verifiedHead === r.head
      ? ' · VERIFIED GREEN (Ready for CTO)'
      : r.verifyStatus === 'running'
        ? ' · Running full pnpm verify…'
        : r.verifyStatus === 'failed'
          ? ' · Verify FAILED (fix task opened)'
          : '';
    rMeta.textContent = `${r.branch}${r.head ? ` @ ${r.head}` : ''} · ${r.merged} merged · ${r.pending} pending · ${r.conflicts} conflicts${vTag}`;
    if (rMsg) rMsg.textContent = r.lastVerifySummary || r.lastMessage || '';
    if (bar) {
      bar.style.borderColor = r.verifyStatus === 'passed' && r.verifiedHead === r.head ? '#16a34a' : r.verifyStatus === 'failed' || r.conflicts > 0 ? '#d97706' : '';
    }
  }

  const ml = document.getElementById('mcp-tasks-list');
  const mm = document.getElementById('mcp-tasks-meta');
  const fb = document.getElementById('mcp-filter-bar');
  if (ml && data.mcp) {
    const tasks = data.mcp.tasks || [];
    const storiesById = new Map((data.mcp.stories || []).map((s) => [s.id, s]));
    const counts = {
      all: tasks.length,
      needs_human: tasks.filter((t) => t.status === 'needs_human').length,
      needs_cto: tasks.filter((t) => t.status === 'needs_cto').length,
      needs_lead: tasks.filter((t) => t.status === 'needs_lead').length,
      awaiting_review: tasks.filter((t) => t.status === 'awaiting_review').length,
      in_progress: tasks.filter((t) => t.status === 'in_progress').length,
      ready: tasks.filter((t) => (t.status === 'open' || t.status === 'handed_off') && !(t.blockers || []).length).length,
      blocked: tasks.filter((t) => t.status === 'open' && (t.blockers || []).length > 0).length,
      closed: tasks.filter((t) => t.status === 'closed').length,
      visual_pow: tasks.filter((t) => Boolean(t.pow?.beforeAfter)).length,
    };
    if (mm) {
      mm.textContent = `${data.mcp.stories.length} stories · ${tasks.length} tasks (${counts.in_progress} running, ${counts.awaiting_review} review, ${counts.needs_lead} needs VP, ${counts.needs_human} needs you, ${counts.closed} closed)`;
    }

    if (fb) {
      fb.innerHTML = '';
      const tabs = [
        ['all', `All (${counts.all})`],
        ['needs_human', `Needs You (${counts.needs_human})`],
        ['needs_cto', `Needs CTO (${counts.needs_cto})`],
        ['needs_lead', `Needs VP (${counts.needs_lead})`],
        ['awaiting_review', `In Review (${counts.awaiting_review})`],
        ['in_progress', `In Progress (${counts.in_progress})`],
        ['ready', `Ready (${counts.ready})`],
        ['blocked', `Blocked (${counts.blocked})`],
        ['closed', `Closed (${counts.closed})`],
        ['visual_pow', `Visual PoW (${counts.visual_pow})`],
      ];
      for (const [key, label] of tabs) {
        const b = el('button', {
          type: 'button',
          class: activeTaskFilter === key ? 'btn-primary' : 'btn-secondary',
          style: 'padding:4px 10px;font-size:12px',
        }, label);
        b.addEventListener('click', () => { activeTaskFilter = key; renderWorkers(); });
        fb.appendChild(b);
      }
    }

    const filtered = tasks.filter((t) => {
      if (activeTaskFilter === 'all') return true;
      if (activeTaskFilter === 'ready') return (t.status === 'open' || t.status === 'handed_off') && !(t.blockers || []).length;
      if (activeTaskFilter === 'blocked') return t.status === 'open' && (t.blockers || []).length > 0;
      if (activeTaskFilter === 'visual_pow') return Boolean(t.pow?.beforeAfter);
      return t.status === activeTaskFilter;
    });

    ml.innerHTML = '';
    const prio = { needs_human: 0, needs_cto: 1, needs_lead: 2, awaiting_review: 3, in_progress: 4, handed_off: 5, open: 6, closed: 7 };
    const sorted = filtered.slice().sort((a, b) => (prio[a.status] ?? 9) - (prio[b.status] ?? 9) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const cap = window.__showAllMcpTasks ? sorted.length : 40;
    for (const t of sorted.slice(0, cap)) {
      const card = el('div', { class: 'mini-card' });
      const top = el('div', { class: 'mini-card-top' });
      top.appendChild(el('strong', {}, `${t.id} · ${t.title}`));
      const pCls = t.status === 'closed' || t.status === 'in_progress' ? 'pill ok' : ['awaiting_review', 'handed_off', 'needs_human', 'needs_lead', 'needs_cto'].includes(t.status) ? 'pill warn' : 'pill';
      top.appendChild(el('span', { class: pCls }, t.owner ? `${t.status} · ${t.owner}` : t.status));
      card.appendChild(top);

      const st = storiesById.get(t.storyId);
      if (st) card.appendChild(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, st.title));

      // Dense badges row: rework rounds, merge status, blockers, author affinity
      const badges = el('div', { style: 'display:flex;align-items:center;gap:6px;margin-top:6px;flex-wrap:wrap' });
      if (t.status === 'needs_cto') {
        badges.appendChild(el('span', { class: 'pill', style: 'background:var(--accent-soft);color:var(--accent);font-weight:600' }, '⚡ Handed to CTO (antigravity)'));
      }
      if (t.status === 'awaiting_review') {
        const author = t.pow?.author || t.owner || 'unknown';
        const activeRev = t.reviewingBy && (!t.reviewingUntil || Date.parse(t.reviewingUntil) > Date.now());
        badges.appendChild(el('span', { class: activeRev ? 'pill ok' : 'pill warn' },
          activeRev ? `Reviewing: ${t.reviewingBy} (PR by ${author})` : `Waiting for reviewer (PR by ${author})`
        ));
      }
      if (t.reviewRounds) {
        badges.appendChild(el('span', { class: 'pill warn' }, `Rework ${t.reviewRounds}/${t.maxReviewRounds || 3}`));
      }
      if (t.mergeStatus === 'merged') {
        badges.appendChild(el('span', { class: 'pill ok' }, `Merged @ ${t.mergedSha || 'integration'}`));
      } else if (t.mergeStatus === 'conflict') {
        badges.appendChild(el('span', { class: 'pill warn' }, `Merge Conflict (${(t.mergeConflictFiles || []).length} files)`));
      }
      if (t.blockers?.length) {
        for (const b of t.blockers) {
          badges.appendChild(el('span', { class: 'pill' }, `Blocked by ${b.id || b.ref} (${b.status})`));
        }
      }
      if (t.status === 'handed_off' && t.preferredOwner) {
        badges.appendChild(el('span', { class: 'pill warn' }, `Reserved for ${t.preferredOwner}`));
        const relBtn = el('button', { class: 'btn-secondary', type: 'button', style: 'padding:2px 8px;font-size:11px' }, 'Hand to Crew');
        relBtn.addEventListener('click', async () => {
          relBtn.disabled = true;
          try {
            await fetch(`/api/mcp/tasks/${encodeURIComponent(t.id)}/release`, { method: 'POST' });
            await refreshWorkers();
          } finally { relBtn.disabled = false; }
        });
        badges.appendChild(relBtn);
      }

      const isExpanded = expandedTaskIds.has(t.id);
      const inspectBtn = el('button', { class: 'btn-secondary', type: 'button', style: 'padding:2px 8px;font-size:11px;margin-left:auto' }, isExpanded ? 'Hide Code & History' : 'Inspect Code & History');
      const detailBox = el('div', {});
      inspectBtn.addEventListener('click', () => {
        if (expandedTaskIds.has(t.id)) {
          expandedTaskIds.delete(t.id);
          detailBox.innerHTML = '';
          inspectBtn.textContent = 'Inspect Code & History';
        } else {
          expandedTaskIds.add(t.id);
          inspectBtn.textContent = 'Hide Code & History';
          loadTaskDetail(t.id, detailBox);
        }
      });
      badges.appendChild(inspectBtn);
      if (t.pow?.beforeAfter) {
        const vpBtn = el('button', { type: 'button', class: 'pill ok', style: 'cursor:pointer;border:none' }, 'Visual PoW');
        vpBtn.addEventListener('click', () => openPowLightbox(t, t.pow.beforeAfter));
        badges.appendChild(vpBtn);
      }
      card.appendChild(badges);
      if (t.pow?.beforeAfter) {
        const baCard = buildBeforeAfterBlock(t, t.pow.beforeAfter, { compact: true });
        if (baCard) card.appendChild(baCard);
      }
      card.appendChild(detailBox);
      if (isExpanded) {
        const cached = taskDetailCache.get(t.id);
        if (cached) renderTaskDetail(cached, detailBox);
        else loadTaskDetail(t.id, detailBox);
      }
      ml.appendChild(card);
    }
    if (sorted.length > cap) {
      const moreBtn = el('button', { type: 'button', class: 'btn-secondary', style: 'grid-column:1/-1;justify-self:center;margin-top:8px' }, `Show all ${sorted.length} tasks (showing ${cap})`);
      moreBtn.addEventListener('click', () => { window.__showAllMcpTasks = true; renderWorkers(); });
      ml.appendChild(moreBtn);
    }

    // Agent Mail Feed
    const mailEl = document.getElementById('mcp-mail-list');
    if (mailEl) {
      const msgs = (data.mcp.mail || []).slice().reverse().slice(0, 20);
      mailEl.innerHTML = '';
      if (!msgs.length) {
        mailEl.appendChild(el('div', { class: 'muted', style: 'font-size:12px' }, 'No agent mail yet — coaching, review feedback, blockers, and merge conflicts will appear here automatically.'));
      } else {
        for (const m of msgs) {
          const item = el('div', { class: 'mini-card', style: 'padding:8px 12px' });
          const head = el('div', { style: 'display:flex;justify-content:space-between;gap:8px;font-size:12px' });
          head.appendChild(el('strong', {}, `[${m.type || 'MAIL'}] ${m.from} → ${m.to}${m.taskId ? ` · ${m.taskId}` : ''}`));
          head.appendChild(el('span', { class: 'muted', style: 'font-size:11px' }, (m.at || '').replace('T', ' ').slice(0, 19)));
          item.appendChild(head);
          item.appendChild(el('div', { style: 'font-size:12px;margin-top:4px;word-break:break-word' }, m.body || ''));
          mailEl.appendChild(item);
        }
      }
    }
  }
}

const logRefreshBtn = document.getElementById('worker-log-refresh');
if (logRefreshBtn) logRefreshBtn.addEventListener('click', () => { if (activeLogWorkerId) openWorkerLog(activeLogWorkerId); });
const logCloseBtn = document.getElementById('worker-log-close');
if (logCloseBtn) logCloseBtn.addEventListener('click', () => {
  activeLogWorkerId = null;
  const d = document.getElementById('worker-log-drawer');
  if (d) d.style.display = 'none';
});
const refBtn = document.getElementById('refinery-run-btn');
if (refBtn) refBtn.addEventListener('click', async () => {
  refBtn.disabled = true;
  refBtn.textContent = 'Merging…';
  try {
    await api('/api/refinery/tick', { method: 'POST' });
    await refreshWorkers();
  } finally {
    refBtn.disabled = false;
    refBtn.textContent = 'Run Merge Pass';
  }
});

const startAllBtn = document.getElementById('workers-start-all');
if (startAllBtn) startAllBtn.addEventListener('click', () => toggleWorker('all', 'start', startAllBtn));
const stopAllBtn = document.getElementById('workers-stop-all');
if (stopAllBtn) stopAllBtn.addEventListener('click', () => toggleWorker('all', 'stop', stopAllBtn));
