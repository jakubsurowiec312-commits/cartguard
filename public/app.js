import { CONFIG } from "./config.js";
import { STAGES, CHECKS, CHECKS_BY_STAGE, SEVERITY_LABEL, checkById, stageById } from "./checks.js";

const STORAGE_KEY = "cartguard.v1";
const EMPTY_RESULT = { status: "", note: "", evidence: "", testedAt: "" };
const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 };

const view = document.getElementById("view");
const tabsEl = document.getElementById("tabs");
const selectEl = document.getElementById("project-select");
const badgeEl = document.getElementById("plan-badge");
const newBtn = document.getElementById("new-project");

let state = loadState();
let tab = "audit";
let stage = STAGES[0].id;
let notice = "";

/* ---------------------------------------------------------------- state --- */

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        licence: parsed.licence && typeof parsed.licence === "object"
          ? { key: "", valid: false, email: "", checkedAt: 0, ...parsed.licence }
          : { key: "", valid: false, email: "", checkedAt: 0 },
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        activeId: parsed.activeId || null,
      };
    }
  } catch (error) {
    console.warn("Could not read saved audits:", error);
  }
  return { licence: { key: "", valid: false, email: "", checkedAt: 0 }, projects: [], activeId: null };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    notice = "Could not save to this browser's storage. Export a backup before closing the tab.";
  }
}

function isPro() {
  return Boolean(state.licence && state.licence.valid);
}

function activeProject() {
  return state.projects.find((project) => project.id === state.activeId) || null;
}

function createProject(data) {
  const now = new Date().toISOString();
  const project = {
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    storeName: String(data.storeName || "").trim(),
    storeUrl: String(data.storeUrl || "").trim(),
    tester: String(data.tester || "").trim(),
    createdAt: now,
    updatedAt: now,
    results: {},
    fixes: {},
  };
  state.projects.unshift(project);
  state.activeId = project.id;
  saveState();
  return project;
}

function ensureResult(project, checkId) {
  if (!project.results[checkId]) project.results[checkId] = { ...EMPTY_RESULT };
  return project.results[checkId];
}

function summarize(project) {
  let pass = 0;
  let fail = 0;
  let na = 0;
  let open = 0;
  const failures = [];
  for (const check of CHECKS) {
    const result = project.results[check.id];
    const status = result ? result.status : "";
    if (status === "pass") pass += 1;
    else if (status === "fail") {
      fail += 1;
      failures.push({ check, result });
    } else if (status === "na") na += 1;
    else open += 1;
  }
  const total = CHECKS.length;
  const applicable = total - na;
  const score = applicable ? Math.round((pass / applicable) * 100) : 0;
  return { pass, fail, na, open, total, applicable, score, done: pass + fail + na, failures };
}

/* -------------------------------------------------------------- helpers --- */

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

