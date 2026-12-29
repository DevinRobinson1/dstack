#!/usr/bin/env node
// Dstack's own pre-delivery check. Exit 0 means the skill files are ready.
// Structural, not substring: routing rows as (number, name, command) tuples,
// contract sections with five same-line fields, and the canonical stop-rule
// block compared byte for byte between the two files.
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
const problems = [];

const ROUTES = [
  [1, "Intake", "intake"], [2, "Plan", "plan"], [3, "Build", "build"], [4, "Prove", "prove"],
  [5, "Gate", "gate"], [6, "See it", "see"], [7, "Ship", "ship"], [8, "Watch", "watch"], [9, "Retro", "retro"],
];
const STAGES = ROUTES.map((r) => r[2]);
const HEADINGS = ROUTES.map((r) => `## ${r[0]}. ${r[1]}`);
const FIELDS = ["**Who:**", "**Needs:**", "**Produces:**", "**Owner reads:**", "**Stop:**"];
const files = ["SKILL.md", "references/stages.md", "references/pr-evidence.md", "references/class-rule.md", "references/routing.md", "references/triage.md", "references/state.md", "references/retro.md", "references/gate-rules.md"];

for (const f of files) {
  if (!fs.existsSync(path.join(root, f))) problems.push(`${f}: missing`);
}
if (problems.length) report();
for (const f of files) {
  const dashes = (read(f).match(/\u2014/g) || []).length;
  if (dashes) problems.push(`${f}: ${dashes} em dash(es)`);
}

const skill = read("SKILL.md");
const contract = read("references/stages.md");
const evidence = read("references/pr-evidence.md");

// Description: exactly one single-line field, action verb, Use when, strictly under 300.
const fm = skill.split("---")[1] || "";
const descLines = fm.split("\n").filter((l) => /^description:/.test(l));
if (descLines.length !== 1) problems.push(`SKILL.md: expected exactly one single-line description, found ${descLines.length}`);
const desc = (descLines[0] || "").replace(/^description:\s*/, "");
if (desc.length >= 300) problems.push(`SKILL.md: description is ${desc.length} chars, must be under 300`);
if (!/^[A-Z][a-z]+ /.test(desc)) problems.push("SKILL.md: description must start with an action verb");
if (!/Use when/.test(desc)) problems.push("SKILL.md: description needs a Use when clause");
const words = skill.split(/\s+/).filter(Boolean).length;
// 1700, unchanged since Plan 1. Routing and triage were fitted under it by
// moving the state schema to references/state.md, not by moving the number.
// A threshold that moves when it is inconvenient is the defect Plan 7 is about.
if (words > 1700) problems.push(`SKILL.md: ${words} words, limit 1700`);

// Routing table: each row is checked as its (number, name, command) tuple, in order.
const rows = skill.split("\n").filter((l) => /^\|\s*\d+\s*\|/.test(l));
if (rows.length !== ROUTES.length) problems.push(`SKILL.md: routing table has ${rows.length} rows, expected ${ROUTES.length}`);
for (const [num, name, cmd] of ROUTES) {
  const row = rows.find((l) => new RegExp(`^\\|\\s*${num}\\s*\\|`).test(l));
  if (!row) { problems.push(`SKILL.md: routing table has no row ${num}`); continue; }
  const cells = row.split("|").map((c) => c.trim());
  if (cells[2] !== name) problems.push(`SKILL.md: row ${num} is named "${cells[2]}", expected "${name}"`);
  if (cells[3] !== `\`/dstack ${cmd}\``) problems.push(`SKILL.md: row ${num} routes to ${cells[3]}, expected \`/dstack ${cmd}\``);
}

// Contract: every heading, in order; every field on its own line with a value on that line.
let last = -1;
for (let i = 0; i < HEADINGS.length; i++) {
  const h = HEADINGS[i];
  const at = contract.indexOf(h + "\n");
  if (at === -1) { problems.push(`stages.md: missing ${h}`); continue; }
  if (at < last) problems.push(`stages.md: ${h} is out of order`);
  last = at;
  const nextAt = i + 1 < HEADINGS.length ? contract.indexOf(HEADINGS[i + 1] + "\n") : contract.indexOf("\n## Stop rules");
  const section = contract.slice(at, nextAt === -1 ? undefined : nextAt);
  for (const field of FIELDS) {
    const line = section.split("\n").find((l) => l.startsWith(field));
    if (!line) { problems.push(`stages.md: ${h} has no ${field} line`); continue; }
    if (!line.slice(field.length).trim()) problems.push(`stages.md: ${h} ${field} is empty`);
  }
  const stop = (section.split("\n").find((l) => l.startsWith("**Stop:**")) || "").slice("**Stop:**".length).trim();
  if (stop && !/^(S\d|none|see )/.test(stop)) problems.push(`stages.md: ${h} Stop must begin with an S-rule, "none", or "see ": got "${stop.slice(0, 30)}"`);
}

