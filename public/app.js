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
const saveNote = document.getElementById("save-note");

let state = loadState();
let tab = "audit";
let stage = STAGES[0].id;
let notice = "";
let highlight = "";
let saveTimer = 0;

/* ---------------------------------------------------------------- state --- */

function blankState() {
  return { licence: { key: "", valid: false, email: "", checkedAt: 0 }, projects: [], activeId: null };
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== "object" || !raw.id) return null;

  const results = {};
  if (raw.results && typeof raw.results === "object") {
    for (const [id, result] of Object.entries(raw.results)) {
      if (!result || typeof result !== "object") continue;
      if (!["pass", "fail", "na"].includes(result.status)) continue;
      if (!checkById(id)) continue;
      results[id] = {
        status: result.status,
        note: String(result.note || ""),
        evidence: String(result.evidence || ""),
        testedAt: String(result.testedAt || ""),
      };
    }
  }

  const fixes = {};
  if (raw.fixes && typeof raw.fixes === "object") {
    for (const [id, fix] of Object.entries(raw.fixes)) {
      if (!fix || typeof fix !== "object" || !fix.at || !checkById(id)) continue;
      fixes[id] = { at: String(fix.at), note: String(fix.note || "") };
    }
  }

  const now = new Date().toISOString();
  return {
    id: String(raw.id),
    storeName: String(raw.storeName || "").trim(),
    storeUrl: String(raw.storeUrl || "").trim(),
    tester: String(raw.tester || "").trim(),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || raw.createdAt || now,
    results,
    fixes,
    example: Boolean(raw.example),
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const projects = Array.isArray(parsed.projects)
        ? parsed.projects.map(normalizeProject).filter(Boolean)
        : [];
      const licence = parsed.licence && typeof parsed.licence === "object"
        ? { key: "", valid: false, email: "", checkedAt: 0, ...parsed.licence }
        : { key: "", valid: false, email: "", checkedAt: 0 };
      return {
        licence,
        projects,
        activeId: projects.some((project) => project.id === parsed.activeId)
          ? parsed.activeId
          : projects.length
            ? projects[0].id
            : null,
      };
    }
  } catch (error) {
    console.warn("Could not read saved audits:", error);
  }
  return blankState();
}

function saveState(report = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (report) flashSaved();
  } catch (error) {
    notice = "Could not save to this browser's storage. Export a backup before closing the tab.";
  }
}

function flashSaved(text = "Saved") {
  if (!saveNote) return;
  saveNote.textContent = text;
  saveNote.classList.add("is-on");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNote.classList.remove("is-on"), 1500);
}

function isPro() {
  return Boolean(state.licence && state.licence.valid);
}

function activeProject() {
  return state.projects.find((project) => project.id === state.activeId) || null;
}

function touch(project) {
  project.updatedAt = new Date().toISOString();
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
    example: Boolean(data.example),
  };
  state.projects.unshift(project);
  state.activeId = project.id;
  saveState(false);
  return project;
}

const EXAMPLE_ANSWERS = {
  p1: ["pass", "Added the same mug twice, the counter went up both times."],
  p2: ["fail", "Clicked Add to cart with no size chosen: nothing happened, no message."],
  p3: ["pass", ""],
  p4: ["pass", "Out of stock item was refused with a clear message."],
  p5: ["pass", ""],
  p6: ["fail", "Delivery cost only appears after the address step."],
  p7: ["na", "This shop does not take promo codes."],
  p8: ["pass", ""],
  c1: ["pass", ""],
  c2: ["pass", ""],
  c3: ["pass", "Changed 1 to 3 and back to 1, totals followed every time."],
  c4: ["pass", ""],
  c5: ["fail", "Shipping is only shown inside checkout, never in the cart."],
  c6: ["na", ""],
  f1: ["pass", "Guest checkout works without an account."],
  f2: ["pass", ""],
  f3: ["pass", ""],
  f4: ["fail", "One generic error at the top of the form, no field is highlighted."],
  f5: ["pass", "Local postcode format accepted."],
  f6: ["pass", ""],
  f7: ["pass", ""],
  f8: ["pass", ""],
  f9: ["pass", ""],
  y1: ["pass", "Ordered the cheapest item, paid by wallet, refunded the same day."],
  y2: ["na", "No test card available from this payment provider."],
  y3: ["pass", "Came back to the confirmation page correctly."],
  y4: ["pass", ""],
  y5: ["fail", "No confirmation email after 40 minutes; it arrived in spam the next day."],
  y6: ["pass", ""],
  y7: ["pass", ""],
};

