/**
 * Owner's Inbox & Threaded Mailroom UI for Workloom Studio.
 * - Proper thread grouping (threadId / taskId) so you always know if you're replying
 *   in the same thread or starting a brand-new thread.
 * - Dedicated "My Inbox (Owner)" folder + "All Threads" + per-agent filters.
 * - Live CTO Push-on-Mail status pill (0 tokens when idle).
 */
(function () {
  let threadsData = null;
  let activeFolder = 'all'; // 'all' | 'owner' | agentId
  let selectedThreadId = null;
  let composingNew = false;
  let mobilePane = 'list'; // 'list' | 'reader' on phones < 768px

  const AGENT_NAMES = {
    owner: 'Owner',
    ceo: 'Owner',
    antigravity: 'Lead Agent (Antigravity)',
    'agy-vp': 'Review Lead',
    managing_partner: 'Lead Synthesis',
    consultant_cpo: 'Product & UX Review',
    consultant_cto: 'Codebase Audit',
    refinery: 'Merge Queue',
    deacon: 'Health Monitor',
    all: 'Everyone',
  };

  const FOLDERS = [
    { id: 'owner', label: 'My Inbox (Owner)' },
    { id: 'all', label: 'All Team Threads' },
    { id: 'antigravity', label: 'CTO (Antigravity)' },
    { id: 'agy-vp', label: 'VP Lead' },
    { id: 'worker-agent', label: 'Primary (Worker)' },
    { id: 'worker-agent', label: 'Worker' },
    { id: 'worker-agent', label: 'Worker' },
    { id: 'worker-agent', label: 'Worker' },
    { id: 'worker-agent', label: 'Worker' },
    { id: 'refinery', label: 'Refinery' },
    { id: 'deacon', label: 'Deacon (Watchdog)' },
  ];

  const TYPE_META = {
    SPRINT_READY: { text: 'Sprint Ready', cls: 'mc-tag-ok' },
    COACH: { text: 'VP Coaching', cls: 'mc-tag-accent' },
    CTO_DIRECTIVE: { text: 'CTO Directive', cls: 'mc-tag-accent' },
    OWNER_NOTE: { text: 'From You', cls: 'mc-tag-accent' },
    WATCHDOG_HEAL: { text: 'Auto-Healed', cls: 'mc-tag-ok' },
    WATCHDOG_ALERT: { text: 'Watchdog Alert', cls: 'mc-tag-warn' },
    REVIEW_FEEDBACK: { text: 'Review Notes', cls: 'mc-tag-warn' },
    MERGE_CONFLICT: { text: 'Merge Conflict', cls: 'mc-tag-warn' },
    ESCALATE_LEAD: { text: 'Escalated to VP', cls: 'mc-tag-warn' },
    INTEGRATION_FAIL: { text: 'Verify Failed', cls: 'mc-tag-warn' },
    MAIL: { text: 'Team Note', cls: 'mc-tag-muted' },
  };

  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  function nameOf(id) {
    return AGENT_NAMES[id] || id || 'Unknown';
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return String(iso).slice(11, 16);
    }
  }

  async function reqJson(url, opts = {}) {
    const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return r.json();
  }

  function isVpId(id) {
    return /^agy-vp/i.test(String(id || '')) || /^vp-/i.test(String(id || ''));
  }

  function buildDynamicFolders(data) {
    const roles = data?.roles || {};
    const ctoId = roles.ctoAgentId || 'antigravity';
    const criticId = roles.visualCriticAgentId || '';
    const seen = new Set(['owner', 'all', '__vps__', ctoId, 'refinery', 'deacon']);
    const list = [
      { id: 'all', label: 'All Threads' },
      { id: 'owner', label: 'Direct Messages' },
      { id: ctoId, label: nameOf(ctoId) },
      { id: '__vps__', label: 'Review Leads' },
    ];
    if (criticId && !seen.has(criticId)) {
      seen.add(criticId);
      list.push({ id: criticId, label: `UI Review (${nameOf(criticId)})` });
    }
    const extraParticipants = new Set();
    for (const w of data?.workers || []) {
      if (w.enabled && w.agentId && !isVpId(w.agentId)) extraParticipants.add(w.agentId);
    }
    for (const th of data?.threads || []) {
      for (const p of th.participants || []) {
        if (p && !isVpId(p) && !/^cto-/i.test(p)) extraParticipants.add(p);
      }
    }
    for (const id of [...extraParticipants].sort()) {
      if (seen.has(id)) continue;
      seen.add(id);
      list.push({ id, label: nameOf(id) });
    }
    list.push({ id: 'refinery', label: 'Refinery' });
    list.push({ id: 'deacon', label: 'Deacon (Watchdog)' });
    return list;
  }

  function buildDynamicRecipients(data) {
    const roles = data?.roles || {};
    const ctoId = roles.ctoAgentId || 'antigravity';
    const opts = [];
    const seen = new Set();
    const add = (id, label) => {
      if (!id || id === 'owner' || seen.has(id)) return;
      seen.add(id);
      opts.push({ id, label });
    };
    add(ctoId, `CTO (${ctoId}) — wakes instantly via Push-on-Mail`);
    for (const w of data?.workers || []) {
      if (w.isLead && w.enabled) add(w.agentId, `${w.label || w.agentId} (${w.vpRole || 'VP'})`);
    }
    if (roles.visualCriticAgentId) add(roles.visualCriticAgentId, `Visual Polish Critic (${roles.visualCriticAgentId})`);
    for (const w of data?.workers || []) {
      if (!w.isLead && w.enabled) add(w.agentId, w.label || w.agentId);
    }
    for (const th of data?.threads || []) {
      for (const p of th.participants || []) {
        if (p && p !== 'all' && p !== 'refinery' && p !== 'deacon' && !/^cto-/i.test(p)) add(p, nameOf(p));
      }
    }
    return opts;
  }

  function filterThreads(threads, folder) {
    if (folder === 'all') return threads;
    if (folder === 'owner') {
      return threads.filter((t) =>
        t.participants.includes('owner') ||
        t.messages.some((m) => ['SPRINT_READY', 'WATCHDOG_ALERT', 'OWNER_NOTE'].includes(m.type) || m.to === 'owner' || m.to === 'all'),
      );
    }
    if (folder === '__vps__') {
      return threads.filter((t) => t.participants.some(isVpId));
    }
    return threads.filter((t) => t.participants.includes(folder));
  }

  function renderInbox() {
    const root = document.getElementById('inbox-root');
    if (!root || !threadsData) return;
    const allThreads = threadsData.threads || [];
    const ownerThreads = filterThreads(allThreads, 'owner');
    const ownerUnread = ownerThreads.reduce((acc, t) => acc + t.messages.filter((m) => !m.acked && m.from !== 'owner').length, 0);

    // Update top-bar Inbox tab badge
    const tabBadge = document.getElementById('inbox-tab-badge');
    if (tabBadge) {
      tabBadge.textContent = ownerUnread > 0 ? String(ownerUnread) : '';
      tabBadge.style.display = ownerUnread > 0 ? 'inline-block' : 'none';
    }

    const visibleThreads = filterThreads(allThreads, activeFolder);
    if (!composingNew && (!selectedThreadId || !visibleThreads.some((t) => t.threadId === selectedThreadId))) {
      selectedThreadId = visibleThreads[0]?.threadId || null;
    }

    // Header bar with Push-on-Mail status
    const push = threadsData.ctoNotifier;
    const header = h('div', { class: 'mc-card-head', style: 'margin-bottom:14px' },
      h('div', {},
        h('h2', { style: 'margin:0;font-size:15.5px;letter-spacing:-0.015em' }, 'Workspace Threads'),
        h('span', { class: 'muted', style: 'font-size:12px' }, 'Threaded engineering handoffs, review notes, and merge status updates.'),
      ),
      push
        ? h('span', { class: 'v2-status-pill is-good', title: push.lastPushSummary }, `Lead Push Notifications: Active · ${push.totalPushes} wakeups`)
        : null,
    );

    // Pane 1: Left Folder Rail
    const newThreadBtn = h('button', {
      type: 'button',
      class: 'btn-primary full v2-write-only',
      style: 'margin-bottom:12px;padding:8px 12px;font-size:12.5px',
      onclick: () => { composingNew = true; mobilePane = 'reader'; renderInbox(); },
    }, '+ New Thread');

    const folderList = h('div', { class: 'inb-folders' });
    for (const f of buildDynamicFolders(threadsData)) {
      const ft = filterThreads(allThreads, f.id);
      const unread = f.id === 'owner'
        ? ownerUnread
        : ft.reduce((acc, t) => acc + t.messages.filter((m) => !m.acked && (f.id === 'all' || m.to === f.id)).length, 0);
      folderList.appendChild(
        h('button', {
          type: 'button',
          class: `inb-folder-btn ${activeFolder === f.id ? 'active' : ''}`,
          onclick: () => { activeFolder = f.id; composingNew = false; selectedThreadId = null; mobilePane = 'list'; renderInbox(); },
        },
          h('span', {}, f.label),
          unread > 0
            ? h('span', { class: 'mc-unread-badge' }, unread)
            : h('span', { class: 'muted', style: 'font-size:11px' }, ft.length),
        ),
      );
    }
    const leftPane = h('div', { class: 'inb-left' }, newThreadBtn, folderList);

    // Pane 2: Middle Thread List
    const midPane = h('div', { class: 'inb-mid' });
    if (!visibleThreads.length) {
      midPane.appendChild(
        h('div', { class: 'muted', style: 'padding:20px;font-size:13px;text-align:center' },
          'No threads in this folder yet. Click “+ New Thread” to message your CTO or VP Lead.',
        ),
      );
    } else {
      for (const t of visibleThreads) {
        const last = t.messages[t.messages.length - 1];
        const tag = TYPE_META[last?.type] || TYPE_META.MAIL;
        const hasUnread = t.messages.some((m) => !m.acked && m.from !== 'owner');
        const isSel = !composingNew && selectedThreadId === t.threadId;
        midPane.appendChild(
          h('button', {
            type: 'button',
            class: `inb-thread-item ${isSel ? 'selected' : ''} ${hasUnread ? 'unread' : ''}`,
            onclick: () => { composingNew = false; selectedThreadId = t.threadId; mobilePane = 'reader'; renderInbox(); },
          },
            h('div', { class: 'inb-thread-top' },
              h('div', { style: 'display:flex;align-items:center;gap:6px;min-width:0' },
                hasUnread ? h('span', { class: 'inb-unread-dot' }) : null,
                h('strong', { class: 'inb-thread-subj' }, t.subject),
              ),
              h('span', { class: 'muted', style: 'font-size:11px;flex-shrink:0' }, fmtTime(t.updatedAt)),
            ),
            h('div', { class: 'inb-thread-meta' },
              h('span', { class: `mc-tag ${tag.cls}` }, tag.text),
              h('span', { class: 'muted', style: 'font-size:11px' }, `${t.participants.map(nameOf).slice(0, 3).join(' · ')}`),
              h('span', { class: 'muted', style: 'font-size:11px;margin-left:auto' }, `${t.messages.length} msg${t.messages.length === 1 ? '' : 's'}`),
            ),
            h('div', { class: 'inb-thread-snip' }, (last?.body || '').slice(0, 110)),
          ),
        );
      }
    }

    // Pane 3: Right Reader / New Thread Composer
    const rightPane = h('div', { class: 'inb-right' });

    if (composingNew) {
      const recipOpts = buildDynamicRecipients(threadsData);
      const toSel = h('select', { class: 'select-pill' },
        ...recipOpts.map((o) => h('option', { value: o.id }, o.label)),
      );
      const subjInp = h('input', { type: 'text', class: 'mc-input', placeholder: 'Thread subject (e.g. Production cutover checklist, Sequences bug)…', required: 'required' });
      const bodyInp = h('textarea', { class: 'mc-input', rows: '6', placeholder: 'Write your message…', required: 'required', style: 'resize:vertical;width:100%' });
      const sendBtn = h('button', { type: 'submit', class: 'btn-primary' }, 'Start New Thread');
      const cancelBtn = h('button', { type: 'button', class: 'btn-secondary', onclick: () => { composingNew = false; renderInbox(); } }, 'Cancel');

      const form = h('form', {
        style: 'display:flex;flex-direction:column;gap:12px',
        onsubmit: async (ev) => {
          ev.preventDefault();
          if (!bodyInp.value.trim()) return;
          sendBtn.disabled = true;
          sendBtn.textContent = 'Sending…';
          try {
            if (typeof window.__confirmAction === 'function' && !(await window.__confirmAction({ title: 'Send Message?', detail: 'Dispatches this message via wl-mcp mail and wakes the recipient.', confirmText: 'Send Message' }))) return;
            const res = await reqJson('/api/mail/send', {
              method: 'POST',
              body: JSON.stringify({
                from: 'owner',
                to: toSel.value,
                subject: subjInp.value.trim() || 'Direct Message from Owner',
                type: 'OWNER_NOTE',
                body: bodyInp.value.trim(), projectId: window.__activeProjectId || undefined }),
            });
            composingNew = false;
            selectedThreadId = res.message?.threadId || null;
            await refreshInbox(true);
          } finally {
            sendBtn.disabled = false;
            sendBtn.textContent = 'Start New Thread';
          }
        },
      },
        h('div', { class: 'inb-mode-banner mode-new' }, '✦ Starting a BRAND-NEW thread (will not attach to any previous conversation)'),
        h('label', { class: 'inb-label' }, 'To', toSel),
        h('label', { class: 'inb-label' }, 'Subject', subjInp),
        h('label', { class: 'inb-label' }, 'Message', bodyInp),
        h('div', { style: 'display:flex;gap:8px' }, sendBtn, cancelBtn),
      );
      rightPane.appendChild(form);
    } else {
      const thread = visibleThreads.find((t) => t.threadId === selectedThreadId);
      if (!thread) {
        rightPane.appendChild(
          h('div', { class: 'muted', style: 'padding:32px;text-align:center;font-size:13px' },
            'Select a thread to read or click “+ New Thread” to start a conversation.',
          ),
        );
      } else {
        const ackBtn = h('button', {
          type: 'button',
          class: 'btn-secondary',
          style: 'padding:4px 10px;font-size:12px',
          onclick: async () => {
            ackBtn.disabled = true;
            await reqJson('/api/mail/ack', {
              method: 'POST',
              body: JSON.stringify({ threadId: thread.threadId , projectId: window.__activeProjectId || undefined }),
            });
            await refreshInbox(true);
          },
        }, 'Mark Read');

        const backBtn = h('button', {
          type: 'button',
          class: 'btn-secondary inb-mobile-back',
          onclick: () => { mobilePane = 'list'; renderInbox(); },
        }, '← Threads');
        const threadHead = h('div', { class: 'inb-reader-head' }, backBtn,
          h('div', {},
            h('h2', { style: 'margin:0;font-size:16px' }, thread.subject),
            h('div', { class: 'muted', style: 'font-size:11.5px;margin-top:3px' },
              `${thread.participants.map(nameOf).join(' ↔ ')}${thread.taskId ? ` · Task ${thread.taskId}` : ''} · Thread ${thread.threadId}`,
            ),
          ),
          ackBtn,
        );

        const msgStream = h('div', { class: 'inb-msg-stream' });
        for (const m of thread.messages) {
          const isOwner = m.from === 'owner';
          const tag = TYPE_META[m.type] || TYPE_META.MAIL;
          msgStream.appendChild(
            h('div', { class: `inb-bubble ${isOwner ? 'is-owner' : ''}` },
              h('div', { class: 'mc-mail-msg-head' },
                h('strong', { style: 'font-size:12.5px' }, nameOf(m.from)),
                h('span', { class: 'muted', style: 'font-size:11.5px' }, `→ ${nameOf(m.to)}`),
                h('span', { class: `mc-tag ${tag.cls}` }, tag.text),
                h('span', { class: 'muted', style: 'font-size:11px;margin-left:auto' }, fmtTime(m.at)),
              ),
              h('div', { class: 'mc-mail-msg-body' }, typeof window.__renderMarkdown === 'function' ? window.__renderMarkdown(m.body || '') : (m.body || '')),
            ),
          );
        }

        // Default reply target: the non-owner participant (prefer CTO or VP)
        const others = thread.participants.filter((p) => p !== 'owner' && p !== 'all');
        const defaultTo = others.includes('antigravity') ? 'antigravity' : others.includes('agy-vp') ? 'agy-vp' : (others[0] || 'antigravity');
        const dynRecips = buildDynamicRecipients(threadsData);
        const replyIds = [...new Set([...others.filter((p) => !/^cto-/i.test(p)), ...dynRecips.map((r) => r.id)])];
        const replyToSel = h('select', { class: 'select-pill', style: 'font-size:12px' },
          ...replyIds.map((id) =>
            h('option', { value: id, selected: id === defaultTo ? 'selected' : null }, `To: ${nameOf(id)}`),
          ),
        );
        const replyInp = h('textarea', {
          class: 'mc-input',
          rows: '3',
          placeholder: `Reply inside “${thread.subject}”…`,
          style: 'resize:vertical;width:100%',
        });
        const replyBtn = h('button', { type: 'submit', class: 'btn-primary', style: 'padding:7px 14px;font-size:12.5px' }, 'Reply in This Thread');
        const switchNewBtn = h('button', {
          type: 'button',
          class: 'btn-secondary',
          style: 'padding:7px 12px;font-size:12.5px',
          onclick: () => { composingNew = true; mobilePane = 'reader'; renderInbox(); },
        }, '+ Start New Thread Instead');

        const replyForm = h('form', {
          class: 'inb-reply-box v2-write-only',
          onsubmit: async (ev) => {
            ev.preventDefault();
            if (!replyInp.value.trim()) return;
            replyBtn.disabled = true;
            replyBtn.textContent = 'Sending…';
            try {
              const lastMsg = thread.messages[thread.messages.length - 1];
              if (typeof window.__confirmAction === 'function' && !(await window.__confirmAction({ title: 'Send Reply?', detail: 'Posts this reply to the thread via wl-mcp mail.', confirmText: 'Send Reply' }))) return;
              await reqJson('/api/mail/send', {
                method: 'POST',
                body: JSON.stringify({
                  from: 'owner',
                  to: replyToSel.value,
                  threadId: thread.threadId,
                  subject: thread.subject,
                  taskId: thread.taskId || null,
                  replyTo: lastMsg?.id || null,
                  type: 'OWNER_NOTE',
                  body: replyInp.value.trim(), projectId: window.__activeProjectId || undefined }),
              });
              replyInp.value = '';
              await refreshInbox(true);
            } finally {
              replyBtn.disabled = false;
              replyBtn.textContent = 'Reply in This Thread';
            }
          },
        },
          h('div', { class: 'inb-mode-banner mode-reply' }, `From: You (Owner) · ↩ Replying inside thread: “${thread.subject}”`),
          replyInp,
          h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' }, replyToSel, replyBtn, switchNewBtn),
        );

        rightPane.appendChild(threadHead);
        rightPane.appendChild(msgStream);
        rightPane.appendChild(replyForm);
      }
    }

    root.innerHTML = '';
    root.appendChild(h('div', { class: 'mc-card' }, header, h('div', { class: `inb-shell mobile-pane-${mobilePane}` }, leftPane, midPane, rightPane)));
  }

  let lastInboxSig = "";
  function isUserTypingIn(container) {
    const ae = document.activeElement;
    if (!ae || !container || !container.contains(ae)) return false;
    return ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName);
  }
  function hasDraftText(container) {
    if (!container) return false;
    for (const el of container.querySelectorAll("input, textarea")) {
      if (el.value && el.value.trim().length > 0) return true;
    }
    return false;
  }
  async function refreshInbox(force = false) {
    try {
      const pid = window.__activeProjectId || '';
      const next = await reqJson(`/api/mail/threads${pid ? `?projectId=${encodeURIComponent(pid)}` : ''}`);
      const sig = JSON.stringify((next.threads || []).map((t) => [t.threadId, t.messages.length, t.updatedAt, t.messages.filter((m) => !m.acked).length]));
      threadsData = next;
      const root = document.getElementById('inbox-root');
      if (!force && (isUserTypingIn(root) || hasDraftText(root))) {
        // Still update the top-bar badge silently without touching the composer
        const ownerThreads = filterThreads(next.threads || [], 'owner');
        const ownerUnread = ownerThreads.reduce((acc, t) => acc + t.messages.filter((m) => !m.acked && m.from !== 'owner').length, 0);
        const tabBadge = document.getElementById('inbox-tab-badge');
        if (tabBadge) {
          tabBadge.textContent = ownerUnread > 0 ? String(ownerUnread) : "";
          tabBadge.style.display = ownerUnread > 0 ? "inline-block" : "none";
        }
        return;
      }
      if (!force && sig === lastInboxSig) return;
      lastInboxSig = sig;
      renderInbox();
    } catch { /* retry next poll */ }
  }

  window.__refreshInbox = refreshInbox;
  document.addEventListener('DOMContentLoaded', () => {
    const isInboxActive = () => Boolean(document.getElementById('view-inbox')?.classList.contains('active'));
    if (isInboxActive()) refreshInbox();
    setInterval(() => { if (isInboxActive()) refreshInbox(); }, 10_000);
  });
})();
