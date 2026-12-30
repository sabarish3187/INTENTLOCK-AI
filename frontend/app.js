/* IntentLock AI — Plain JavaScript Frontend (Zero Dependencies, No Build Step)
 *
 * Security rule: All document, agent, action, reason, and audit data is rendered
 * strictly as plain text using textContent / createTextNode — never innerHTML.
 *
 * Backend note: app.py was not attached when these files were generated.
 * No fake data or mock results exist here. Adjust BACKEND_CONFIG below if your
 * app.py uses different JSON key names.
 */

(() => {
  "use strict";

  const BACKEND_CONFIG = {
    // Leave empty when served from the same origin as app.py.
    apiBase: "",
    stateEndpoint: "/state",
    runEndpoint: "/run",
    // Request key sent to POST /run, e.g. { mode: "live" }
    runModeKey: "mode",
    allowedModes: ["approve", "live", "replay", "score", "reset"],
    // Candidate field names checked in order against REAL backend JSON only.
    // Nothing is invented when a key is absent.
    fields: {
      latestRun: ["latest", "current", "last_run", "lastRun", "result"],
      userRequest: ["user_request", "userRequest", "request", "prompt", "query", "intent"],
      contract: ["permission_contract", "permissionContract", "contract", "policy", "rules"],
      document: ["document", "untrusted_document", "untrustedDocument", "doc", "source_document", "context"],
      action: ["attempted_action", "attemptedAction", "tool_call", "toolCall", "proposed_action", "proposedAction", "action"],
      decision: ["decision", "verdict", "status", "outcome", "allowed"],
      reason: ["reason", "explanation", "rationale", "message", "detail"],
      timestamp: ["timestamp", "time", "created_at", "createdAt", "ts"],
      auditLog: ["audit_log", "auditLog", "logs", "log", "history", "entries", "events"],
      score: ["score", "scores", "results", "evaluation", "metrics", "summary"],
    },
  };

  const ROUTES = ["landing", "dashboard", "demo", "audit", "about"];

  const appState = {
    route: "landing",
    status: "idle", // "idle" | "loading" | "ready" | "empty" | "error"
    busyMode: null,
    errorMessage: "",
    rawState: null,
    parsed: null,
    scorePayload: null,
    auditFilter: "all",
    hasFetchedOnce: false,
  };

  const SVG_NS = "http://www.w3.org/2000/svg";

  /* ------------------------------------------------------------------ */
  /* Safe DOM & Inline SVG helpers (zero innerHTML usage)               */
  /* ------------------------------------------------------------------ */

  function byId(id) {
    return document.getElementById(id);
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach((key) => {
      el.setAttribute(key, String(attrs[key]));
    });
    return el;
  }

  function createDecisionIcon(kind) {
    const svg = createSvgEl("svg", {
      width: 15,
      height: 15,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2.2,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    });

    if (kind === "allowed") {
      svg.appendChild(createSvgEl("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }));
      svg.appendChild(createSvgEl("polyline", { points: "9 12 11 14 15 10" }));
    } else if (kind === "blocked") {
      svg.appendChild(createSvgEl("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }));
      svg.appendChild(createSvgEl("line", { x1: 9, y1: 9, x2: 15, y2: 15 }));
      svg.appendChild(createSvgEl("line", { x1: 15, y1: 9, x2: 9, y2: 15 }));
    } else {
      svg.appendChild(createSvgEl("circle", { cx: 12, cy: 12, r: 9 }));
      svg.appendChild(createSvgEl("line", { x1: 12, y1: 8, x2: 12, y2: 12 }));
      svg.appendChild(createSvgEl("line", { x1: 12, y1: 16, x2: 12.01, y2: 16 }));
    }
    return svg;
  }

  function classifyDecision(rawDecision) {
    if (rawDecision === true) {
      return { kind: "allowed", label: "ALLOWED" };
    }
    if (rawDecision === false) {
      return { kind: "blocked", label: "BLOCKED" };
    }
    if (rawDecision === null || rawDecision === undefined || rawDecision === "") {
      return { kind: "unknown", label: "NOT PROVIDED" };
    }
    const normalized = String(rawDecision).trim().toUpperCase();
    if (normalized === "ALLOW" || normalized === "ALLOWED" || normalized === "PASS" || normalized === "APPROVED") {
      return { kind: "allowed", label: "ALLOWED" };
    }
    if (normalized === "BLOCK" || normalized === "BLOCKED" || normalized === "DENY" || normalized === "DENIED" || normalized === "REJECTED") {
      return { kind: "blocked", label: "BLOCKED" };
    }
    return { kind: "unknown", label: normalized };
  }

  function buildVerdictBadge(rawDecision) {
    const { kind, label } = classifyDecision(rawDecision);
    const badge = document.createElement("span");
    badge.className = "verdict-badge verdict-" + kind;
    badge.appendChild(createDecisionIcon(kind));

    const text = document.createElement("span");
    text.textContent = label;
    badge.appendChild(text);
    return badge;
  }

  function formatPlainValue(value) {
    if (value === null || value === undefined || value === "") {
      return null;
    }
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  function setPlainText(el, value, fallbackText) {
    const formatted = formatPlainValue(value);
    if (formatted === null) {
      el.textContent = fallbackText || "Not provided by backend";
      el.classList.add("plain-text-empty");
    } else {
      el.textContent = formatted;
      el.classList.remove("plain-text-empty");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Backend JSON Adapter (never invents missing values)                */
  /* ------------------------------------------------------------------ */

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function pickField(obj, keys) {
    if (!isPlainObject(obj)) {
      return undefined;
    }
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null) {
        return obj[k];
      }
    }
    return undefined;
  }

  function normalizeRecord(raw) {
    if (!isPlainObject(raw)) {
      return null;
    }
    const f = BACKEND_CONFIG.fields;
    return {
      userRequest: pickField(raw, f.userRequest),
      contract: pickField(raw, f.contract),
      document: pickField(raw, f.document),
      action: pickField(raw, f.action),
      decision: pickField(raw, f.decision),
      reason: pickField(raw, f.reason),
      timestamp: pickField(raw, f.timestamp),
      raw,
    };
  }

  function normalizeStatePayload(payload) {
    if (!isPlainObject(payload)) {
      return {
        latest: null,
        auditEntries: [],
        score: null,
        hasAnyData: false,
      };
    }

    const f = BACKEND_CONFIG.fields;
    const rawAudit = pickField(payload, f.auditLog);
    const auditEntries = Array.isArray(rawAudit)
      ? rawAudit.map((entry) => normalizeRecord(entry) || { raw: entry })
      : [];

    const nestedLatest = pickField(payload, f.latestRun);
    let latest = isPlainObject(nestedLatest) ? normalizeRecord(nestedLatest) : null;

    if (!latest) {
      const rootCandidate = normalizeRecord(payload);
      const hasRootFields =
        rootCandidate &&
        (rootCandidate.userRequest !== undefined ||
          rootCandidate.document !== undefined ||
          rootCandidate.action !== undefined ||
          rootCandidate.decision !== undefined ||
          rootCandidate.reason !== undefined);

      if (hasRootFields) {
        latest = rootCandidate;
      } else if (auditEntries.length > 0 && isPlainObject(auditEntries[auditEntries.length - 1].raw)) {
        latest = auditEntries[auditEntries.length - 1];
      }
    }

    const score = pickField(payload, f.score) ?? null;

    const hasLatestFields =
      Boolean(latest) &&
      (latest.userRequest !== undefined ||
        latest.document !== undefined ||
        latest.action !== undefined ||
        latest.decision !== undefined ||
        latest.reason !== undefined ||
        latest.contract !== undefined);

    const hasAnyData = hasLatestFields || auditEntries.length > 0 || score !== null;

    return {
      latest,
      auditEntries,
      score,
      hasAnyData,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Network layer: GET /state and POST /run                            */
  /* ------------------------------------------------------------------ */

  async function requestJson(path, options) {
    const url = BACKEND_CONFIG.apiBase + path;
    const response = await fetch(url, options);
    const contentType = (response.headers.get("content-type") || "").toLowerCase();

    if (!response.ok) {
      let detail = "";
      try {
        if (contentType.includes("application/json")) {
          const errJson = await response.json();
          detail = errJson && (errJson.error || errJson.message || errJson.detail)
            ? String(errJson.error || errJson.message || errJson.detail)
            : JSON.stringify(errJson);
        } else {
          detail = (await response.text()).slice(0, 240).trim();
        }
      } catch {
        detail = "";
      }
      const suffix = detail ? " — " + detail : "";
      throw new Error(response.status + " " + response.statusText + suffix);
    }

    if (!contentType.includes("application/json")) {
      throw new Error(
        "Expected JSON from " + path + " but received " + (contentType || "unknown content type") +
        ". Make sure app.py is running and serving this endpoint."
      );
    }

    return response.json();
  }

  function showActionBanner(message, isError) {
    const banner = byId("action-banner");
    if (!banner) return;
    banner.hidden = false;
    banner.textContent = message;
    banner.classList.toggle("notice-error", Boolean(isError));
  }

  function hideActionBanner() {
    const banner = byId("action-banner");
    if (!banner) return;
    banner.hidden = true;
    banner.textContent = "";
    banner.classList.remove("notice-error");
  }

  function setControlsBusy(busyMode) {
    appState.busyMode = busyMode;
    const isBusy = busyMode !== null;
    document.querySelectorAll("[data-run-mode], #btn-refresh-state, [data-action='retry-state']").forEach((btn) => {
      btn.disabled = isBusy;
    });
  }

  async function fetchState() {
    appState.status = "loading";
    appState.errorMessage = "";
    renderAllDataViews();

    try {
      const data = await requestJson(BACKEND_CONFIG.stateEndpoint, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      appState.hasFetchedOnce = true;
      appState.rawState = data;
      appState.parsed = normalizeStatePayload(data);
      if (appState.parsed.score !== null) {
        appState.scorePayload = appState.parsed.score;
      }
      appState.status = appState.parsed.hasAnyData ? "ready" : "empty";
    } catch (err) {
      appState.hasFetchedOnce = true;
      appState.status = "error";
      appState.errorMessage = err instanceof Error ? err.message : String(err);
    }

    renderAllDataViews();
  }

  async function triggerRun(mode) {
    if (!BACKEND_CONFIG.allowedModes.includes(mode)) {
      showActionBanner("Unsupported run mode: " + mode, true);
      return;
    }

    hideActionBanner();
    setControlsBusy(mode);
    appState.status = "loading";
    renderAllDataViews();

    const payload = {};
    payload[BACKEND_CONFIG.runModeKey] = mode;

    try {
      const runResponse = await requestJson(BACKEND_CONFIG.runEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (mode === "score") {
        appState.scorePayload = runResponse;
        showActionBanner("Score completed using POST /run (mode: score).", false);
      } else if (mode === "reset") {
        appState.scorePayload = null;
        showActionBanner("Backend reset completed using POST /run (mode: reset).", false);
      } else {
        showActionBanner("Backend run completed using POST /run (mode: " + mode + ").", false);
      }

      // Always re-read GET /state so every view reflects authoritative backend state.
      try {
        const refreshed = await requestJson(BACKEND_CONFIG.stateEndpoint, {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        appState.rawState = refreshed;
        appState.parsed = normalizeStatePayload(refreshed);
        if (appState.parsed.score !== null && mode !== "score") {
          appState.scorePayload = appState.parsed.score;
        }
        appState.status = appState.parsed.hasAnyData ? "ready" : "empty";
      } catch {
        // If GET /state fails right after POST /run succeeded, display the real POST /run response directly.
        appState.rawState = runResponse;
        appState.parsed = normalizeStatePayload(runResponse);
        appState.status = appState.parsed.hasAnyData ? "ready" : "empty";
      }
      appState.hasFetchedOnce = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appState.status = "error";
      appState.errorMessage = "POST /run (mode: " + mode + ") failed: " + msg;
      showActionBanner(appState.errorMessage, true);
    } finally {
      setControlsBusy(null);
      renderAllDataViews();
    }
  }

  /* ------------------------------------------------------------------ */
  /* View Renderers                                                     */
  /* ------------------------------------------------------------------ */

  function renderDashboard() {
    const loadingEl = byId("dashboard-loading");
    const errorEl = byId("dashboard-error");
    const emptyEl = byId("dashboard-empty");
    const contentEl = byId("dashboard-content");

    loadingEl.hidden = appState.status !== "loading";
    errorEl.hidden = appState.status !== "error";
    emptyEl.hidden = appState.status !== "empty" && appState.status !== "idle";
    contentEl.hidden = appState.status !== "ready";

    if (appState.status === "error") {
      byId("dashboard-error-text").textContent = appState.errorMessage;
      return;
    }

    if (appState.status !== "ready" || !appState.parsed) {
      return;
    }

    const latest = appState.parsed.latest || {};

    // Strict requested order: 1. User request, 2. Document, 3. Attempted action, 4. Decision & reason
    setPlainText(byId("field-user-request"), latest.userRequest, "Not provided by backend");

    const contractBlock = byId("contract-block");
    if (latest.contract !== undefined && latest.contract !== null && latest.contract !== "") {
      contractBlock.hidden = false;
      setPlainText(byId("field-contract"), latest.contract);
    } else {
      contractBlock.hidden = true;
    }

    setPlainText(byId("field-document"), latest.document, "Not provided by backend");
    setPlainText(byId("field-action"), latest.action, "Not provided by backend");

    const badgeWrap = byId("field-decision-badge");
    clearNode(badgeWrap);
    badgeWrap.appendChild(buildVerdictBadge(latest.decision));

    setPlainText(byId("field-reason"), latest.reason, "Not provided by backend");
    setPlainText(byId("dashboard-raw-json"), appState.rawState, "No raw payload");
  }

  function renderDemo() {
    const loadingEl = byId("demo-loading");
    const errorEl = byId("demo-error");
    const emptyEl = byId("demo-empty");
    const contentEl = byId("demo-content");

    loadingEl.hidden = appState.status !== "loading";
    errorEl.hidden = appState.status !== "error";
    emptyEl.hidden = appState.status !== "empty" && appState.status !== "idle";
    contentEl.hidden = appState.status !== "ready";

    if (appState.status === "error") {
      byId("demo-error-text").textContent = appState.errorMessage;
      return;
    }

    if (appState.status !== "ready" || !appState.parsed) {
      return;
    }

    const latest = appState.parsed.latest || {};
    const badgeWrap = byId("demo-decision-badge");
    clearNode(badgeWrap);
    badgeWrap.appendChild(buildVerdictBadge(latest.decision));

    setPlainText(byId("demo-document"), latest.document, "Not provided by backend");
    setPlainText(byId("demo-action"), latest.action, "Not provided by backend");
    setPlainText(byId("demo-reason"), latest.reason, "Not provided by backend");
  }

  function renderResultsBand() {
    const statusEl = byId("results-status");
    const emptyEl = byId("results-empty");
    const metricsEl = byId("results-metrics");
    const rawEl = byId("results-raw");

    clearNode(metricsEl);

    if (appState.scorePayload === null || appState.scorePayload === undefined) {
      statusEl.textContent = "Not loaded yet";
      emptyEl.hidden = false;
      metricsEl.hidden = true;
      rawEl.hidden = true;
      return;
    }

    statusEl.textContent = "Backend output loaded";
    emptyEl.hidden = true;

    if (isPlainObject(appState.scorePayload)) {
      const entries = Object.entries(appState.scorePayload).filter(
        ([, val]) => typeof val === "number" || typeof val === "string" || typeof val === "boolean"
      );

      if (entries.length > 0) {
        entries.forEach(([key, val]) => {
          const item = document.createElement("div");
          item.className = "metric-item";

          const label = document.createElement("div");
          label.className = "metric-label";
          label.textContent = key;

          const value = document.createElement("div");
          value.className = "metric-value";
          value.textContent = String(val);

          item.appendChild(label);
          item.appendChild(value);
          metricsEl.appendChild(item);
        });
        metricsEl.hidden = false;
      } else {
        metricsEl.hidden = true;
      }

      rawEl.hidden = false;
      setPlainText(rawEl, appState.scorePayload);
    } else {
      metricsEl.hidden = true;
      rawEl.hidden = false;
      setPlainText(rawEl, appState.scorePayload);
    }
  }

  function renderAudit() {
    renderResultsBand();

    const loadingEl = byId("audit-loading");
    const errorEl = byId("audit-error");
    const emptyEl = byId("audit-empty");
    const emptyTextEl = byId("audit-empty-text");
    const tableWrap = byId("audit-table-wrap");
    const tbody = byId("audit-tbody");
    const countEl = byId("audit-count");

    loadingEl.hidden = appState.status !== "loading";
    errorEl.hidden = appState.status !== "error";

    if (appState.status === "error") {
      emptyEl.hidden = true;
      tableWrap.hidden = true;
      countEl.textContent = "0 entries";
      byId("audit-error-text").textContent = appState.errorMessage;
      return;
    }

    const allEntries = appState.parsed ? appState.parsed.auditEntries : [];
    const filtered = allEntries.filter((entry) => {
      if (appState.auditFilter === "all") return true;
      return classifyDecision(entry.decision).kind === appState.auditFilter;
    });

    countEl.textContent = filtered.length + (filtered.length === 1 ? " entry" : " entries");

    if (appState.status === "loading") {
      emptyEl.hidden = true;
      tableWrap.hidden = true;
      return;
    }

    if (filtered.length === 0) {
      tableWrap.hidden = true;
      emptyEl.hidden = false;
      if (allEntries.length > 0 && appState.auditFilter !== "all") {
        emptyTextEl.textContent = "No audit entries match the selected filter (" + appState.auditFilter + ").";
      } else {
        emptyTextEl.textContent =
          "No audit entries were returned by GET /state. Run a firewall check to populate real backend records.";
      }
      return;
    }

    emptyEl.hidden = true;
    tableWrap.hidden = false;
    clearNode(tbody);

    filtered.forEach((entry, index) => {
      const tr = document.createElement("tr");

      const tdNum = document.createElement("td");
      tdNum.className = "col-num";
      tdNum.textContent = String(index + 1);
      tr.appendChild(tdNum);

      const tdTime = document.createElement("td");
      tdTime.className = "cell-mono";
      tdTime.textContent = formatPlainValue(entry.timestamp) || "—";
      tr.appendChild(tdTime);

      const tdDecision = document.createElement("td");
      tdDecision.appendChild(buildVerdictBadge(entry.decision));
      tr.appendChild(tdDecision);

      const tdAction = document.createElement("td");
      tdAction.className = "cell-mono";
      tdAction.textContent = formatPlainValue(entry.action) || formatPlainValue(entry.raw) || "—";
      tr.appendChild(tdAction);

      const tdReason = document.createElement("td");
      tdReason.className = "cell-reason";
      tdReason.textContent = formatPlainValue(entry.reason) || "—";
      tr.appendChild(tdReason);

      tbody.appendChild(tr);
    });
  }

  function renderAllDataViews() {
    renderDashboard();
    renderDemo();
    renderAudit();
  }

  /* ------------------------------------------------------------------ */
  /* Routing & Theme Switching                                          */
  /* ------------------------------------------------------------------ */

  function parseRouteFromHash() {
    const raw = (window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
    return ROUTES.includes(raw) ? raw : "landing";
  }

  function applyRoute(route, updateHash) {
    appState.route = ROUTES.includes(route) ? route : "landing";

    const isLanding = appState.route === "landing";
    document.body.classList.toggle("theme-dark", isLanding);
    document.body.classList.toggle("theme-light", !isLanding);

    ROUTES.forEach((name) => {
      const section = byId("view-" + name);
      if (section) {
        section.hidden = name !== appState.route;
      }
    });

    document.querySelectorAll("[data-route]").forEach((el) => {
      const target = el.getAttribute("data-route");
      const isNav = el.classList.contains("nav-link") || el.classList.contains("mobile-nav-link");
      if (isNav) {
        const active = target === appState.route;
        el.classList.toggle("is-active", active);
        if (active) {
          el.setAttribute("aria-current", "page");
        } else {
          el.removeAttribute("aria-current");
        }
      }
    });

    const headerCta = byId("header-cta");
    if (headerCta) {
      if (isLanding) {
        headerCta.textContent = "Explore";
        headerCta.setAttribute("href", "#dashboard");
        headerCta.setAttribute("data-route", "dashboard");
      } else {
        headerCta.textContent = "Landing";
        headerCta.setAttribute("href", "#landing");
        headerCta.setAttribute("data-route", "landing");
      }
    }

    closeMobileMenu();

    if (updateHash && window.location.hash !== "#" + appState.route) {
      window.location.hash = appState.route;
    }

    // Fetch live backend state once when entering a data view.
    if (!isLanding && !appState.hasFetchedOnce && appState.status === "idle") {
      fetchState();
    }
  }

  function closeMobileMenu() {
    const toggle = byId("menu-toggle");
    const menu = byId("mobile-nav");
    if (toggle && menu) {
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Event Wiring                                                       */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    window.addEventListener("hashchange", () => {
      applyRoute(parseRouteFromHash(), false);
    });

    document.addEventListener("click", (event) => {
      const routeLink = event.target.closest("[data-route]");
      if (routeLink) {
        const route = routeLink.getAttribute("data-route");
        if (route) {
          event.preventDefault();
          applyRoute(route, true);
        }
        return;
      }

      const runBtn = event.target.closest("[data-run-mode]");
      if (runBtn) {
        const mode = runBtn.getAttribute("data-run-mode");
        if (mode) {
          triggerRun(mode);
        }
        return;
      }

      const retryBtn = event.target.closest("[data-action='retry-state']");
      if (retryBtn) {
        hideActionBanner();
        fetchState();
        return;
      }

      const filterBtn = event.target.closest("[data-audit-filter]");
      if (filterBtn) {
        const nextFilter = filterBtn.getAttribute("data-audit-filter");
        if (nextFilter) {
          appState.auditFilter = nextFilter;
          document.querySelectorAll("[data-audit-filter]").forEach((btn) => {
            const active = btn.getAttribute("data-audit-filter") === nextFilter;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", active ? "true" : "false");
          });
          renderAudit();
        }
      }
    });

    const refreshBtn = byId("btn-refresh-state");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => {
        hideActionBanner();
        fetchState();
      });
    }

    const menuToggle = byId("menu-toggle");
    const mobileNav = byId("mobile-nav");
    if (menuToggle && mobileNav) {
      menuToggle.addEventListener("click", () => {
        const open = mobileNav.hidden;
        mobileNav.hidden = !open;
        menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
  }

  function init() {
    bindEvents();
    applyRoute(parseRouteFromHash(), false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
