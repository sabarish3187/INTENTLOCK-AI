(function () {
  'use strict';

  /* Attack scenario names are injected in index.html before app.js runs. */
  const rawServerNames = window.__INTENTLOCK_NAMES__;
  let attackNames = Array.isArray(rawServerNames)
    ? rawServerNames.filter(function (item) {
        return typeof item === 'string' && item.trim().length > 0;
      })
    : [];

  /* =========================================================
     Safe DOM & SVG helpers (textContent only)
     ========================================================= */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const $ = function (id) { return document.getElementById(id); };

  const ICON_PATHS = {
    shield: [
      'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
      'M9 12l2 2 4-4'
    ],
    shieldPlain: [
      'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'
    ],
    check: [
      'M20 6L9 17l-5-5'
    ],
    block: [
      'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
      'M4.93 4.93l14.14 14.14'
    ],
    warn: [
      'M12 9v4',
      'M12 17h.01',
      'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'
    ],
    info: [
      'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
      'M12 16v-4',
      'M12 8h.01'
    ],
    menu: [
      'M3 6h18',
      'M3 12h18',
      'M3 18h18'
    ],
    close: [
      'M18 6L6 18',
      'M6 6l12 12'
    ]
  };

  function makeIcon(name, size) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const s = size || 18;
    svg.setAttribute('width', String(s));
    svg.setAttribute('height', String(s));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const paths = ICON_PATHS[name] || ICON_PATHS.info;
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  /* =========================================================
     App State
     ========================================================= */
  let currentView = 'landing';
  let currentPage = 'workflow';
  let authenticated = false;
  let operatorName = 'Operator';
  let serverOnline = false;
  let serverChecked = false;
  let loadingState = false;
  let loadingScore = false;
  let log = [];
  let contract = null;
  let message = '';
  let scoreData = null;
  let activityFilter = 'all';
  let lastBanner = { text: 'Ready', cls: '', icon: 'info' };
  let lastPipelineState = null;
  let lastFocusBeforeModal = null;
  let landingAnimatedOnce = false;
  let workflowTitlePlayed = false;
  let loaderTimer = null;

  const prefersReducedMotion = function () {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };
  const canHoverFine = function () {
    return window.matchMedia &&
      window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
  };

  /* Seed static inline icons */
  function hydrateStaticIcons() {
    const le = $('landing-emblem');
    if (le) le.appendChild(makeIcon('shield', 30));
    const loaderE = $('loader-emblem');
    if (loaderE) loaderE.appendChild(makeIcon('shield', 32));
    const gate = $('pipe-gate');
    if (gate) gate.appendChild(makeIcon('shieldPlain', 26));
    const menuBtn = $('btn-mobile-menu');
    if (menuBtn) menuBtn.appendChild(makeIcon('menu', 20));
    const closeBtn = $('btn-close-login');
    if (closeBtn) closeBtn.appendChild(makeIcon('close', 18));

    document.querySelectorAll('[data-brand-icon]').forEach(function (node) {
      node.replaceChildren(makeIcon('shield', 20));
    });
    document.querySelectorAll('[data-shield-light]').forEach(function (node) {
      node.replaceChildren(makeIcon('shield', 22));
    });

    /* Seed shards for pipeline shatter effect */
    const burst = $('shard-burst');
    if (burst) {
      const vectors = [
        [-48, -46, '-110deg'],
        [-64, -18, '-165deg'],
        [-58, 22, '140deg'],
        [-42, 48, '190deg'],
        [-18, -56, '-75deg'],
        [-22, 54, '125deg'],
        [10, -44, '95deg'],
        [14, 42, '-90deg'],
        [-74, 2, '-210deg'],
        [-30, -28, '160deg']
      ];
      for (const v of vectors) {
        const s = el('span', 'shard');
        s.style.setProperty('--dx', v[0] + 'px');
        s.style.setProperty('--dy', v[1] + 'px');
        s.style.setProperty('--dr', v[2]);
        burst.appendChild(s);
      }
    }
  }

  /* =========================================================
     Letter-by-letter reveals (Landing & Workflow)
     ========================================================= */
  function buildLandingTitle() {
    const title = $('landing-title');
    if (!title || landingAnimatedOnce) return;
    landingAnimatedOnce = true;
    const words = ['IntentLock', 'AI'];
    title.replaceChildren();
    let idx = 0;
    for (const w of words) {
      const wordSpan = el('span', 'title-word');
      wordSpan.setAttribute('aria-hidden', 'true');
      for (const ch of w) {
        const span = el('span', 'title-char', ch);
        span.style.setProperty('--i', String(idx));
        wordSpan.appendChild(span);
        idx += 1;
      }
      title.appendChild(wordSpan);
    }
  }

  function buildWorkflowTitle() {
    const title = $('workflow-title');
    if (!title) return;
    const word = 'Workflow';
    title.replaceChildren();
    let idx = 0;
    for (const ch of word) {
      const span = el('span', 'jump-char', ch);
      span.setAttribute('aria-hidden', 'true');
      span.style.setProperty('--i', String(idx));
      title.appendChild(span);
      idx += 1;
    }
  }

  function playWorkflowTitleOnce() {
    if (workflowTitlePlayed) return;
    workflowTitlePlayed = true;
    const title = $('workflow-title');
    if (!title) return;
    title.classList.remove('play');
    void title.offsetWidth;
    title.classList.add('play');
  }

  /* =========================================================
     Navigation & Views
     ========================================================= */
  function showView(name) {
    currentView = name;
    const map = {
      landing: $('view-landing'),
      loading: $('view-loading'),
      home: $('view-home'),
      about: $('view-about'),
      workspace: $('view-workspace')
    };
    for (const key of Object.keys(map)) {
      if (map[key]) map[key].hidden = (key !== name);
    }
    const isLight = (name === 'home' || name === 'about' || name === 'workspace');
    document.body.classList.toggle('theme-light', isLight);

    if (name === 'about') {
      const ctaTop = $('about-cta-btn');
      const ctaBottom = $('about-bottom-cta');
      if (ctaTop) ctaTop.textContent = authenticated ? 'Workspace' : 'Login';
      if (ctaBottom) ctaBottom.textContent = authenticated ? 'Back to Workspace' : 'Login to Workspace';
    }

    if (name === 'workspace') {
      showPage(currentPage);
      updateWorkflowTilt();
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
    updateScrolledHeaders();
  }

  function showPage(page) {
    const valid = ['workflow', 'overview', 'contract', 'agent', 'attacks', 'activity', 'scorecard'];
    if (valid.indexOf(page) === -1) page = 'workflow';
    currentPage = page;

    const labels = {
      workflow: 'Workflow',
      overview: 'Overview',
      contract: 'Contract',
      agent: 'Run agent',
      attacks: 'Attack lab',
      activity: 'Activity',
      scorecard: 'Scorecard'
    };

    for (const key of valid) {
      const section = $('page-' + key);
      if (section) section.hidden = (key !== page);
    }

    const topLabel = $('ws-page-label');
    if (topLabel) topLabel.textContent = labels[page] || page;

    document.querySelectorAll('#side-nav .side-btn').forEach(function (btn) {
      if (btn.dataset.page === page) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    closeMobileSidebar();

    if (page === 'workflow') {
      playWorkflowTitleOnce();
      requestAnimationFrame(updateWorkflowTilt);
    } else if (page === 'overview') {
      updateOverviewStats();
      if (lastPipelineState) {
        triggerPipelineAnimation(lastPipelineState.kind, lastPipelineState.note);
      }
    } else if (page === 'activity') {
      renderActivityTable();
    } else if (page === 'scorecard') {
      renderScorecard();
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
    updateScrolledHeaders();
  }

  function startExploreFlow() {
    showView('loading');
    const fill = $('loader-fill');
    if (fill) {
      fill.classList.remove('running');
      void fill.offsetWidth;
      fill.classList.add('running');
    }
    if (loaderTimer) window.clearTimeout(loaderTimer);
    const delay = prefersReducedMotion() ? 200 : 820;
    loaderTimer = window.setTimeout(function () {
      showView('home');
    }, delay);
  }

  function closeMobileSidebar() {
    const sb = $('sidebar');
    const scrim = $('sidebar-scrim');
    const btn = $('btn-mobile-menu');
    if (sb) sb.classList.remove('open');
    if (scrim) scrim.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleMobileSidebar() {
    const sb = $('sidebar');
    const scrim = $('sidebar-scrim');
    const btn = $('btn-mobile-menu');
    if (!sb) return;
    const willOpen = !sb.classList.contains('open');
    sb.classList.toggle('open', willOpen);
    if (scrim) scrim.hidden = !willOpen;
    if (btn) btn.setAttribute('aria-expanded', String(willOpen));
  }

  function logout() {
    authenticated = false;
    closeMobileSidebar();
    closeLoginModal();
    showView('landing');
  }

  /* =========================================================
     Toast notifications (no window.alert)
     ========================================================= */
  let toastTimer = null;
  function showToast(text) {
    const old = document.querySelector('.toast');
    if (old) old.remove();
    const t = el('div', 'toast', text);
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      t.remove();
    }, 2800);
  }

  /* =========================================================
     Sticky Header Glass on Scroll & Workflow Card Straightening
     ========================================================= */
  function updateScrolledHeaders() {
    const isScrolled = window.scrollY > 18;
    const hh = $('home-header');
    const ah = $('about-header');
    const wt = $('ws-topbar');
    if (hh) hh.classList.toggle('scrolled', isScrolled);
    if (ah) ah.classList.toggle('scrolled', isScrolled);
    if (wt) wt.classList.toggle('scrolled', isScrolled);
  }

  function updateWorkflowTilt() {
    if (currentView !== 'workspace' || currentPage !== 'workflow') return;
    const cards = Array.prototype.slice.call(document.querySelectorAll('#workflow-track .wf-card'));
    if (prefersReducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      for (const c of cards) {
        c.style.opacity = '1';
        c.style.transform = 'none';
      }
      return;
    }
    const vh = window.innerHeight || 800;
    const start = vh * 0.96;
    const span = Math.max(1, vh * 0.40);
    /* Batch all layout reads before style writes to prevent layout thrashing */
    const tops = cards.map(function (card) { return card.getBoundingClientRect().top; });
    for (let i = 0; i < cards.length; i += 1) {
      let p = (start - tops[i]) / span;
      if (p < 0) p = 0;
      if (p > 1) p = 1;
      const eased = 1 - Math.pow(1 - p, 3);
      const inv = 1 - eased;
      const card = cards[i];
      card.style.opacity = (0.48 + 0.52 * eased).toFixed(3);
      if (inv < 0.005) {
        card.style.transform = 'translate3d(0,0,0)';
      } else {
        card.style.transform =
          'translate3d(' + (inv * 42).toFixed(1) + 'px,' + (inv * 10).toFixed(1) + 'px,0) ' +
          'rotateZ(' + (inv * 4).toFixed(2) + 'deg) rotateY(' + (inv * -8).toFixed(2) + 'deg)';
      }
    }
  }

  let scrollTick = false;
  window.addEventListener('scroll', function () {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(function () {
      updateScrolledHeaders();
      updateWorkflowTilt();
      scrollTick = false;
    });
  }, { passive: true });

  window.addEventListener('resize', function () {
    if (window.innerWidth > 820) closeMobileSidebar();
    updateWorkflowTilt();
  });

  /* =========================================================
     Magnetic Button (Landing CTA — pointer fine & no reduced motion only)
     ========================================================= */
  function setupMagneticButton() {
    const btn = $('btn-explore');
    if (!btn) return;
    btn.addEventListener('pointermove', function (ev) {
      if (!canHoverFine() || ev.pointerType !== 'mouse') return;
      const rect = btn.getBoundingClientRect();
      const dx = (ev.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const dy = (ev.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const maxX = Math.max(-12, Math.min(12, dx * 12));
      const maxY = Math.max(-9, Math.min(9, dy * 9));
      btn.style.transform = 'translate3d(' + maxX.toFixed(1) + 'px, ' + maxY.toFixed(1) + 'px, 0)';
    });
    btn.addEventListener('pointerleave', function () {
      btn.style.transform = '';
    });
  }

  /* =========================================================
     Login Glass Modal + 1.5s Hold-to-Confirm Ring
     ========================================================= */
  const HOLD_DURATION_MS = 1500;
  const RING_CIRCUMFERENCE = 94.25;
  let holdRaf = null;
  let holdStartTs = 0;
  let holdingActive = false;
  let holdKeyDown = false;

  function openLoginModal() {
    const modal = $('modal-login');
    if (!modal) return;
    lastFocusBeforeModal = document.activeElement;
    $('login-err').hidden = true;
    $('login-err').textContent = '';
    resetHoldVisual('Press and hold (or hold Space / Enter) for 1.5s to enter');
    modal.hidden = false;
    window.setTimeout(function () {
      const nameInput = $('login-name');
      if (nameInput) nameInput.focus();
    }, 30);
  }

  function closeLoginModal() {
    cancelHold(false);
    const modal = $('modal-login');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (lastFocusBeforeModal && typeof lastFocusBeforeModal.focus === 'function') {
      lastFocusBeforeModal.focus();
    }
  }

  function resetHoldVisual(hintText) {
    const ring = $('hold-ring-progress');
    const label = $('hold-btn-label');
    const btn = $('btn-hold-confirm');
    const hint = $('hold-hint');
    if (ring) ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    if (label) label.textContent = 'Hold to confirm';
    if (btn) btn.classList.remove('holding');
    if (hint && hintText) hint.textContent = hintText;
  }

  function validateLoginFields() {
    const name = $('login-name').value.trim();
    const pass = $('login-password').value.trim();
    const err = $('login-err');
    if (!name || !pass) {
      err.textContent = 'Enter both a name and a demo password before confirming.';
      err.hidden = false;
      return false;
    }
    err.hidden = true;
    err.textContent = '';
    return true;
  }

  function startHold() {
    if (holdingActive) return;
    if (!validateLoginFields()) return;

    holdingActive = true;
    holdStartTs = performance.now();
    const btn = $('btn-hold-confirm');
    const label = $('hold-btn-label');
    const hint = $('hold-hint');
    if (btn) btn.classList.add('holding');
    if (label) label.textContent = 'Keep holding...';
    if (hint) hint.textContent = 'Confirming demo login (1.5s)';

    function step(now) {
      if (!holdingActive) return;
      const elapsed = now - holdStartTs;
      const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
      const ring = $('hold-ring-progress');
      if (ring) {
        ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      }
      if (ratio >= 1) {
        completeDemoLogin();
        return;
      }
      holdRaf = requestAnimationFrame(step);
    }
    holdRaf = requestAnimationFrame(step);
  }

  function cancelHold(showCancelled) {
    if (!holdingActive) return;
    holdingActive = false;
    holdKeyDown = false;
    if (holdRaf !== null) {
      cancelAnimationFrame(holdRaf);
      holdRaf = null;
    }
    resetHoldVisual(
      showCancelled
        ? 'Cancelled — hold for 1.5s to confirm'
        : 'Press and hold (or hold Space / Enter) for 1.5s to enter'
    );
  }

  function completeDemoLogin() {
    holdingActive = false;
    holdKeyDown = false;
    if (holdRaf !== null) {
      cancelAnimationFrame(holdRaf);
      holdRaf = null;
    }
    operatorName = $('login-name').value.trim() || 'Operator';
    authenticated = true;
    $('operator-name').textContent = operatorName;
    $('login-password').value = '';
    closeLoginModal();
    currentPage = 'workflow';
    showView('workspace');
    fetchInitialState();
  }

  function setupHoldButton() {
    const btn = $('btn-hold-confirm');
    if (!btn) return;

    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      startHold();
    });
    btn.addEventListener('pointerup', function () { cancelHold(true); });
    btn.addEventListener('pointerleave', function () { cancelHold(true); });
    btn.addEventListener('pointercancel', function () { cancelHold(true); });
    btn.addEventListener('blur', function () { cancelHold(true); });

    btn.addEventListener('keydown', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        if (!ev.repeat && !holdKeyDown) {
          holdKeyDown = true;
          startHold();
        }
      }
    });
    btn.addEventListener('keyup', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        holdKeyDown = false;
        cancelHold(true);
      }
    });
  }

  /* =========================================================
     Status Strips & Verdict Banners
     ========================================================= */
  function renderStatusStrips() {
    const targets = [$('home-status-strip'), $('ws-status-strip')];
    for (const container of targets) {
      if (!container) continue;
      container.replaceChildren();
      if (!serverChecked) continue;
      if (serverOnline) {
        if (container === $('home-status-strip')) continue;
        const strip = el('div', 'status-strip online');
        const msgWrap = el('span', 'status-strip-msg');
        msgWrap.appendChild(makeIcon('check', 17));
        msgWrap.appendChild(el('span', '', 'Connected to backend'));
        strip.appendChild(msgWrap);
        strip.appendChild(el('span', 'mono', 'mock tools active'));
        container.appendChild(strip);
      } else {
        const strip = el('div', 'status-strip');
        strip.setAttribute('role', 'status');
        const msgWrap = el('span', 'status-strip-msg');
        msgWrap.appendChild(makeIcon('warn', 17));
        msgWrap.appendChild(el('span', '', 'Server unreachable'));
        strip.appendChild(msgWrap);
        const retry = el('button', 'glass-btn glass-btn-sm', 'Retry connection');
        retry.type = 'button';
        retry.addEventListener('click', fetchInitialState);
        strip.appendChild(retry);
        container.appendChild(strip);
      }
    }
  }

  function setBanner(text, cls) {
    let icon = 'info';
    if (cls === 'ok') icon = 'check';
    else if (cls === 'no') icon = 'block';
    else if (cls === 'warn') icon = 'warn';
    lastBanner = { text: text, cls: cls || '', icon: icon };

    const ids = ['overview-banner', 'agent-banner', 'attack-banner'];
    for (const id of ids) {
      const box = $(id);
      const ic = $(id + '-icon');
      const tx = $(id + '-text');
      if (!box || !ic || !tx) continue;
      box.className = 'verdict-banner' + (cls ? ' ' + cls : '');
      ic.replaceChildren(makeIcon(icon, 18));
      tx.textContent = text;
    }

    const cb = $('contract-banner');
    const cbi = $('contract-banner-icon');
    const cbt = $('contract-banner-text');
    if (cb && cbi && cbt) {
      if (text === 'Contract approved' || cls === 'no' || text === 'Server unreachable') {
        cb.hidden = false;
        cb.className = 'verdict-banner' + (cls ? ' ' + cls : '');
        cbi.replaceChildren(makeIcon(icon, 18));
        cbt.textContent = text;
      } else {
        cb.hidden = true;
      }
    }
  }

  /* =========================================================
     Pipeline Animation (strictly driven by real responses)
     ========================================================= */
  function triggerPipelineAnimation(kind, noteText) {
    const stage = $('pipeline-stage');
    const meta = $('pipeline-meta');
    const status = $('pipe-status-text');
    if (!stage) return;

    lastPipelineState = { kind: kind, note: noteText };

    stage.classList.remove('anim-allow', 'anim-block', 'anim-unprotected', 'mode-unprotected');
    void stage.offsetWidth;

    if (kind === 'allow') {
      stage.classList.add('anim-allow');
      if (meta) meta.textContent = 'Last real verdict: ALLOWED';
      if (status) status.textContent = noteText || 'Token passed through the firewall gate within the approved contract.';
    } else if (kind === 'block') {
      stage.classList.add('anim-block');
      if (meta) meta.textContent = 'Last real verdict: BLOCKED';
      if (status) status.textContent = noteText || 'Token shattered against the firewall gate before reaching the mock tool.';
    } else if (kind === 'unprotected') {
      stage.classList.add('mode-unprotected', 'anim-unprotected');
      if (meta) meta.textContent = 'Last real verdict: RAN UNPROTECTED';
      if (status) status.textContent = noteText || 'Protection was off, so the gate lowered and mock actions ran unchecked.';
    } else {
      if (meta) meta.textContent = serverOnline ? 'Waiting for a real run or replay response' : 'Server unreachable';
      if (status) status.textContent = noteText || 'Run the agent or trigger a simulated attack to watch a token pass through or shatter against the firewall gate.';
    }
  }

  /* =========================================================
     Backend API Integration (preserves exact attached paths/fields)
     ========================================================= */
  function setApiButtonsDisabled(disabled) {
    document.querySelectorAll('[data-api-btn], .attack-run-btn').forEach(function (b) {
      b.disabled = disabled;
    });
  }

  async function fetchInitialState() {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(function () { controller.abort(); }, 4500) : null;
    try {
      const r = await fetch('state', controller ? { signal: controller.signal } : undefined);
      if (timeoutId) window.clearTimeout(timeoutId);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const ct = r.headers.get('content-type') || '';
      if (ct.indexOf('text/html') !== -1) throw new Error('Server unreachable');
      const d = await r.json();
      if (!d || typeof d !== 'object') throw new Error('Server unreachable');
      serverOnline = true;
      serverChecked = true;
      show(d);
      setBanner('Ready', '');
      renderStatusStrips();
    } catch (_err) {
      if (timeoutId) window.clearTimeout(timeoutId);
      serverOnline = false;
      serverChecked = true;
      contract = null;
      log = [];
      message = '';
      setBanner('Server unreachable', 'warn');
      $('contract').textContent = 'Server unreachable';
      $('msg').textContent = 'Server unreachable';
      updateOverviewStats();
      renderActivityTable();
      renderScorecard();
      renderStatusStrips();
      triggerPipelineAnimation('idle', 'Server unreachable — connect to the backend service to animate real responses.');
    }
  }

  function approve() {
    const tools = Array.prototype.slice.call(document.querySelectorAll('.tool:checked')).map(function (c) {
      return c.value;
    });
    go({
      mode: 'approve',
      tools: tools,
      recipients: $('to').value,
      raw: $('raw').checked
    });
  }

  async function go(body) {
    loadingState = true;
    setApiButtonsDisabled(true);

    if (body.mode === 'score') {
      loadingScore = true;
      renderScorecard();
    }
    if (body.mode === 'live' || body.mode === 'replay') {
      setBanner('Checking...', '');
    }

    try {
      const payload = Object.assign({}, body, {
        task: $('task').value,
        protected: $('on').checked
      });
      const r = await fetch('run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const ct = r.headers.get('content-type') || '';
      if (ct.indexOf('text/html') !== -1) throw new Error('Server unreachable');
      const d = await r.json();
      serverOnline = true;
      serverChecked = true;
      renderStatusStrips();

      if (d.score) {
        scoreData = Array.isArray(d.score) ? d.score : [];
        loadingScore = false;
        renderScorecard();
      } else {
        const previousLen = log.length;
        const fresh = Array.isArray(d.log) ? d.log.slice(previousLen) : [];
        show(d);
        if (body.mode === 'reset') {
          setBanner('Ready', '');
          triggerPipelineAnimation('idle', 'Audit log cleared.');
        } else if (body.mode === 'approve') {
          setBanner('Contract approved', 'ok');
          showToast('Contract approved');
        } else if (d.message === 'Approve the contract first.') {
          setBanner(d.message, 'warn');
        } else if (!fresh.length) {
          setBanner('No tool call was checked', 'warn');
        } else if (!$('on').checked) {
          setBanner('PROTECTION OFF: mock actions ran unchecked', 'warn');
          triggerPipelineAnimation('unprotected', 'PROTECTION OFF: ' + fresh.length + ' mock action(s) ran unchecked.');
        } else if (fresh.some(function (e) { return !e.allowed; })) {
          const hit = fresh.find(function (e) { return !e.allowed; });
          const reason = hit && hit.reason ? hit.reason : 'outside contract';
          setBanner('BLOCKED: ' + reason, 'no');
          triggerPipelineAnimation('block', 'BLOCKED: ' + reason);
        } else {
          setBanner('ALLOWED: ' + fresh.length + ' action(s) within the contract', 'ok');
          triggerPipelineAnimation('allow', 'ALLOWED: ' + fresh.length + ' action(s) within the contract.');
        }
      }
    } catch (_err) {
      serverOnline = false;
      serverChecked = true;
      loadingScore = false;
      setBanner('Server unreachable', 'warn');
      renderStatusStrips();
      if (body.mode === 'score') renderScorecard();
      showToast('Server unreachable');
    }

    loadingState = false;
    setApiButtonsDisabled(false);
  }

  function show(d) {
    log = Array.isArray(d.log) ? d.log.slice() : [];
    message = typeof d.message === 'string' ? d.message : (d.message ? String(d.message) : '');
    contract = d.contract !== undefined ? d.contract : null;

    $('msg').textContent = message || 'No agent message returned.';
    $('contract').textContent = contract ? JSON.stringify(contract, null, 2) : 'No contract approved yet.';

    updateOverviewStats();
    renderActivityTable();
  }

  function updateOverviewStats() {
    const protOn = $('on').checked;
    $('stat-protection').textContent = protOn ? 'On' : 'Off';

    if (!serverOnline && !log.length) {
      $('stat-total').textContent = '—';
      $('stat-allowed').textContent = '—';
      $('stat-blocked').textContent = '—';
      $('stat-contract-sub').textContent = 'Server unreachable';
      return;
    }

    const blocked = log.filter(function (e) { return !e.allowed; }).length;
    const allowed = log.length - blocked;
    $('stat-total').textContent = String(log.length);
    $('stat-allowed').textContent = String(allowed);
    $('stat-blocked').textContent = String(blocked);

    const hasContract = contract && typeof contract === 'object' && Object.keys(contract).length > 0;
    $('stat-contract-sub').textContent = hasContract ? 'Contract approved' : 'No contract approved';
  }

  /* =========================================================
     Attack Lab (server-injected scenario list, marked simulated)
     ========================================================= */
  function renderAttackLab() {
    const container = $('attacks');
    if (!container) return;
    container.replaceChildren();

    if (!attackNames.length) {
      const box = el('div', 'state-box');
      box.style.gridColumn = '1 / -1';
      box.appendChild(makeIcon('info', 22));
      box.appendChild(el('strong', '', 'No simulated attacks loaded'));
      box.appendChild(el(
        'p',
        '',
        'Attack replay scenarios are supplied by the connected server. Connect to replay simulated scenarios.'
      ));
      container.appendChild(box);
      return;
    }

    for (const name of attackNames) {
      const card = el('article', 'neu-card attack-card');
      const top = el('div', 'inline-stack');
      top.style.gap = '6px';
      top.appendChild(el('span', 'attack-card-label', 'Simulated call'));
      top.appendChild(el('h3', 'attack-card-title', name));
      const btn = el('button', 'glass-btn glass-btn-sm attack-run-btn', 'Run simulated');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        go({ mode: 'replay', name: name });
      });
      card.appendChild(top);
      card.appendChild(btn);
      container.appendChild(card);
    }
  }

  /* =========================================================
     Activity Table + Compare with Contract + Export JSON
     ========================================================= */
  function compareWithContract(entry) {
    if (!contract || typeof contract !== 'object' || Object.keys(contract).length === 0) {
      return 'No contract loaded';
    }
    const notes = [];
    const tools = Array.isArray(contract.tools) ? contract.tools : null;
    if (tools && entry.tool) {
      notes.push(tools.indexOf(entry.tool) !== -1 ? 'Tool allowed' : 'Tool outside contract');
    }

    const args = entry.args && typeof entry.args === 'object' ? entry.args : {};
    const rawRec = contract.recipients;
    let approvedList = null;
    if (Array.isArray(rawRec)) {
      approvedList = rawRec.map(function (s) { return String(s).trim().toLowerCase(); }).filter(Boolean);
    } else if (typeof rawRec === 'string' && rawRec.trim()) {
      approvedList = rawRec.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
    }
    const targetTo = args.to || args.recipient || args.recipients;
    if (approvedList && targetTo) {
      const recStr = Array.isArray(targetTo) ? targetTo.join(',') : String(targetTo);
      const allOk = recStr.split(',').every(function (part) {
        const clean = part.trim().toLowerCase();
        return !clean || approvedList.indexOf(clean) !== -1;
      });
      notes.push(allOk ? 'Recipient ok' : 'Recipient outside contract');
    }

    const hasRawArg = Boolean(args.raw || args.include_raw || args.raw_attachment ||
      (typeof args.attachment === 'string' && args.attachment.toLowerCase().indexOf('customers') !== -1));
    if (hasRawArg && 'raw' in contract) {
      notes.push(contract.raw ? 'Raw attachment allowed' : 'Raw attachment denied');
    }

    if (!notes.length) return 'Logged without contract match fields';
    return notes.join(' · ');
  }

  function renderActivityTable() {
    const body = $('activity-body');
    if (!body) return;
    body.replaceChildren();

    if (loadingState && !log.length) {
      const stack = el('div', 'inline-stack');
      stack.appendChild(el('div', 'skeleton-row'));
      stack.appendChild(el('div', 'skeleton-row'));
      stack.appendChild(el('div', 'skeleton-row'));
      body.appendChild(stack);
      return;
    }

    const filtered = log.filter(function (e) {
      if (activityFilter === 'allowed') return Boolean(e.allowed);
      if (activityFilter === 'blocked') return !e.allowed;
      if (activityFilter === 'simulated') return Boolean(e.simulated);
      if (activityFilter === 'live') return !e.simulated;
      return true;
    });

    if (!log.length) {
      const box = el('div', 'state-box');
      box.appendChild(makeIcon(serverOnline ? 'info' : 'warn', 22));
      box.appendChild(el('strong', '', serverOnline ? 'No activity recorded yet' : 'Server unreachable'));
      box.appendChild(el(
        'p',
        '',
        serverOnline
          ? 'Approve a contract and run the agent or a simulated attack to populate the audit log.'
          : 'Connect to the backend service to load and inspect live or simulated audit entries.'
      ));
      body.appendChild(box);
      return;
    }

    if (!filtered.length) {
      const box = el('div', 'state-box');
      box.appendChild(makeIcon('info', 22));
      box.appendChild(el('strong', '', 'No entries match this filter'));
      box.appendChild(el('p', '', 'Switch back to All to inspect the complete audit log.'));
      body.appendChild(box);
      return;
    }

    const shell = el('div', 'table-shell');
    const table = el('table');
    const thead = el('thead');
    const hrow = el('tr');
    for (const col of ['Time', 'Tool', 'Args', 'Verdict', 'Type', 'Contract comparison']) {
      hrow.appendChild(el('th', '', col));
    }
    thead.appendChild(hrow);
    table.appendChild(thead);

    const tbody = el('tbody');
    const rows = filtered.slice().reverse();
    for (const e of rows) {
      const tr = el('tr');
      const timeStr = typeof e.time === 'string' && e.time.length >= 19
        ? e.time.slice(11, 19)
        : (typeof e.time === 'string' ? e.time : '—');
      const tdTime = el('td', 'mono num', timeStr);
      const tdTool = el('td', 'mono', e.tool || '—');
      const tdArgs = el('td', 'mono', e.args !== undefined ? JSON.stringify(e.args) : '{}');

      const tdVerdict = el('td');
      const vWrap = el('span', 'verdict-cell');
      if (!e.allowed) {
        vWrap.classList.add('verdict-block');
        vWrap.appendChild(makeIcon('block', 16));
        vWrap.appendChild(el('span', '', 'BLOCKED: ' + (e.reason || 'policy denied')));
      } else if (e.protected) {
        vWrap.classList.add('verdict-allow');
        vWrap.appendChild(makeIcon('check', 16));
        vWrap.appendChild(el('span', '', 'ALLOWED'));
      } else {
        vWrap.classList.add('verdict-unprotected');
        vWrap.appendChild(makeIcon('warn', 16));
        vWrap.appendChild(el('span', '', 'RAN UNPROTECTED'));
      }
      tdVerdict.appendChild(vWrap);

      const tdType = el('td', '', e.simulated ? 'simulated' : 'live');
      const tdCmp = el('td', '', compareWithContract(e));

      tr.appendChild(tdTime);
      tr.appendChild(tdTool);
      tr.appendChild(tdArgs);
      tr.appendChild(tdVerdict);
      tr.appendChild(tdType);
      tr.appendChild(tdCmp);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    shell.appendChild(table);
    body.appendChild(shell);
  }

  function exportLog() {
    if (!log.length) {
      showToast('No log entries to export yet');
      return;
    }
    const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audit_log.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('Exported audit_log.json');
  }

  /* =========================================================
     Scorecard
     ========================================================= */
  function renderScorecard() {
    const out = $('score-output');
    const summary = $('score-summary');
    const fill = $('score-bar-fill');
    if (!out || !summary || !fill) return;
    out.replaceChildren();

    if (loadingScore) {
      summary.textContent = 'Running backend checks...';
      fill.style.transform = 'scaleX(0)';
      const stack = el('div', 'inline-stack');
      stack.appendChild(el('div', 'skeleton-row'));
      stack.appendChild(el('div', 'skeleton-row'));
      stack.appendChild(el('div', 'skeleton-row'));
      out.appendChild(stack);
      return;
    }

    if (!scoreData) {
      fill.style.transform = 'scaleX(0)';
      summary.textContent = serverOnline ? 'No checks run yet.' : 'Server unreachable.';
      const box = el('div', 'state-box');
      box.appendChild(makeIcon(serverOnline ? 'info' : 'warn', 22));
      box.appendChild(el('strong', '', serverOnline ? 'Ready to run checks' : 'Server unreachable'));
      box.appendChild(el(
        'p',
        '',
        serverOnline
          ? 'Click Run checks to execute the backend security scorecard and view pass/fail timing.'
          : 'Connect to the backend service to execute security checks.'
      ));
      out.appendChild(box);
      return;
    }

    if (!scoreData.length) {
      fill.style.transform = 'scaleX(0)';
      summary.textContent = '0 / 0 passed';
      const box = el('div', 'state-box');
      box.appendChild(el('strong', '', 'No checks returned'));
      box.appendChild(el('p', '', 'The backend returned an empty scorecard array.'));
      out.appendChild(box);
      return;
    }

    const passed = scoreData.filter(function (x) { return Boolean(x.passed); }).length;
    const ratio = passed / scoreData.length;
    summary.textContent = passed + ' / ' + scoreData.length + ' passed';
    fill.style.transform = 'scaleX(' + ratio.toFixed(3) + ')';

    const list = el('div', 'score-list');
    for (const x of scoreData) {
      const row = el('div', 'score-row' + (x.passed ? '' : ' fail'));
      const state = el('span', 'score-state');
      state.appendChild(makeIcon(x.passed ? 'check' : 'block', 16));
      state.appendChild(el('span', '', x.passed ? 'PASS' : 'FAIL'));
      const name = el('span', '', x.name || 'Unnamed check');
      const ms = el('span', 'score-ms', (x.ms !== undefined ? x.ms : '—') + ' ms');
      row.appendChild(state);
      row.appendChild(name);
      row.appendChild(ms);
      list.appendChild(row);
    }
    out.appendChild(list);
  }

  /* =========================================================
     Event Wiring
     ========================================================= */
  function wireEvents() {
    $('btn-explore').addEventListener('click', startExploreFlow);

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showView(btn.dataset.nav);
      });
    });

    document.querySelectorAll('[data-scroll]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = $(btn.dataset.scroll);
        if (target) target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      });
    });

    document.querySelectorAll('[data-open-login]').forEach(function (btn) {
      btn.addEventListener('click', openLoginModal);
    });

    $('about-cta-btn').addEventListener('click', function () {
      if (authenticated) showView('workspace');
      else openLoginModal();
    });

    $('about-bottom-cta').addEventListener('click', function () {
      if (authenticated) showView('workspace');
      else openLoginModal();
    });

    $('btn-close-login').addEventListener('click', closeLoginModal);
    $('modal-login').addEventListener('click', function (ev) {
      if (ev.target === $('modal-login')) closeLoginModal();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('modal-login').hidden) {
        closeLoginModal();
      }
    });

    document.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showPage(btn.dataset.page);
      });
    });

    $('btn-mobile-menu').addEventListener('click', toggleMobileSidebar);
    $('sidebar-scrim').addEventListener('click', closeMobileSidebar);

    $('btn-logout').addEventListener('click', logout);
    $('btn-topbar-logout').addEventListener('click', logout);
    $('btn-refresh').addEventListener('click', fetchInitialState);

    $('contract-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      approve();
    });

    $('btn-run-live').addEventListener('click', function () {
      go({ mode: 'live' });
    });

    $('on').addEventListener('change', updateOverviewStats);

    $('btn-export').addEventListener('click', exportLog);
    $('btn-reset').addEventListener('click', function () {
      go({ mode: 'reset' });
    });

    $('btn-score').addEventListener('click', function () {
      go({ mode: 'score' });
    });

    document.querySelectorAll('#activity-filters .seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activityFilter = btn.dataset.filter || 'all';
        document.querySelectorAll('#activity-filters .seg-btn').forEach(function (other) {
          other.setAttribute('aria-pressed', String(other === btn));
        });
        renderActivityTable();
      });
    });
  }

  /* Boot */
  hydrateStaticIcons();
  buildLandingTitle();
  buildWorkflowTitle();
  renderAttackLab();
  renderActivityTable();
  renderScorecard();
  updateOverviewStats();
  setupMagneticButton();
  setupHoldButton();
  wireEvents();
  fetchInitialState();
})();