function fmtDate(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric" });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function download(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* --------------------------------------------------------------- render --- */

function render() {
  renderChrome();

  const project = activeProject();
  if (!project) {
    view.innerHTML = setupHTML();
    return;
  }

  if (tab === "report") renderReport();
  else if (tab === "ticket") renderTicket();
  else if (tab === "settings") renderSettings();
  else if (tab === "gate") view.innerHTML = gateHTML();
  else renderAudit();
}

function renderChrome() {
  badgeEl.textContent = isPro() ? "Pro" : "Free";
  badgeEl.className = isPro() ? "badge pro" : "badge";

  if (state.projects.length) {
    selectEl.disabled = false;
    selectEl.innerHTML = state.projects
      .map((project) => `<option value="${project.id}"${project.id === state.activeId ? " selected" : ""}>${esc(project.storeName || "Untitled shop")}</option>`)
      .join("");
  } else {
    selectEl.disabled = true;
    selectEl.innerHTML = '<option>No audit yet</option>';
  }

  for (const button of tabsEl.querySelectorAll(".tab")) {
    button.classList.toggle("is-active", button.dataset.tab === tab);
  }
}

function setupHTML() {
  return `<section class="panel">
    <h2>Start an audit</h2>
    <p class="panel-lead">Three fields, then walk your own shop the way a customer does. Nothing leaves this browser.</p>
    <form id="setup-form">
      <label class="field"><span>Shop name</span>
        <input name="storeName" required autocomplete="organization" placeholder="e.g. Nordic Ceramics" />
      </label>
      <label class="field"><span>Shop address</span>
        <input name="storeUrl" autocomplete="url" placeholder="https://your-shop.com" />
      </label>
      <label class="field"><span>Who is testing</span>
        <input name="tester" autocomplete="name" placeholder="Your name" />
      </label>
      <div class="row-actions">
        <button class="btn" type="submit">Create the audit</button>
      </div>
    </form>
    ${notice ? `<p class="msg error">${esc(notice)}</p>` : ""}
  </section>`;
}

function makeCheckCard(project) {
  return (check) => {
    const result = project.results[check.id] || EMPTY_RESULT;
    const stateClass = result.status ? ` is-${result.status}` : "";
    const pressed = (status) => (result.status === status ? ' aria-pressed="true"' : ' aria-pressed="false"');
    return `<article class="check${stateClass}" data-check="${check.id}">
      <div class="check-head">
        <span class="sev sev-${check.severity}">${SEVERITY_LABEL[check.severity]}</span>
        <h3>${esc(check.title)}</h3>
      </div>
      <p class="labeled"><b>Do this:</b> ${esc(check.test)}</p>
      <p class="labeled"><b>Why it matters:</b> ${esc(check.why)}</p>
      <div class="check-actions">
        <button class="status-btn" type="button" data-id="${check.id}" data-status="pass"${pressed("pass")}>Pass</button>
        <button class="status-btn" type="button" data-id="${check.id}" data-status="fail"${pressed("fail")}>Fail</button>
        <button class="status-btn" type="button" data-id="${check.id}" data-status="na"${pressed("na")}>Not applicable</button>
        ${result.status ? `<button class="status-btn" type="button" data-id="${check.id}" data-status="" title="Clear this answer">Clear</button>` : ""}
      </div>
      <details${result.status === "fail" ? " open" : ""}>
        <summary>Note and evidence</summary>
        <label class="field"><span>What you saw</span>
          <textarea data-field="note" data-id="${check.id}" placeholder="e.g. Clicking Add to cart does nothing on this product">${esc(result.note)}</textarea>
        </label>
        <label class="field"><span>Evidence: screenshot link, order number, anything</span>
          <input data-field="evidence" data-id="${check.id}" value="${esc(result.evidence)}" placeholder="https://… or #order-1042" />
        </label>
      </details>
      ${result.testedAt ? `<p class="stamp">Recorded ${esc(fmtDateTime(result.testedAt))}</p>` : ""}
    </article>`;
  };
}

function renderAudit() {
  const project = activeProject();
  const summary = summarize(project);
  const info = stageById(stage) || STAGES[0];
  const percent = Math.round((summary.done / summary.total) * 100);

  const stageButtons = STAGES.map((item) => {
    const counts = CHECKS_BY_STAGE(item.id).reduce(
      (acc, check) => {
        const status = project.results[check.id] ? project.results[check.id].status : "";
        if (status === "pass") acc.pass += 1;
        else if (status === "fail") acc.fail += 1;
        else if (status === "na") acc.na += 1;
        return acc;
      },
      { pass: 0, fail: 0, na: 0 },
    );
    const done = counts.pass + counts.fail + counts.na;
    const totalForStage = CHECKS_BY_STAGE(item.id).length;
    return `<button class="stage-btn${item.id === stage ? " is-active" : ""}" type="button" data-stage="${item.id}">
      ${esc(item.short)} ${esc(item.label)}<span class="mini">${done}/${totalForStage}</span>
    </button>`;
  }).join("");

  view.innerHTML = `<section class="panel">
    <div class="stage-nav">${stageButtons}</div>
    <div class="progress-line">
      <span class="txt" id="prog-text">${summary.pass} passed · ${summary.fail} failed · ${summary.na} n/a · ${summary.open} left</span>
      <span class="bar"><i id="prog-bar" style="width:${percent}%"></i></span>
      <span class="pct" id="prog-pct">${percent}%</span>
    </div>
    <h2>${esc(info.short)} — ${esc(info.label)}</h2>
    <p class="panel-lead">${esc(info.blurb)}</p>
    <div style="margin-top:20px">${CHECKS_BY_STAGE(info.id).map(makeCheckCard(project)).join("")}</div>
  </section>`;
}

function progressHTML(summary) {
  const percent = summary.applicable ? summary.score : 0;
  return `<div class="stats">
    <div class="stat pass"><p class="k">Passed</p><p class="v">${summary.pass}</p></div>
    <div class="stat fail"><p class="k">Failed</p><p class="v">${summary.fail}</p></div>
    <div class="stat"><p class="k">Not applicable</p><p class="v">${summary.na}</p></div>
    <div class="stat"><p class="k">Pass rate</p><p class="v">${percent}%</p></div>
  </div>`;
}

function renderReport() {
  const project = activeProject();
  const summary = summarize(project);
  const sorted = [...summary.failures].sort((a, b) => SEVERITY_ORDER[a.check.severity] - SEVERITY_ORDER[b.check.severity]);
  const pro = isPro();

  const breakdown = STAGES.map((item) => {
    const stageChecks = CHECKS_BY_STAGE(item.id);
    const passed = stageChecks.filter((check) => project.results[check.id] && project.results[check.id].status === "pass").length;
    const failed = stageChecks.filter((check) => project.results[check.id] && project.results[check.id].status === "fail").length;
    return `<div class="sb">
      <h4>${esc(item.short)} ${esc(item.label)}</h4>
      <p class="n">${passed}/${stageChecks.length}</p>
      <small>${failed ? `${failed} failing` : "no failures"}</small>
    </div>`;
  }).join("");

  const rows = sorted.length
    ? sorted.map(({ check, result }) => {
        const fix = project.fixes[check.id];
        return `<tr>
          <td><span class="sev sev-${check.severity}">${SEVERITY_LABEL[check.severity]}</span></td>
          <td><strong>${esc(check.title)}</strong><br /><small style="color:var(--muted)">${esc(stageById(check.stage).label)}</small></td>
          <td class="note">${result.note ? esc(result.note) : "<em>no note</em>"}${result.evidence ? `<span class="evidence">${esc(result.evidence)}</span>` : ""}</td>
          <td>${fix
            ? `<span class="sev sev-pass" style="color:var(--ok);border-color:var(--ok)">Fixed ${esc(fmtDate(fix.at))}</span>`
            : pro
              ? `<button class="status-btn" type="button" data-fix="${check.id}">Mark re-tested</button>`
              : `<span class="hint" style="margin:0">Pro</span>`}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="4" class="note">No failures recorded. That is a good result, and worth re-checking after your next change.</td></tr>`;

  const openCount = summary.open;
  const printBlock = pro
    ? `<button class="btn btn-primary" type="button" id="print-report">Print or save as PDF</button>`
    : lockedBoxHTML(
        "Printing is part of Pro",
        "Your on-screen report stays free. Pro unlocks the printable version, the ticket and the re-test log.",
      );

  view.innerHTML = `<div class="print-head">
      <p style="font-family:var(--serif);font-size:20px">${esc(CONFIG.BRAND)} — checkout path audit</p>
      <p style="font-size:13px;color:#555">${esc(project.storeName)} · ${esc(project.storeUrl)} · ${esc(fmtDate(project.createdAt))}</p>
      <hr />
    </div>
    <section class="panel">
      <h2>${esc(project.storeName || "Untitled shop")}</h2>
      <p class="panel-lead">
        ${project.storeUrl ? `${esc(project.storeUrl)} · ` : ""}tested by ${esc(project.tester || "the shop owner")} on ${esc(fmtDate(project.createdAt))}
        ${project.updatedAt !== project.createdAt ? `, last updated ${esc(fmtDate(project.updatedAt))}` : ""}.
      </p>
      ${progressHTML(summary)}
      ${openCount ? `<p class="hint">${openCount} check${openCount === 1 ? "" : "s"} not answered yet. A report is only as complete as the pass.</p>` : ""}
      <div class="stage-breakdown">${breakdown}</div>
    </section>

    <section class="panel">
      <h2>What needs fixing</h2>
      <p class="panel-lead">Ordered by severity. Any critical item is losing orders today.</p>
      <table class="report">
        <thead><tr><th>Severity</th><th>Check</th><th>What was seen</th><th>Re-test</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="row-actions no-print">${printBlock}</div>
    </section>

    <section class="panel">
      <h2>Sign-off</h2>
      <p class="panel-lead">
        Passed ${summary.pass} of ${summary.applicable} applicable checks
        ${summary.fail ? `, ${summary.fail} still failing` : ", no failures recorded"}.
        Keep this page with the order in which the fixes were made.
      </p>
      <p class="hint">Prepared with ${esc(CONFIG.BRAND)} ${esc(CONFIG.VERSION)}. This is a self-audit record, not a certification.</p>
    </section>`;
}

function renderTicket() {
  const project = activeProject();
  if (!isPro()) {
    view.innerHTML = `<section class="panel">
      <h2>Ticket</h2>
      <p class="panel-lead">Turn the failures into one message your developer or agency can act on.</p>
      ${lockedBoxHTML(
        "The ticket is part of Pro",
        "Pro writes the failures into a short ticket, grouped critical, major and minor, with your notes and evidence already in it.",
      )}
    </section>`;
    return;
  }

  const markdown = ticketMarkdown(project);
  view.innerHTML = `<section class="panel">
    <h2>Ticket for whoever fixes the shop</h2>
    <p class="panel-lead">Copy it into an email or a task. Rewrite the tone if you like, but keep the order.</p>
    <textarea class="code-box" id="ticket-text" spellcheck="false">${esc(markdown)}</textarea>
    <div class="row-actions">
      <button class="btn" type="button" id="copy-ticket">Copy</button>
      <button class="btn btn-ghost" type="button" id="download-ticket">Download as .md</button>
    </div>
    <p class="msg muted" id="ticket-msg"></p>
  </section>`;
}

function renderSettings() {
  const pro = isPro();
  const licenceArea = pro
    ? `<p class="panel-lead">Pro is active${state.licence.email ? ` for ${esc(state.licence.email)}` : ""}${state.licence.source === "manual" ? " (support key)" : ""}.</p>
       <p class="hint">Key ending …${esc(String(state.licence.key).slice(-6))}, checked ${esc(fmtDate(new Date(state.licence.checkedAt || Date.now()).toISOString()))}.</p>
       <div class="row-actions">
         <button class="btn btn-ghost" type="button" id="deactivate">Remove licence from this browser</button>
       </div>`
    : `<p class="panel-lead">Paste the licence key from your Payhip confirmation email.</p>
       <div class="licence-box">
         <input id="licence-key" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" spellcheck="false" aria-label="Licence key" />
         <button class="btn" type="button" id="activate">Unlock Pro</button>
         <p class="msg" id="licence-msg" role="status"></p>
       </div>`;

  view.innerHTML = `<section class="panel">
      <h2>Licence</h2>
      ${licenceArea}
      ${!pro ? `<p class="hint">No key yet? <a href="${esc(CONFIG.PAYHIP_URL)}" target="_blank" rel="noopener">Buy ${esc(CONFIG.BRAND)} for ${esc(CONFIG.PRICE)}</a>. One payment, no subscription.</p>` : ""}
    </section>

    <section class="panel">
      <h2>Your data</h2>
      <p class="panel-lead">Audits live in this browser only. Back them up before clearing site data or changing computer.</p>
      <div class="row-actions">
        <button class="btn btn-ghost" type="button" id="export-data">Export backup</button>
        <button class="btn btn-ghost" type="button" id="import-data">Import backup</button>
        <input type="file" id="import-file" accept="application/json,.json" hidden />
        <button class="btn btn-ghost" type="button" id="wipe-data">Delete everything</button>
      </div>
      <p class="hint">${state.projects.length} audit${state.projects.length === 1 ? "" : "s"} stored, ${state.projects.reduce((sum, project) => sum + Object.values(project.results).filter((result) => result.status).length, 0)} answers recorded.</p>
      ${notice ? `<p class="msg error">${esc(notice)}</p>` : ""}
    </section>

    <section class="panel">
      <h2>About</h2>
      <p class="panel-lead">${esc(CONFIG.BRAND)} ${esc(CONFIG.VERSION)} — a self-audit tool for shop owners. It does not crawl your shop and it is not a certification.</p>
      <p class="hint">Support: <a href="mailto:${esc(CONFIG.SUPPORT_EMAIL)}">${esc(CONFIG.SUPPORT_EMAIL)}</a></p>
    </section>`;
}

function lockedBoxHTML(title, text) {
  return `<div class="locked">
    <h3>${esc(title)}</h3>
    <p>${esc(text)}</p>
    <p style="margin-top:14px"><a class="btn" href="${esc(CONFIG.PAYHIP_URL)}" target="_blank" rel="noopener">Buy for ${esc(CONFIG.PRICE)}</a></p>
    <div class="licence-box">
      <input id="licence-key" placeholder="Already bought? Paste the key" autocomplete="off" spellcheck="false" aria-label="Licence key" />
      <button class="btn btn-ghost" type="button" id="activate">Unlock with a key</button>
      <p class="msg" id="licence-msg" role="status"></p>
    </div>
  </div>`;
}

function gateHTML() {
  return `<section class="panel">
    <h2>Another shop needs Pro</h2>
    <p class="panel-lead">
      The free version keeps one audit at a time. Pro lifts that limit, and it is a single payment, not a subscription.
    </p>
    ${lockedBoxHTML("Unlock unlimited shops", "One payment of " + CONFIG.PRICE + " covers every shop you own or manage, for good.")}
    <div class="row-actions">
      <button class="btn btn-ghost" type="button" data-tab="audit">Back to the current audit</button>
    </div>
  </section>`;
}

/* --------------------------------------------------------------- ticket --- */

function ticketMarkdown(project) {
  const summary = summarize(project);
  const sorted = [...summary.failures].sort((a, b) => SEVERITY_ORDER[a.check.severity] - SEVERITY_ORDER[b.check.severity]);
  const lines = [];

  lines.push(`# Checkout audit — ${project.storeName || "store"}`);
  lines.push("");
  lines.push(`- Store: ${project.storeUrl || "—"}`);
  lines.push(`- Tested by: ${project.tester || "—"}`);
  lines.push(`- Date: ${fmtDate(project.createdAt)}`);
  lines.push(`- Result: ${summary.pass} of ${summary.applicable} applicable checks passed (${summary.fail} failed, ${summary.na} not applicable)`);
  lines.push("");

  if (!sorted.length) {
    lines.push("No failures recorded on this pass. Nothing to fix from this audit.");
  } else {
    lines.push("## Please fix, in this order");
    lines.push("");
    for (const severity of ["critical", "major", "minor"]) {
      const group = sorted.filter((item) => item.check.severity === severity);
      if (!group.length) continue;
      lines.push(`### ${SEVERITY_LABEL[severity]}`);
      lines.push("");
      group.forEach((item, index) => {
        const fix = project.fixes[item.check.id];
        lines.push(`${index + 1}. **${item.check.title}**`);
        lines.push(`   - How to reproduce: ${item.check.test}`);
        if (item.result.note) lines.push(`   - What I saw: ${item.result.note.replace(/\s+/g, " ").trim()}`);
        if (item.result.evidence) lines.push(`   - Evidence: ${item.result.evidence}`);
        lines.push(`   - Status: ${fix ? `marked fixed on ${fmtDate(fix.at)}, needs a re-test` : "open"}`);
      });
      lines.push("");
    }
  }

  const fixedIds = Object.keys(project.fixes || {});
  if (fixedIds.length) {
    lines.push("## Re-test log");
    lines.push("");
    for (const checkId of fixedIds) {
      const check = checkById(checkId);
      const fix = project.fixes[checkId];
      if (!check) continue;
      lines.push(`- ${check.title} — verified ${fmtDate(fix.at)}${fix.note ? ` (${fix.note})` : ""}`);
    }
    lines.push("");
  }

  const passed = CHECKS.filter((check) => project.results[check.id] && project.results[check.id].status === "pass");
  if (passed.length) {
    lines.push("## Already working");
    lines.push("");
    for (const check of passed) lines.push(`- ${check.title}`);
    lines.push("");
  }

  lines.push("---");
  lines.push(`Generated with ${CONFIG.BRAND} ${CONFIG.VERSION}.`);
  return lines.join("\n");
}

/* ------------------------------------------------------------- licence --- */

async function activateLicence(rawKey) {
  const key = String(rawKey || "").trim();
  const message = document.getElementById("licence-msg");
  const button = document.getElementById("activate");
  if (message) {
    message.className = "msg muted";
    message.textContent = "Checking the key…";
  }
  if (button) button.disabled = true;

  try {
    const response = await fetch("/api/licence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    if (data.valid) {
      state.licence = {
        key,
        valid: true,
        email: data.email || "",
        source: data.source || "payhip",
        checkedAt: Date.now(),
      };
      saveState();
      render();
      return;
    }

    const reasons = {
      empty: "Please paste the key from your confirmation email.",
      invalid: "That key does not match a purchase. Check it for typos, including the dashes.",
      wrong_product: "That key belongs to a different product.",
      not_configured: "The licence check is not connected yet. Send a message to support and you will be let in by hand.",
      bad_method: "Something went wrong in the request. Reload the page and try again.",
      rate_limited: "Too many attempts in a minute. Wait a moment and try again.",
      upstream: "Payhip did not answer. Try again in a minute.",
    };
    const text = reasons[data.reason] || "That key could not be verified.";
    state.licence.valid = false;
    saveState();
    const box = document.getElementById("licence-msg");
    if (box) {
      box.className = "msg error";
      box.textContent = text;
    } else {
      notice = text;
      render();
    }
  } catch (error) {
    const box = document.getElementById("licence-msg");
    const text = "Could not reach the licence check. Your connection, or the app is offline. Try again in a moment.";
    if (box) {
      box.className = "msg error";
      box.textContent = text;
    } else {
      notice = text;
      render();
    }
    console.warn("Licence check failed:", error);
  } finally {
    const again = document.getElementById("activate");
    if (again) again.disabled = false;
  }
}

async function revalidateLicence() {
  if (!state.licence.key) return;
  try {
    const response = await fetch("/api/licence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: state.licence.key }),
    });
    if (!response.ok) return;
    const data = await response.json();
    state.licence.valid = Boolean(data.valid);
    if (data.valid) {
      state.licence.checkedAt = Date.now();
      if (data.email) state.licence.email = data.email;
    }
    saveState();
    render();
  } catch (error) {
    // Offline: keep the last known state rather than locking someone out of their own notes.
    console.warn("Could not re-check the licence right now:", error);
  }
}

/* -------------------------------------------------------------- events --- */

tabsEl.addEventListener("click", (event) => {
  const button = event.target.closest(".tab");
  if (!button) return;
  tab = button.dataset.tab;
  notice = "";
  render();
});

selectEl.addEventListener("change", () => {
  state.activeId = selectEl.value;
  saveState();
  notice = "";
  if (tab === "gate") tab = "audit";
  render();
});

newBtn.addEventListener("click", () => {
  if (!isPro() && state.projects.length >= 1) {
    tab = "gate";
    render();
    return;
  }
  state.activeId = null;
  tab = "audit";
  notice = "";
  render();
});

view.addEventListener("submit", (event) => {
  const form = event.target.closest("#setup-form");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const storeName = String(data.get("storeName") || "").trim();
  if (!storeName) return;
  createProject({
    storeName,
    storeUrl: data.get("storeUrl"),
    tester: data.get("tester"),
  });
  tab = "audit";
  stage = STAGES[0].id;
  render();
});

view.addEventListener("click", (event) => {
  const stageButton = event.target.closest("[data-stage]");
  if (stageButton) {
    stage = stageButton.dataset.stage;
    renderAudit();
    return;
  }

  const statusButton = event.target.closest(".status-btn[data-status]");
  if (statusButton) {
    const project = activeProject();
    if (!project) return;
    const { id, status } = statusButton.dataset;
    const result = ensureResult(project, id);
    if (result.status === status) {
      result.status = "";
      result.testedAt = "";
    } else {
      result.status = status;
      result.testedAt = new Date().toISOString();
    }
    project.updatedAt = new Date().toISOString();
    saveState();
    renderAudit();
    return;
  }

  const fixButton = event.target.closest("[data-fix]");
  if (fixButton) {
    const project = activeProject();
    if (!project || !isPro()) return;
    project.fixes[fixButton.dataset.fix] = { at: new Date().toISOString(), note: "" };
    project.updatedAt = new Date().toISOString();
    saveState();
    renderReport();
    return;
  }

  if (event.target.closest("#activate")) {
    const input = document.getElementById("licence-key");
    activateLicence(input ? input.value : "");
    return;
  }

  if (event.target.closest("#deactivate")) {
    if (!window.confirm("Remove the licence from this browser? Your audits stay where they are.")) return;
    state.licence = { key: "", valid: false, email: "", checkedAt: 0 };
    saveState();
    render();
    return;
  }

  if (event.target.closest("#print-report")) {
    if (!isPro()) return;
    window.print();
    return;
  }

  if (event.target.closest("#copy-ticket")) {
    const area = document.getElementById("ticket-text");
    const message = document.getElementById("ticket-msg");
    if (!area || !message) return;
    const done = () => {
      message.className = "msg ok";
      message.textContent = "Copied. Paste it into an email or a task.";
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(area.value).then(done).catch(() => {
        area.select();
        message.className = "msg muted";
        message.textContent = "Select the text and copy it with your keyboard.";
      });
    } else {
      area.select();
      message.className = "msg muted";
      message.textContent = "Select the text and copy it with your keyboard.";
    }
    return;
  }

  if (event.target.closest("#download-ticket")) {
    const project = activeProject();
    if (!project) return;
    const name = (project.storeName || "shop").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    download(`checkout-ticket-${name || "shop"}.md`, ticketMarkdown(project), "text/markdown");
    return;
  }

  if (event.target.closest("#export-data")) {
    download(
      `cartguard-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ app: "cartguard", version: 1, exportedAt: new Date().toISOString(), projects: state.projects }, null, 2),
    );
    return;
  }

  if (event.target.closest("#import-data")) {
    document.getElementById("import-file")?.click();
    return;
  }

  if (event.target.closest("#wipe-data")) {
    if (!window.confirm("Delete every audit stored in this browser? Export a backup first if you need them.")) return;
    state.projects = [];
    state.activeId = null;
    saveState();
    tab = "audit";
    render();
    return;
  }

  const tabButton = event.target.closest("[data-tab]");
  if (tabButton) {
    tab = tabButton.dataset.tab;
    render();
  }
});

view.addEventListener("input", (event) => {
  const field = event.target.closest("[data-field]");
  if (!field) return;
  const project = activeProject();
  if (!project) return;
  const result = ensureResult(project, field.dataset.id);
  result[field.dataset.field] = field.value;
  project.updatedAt = new Date().toISOString();
  saveState();

  const summary = summarize(project);
  const percent = Math.round((summary.done / summary.total) * 100);
  const text = document.getElementById("prog-text");
  const bar = document.getElementById("prog-bar");
  const pct = document.getElementById("prog-pct");
  if (text) text.textContent = `${summary.pass} passed · ${summary.fail} failed · ${summary.na} n/a · ${summary.open} left`;
  if (bar) bar.style.width = `${percent}%`;
  if (pct) pct.textContent = `${percent}%`;
});

view.addEventListener("change", async (event) => {
  const input = event.target.closest("#import-file");
  if (!input || !input.files || !input.files[0]) return;
  try {
    const text = await input.files[0].text();
    const data = JSON.parse(text);
    const projects = Array.isArray(data.projects) ? data.projects : Array.isArray(data) ? data : null;
    if (!projects) throw new Error("No audits found in that file.");
    if (!window.confirm(`Import ${projects.length} audit${projects.length === 1 ? "" : "s"}? This replaces the audits in this browser.`)) return;
    state.projects = projects;
    state.activeId = projects.length ? projects[0].id : null;
    notice = `Imported ${projects.length} audit${projects.length === 1 ? "" : "s"}.`;
    saveState();
    render();
  } catch (error) {
    notice = `That file could not be read: ${error.message}`;
    render();
  }
});

/* ----------------------------------------------------------------- boot --- */

render();
revalidateLicence();