// Stop rules: canonical block, byte-identical in both files, with all six ids and the two load-bearing phrases.
const block = (text, name) => {
  const m = text.match(/<!-- dstack-stop-rules-begin -->\n([\s\S]*?)<!-- dstack-stop-rules-end -->/);
  if (!m) { problems.push(`${name}: no canonical stop-rule block`); return null; }
  return m[1];
};
const a = block(skill, "SKILL.md"), b = block(contract, "stages.md");
if (a !== null && b !== null && a !== b) problems.push("stop-rule block differs between SKILL.md and stages.md");
if (a) {
  for (const id of ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]) if (!a.includes(`**${id} `)) problems.push(`stop rules: ${id} missing from the canonical block`);
  if (!/autoMergeOnPass/.test(a)) problems.push("stop rules: S6 must name autoMergeOnPass");
  if (!/BOTH/.test(a)) problems.push("stop rules: S1 must require BOTH the Codex verdict and the owner's yes");
}

// The triad: pre-flight and pre-delivery sections exist with real content.
for (const heading of ["## Pre-flight", "## Pre-delivery check"]) {
  const at = skill.indexOf(heading + "\n");
  if (at === -1) { problems.push(`SKILL.md: no ${heading} section`); continue; }
  const end = skill.indexOf("\n## ", at + heading.length);
  const body = skill.slice(at + heading.length, end === -1 ? undefined : end);
  if (body.trim().split("\n").filter((l) => l.trim()).length < 3) problems.push(`SKILL.md: ${heading} section is too short to be real`);
}

// The PR template carries every stage line and every required section.
for (const s of STAGES) if (!new RegExp(`^\\s*${s}:`, "m").test(evidence)) problems.push(`pr-evidence.md: Stages block has no line for ${s}`);
for (const section of ["## Claim", "## Evidence is about", "## Stages", "## Baseline proof", "## Proof ledger", "## Acceptance", "## Routing", "## Class", "## Out of scope", "## Deviations from the plan", "## Not verified", "## Risks and prerequisites", "## Rollback"]) {
  // Line anchored: "## Routing-renamed" contains "## Routing" and must not pass.
  if (!new RegExp(`^\\s*${section.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\s*$`, "m").test(evidence)) problems.push(`pr-evidence.md: missing ${section}`);
}

// The state schema lives in its own reference and names every stage; SKILL.md
// keeps only the vocabulary, which is all routing a stage actually needs.
const state = read("references/state.md");
for (const s of STAGES) if (!new RegExp(`"${s}":\\s*\\{`).test(state)) problems.push(`state.md: state file example has no "${s}" entry`);
if (!/`stale`/.test(skill)) problems.push("SKILL.md: state vocabulary must include stale");
if (!/references\/state\.md/.test(skill)) problems.push("SKILL.md: does not point at references/state.md");

