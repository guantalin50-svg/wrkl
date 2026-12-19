/**
 * Safe Markdown renderer & syntax-tinted terminal log formatter for Workloom Studio.
 * Zero innerHTML injection from untrusted strings: builds clean DOM nodes directly.
 */
(function () {
  function appendInline(parent, text) {
    const str = String(text || '');
    // Tokenize inline code, bold, italic, and https URLs
    const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/[^\s)<>]+)/g;
    let last = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
      const tok = m[0];
      if (tok.startsWith('`') && tok.endsWith('`')) {
        const code = document.createElement('code');
        code.className = 'wl-md-code';
        code.textContent = tok.slice(1, -1);
        parent.appendChild(code);
      } else if (tok.startsWith('**') && tok.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = tok.slice(2, -2);
        parent.appendChild(strong);
      } else if (/^https?:\/\//.test(tok)) {
        const a = document.createElement('a');
        a.href = tok;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'wl-md-link';
        a.textContent = tok;
        parent.appendChild(a);
      }
      last = m.index + tok.length;
    }
    if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
  }

  window.__renderMarkdown = function renderMarkdown(raw) {
    const root = document.createElement('div');
    root.className = 'wl-md';
    const text = String(raw || '').replace(/\r\n/g, '\n').trim();
    if (!text) return root;

    const lines = text.split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (line.trim().startsWith('```')) {
        const buf = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        const pre = document.createElement('pre');
        pre.className = 'wl-md-pre';
        const code = document.createElement('code');
        code.textContent = buf.join('\n');
        pre.appendChild(code);
        root.appendChild(pre);
        continue;
      }

      // Blank line
      if (!line.trim()) { i++; continue; }

      // Heading
      const hMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
      if (hMatch) {
        const h = document.createElement(hMatch[1].length === 1 ? 'h3' : 'h4');
        h.className = 'wl-md-h';
        appendInline(h, hMatch[2]);
        root.appendChild(h);
        i++;
        continue;
      }

      // Unordered list (-, *, •)
      if (/^\s*([-*•])\s+/.test(line)) {
        const ul = document.createElement('ul');
        ul.className = 'wl-md-ul';
        while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) {
          const li = document.createElement('li');
          appendInline(li, lines[i].replace(/^\s*([-*•])\s+/, ''));
          ul.appendChild(li);
          i++;
        }
        root.appendChild(ul);
        continue;
      }

      // Ordered list (1., 2.)
      if (/^\s*\d+\.\s+/.test(line)) {
        const ol = document.createElement('ol');
        ol.className = 'wl-md-ol';
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const li = document.createElement('li');
          appendInline(li, lines[i].replace(/^\s*\d+\.\s+/, ''));
          ol.appendChild(li);
          i++;
        }
        root.appendChild(ol);
        continue;
      }

      // Paragraph (coalesce contiguous plain lines)
      const p = document.createElement('p');
      p.className = 'wl-md-p';
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('```') &&
        !/^(#{1,3})\s+/.test(lines[i].trim()) &&
        !/^\s*([-*•]|\d+\.)\s+/.test(lines[i])
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      paraLines.forEach((pl, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        appendInline(p, pl);
      });
      root.appendChild(p);
    }
    return root;
  };

  window.__renderLog = function renderLog(container, raw) {
    const nextStr = String(raw || '');
    if (container && container.dataset.lastLog === nextStr) return;
    const wasAtBottom = container ? (container.scrollHeight - container.scrollTop - container.clientHeight < 40) : true;
    if (!container) return;
    container.innerHTML = '';
    container.classList.add('wl-log');
    const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      const div = document.createElement('div');
      div.className = 'wl-log-line';
      if (/^===\s*\[.*\]/.test(line.trim())) {
        div.classList.add('is-banner');
      } else if (/\b(error|failed|fail|exception|rejected|conflict|oom|sigkill|exit [1-9])\b/i.test(line)) {
        div.classList.add('is-err');
      } else if (/\b(passed|succeeded|merged|accepted|closed|✓|ok: true)\b/i.test(line)) {
        div.classList.add('is-ok');
      } else if (/\b(warn|warning|timeout|retry|backoff|standby)\b/i.test(line)) {
        div.classList.add('is-warn');
      } else if (/^\s*(mcp:|exec|hook:|codex|\$)/.test(line)) {
        div.classList.add('is-cmd');
      }
      div.textContent = line || ' ';
      frag.appendChild(div);
    }
    container.dataset.lastLog = nextStr;
    container.appendChild(frag);
    if (wasAtBottom) container.scrollTop = container.scrollHeight;
  };

  // Sleek Obsidian confirmation modal for mutating actions (never used on read-only telemetry)
  window.__confirmAction = function confirmAction({ title = 'Confirm action', detail = '', confirmText = 'Confirm', cancelText = 'Cancel', tone = 'primary' } = {}) {
    return new Promise((resolve) => {
      const prev = document.getElementById('wl-confirm-backdrop');
      if (prev) prev.remove();

      const backdrop = document.createElement('div');
      backdrop.id = 'wl-confirm-backdrop';
      backdrop.className = 'wl-confirm-backdrop';

      const dialog = document.createElement('div');
      dialog.className = 'wl-confirm-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');

      const h = document.createElement('h3');
      h.className = 'wl-confirm-title';
      h.textContent = title;

      const p = document.createElement('p');
      p.className = 'wl-confirm-detail';
      p.textContent = detail;

      const actions = document.createElement('div');
      actions.className = 'wl-confirm-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn-secondary';
      cancelBtn.textContent = cancelText;

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = tone === 'warn' ? 'btn-warn' : 'btn-primary';
      okBtn.textContent = confirmText;

      const done = (val) => {
        document.removeEventListener('keydown', onKey);
        backdrop.classList.add('is-closing');
        setTimeout(() => { backdrop.remove(); resolve(val); }, 130);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
        else if (ev.key === 'Enter') { ev.preventDefault(); done(true); }
      };

      cancelBtn.addEventListener('click', () => done(false));
      okBtn.addEventListener('click', () => done(true));
      backdrop.addEventListener('click', (ev) => { if (ev.target === backdrop) done(false); });
      document.addEventListener('keydown', onKey);

      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      dialog.appendChild(h);
      if (detail) dialog.appendChild(p);
      dialog.appendChild(actions);
      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);
      okBtn.focus();
    });
  };

  // Clean viewport-clamped floating tooltip (replaces clunky native title tooltips without breaking CSS layout)
  let tipEl = null;
  let activeTipTarget = null;
  function ensureTip() {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'wl-tooltip';
      tipEl.className = 'wl-tooltip';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }
  function hideTip() {
    if (tipEl) tipEl.classList.remove('is-visible');
    activeTipTarget = null;
  }
  document.addEventListener('pointerover', (ev) => {
    const el = ev.target && ev.target.closest ? ev.target.closest('[title], [data-wl-tip]') : null;
    if (!el) return;
    if (el.hasAttribute('title')) {
      const t = el.getAttribute('title');
      if (t && t.trim()) el.setAttribute('data-wl-tip', t.trim());
      el.removeAttribute('title');
    }
    const text = el.getAttribute('data-wl-tip');
    if (!text) return;
    activeTipTarget = el;
    const tip = ensureTip();
    tip.textContent = text;
    tip.classList.add('is-visible');
    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    let top = r.top - tr.height - 8;
    if (top < 8) top = r.bottom + 8;
    let left = r.left + (r.width - tr.width) / 2;
    left = Math.max(10, Math.min(window.innerWidth - tr.width - 10, left));
    tip.style.top = Math.round(top) + 'px';
    tip.style.left = Math.round(left) + 'px';
  });
  document.addEventListener('pointerout', (ev) => {
    if (activeTipTarget && (!ev.relatedTarget || !activeTipTarget.contains(ev.relatedTarget))) hideTip();
  });
  document.addEventListener('scroll', hideTip, true);
  document.addEventListener('pointerdown', hideTip, true);

  // Shared live SSE EventSource client for instant zero-lag updates across Mission Control, Merge Queue, Inbox & Crew
  let sseTimer = null;
  function triggerLiveRefresh() {
    if (sseTimer) return;
    sseTimer = setTimeout(() => {
      sseTimer = null;
      if (typeof window.__refreshBrief === 'function') window.__refreshBrief();
      if (typeof window.__refreshInbox === 'function') window.__refreshInbox();
      if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
      // Log drawer refreshes on its own smooth 3s timer without flashing/re-opening
    }, 350);
  }
  function connectSse() {
    if (typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource('/api/stream');
      es.addEventListener('update', () => triggerLiveRefresh());
      es.onerror = () => {
        es.close();
        setTimeout(connectSse, 4000);
      };
    } catch { /* ignore */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connectSse);
  else connectSse();
})();