function createExampleProject() {
  const project = createProject({
    storeName: "Nordic Ceramics (example)",
    storeUrl: "https://example-shop.test",
    tester: "Example audit",
    example: true,
  });
  const stamp = new Date().toISOString();
  for (const [id, [status, note]] of Object.entries(EXAMPLE_ANSWERS)) {
    project.results[id] = { status, note, evidence: "", testedAt: stamp };
  }
  // One fix already verified, so the re-test log is visible in the example.
  project.fixes = { f4: { at: stamp, note: "Theme update, errors now point at the field" } };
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

function sortedFailures(summary) {
  return [...summary.failures].sort(
    (a, b) => SEVERITY_ORDER[a.check.severity] - SEVERITY_ORDER[b.check.severity],
  );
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

function slug(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "shop";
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
      .map((project) => {
        const label = `${esc(project.storeName || "Untitled shop")}${project.example ? " · example" : ""}`;
        return `<option value="${project.id}"${project.id === state.activeId ? " selected" : ""}>${label}</option>`;
      })
      .join("");
  } else {
    selectEl.disabled = true;
    selectEl.innerHTML = "<option>No audit yet</option>";
  }

  for (const button of tabsEl.querySelectorAll(".tab")) {
    button.classList.toggle("is-active", button.dataset.tab === tab);
  }
}

function setupHTML() {
  return `<section class="panel">
    <h2>Start an audit</h2>
    <p class="panel-lead">
      Three fields, then walk your own shop the way a customer does. Thirty checks, about
      forty to ninety minutes, and everything is saved as you go. Nothing leaves this browser.
    </p>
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
        <button class="btn btn-ghost" type="button" id="load-example">Load an example audit</button>
      </div>
    </form>
    <p class="hint">
      The example is a finished audit with invented notes, so you can see the report and the ticket
      before you test your own shop. Delete it whenever you like.
    </p>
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
    const stageChecks = CHECKS_BY_STAGE(item.id);
    const done = stageChecks.filter((check) => {
      const result = project.results[check.id];
      return result && result.status;
    }).length;
    return `<button class="stage-btn${item.id === stage ? " is-active" : ""}" type="button" data-stage="${item.id}">
      ${esc(item.short)} ${esc(item.label)}<span class="mini">${done}/${stageChecks.length}</span>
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
    <div class="jump-bar">
      <p class="hint">${summary.open ? `${summary.open} check${summary.open === 1 ? "" : "s"} still unanswered in this audit.` : "Every check has an answer. The report is ready."}</p>
      ${summary.open ? `<button class="link-btn" type="button" id="jump-unanswered">Go to the first unanswered check</button>` : `<button class="link-btn" type="button" data-tab="report">Open the report</button>`}
    </div>
  </section>`;

  if (highlight) {
    const target = view.querySelector(`[data-check="${highlight}"]`);
    if (target) {
      target.classList.add("is-highlight");
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    highlight = "";
  }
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

function verdictFor(summary) {
  const critical = summary.failures.filter((item) => item.check.severity === "critical").length;
  if (summary.done === 0) {
    return { tone: "", title: "Nothing recorded yet.", text: "Work through the audit and this page fills itself in." };
  }
  if (critical) {
    return {
      tone: "is-bad",
      title: `${critical} critical ${critical === 1 ? "problem" : "problems"} found.`,
      text: "These lose orders today. Fix them before the next promotion, then re-test and mark them here.",
    };
  }
  if (summary.fail) {
    return {
      tone: "is-warn",
      title: `${summary.fail} ${summary.fail === 1 ? "item needs" : "items need"} attention.`,
      text: "Nothing critical, but each of these makes the path harder than it should be.",
    };
  }
  if (summary.open) {
    return {
      tone: "",
      title: "Nothing failing so far.",
      text: `${summary.open} checks are still unanswered. Finish them before you trust the result.`,
    };
  }
  return {
    tone: "",
    title: "Clean pass.",
    text: "Every applicable check passed. Repeat the audit after the next theme, payment or shipping change.",
  };
}

function renderReport() {
  const project = activeProject();
  const summary = summarize(project);
  const failures = sortedFailures(summary);
  const pro = isPro();
  const verdict = verdictFor(summary);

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

  const topFixes = failures.length
    ? `<section class="panel">
        <h2>Fix these first</h2>
        <p class="panel-lead">The short version, in the order that recovers the most orders per hour of work.</p>
        <ol class="topfix">
          ${failures.slice(0, 3).map(({ check, result }) => `<li>
            <div>
              <b>${esc(check.title)}</b>
              <small>${esc(SEVERITY_LABEL[check.severity])} · ${esc(stageById(check.stage).label)}${result.note ? ` · ${esc(result.note.slice(0, 120))}` : ""}</small>
            </div>
          </li>`).join("")}
        </ol>
      </section>`
    : "";

  const rows = failures.length
    ? failures.map(({ check, result }) => {
        const fix = project.fixes[check.id];
        let fixCell = `<span class="hint" style="margin:0">Pro</span>`;
        if (fix) {
          fixCell = `<span class="sev" style="color:var(--ok);border-color:var(--ok)">Fixed ${esc(fmtDate(fix.at))}</span>
            <div class="fix-note">
              <input data-fixnote="${check.id}" value="${esc(fix.note)}" placeholder="How it was fixed" aria-label="How it was fixed" />
              <button class="link-btn" type="button" data-unfix="${check.id}">undo</button>
            </div>`;
        } else if (pro) {
          fixCell = `<button class="status-btn" type="button" data-fix="${check.id}">Mark re-tested</button>`;
        }
        return `<tr>
          <td><span class="sev sev-${check.severity}">${SEVERITY_LABEL[check.severity]}</span></td>
          <td><strong>${esc(check.title)}</strong><br /><small style="color:var(--muted)">${esc(stageById(check.stage).label)}</small></td>
          <td class="note">${result.note ? esc(result.note) : "<em>no note</em>"}${result.evidence ? `<span class="evidence">${esc(result.evidence)}</span>` : ""}</td>
          <td>${fixCell}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="4" class="note">No failures recorded. That is a good result, and worth re-checking after your next change.</td></tr>`;

  const printBlock = pro
    ? `<button class="btn btn-primary" type="button" id="print-report">Print or save as PDF</button>`
    : lockedBoxHTML(
        "Printing is part of Pro",
        "The on-screen report stays free. Pro unlocks the printable version, the ticket, the re-test log and CSV export.",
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
      <div class="verdict${verdict.tone ? ` ${verdict.tone}` : ""}">
        <strong>${esc(verdict.title)}</strong>
        <p>${esc(verdict.text)}</p>
      </div>
      ${summary.open ? `<p class="hint">${summary.open} check${summary.open === 1 ? "" : "s"} not answered yet. A report is only as complete as the pass.</p>` : ""}
      <div class="stage-breakdown">${breakdown}</div>
    </section>

    ${topFixes}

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

  const answered = state.projects.reduce(
    (sum, project) => sum + Object.values(project.results).filter((result) => result.status).length,
    0,
  );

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
        ${pro ? `<button class="btn btn-ghost" type="button" id="export-csv">Export answers as CSV</button>` : ""}
        <button class="btn btn-ghost" type="button" id="wipe-data">Delete everything</button>
      </div>
      <p class="hint">${state.projects.length} audit${state.projects.length === 1 ? "" : "s"} stored, ${answered} answers recorded.</p>
      ${notice ? `<p class="msg error">${esc(notice)}</p>` : ""}
    </section>

    <section class="panel">
      <h2>About</h2>
      <p class="panel-lead">${esc(CONFIG.BRAND)} ${esc(CONFIG.VERSION)} — a self-audit tool for shop owners. It does not crawl your shop and it is not a certification.</p>
      <p class="hint">Support: <a href="mailto:${esc(CONFIG.SUPPORT_EMAIL)}">${esc(CONFIG.SUPPORT_EMAIL)}</a></p>
      <p class="hint"><a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms of the licence</a></p>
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
  const failures = sortedFailures(summary);
  const lines = [];

  lines.push(`# Checkout audit — ${project.storeName || "store"}`);
  lines.push("");
  lines.push(`- Store: ${project.storeUrl || "—"}`);
  lines.push(`- Tested by: ${project.tester || "—"}`);
  lines.push(`- Date: ${fmtDate(project.createdAt)}`);
  lines.push(`- Result: ${summary.pass} of ${summary.applicable} applicable checks passed (${summary.fail} failed, ${summary.na} not applicable)`);
  lines.push("");

  if (!failures.length) {
    lines.push("No failures recorded on this pass. Nothing to fix from this audit.");
  } else {
    lines.push("## Please fix, in this order");
    lines.push("");
    for (const severity of ["critical", "major", "minor"]) {
      const group = failures.filter((item) => item.check.severity === severity);
      if (!group.length) continue;
      lines.push(`### ${SEVERITY_LABEL[severity]}`);
      lines.push("");
      group.forEach((item, index) => {
        const fix = project.fixes[item.check.id];
        lines.push(`${index + 1}. **${item.check.title}**`);
        lines.push(`   - How to reproduce: ${item.check.test}`);
        if (item.result.note) lines.push(`   - What I saw: ${item.result.note.replace(/\s+/g, " ").trim()}`);
        if (item.result.evidence) lines.push(`   - Evidence: ${item.result.evidence}`);
        lines.push(`   - Status: ${fix ? `verified fixed on ${fmtDate(fix.at)}${fix.note ? ` (${fix.note})` : ""}` : "open"}`);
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

/* ------------------------------------------------------------------ csv --- */

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportCsv(project) {
  const rows = [["Stage", "Severity", "Check", "Status", "Note", "Evidence", "Tested at", "Re-tested at"]];
  for (const check of CHECKS) {
    const result = project.results[check.id];
    const fix = project.fixes[check.id];
    const status = result && result.status
      ? (result.status === "na" ? "not applicable" : result.status)
      : "not answered";
    rows.push([
      stageById(check.stage).label,
      SEVERITY_LABEL[check.severity],
      check.title,
      status,
      result ? result.note : "",
      result ? result.evidence : "",
      result ? result.testedAt : "",
      fix ? fix.at : "",
    ]);
  }
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  download(`cartguard-${slug(project.storeName)}.csv`, `\ufeff${csv}`, "text/csv;charset=utf-8");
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
      saveState(false);
      notice = "";
      render();
      flashSaved("Pro unlocked");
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
    saveState(false);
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
    const wasPro = state.licence.valid;
    state.licence.valid = Boolean(data.valid);
    if (data.valid) {
      state.licence.checkedAt = Date.now();
      if (data.email) state.licence.email = data.email;
    }
    saveState(false);
    if (wasPro !== state.licence.valid) {
      render();
      flashSaved(state.licence.valid ? "Licence confirmed" : "Licence no longer valid");
    }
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
  saveState(false);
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
  notice = "";
  render();
  flashSaved("Audit created");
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
    touch(project);
    saveState();
    renderAudit();
    return;
  }

  const fixButton = event.target.closest("[data-fix]");
  if (fixButton) {
    const project = activeProject();
    if (!project || !isPro()) return;
    project.fixes[fixButton.dataset.fix] = { at: new Date().toISOString(), note: "" };
    touch(project);
    saveState();
    renderReport();
    return;
  }

  const unfixButton = event.target.closest("[data-unfix]");
  if (unfixButton) {
    const project = activeProject();
    if (!project || !isPro()) return;
    delete project.fixes[unfixButton.dataset.unfix];
    touch(project);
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
    saveState(false);
    render();
    return;
  }

  if (event.target.closest("#print-report")) {
    if (!isPro()) return;
    window.print();
    return;
  }

  if (event.target.closest("#load-example")) {
    if (!isPro() && state.projects.length >= 1) {
      tab = "gate";
      render();
      return;
    }
    createExampleProject();
    tab = "audit";
    stage = STAGES[0].id;
    render();
    flashSaved("Example loaded");
    return;
  }

  if (event.target.closest("#jump-unanswered")) {
    const project = activeProject();
    if (!project) return;
    const next = CHECKS.find((check) => {
      const result = project.results[check.id];
      return !result || !result.status;
    });
    if (!next) return;
    stage = next.stage;
    highlight = next.id;
    renderAudit();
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
    download(`checkout-ticket-${slug(project.storeName)}.md`, ticketMarkdown(project), "text/markdown");
    return;
  }

  if (event.target.closest("#export-data")) {
    download(
      `cartguard-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ app: "cartguard", version: 1, exportedAt: new Date().toISOString(), projects: state.projects }, null, 2),
    );
    return;
  }

  if (event.target.closest("#export-csv")) {
    const project = activeProject();
    if (!project || !isPro()) return;
    exportCsv(project);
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
    saveState(false);
    tab = "audit";
    notice = "";
    render();
    return;
  }

  const tabButton = event.target.closest("[data-tab]");
  if (tabButton) {
    tab = tabButton.dataset.tab;
    render();
  }
});

view.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const input = event.target.closest("#licence-key");
  if (!input) return;
  event.preventDefault();
  activateLicence(input.value);
});

view.addEventListener("input", (event) => {
  const field = event.target.closest("[data-field]");
  const fixNote = event.target.closest("[data-fixnote]");
  const project = activeProject();
  if (!project) return;

  if (fixNote) {
    const fix = project.fixes[fixNote.dataset.fixnote];
    if (!fix) return;
    fix.note = fixNote.value;
    touch(project);
    saveState();
    return;
  }

  if (!field) return;
  const result = ensureResult(project, field.dataset.id);
  result[field.dataset.field] = field.value;
  touch(project);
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
    const raw = Array.isArray(data.projects) ? data.projects : Array.isArray(data) ? data : null;
    if (!raw) throw new Error("No audits found in that file.");
    const projects = raw.map(normalizeProject).filter(Boolean);
    if (!projects.length) throw new Error("That file has no readable audits.");
    if (!window.confirm(`Import ${projects.length} audit${projects.length === 1 ? "" : "s"}? This replaces the audits in this browser.`)) return;
    state.projects = projects;
    state.activeId = projects[0].id;
    notice = `Imported ${projects.length} audit${projects.length === 1 ? "" : "s"}.`;
    saveState(false);
    tab = "audit";
    render();
    flashSaved("Imported");
  } catch (error) {
    notice = `That file could not be read: ${error.message}`;
    render();
  }
});

window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY) return;
  state = loadState();
  render();
  flashSaved("Synced from another tab");
});

/* ----------------------------------------------------------------- boot --- */

render();
revalidateLicence();
