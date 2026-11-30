// Report templates. One audit, read three ways: a one-page summary for the
// owner, the full findings for whoever fixes the shop, and a checklist that
// records what was tested and when. Each one prints on its own.
import { CHECKS_BY_STAGE, STAGES, SEVERITY_LABEL, checkById, stageById } from "./checks.js";

export const REPORT_TEMPLATES = [
  {
    id: "summary",
    label: "Summary",
    blurb: "One page: the score, the verdict and the three fixes that recover the most orders.",
  },
  {
    id: "full",
    label: "Full report",
    blurb: "Every failure with your note, the evidence and the re-test log. This is the one to send.",
  },
  {
    id: "checklist",
    label: "Checklist",
    blurb: "All thirty checks with their answers, as a record of what was tested and when.",
  },
];

const STATUS_LABEL = { pass: "Pass", fail: "Fail", na: "N/A", "": "Not tested" };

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

function stageStats(project) {
  return STAGES.map((item) => {
    const checks = CHECKS_BY_STAGE(item.id);
    const counts = { pass: 0, fail: 0, na: 0, open: 0 };
    for (const check of checks) {
      const result = project.results[check.id];
      const status = result && result.status ? result.status : "";
      if (status === "pass") counts.pass += 1;
      else if (status === "fail") counts.fail += 1;
      else if (status === "na") counts.na += 1;
      else counts.open += 1;
    }
    return { stage: item, checks, total: checks.length, ...counts };
  });
}

/* ---------------------------------------------------------------- pieces --- */

function headerHTML(project, kicker, brand) {
  const meta = [
    project.storeUrl || "",
    `tested by ${project.tester || "the shop owner"}`,
    `on ${fmtDate(project.createdAt)}`,
  ].filter(Boolean);
  if (project.updatedAt && project.updatedAt !== project.createdAt) {
    meta.push(`last updated ${fmtDate(project.updatedAt)}`);
  }
  return `<header class="sheet-head">
      <p class="sheet-kicker">${esc(brand)} — checkout path audit · ${esc(kicker)}</p>
      <h2>${esc(project.storeName || "Untitled shop")}</h2>
      <p class="sheet-meta">${esc(meta.join(" · "))}</p>
    </header>`;
}

function statsHTML(summary) {
  return `<div class="stats">
      <div class="stat pass"><p class="k">Passed</p><p class="v">${summary.pass}</p></div>
      <div class="stat fail"><p class="k">Failed</p><p class="v">${summary.fail}</p></div>
      <div class="stat"><p class="k">Not applicable</p><p class="v">${summary.na}</p></div>
      <div class="stat"><p class="k">Pass rate</p><p class="v">${summary.score}%</p></div>
    </div>`;
}

function verdictHTML(verdict) {
  return `<div class="verdict${verdict.tone ? ` ${verdict.tone}` : ""}">
      <strong>${esc(verdict.title)}</strong>
      <p>${esc(verdict.text)}</p>
    </div>`;
}

function openHintHTML(summary) {
  if (!summary.open) return "";
  const left = `${summary.open} check${summary.open === 1 ? "" : "s"}`;
  return `<p class="hint">${left} not answered yet. A report is only as complete as the pass.</p>`;
}

function breakdownHTML(stats) {
  return `<div class="stage-breakdown">
    ${stats.map(({ stage, pass, fail, na, total }) => {
      const note = fail
        ? `${fail} failing`
        : pass + na === total && total
          ? "no failures"
          : `${total - pass - fail - na} left`;
      return `<div class="sb">
        <h4>${esc(stage.short)} ${esc(stage.label)}</h4>
        <p class="n">${pass}/${total}</p>
        <small>${esc(note)}</small>
      </div>`;
    }).join("")}
  </div>`;
}

function fixedCount(project) {
  return Object.keys(project.fixes || {}).filter((id) => checkById(id)).length;
}

function fixedLineHTML(project, summary) {
  const fixed = fixedCount(project);
  if (!fixed) return "";
  const stillOpen = Math.max(summary.fail - fixed, 0);
  return `<p class="hint">${fixed} of ${summary.fail} ${summary.fail === 1 ? "failure" : "failures"} verified fixed since the first pass${stillOpen ? `, ${stillOpen} still open` : ", none left open"}.</p>`;
}

function topFixesHTML(failures) {
  if (!failures.length) return "";
  return `<section class="panel">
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
    </section>`;
}