// Routing: the policy is data, so the verifier reads the data and not the prose.
// Every tier a rule names must exist in the ladder, every weight must name a
// question the router actually asks, and the bands must climb.
(function routing() {
  const cfgPath = path.join(root, "..", "dstack.config.example.json");
  if (!fs.existsSync(cfgPath)) { problems.push("dstack.config.example.json: missing, routing policy cannot be checked"); return; }
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); }
  catch (e) { problems.push(`dstack.config.example.json: not valid json (${e.message})`); return; }
  const r = cfg.routing;
  if (!r) { problems.push("dstack.config.example.json: no routing block"); return; }

  const providers = Object.keys(require("./jev.cjs").PROVIDERS);
  for (const [block, b] of [["routing", r], ["triage", cfg.triage]]) {
    if (b && b.provider && !providers.includes(b.provider)) problems.push(`${block}: provider "${b.provider}" is not one jev.cjs serves (${providers.join(", ")})`);
  }

  const order = r.ladderOrder || [];
  if (order.length < 2) problems.push("routing: ladderOrder needs at least two tiers");
  for (const t of order) if (!r.tiers || !r.tiers[t]) problems.push(`routing: ladderOrder names "${t}", which tiers does not define`);

  for (const [stage, rule] of Object.entries(r.stages || {})) {
    if (rule.kind === "binary") {
      if (!rule.question) problems.push(`routing: stage ${stage} is binary with no question`);
      if (typeof rule.appliesAtOrAbove !== "number") problems.push(`routing: stage ${stage} has no numeric appliesAtOrAbove`);
      continue;
    }
    for (const key of ["floor", "default", "ceiling"]) {
      if (!rule[key]) { problems.push(`routing: stage ${stage} has no ${key}`); continue; }
      if (!order.includes(rule[key])) problems.push(`routing: stage ${stage}.${key} is "${rule[key]}", not a tier in the ladder`);
    }
    if (rule.floor && rule.ceiling && order.indexOf(rule.ceiling) < order.indexOf(rule.floor))
      problems.push(`routing: stage ${stage} has ceiling "${rule.ceiling}" below floor "${rule.floor}"`);
    if (rule.skipAtOrBelow && !order.includes(rule.skipAtOrBelow)) problems.push(`routing: stage ${stage}.skipAtOrBelow is "${rule.skipAtOrBelow}", not a tier in the ladder`);
    // A default below the floor would make a router failure cheaper than a
    // successful route, which is the one thing routing must never be.
    if (rule.floor && rule.default && order.indexOf(rule.default) < order.indexOf(rule.floor))
      problems.push(`routing: stage ${stage} defaults to "${rule.default}", below its own floor "${rule.floor}": a router failure would buy less than a success`);
  }

  for (const [surface, tier] of Object.entries(r.surfaceFloors || {})) {
    if (surface.startsWith("$")) continue;
    if (!order.includes(tier)) problems.push(`routing: surfaceFloors.${surface} is "${tier}", not a tier in the ladder`);
  }

  // The catalog. A tier no model serves is a stage that can route nowhere, and
  // a price that is a string ranks as unpriced without anyone noticing.
  const models = Object.entries(r.models || {}).filter(([id]) => !id.startsWith("$"));
  if (!models.length) problems.push("routing: the models catalog is empty, so no stage can pick a model");
  const served = new Set();
  for (const [id, m] of models) {
    // An empty serves list is legal and means inert: in the catalog, trusted
    // with nothing, unpickable until a person writes that line. That is the
    // state a newly added model must arrive in.
    // serves is an array (every stage) or an object keyed by stage.
    let lists;
    if (Array.isArray(m.serves)) lists = { "*": m.serves };
    else if (m.serves && typeof m.serves === "object") lists = m.serves;
    else { problems.push(`routing: model ${id} has no serves list`); continue; }
    for (const [stage, tiers] of Object.entries(lists)) {
      if (!Array.isArray(tiers)) { problems.push(`routing: model ${id} serves.${stage} is not a list of tiers`); continue; }
      if (stage !== "*" && stage !== "default" && !(r.stages || {})[stage]) problems.push(`routing: model ${id} names serves.${stage}, which is not a stage`);
      for (const tier of tiers) {
        if (!order.includes(tier)) problems.push(`routing: model ${id} serves "${tier}", not a tier in the ladder`);
        else if (!m.disabled) served.add(tier);
      }
    }
    for (const key of ["in", "out"]) {
      if (m[key] != null && typeof m[key] !== "number") problems.push(`routing: model ${id}.${key} is ${typeof m[key]}, must be a number or null`);
    }
    if ((m.in == null) !== (m.out == null)) problems.push(`routing: model ${id} prices only one side, which cannot be estimated; set both or neither`);
  }
  for (const tier of order) if (!served.has(tier)) problems.push(`routing: no enabled model serves tier "${tier}"`);

  for (const [stage, rule] of Object.entries(r.stages || {})) {
    if (rule.kind === "binary") continue;
    if (rule.pin && !r.models[rule.pin]) problems.push(`routing: stage ${stage} is pinned to "${rule.pin}", which the catalog does not define`);
    if (rule.pin && r.models[rule.pin] && !require("./route.cjs").servesTier(r.models[rule.pin], rule.floor, stage))
      problems.push(`routing: stage ${stage} is pinned to "${rule.pin}", which does not serve that stage's floor "${rule.floor}"`);
    // A stage must say what kind of work it is, or the router cannot tell an
    // agent from a text model and will happily pick one that cannot do the job.
    const kinds = Object.values(r.runners || {}).map((x) => x && x.kind).filter(Boolean);
    if (!rule.needs) problems.push(`routing: stage ${stage} does not declare needs, so the router cannot tell which runners can do its work`);
    else {
      // needs is a list of alternatives, which is how exec.cjs reads it: a
      // runner of ANY listed kind can do the work. So each name must be a real
      // kind (a typo would silently match nothing), and at least one must be a
      // kind some runner declares. Requiring every listed kind to have a runner
      // would make "text or agent" unwritable whenever no text runner ships.
      const listed = Array.isArray(rule.needs) ? rule.needs : [rule.needs];
      for (const k of listed) if (!["text", "agent"].includes(k)) problems.push(`routing: stage ${stage} needs "${k}", which is not a kind (text or agent)`);
      if (!listed.some((k) => kinds.includes(k))) problems.push(`routing: stage ${stage} needs ${listed.join(" or ")}, and no runner declares any of them`);
      // The gate printing "none" is this: every tier in range must have at
      // least one enabled model that both serves it and can do the work.
      const exec = require("./exec.cjs");
      for (let i = order.indexOf(rule.floor); i <= order.indexOf(rule.ceiling); i++) {
        const tier = order[i];
        const any = Object.entries(r.models || {}).some(([id, m]) =>
          !id.startsWith("$") && m && !m.disabled &&
          require("./route.cjs").servesTier(m, tier, stage) &&
          exec.runnerCanDo(m, rule, r));
        if (!any) problems.push(`routing: stage ${stage} at tier "${tier}" has no enabled model that both serves it and can do ${JSON.stringify(rule.needs)} work`);
      }
    }
    if (!rule.typical) { problems.push(`routing: stage ${stage} has no typical shape, so models cannot be ranked on cost`); continue; }
    for (const key of ["in", "out"]) {
      if (typeof rule.typical[key] !== "number") problems.push(`routing: stage ${stage}.typical.${key} is not a number`);
    }
  }

  let prev = -Infinity;
  for (const b of r.bands || []) {
    if (!order.includes(b.tier)) problems.push(`routing: a band names tier "${b.tier}", not in the ladder`);
    if (b.upTo <= prev) problems.push(`routing: bands must climb, ${b.upTo} follows ${prev}`);
    prev = b.upTo;
  }

  // Every weighted name must be a question the router asks, or it silently
  // contributes nothing and the index quietly means something else.
  let asked = new Set();
  try {
    const route = require("./route.cjs");
    for (const set of Object.values(route.QUESTION_SETS)) for (const k of Object.keys(set)) asked.add(k);
  } catch (e) { problems.push(`route.cjs: does not load (${e.message})`); }
  for (const name of Object.keys(r.weights || {})) {
    if (name.startsWith("$")) continue;
    if (!asked.has(name)) problems.push(`routing: weights name "${name}", which no question asks`);
  }
  for (const [stage, rule] of Object.entries(r.stages || {})) {
    if (rule.kind === "binary" && rule.question && !asked.has(rule.question))
      problems.push(`routing: stage ${stage} decides on "${rule.question}", which no question asks`);
  }
})();

// The skill must tell the reader where the routing contract lives.
if (!/references\/routing\.md/.test(skill)) problems.push("SKILL.md: does not point at references/routing.md");
if (!/references\/triage\.md/.test(skill)) problems.push("SKILL.md: does not point at references/triage.md");
if (!/references\/retro\.md/.test(skill)) problems.push("SKILL.md: does not point at references/retro.md");

// Retro: the refusal has to be real, not described. The minimums must be
// numbers, and the pure function must actually withhold a finding below them.
(function retro() {
  const cfgPath = path.join(root, "..", "dstack.config.example.json");
  if (!fs.existsSync(cfgPath)) return;
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch { return; }
  const t = cfg.retro;
  if (!t) { problems.push("dstack.config.example.json: no retro block"); return; }
  if (!Number.isInteger(t.minPerGroup) || t.minPerGroup < 2) problems.push("retro: minPerGroup must be an integer of at least 2");
  if (typeof t.minDifference !== "number" || t.minDifference < 0 || t.minDifference > 1) problems.push("retro: minDifference must be a proportion between 0 and 1");
  if (!Number.isInteger(t.minPairs) || t.minPairs < 2) problems.push("retro: minPairs must be an integer of at least 2");
  const contract = read("references/retro.md");
  if (!/not a significance test/i.test(contract)) problems.push("retro.md: must say plainly that this is not a significance test");
  if (!/does not carry its sample count is not a finding/.test(contract)) problems.push("retro.md: does not state the refusal");
  try {
    const mod = require("./retro.cjs");
    // Four rows against a minimum of twelve must withhold, whatever else changes.
    const rows = [];
    for (let i = 0; i < 4; i++) { rows.push({ t: "decision", pr: i, head: `h${i}`, stage: "build", tier: "skim", model: "m" }, { t: "outcome", pr: i, head: `h${i}`, blocked: true }); }
    for (let i = 10; i < 40; i++) { rows.push({ t: "decision", pr: i, head: `h${i}`, stage: "build", tier: "deep", model: "m" }, { t: "outcome", pr: i, head: `h${i}`, blocked: false }); }
    const res = mod.fit(rows, { retro: t });
    const f = res.findings.find((x) => /tier a change was built at/.test(x.question));
    if (!f || f.enough !== false) problems.push("retro: fit() reported on a group below minPerGroup, which S9 forbids");
    for (const x of res.findings) if (typeof x.n !== "number") problems.push("retro: fit() emitted a finding with no sample count");
    // The defect this check exists for: Retro was merged as a reader with no
    // writer. Every row type it reads must have a contract that produces it,
    // or the question that row answers is unanswerable and nobody notices,
    // because the report says "not enough evidence yet" either way.
    // The message says stages.md, so the check reads stages.md. Concatenating
    // pr-evidence.md let the producer live somewhere the message forbids,
    // which is the same defect one level up: a rule stated but not enforced.
    const contracts = read("references/stages.md");
    for (const type of mod.TYPES) {
      // A quoted path (`node "<skill>/scripts/retro.cjs" --record ...`) names the producer too.
      if (!new RegExp(`retro\\.cjs"? --record ${type}\\b`).test(contracts))
        problems.push(`retro: nothing produces a "${type}" row. A contract in stages.md must name "retro.cjs --record ${type}", or the questions it feeds can never be answered.`);
      // A sixth row type added without required fields is this class returning
      // under a new name, so the schema is required to keep pace with TYPES.
      const req = mod.ROW_SCHEMA[type] && mod.ROW_SCHEMA[type].required;
      if (!req || typeof req !== "object" || !Object.keys(req).length || !Object.values(req).every((v) => ["string", "number", "boolean"].includes(v)))
        problems.push(`retro: row type "${type}" declares no required fields, so an unusable row of that type can be written`);
    }
  } catch (e) { problems.push(`retro.cjs: does not load (${e.message})`); }
})();