function retestHTML(project) {
  const items = Object.keys(project.fixes || {})
    .map((id) => {
      const check = checkById(id);
      const fix = project.fixes[id];
      if (!check) return "";
      return `<li>
        <b>${esc(check.title)}</b>
        <small>verified ${esc(fmtDate(fix.at))}${fix.note ? ` · ${esc(fix.note)}` : ""}</small>
      </li>`;
    })
    .filter(Boolean);
  if (!items.length) return "";
  return `<section class="panel">
      <h2>Re-test log</h2>
      <p class="panel-lead">Fixes you have checked again in the shop, newest record first.</p>
      <ul class="retest">${items.join("")}</ul>
    </section>`;
}

function signoffHTML(summary, brand, version) {
  return `<section class="panel signoff">
      <h2>Sign-off</h2>
      <p class="panel-lead">
        Passed ${summary.pass} of ${summary.applicable} applicable checks${summary.fail ? `, ${summary.fail} still failing` : ", no failures recorded"}.
        ${summary.open ? `${summary.open} check${summary.open === 1 ? "" : "s"} left unanswered.` : ""}
        Keep this page with the order in which the fixes were made.
      </p>
      <p class="hint">Prepared with ${esc(brand)} ${esc(version)}. This is a self-audit record, not a certification.</p>
    </section>`;
}

/* ------------------------------------------------------------- templates --- */

function summaryTemplate({ project, summary, failures, verdict, brand, version }) {
  return `<section class="panel">
      ${headerHTML(project, "summary", brand)}
      ${statsHTML(summary)}
      ${verdictHTML(verdict)}
      ${openHintHTML(summary)}
      ${breakdownHTML(stageStats(project))}
      ${fixedLineHTML(project, summary)}
    </section>
    ${topFixesHTML(failures)}
    ${signoffHTML(summary, brand, version)}`;
}

function fullTemplate({ project, summary, failures, verdict, brand, version, pro }) {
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

  return `<section class="panel">
      ${headerHTML(project, "full report", brand)}
      ${statsHTML(summary)}
      ${verdictHTML(verdict)}
      ${openHintHTML(summary)}
      ${breakdownHTML(stageStats(project))}
      ${fixedLineHTML(project, summary)}
    </section>

    ${topFixesHTML(failures)}

    <section class="panel">
      <h2>What needs fixing</h2>
      <p class="panel-lead">Ordered by severity. Any critical item is losing orders today.</p>
      <table class="report">
        <thead><tr><th>Severity</th><th>Check</th><th>What was seen</th><th>Re-test</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>

    ${retestHTML(project)}
    ${signoffHTML(summary, brand, version)}`;
}

function checklistItemHTML(project, check) {
  const result = project.results[check.id] || { status: "", note: "", evidence: "" };
  const fix = project.fixes[check.id];
  const status = result.status || "";
  return `<li class="cl-item${status ? ` is-${status}` : " is-open"}">
      <span class="cl-status">${STATUS_LABEL[status]}</span>
      <div>
        <b>${esc(check.title)}</b>
        <span class="cl-sev">${esc(SEVERITY_LABEL[check.severity])}</span>
        ${result.note ? `<p>${esc(result.note)}</p>` : ""}
        ${result.evidence ? `<p class="cl-ev">Evidence: ${esc(result.evidence)}</p>` : ""}
        ${fix ? `<p class="cl-fixed">Re-tested ${esc(fmtDate(fix.at))}${fix.note ? ` — ${esc(fix.note)}` : ""}</p>` : ""}
      </div>
    </li>`;
}

function checklistTemplate({ project, summary, verdict, brand, version }) {
  const stages = stageStats(project)
    .map(({ stage, checks, pass, fail, na, total }) => {
      const bits = [`${pass}/${total} passed`];
      if (fail) bits.push(`${fail} failing`);
      if (na) bits.push(`${na} n/a`);
      if (total - pass - fail - na) bits.push(`${total - pass - fail - na} left`);
      return `<div class="cl-stage">
        <h3><span class="cl-num">${esc(stage.short)}</span> ${esc(stage.label)} <span class="mini">${esc(bits.join(" · "))}</span></h3>
        <ul class="cl-list">${checks.map((check) => checklistItemHTML(project, check)).join("")}</ul>
      </div>`;
    })
    .join("");

  return `<section class="panel">
      ${headerHTML(project, "checklist record", brand)}
      ${statsHTML(summary)}
      ${verdictHTML(verdict)}
      ${openHintHTML(summary)}
      ${fixedLineHTML(project, summary)}
      ${stages}
    </section>
    ${signoffHTML(summary, brand, version)}`;
}

export function renderTemplate(id, ctx) {
  if (id === "summary") return summaryTemplate(ctx);
  if (id === "checklist") return checklistTemplate(ctx);
  return fullTemplate(ctx);
}