// A routing invocation without --head writes an artifact Retro cannot
// attribute, so the decision is silently dropped from every rate.
for (const m of (read("references/stages.md").match(/route\.cjs --stage \w+[^`]*/g) || [])) {
  if (!/--head/.test(m)) problems.push(`stages.md: "${m.trim()}" does not pass --head, so its artifact cannot be attributed to a commit`);
}

// The router naming a model and something running it are different things.
// Without a contract that executes, routing is advice and the stage runs
// whatever it always ran, which is how a catalog of unreachable models went
// unnoticed.
if (!/exec\.cjs/.test(read("references/stages.md")))
  problems.push("exec: no contract names exec.cjs, so nothing runs the model the router picks");

// Dstack does not use the Vercel AI Gateway. Jev is TypeSafe direct and every
// runner is a command line. The gateway's endpoint, key, model id and runner
// name must not come back through a script, a contract or the example config,
// because a second route to Jev is how two configs came to pair one provider's
// key with the other's model id. Test files are exempt: one asserts the refusal.
// So is this file, which has to spell the pattern to look for it.
(function noGateway() {
  const banned = /ai-gateway\.vercel\.sh|AI_GATEWAY_API_KEY|typesafe-ai\/jev|"runner"\s*:\s*"gateway"/;
  const scripts = fs.readdirSync(path.join(root, "scripts"))
    .filter((f) => f.endsWith(".cjs") && !f.endsWith(".test.cjs") && f !== "verify.cjs").map((f) => `scripts/${f}`);
  const targets = files.concat(scripts).map((f) => [f, path.join(root, f)])
    .concat([["README.md", path.join(root, "..", "README.md")], ["dstack.config.example.json", path.join(root, "..", "dstack.config.example.json")]]);
  for (const [name, p] of targets) {
    if (!fs.existsSync(p)) continue;
    const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
    const at = lines.findIndex((l) => banned.test(l));
    if (at !== -1) problems.push(`${name}:${at + 1}: names the Vercel AI Gateway (${lines[at].match(banned)[0]}), which dstack no longer uses`);
  }
})();

// Triage: thresholds must be numbers in range, and the invariant has to be
// stated where a reader of the contract will hit it.
(function triage() {
  const cfgPath = path.join(root, "..", "dstack.config.example.json");
  if (!fs.existsSync(cfgPath)) return;
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch { return; }
  const t = cfg.triage;
  if (!t) { problems.push("dstack.config.example.json: no triage block"); return; }
  const ranges = [
    ["infra.treatAsInfraAtOrAbove", t.infra && t.infra.treatAsInfraAtOrAbove],
    ["findings.inScopeAtOrAbove", t.findings && t.findings.inScopeAtOrAbove],
    ["findings.guardedAtOrAbove", t.findings && t.findings.guardedAtOrAbove],
    ["progress.sameIdeaAtOrAbove", t.progress && t.progress.sameIdeaAtOrAbove],
    ["classHits.rankAtOrAbove", t.classHits && t.classHits.rankAtOrAbove],
    ["plan.requireAtOrAbove", t.plan && t.plan.requireAtOrAbove],
  ];
  for (const [name, v] of ranges) {
    if (typeof v !== "number") problems.push(`triage: ${name} is not a number`);
    else if (v < 0 || v > 1) problems.push(`triage: ${name} is ${v}, must be a probability between 0 and 1`);
  }
  for (const [name, v] of [["findings.maxFindings", t.findings && t.findings.maxFindings], ["classHits.maxHits", t.classHits && t.classHits.maxHits]]) {
    if (!Number.isInteger(v) || v < 1) problems.push(`triage: ${name} must be a positive integer cap`);
  }
  const contract = read("references/triage.md");
  if (!/may only ever add work or add caution/.test(contract)) problems.push("triage.md: does not state the invariant");
  try {
    const mod = require("./triage.cjs");
    const verdicts = new Set();
    for (const v of [0.05, 0.5, 0.95]) verdicts.add(mod.judgePlan(Object.fromEntries(Object.keys(mod.PLAN_QUESTIONS).map((k) => [k, { type: "noul", noul: v }])), {}).verdict);
    for (const bad of ["ready", "approved", "pass"]) if (verdicts.has(bad)) problems.push(`triage: judgePlan can return "${bad}", which would let a reading approve a plan`);
  } catch (e) { problems.push(`triage.cjs: does not load (${e.message})`); }
})();

// Gate rules (8 December 2026): the contract names each rule, the two scripts
// exist and parse, and the two places that route to the contract point at it.
(function gateRules() {
  const p = path.join(root, "references/gate-rules.md");
  if (!fs.existsSync(p)) { problems.push("references/gate-rules.md: missing"); return; }
  const g = read("references/gate-rules.md");
  const need = [
    ["review scope", /judge only what this diff changes/i],
    ["regressions anywhere are in scope", /Regressions anywhere are in scope/],
    ["caller list before the gate", /Caller list before the gate/],
    ["follow-up section heading", /## Follow-up tickets \(pre-existing, out of scope\)/],
    ["reviewer reliability: diff pasted in", /Paste the diff into the prompt/],
    ["reviewer reliability: no shell or git", /Reviewers do not run shell or git/],
    ["cap-hit must-fix heading", /## Must-fix before merge/],
    ["cap-hit label", /needs-fix-pass/],
    ["cap-hit report field GROK_LAST_VERDICT", /GROK_LAST_VERDICT/],
    ["cap-hit report field CAP_FINDINGS_ALL_NARROW", /CAP_FINDINGS_ALL_NARROW/],
    ["cap-hit report field OPEN_BLOCKER_CRITICAL_COUNT", /OPEN_BLOCKER_CRITICAL_COUNT/],
    ["cap-hit report field OPEN_SCHEMA_OR_SECURITY_COUNT", /OPEN_SCHEMA_OR_SECURITY_COUNT/],
    ["cap-hit report field CAP_DRAFT", /CAP_DRAFT/],
    ["wall-clock deadline uses date +%s", /date \+%s/],
    ["wall-clock default 45 minutes", /2700 \(45 minutes\)/],
  ];
  for (const [name, re] of need) if (!re.test(g)) problems.push(`gate-rules.md: does not state ${name}`);
  // The written major and scope rules are pinned word for word. Only line
  // endings and whitespace may change without changing the contract.
  const normalize = (text) => text.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  const pins = [
    ["references/gate-rules.md", "A finding is a major only if, left as it is, something goes wrong for a customer, a visitor or the owner: something does not work, shows wrong information, misleads them, or stops them finishing what they came to do. A finding that breaks a safety guarantee is always a major: private data or files reachable by someone who should not reach them, money charged or moved wrongly, sign-in or access checks weakened, or data lost or corrupted. Every major names what goes wrong and for whom. Wording, spacing or style that misleads no one and blocks nothing is a minor. A gap in a test, a test helper, plan wording, docs or a process script is a minor, unless it leaves a safety guarantee unproven or hides a defect of the first kind; then it is a major, and the finding says which."],
    ["references/gate-rules.md", "It blocks if it is a major under section 7."],
    ["references/gate-rules.md", "A lane whose Gate started without that stamp, whether a round was recorded or is still running, started under the earlier rules and finishes under them (every in-scope finding fixed each round, every merge of main a full round)."],
    ["../README.md", "Anything the diff breaks anywhere, including callers in files it does not touch, is in scope, and blocks when it is a major."],
    ["references/pr-evidence.md", "## Majors recorded as minor"],
    ["references/gate-rules.md", "majors take the normal BLOCK path, S3 applies, and the fix commit fixes majors only;"],
    ["references/gate-rules.md", "minors are filed as GitHub issues and listed in the PR body under `## Minors filed after the batch` (pr-evidence.md), not fixed;"],
    ["references/gate-rules.md", "Once the batch is settled (`stages.gate.batch.state` is `none` or `gated`), in the batch round itself and every later numbered round, including one a merge of main forces (the batch is `gated` as soon as the batch round's verdict is in, so its own findings follow these rules whatever its verdict):"],
    ["references/stages.md", "Then answer the four class-rule questions in the PR comment, fix every in-scope finding in the round (majors and minors); once the batch is settled (`stages.gate.batch.state` is `none` or `gated`, which includes the batch round's own BLOCK), majors only (gate-rules.md section 6), then Prove again (which marks Gate `stale` and re-runs), then Gate again."],
    ["references/stages.md", "What Ship accepts from See it, exhaustively: `pass` at the current head with `flows >= 1` and `failed = 0`; or the same carried pass, with the same named source head and merge check; or `not_applicable` with its reason; or `fail`, when every failed flow is a See it minor filed after the batch (gate-rules.md section 6) and the owner's yes at Ship names each one in their own words; or a recorded waiver, where the owner’s yes at Ship names the missing evidence in their own words and the PR Stages block records it."],
    ["references/pr-evidence.md", "## Minors filed after the batch"],
    ["SKILL.md", "Allowed `state` values: `pending`, `done`, `pass`, `block`, `fail`, `skipped`, `not_applicable`, `not_built`, `unknown`, `stale`."],
    ["references/state.md", "Allowed `state` values: `pending`, `done`, `pass`, `block`, `fail`, `skipped`, `not_applicable`, `not_built`, `unknown`, `stale`."],
    ["SKILL.md", "Infra rounds and merge checks do not count as rounds.", true],
    ["references/stages.md", "Infra rounds and merge checks do not count as rounds.", true],
    ["SKILL.md", "A round with no in-scope major is never a comparison where the count did not fall.", true],
    ["references/stages.md", "A round with no in-scope major is never a comparison where the count did not fall.", true],
    ["SKILL.md", "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again, except as `references/state.md` allows after a merge check."],
    ["references/state.md", "A merge of main that `merge-check.cjs` marked `check` sets Prove and Gate to `stale` until Prove and the merge check pass, and sets See it to `stale` only on `SEE_IT: rerun` or `SEE_IT: recheck`."],
    ["references/gate-rules.md", "Only a lane whose `stages.gate.state` is `pass` with `stages.gate.head` equal to the lane head being merged."],
    ["references/gate-rules.md", "Prove in full on the merged head, mutations included."],
    ["references/gate-rules.md", "The merge word covers one head."],
    ["references/stages.md", "`stages.gate.state = pass` at the current head, or, after a merge check whose `SEE_IT` line said `carry`, a pass carried to the merge head that names its source head in `stages.see.carried_from`, and the plan's Flows section."],
    ["references/stages.md", "A run after `SEE_IT: rerun` runs the plan's Flows without deciding applicability again; a run after `SEE_IT: recheck` decides applicability again at the merge head, counting a merge-check reviewer's yes to the visibility question as applies."],
    ["references/stages.md", "after the merge, `node \"<skill>/scripts/retro.cjs\" --record ship pr=N rounds=<numbered rounds: infra rounds and merge checks excluded> minutes=<intake to merge>`, run from the lane root, with `<skill>`"],
    ["references/gate-rules.md", "record `node \"<skill>/scripts/retro.cjs\" --record outcome pr=N head=<merge sha> round=merge majors=0 distinct=0 blocked=false infra=false`, run from the lane root;"],
    ["references/pr-evidence.md", "| block, <majors> majors, merge check at <merge head short sha> turned into round <n>, see comment"],
    ["references/state.md", "`stages.see.failed_flows`: written by See it, the name of each failed flow, one entry per failed flow, so its length equals `failed`."],
    ["references/state.md", "A fail is evidence a merge check can carry only when `filed_minors` names each entry of `failed_flows` exactly once."],
    ["references/gate-rules.md", "See it has evidence only at the lane head: a `pass`, or a `fail` whose `filed_minors` names each of its `failed_flows` exactly once (state.md)."],
    ["references/gate-rules.md", "whenever main changes the config file, matched by its repository path or by a folder above it, without regard to case; whenever that file cannot be placed inside the lane, which includes a file the system reaches through a link (to the file, in a chain, or a folder on its path) and any `--config` path with a `..` part, because main could repoint a link without changing the file;"],
    ["references/gate-rules.md", "including the `git rev-parse --show-toplevel` call that places the config file."],
    ["references/gate-rules.md", "whenever an incoming path is the UI folder (default `client/`), a path inside it, or a folder above it, without regard to case, because a UI folder that is a submodule changes as that one path;"],
    ["references/gate-rules.md", "`./` parts, repeated slashes and a trailing slash name the same folder, `.` names the whole lane, and an absolute path or a path with a `..` part is a usage error."],
    ["references/gate-rules.md", "a revision that does not resolve prints as `<rev> (unresolved)`, and the answer is then `MERGE_CHECK: round`;"],
    ["references/gate-rules.md", "write `$HOME`, not `~`, because a shell does not expand `~` inside the double quotes these commands use"],
    ["references/stages.md", "with `<skill>` the installed skill's directory as gate-rules.md section 5 writes it (`$HOME`, not `~`)."],
    ["references/gate-rules.md", "On `none`: main is already in the lane, so nothing merges and no merge check runs. The gate PASS at the lane head stands, Ship reads See it evidence as usual, and the PR's Gate line says \"merge check not needed, main already in the lane\"."],
    ["references/gate-rules.md", "or, with `none`, `SEE_IT: not checked (main is already in the lane)`;"],
    ["references/pr-evidence.md", "and \"merge check not needed, main already in the lane\" when the script printed `MERGE_CHECK: none`, where no merge check runs."],
    ["references/stages.md", "and `stages.see` with `head`, `flows`, `passed`, `failed`, and `failed_flows`, the name of each failed flow."],
  ];
  for (const [file, sentence, canonical] of pins) {
    if (file === "../README.md" && !fs.existsSync(path.join(root, file))) continue;
    const text = canonical
      ? ((block(read(file), file) || "").split("\n").find((line) => line.startsWith("- **S3 Gate.**")) || "")
      : read(file);
    if (!normalize(text).includes(normalize(sentence)))
      problems.push(`${file}: missing required text: ${sentence}`);
  }
  const mergeScript = path.join(root, "scripts/merge-check.cjs");
  if (!fs.existsSync(mergeScript)) problems.push("scripts/merge-check.cjs: missing");
  else {
    const r = require("child_process").spawnSync(process.execPath, ["--check", mergeScript], { encoding: "utf8" });
    if (r.status !== 0) problems.push(`scripts/merge-check.cjs: node --check failed: ${(r.stderr || "").trim()}`);
  }
  for (const script of ["scripts/reviewer-run.sh", "scripts/cap-draft.sh"]) {
    const f = path.join(root, script);
    if (!fs.existsSync(f)) { problems.push(`${script}: missing`); continue; }
    const r = require("child_process").spawnSync("bash", ["-n", f], { encoding: "utf8" });
    if (r.status !== 0) problems.push(`${script}: bash -n failed: ${(r.stderr || "").trim()}`);
  }
  const rr = fs.existsSync(path.join(root, "scripts/reviewer-run.sh")) ? read("scripts/reviewer-run.sh") : "";
  if (rr && !/date \+%s/.test(rr)) problems.push("reviewer-run.sh: deadline is not measured with date +%s");
  if (rr && /\btimeout\s+[0-9]/.test(rr.replace(/^\s*#.*$/gm, ""))) problems.push("reviewer-run.sh: uses the monotonic timeout command as its deadline");
  for (const [name, text] of [["stages.md", contract], ["SKILL.md", skill], ["pr-evidence.md", evidence]]) {
    if (!/references\/gate-rules\.md/.test(text)) problems.push(`${name}: does not point at references/gate-rules.md`);
  }
})();

function report() {
  if (problems.length) {
    console.error("Dstack skill check FAILED");
    for (const p of problems) console.error("  - " + p);
    process.exit(1);
  }
  console.log(`Dstack skill check OK: ${files.length} files, description ${desc.length} chars, SKILL.md ${words} words, ${ROUTES.length} stages routed and contracted, stop rules identical, routing, triage and retro policy resolve`);
  process.exit(0);
}
report();
