#!/usr/bin/env node
// Decide whether merging main needs a merge check or a numbered round.
// Every git call reads the lane in the working directory, never a shell string.
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// A See it fail is evidence only when every failed flow is filed exactly
// once: the filed names are distinct, each is a failed flow, and the counts
// match, so no flow can be filed twice in place of another.
function failFiled(see) {
  const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (!(see.failed >= 1)) return false; // the list lengths below pin it to a whole number
  if (!Array.isArray(see.failed_flows) || see.failed_flows.length !== see.failed) return false;
  if (!Array.isArray(see.filed_minors) || see.filed_minors.length !== see.failed) return false;
  const failed = see.failed_flows.map(text);
  const filed = see.filed_minors.map((e) => (e && text(e.issue) ? text(e.flow) : null));
  if (filed.includes(null)) return false;
  const failedSet = new Set(failed);
  return new Set(filed).size === filed.length && filed.every((n) => failedSet.has(n));
}

// A git path covers a path when it is that path or a folder above it
// (a symlink or a submodule), compared without regard to case.
function covers(gitPath, configPath) {
  const a = gitPath.toLowerCase(), b = configPath.toLowerCase();
  return a === b || b.startsWith(`${a}/`);
}

// The UI folder as git writes a repository path: backslashes are separators,
// and `.` parts, repeated slashes and a trailing slash name the same folder, so
// `./client/`, `client//` and `.\client\` are all `client`. An absolute path or
// a `..` part names no folder inside the lane: null. An empty answer (`.`) is
// the whole lane.
function uiFolder(raw) {
  const s = String(raw).replace(/\\/g, "/");
  if (s.startsWith("/") || /^[A-Za-z]:/.test(s)) return null;
  const parts = s.split("/").filter((p) => p !== "" && p !== ".");
  return parts.includes("..") ? null : parts.join("/");
}

// The config file's repository path, or [] when it cannot be placed in the lane.
// It is placed only when the system reaches it by the path as written: a link
// anywhere on that path (to the file, in a chain, or a folder) places nothing,
// because main could repoint a link without touching the file. A path with a
// `..` part places nothing either: `link/..` can land where the written path
// names, so equal paths would not prove that no link was followed. A failed or
// unreadable git answer throws; the command line makes it a round, as it does
// every other git error.
function configPaths(file, cwd, gitRunner) {
  const r = gitRunner(["rev-parse", "--show-toplevel"]);
  if (!r || !Number.isInteger(r.status) || typeof r.stdout !== "string")
    throw new Error("git did not return a status and text output");
  if (r.status !== 0) throw new Error((r.stderr || "").trim().split(/\r?\n/)[0] || "cannot find the lane top");
  const printed = r.stdout.replace(/\r?\n$/, "");
  if (!printed || /[\r\n]/.test(printed)) throw new Error("unreadable lane top");
  const top = fs.realpathSync.native(printed);
  if (file.split(/[\\/]+/).includes("..")) return [];
  const written = path.resolve(cwd, file);
  const opened = path.isAbsolute(file) ? file : `${cwd}/${file}`;
  let real;
  try { real = fs.realpathSync.native(opened); }
  catch (e) {
    if (e.code !== "ENOENT") return [];
    // A config main adds is placed by its folder, which must be reached without a link too.
    try { real = path.join(fs.realpathSync.native(path.dirname(opened)), path.basename(opened)); } catch { return []; }
  }
  const same = process.platform === "win32" ? real.toLowerCase() === written.toLowerCase() : real === written;
  if (!same) return [];
  const rel = path.relative(top, real);
  if (!rel || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return [];
  return [rel.split(path.sep).join("/")];
}

function decide(gitRunner, opts) {
  const state = opts.state;
  const seeEntry = state && state.stages && state.stages.see;
  const seeState = seeEntry && seeEntry.state;
  let incoming = null;
  const result = {
    laneHead: `${opts.head} (unresolved)`, main: `${opts.main} (unresolved)`,
    mergeCheck: "round", mergeReason: "", seeIt: "rerun", seeReason: "lane head unresolved",
    uiPaths: [], shared: null, conflict: "not checked", exitCode: 1,
  };

  function see() {
    // A UI path is the UI folder itself (a submodule changes as that one path),
    // a path inside it, or a folder above it, without regard to case. A UI
    // folder that is the whole lane, or that names no folder inside it, cannot
    // rule a path out, so every incoming path counts.
    const ui = uiFolder(opts.uiPrefix || "client/");
    result.uiPaths = incoming === null ? [] : incoming.filter((p) => !ui || covers(p, ui) || covers(ui, p));
    if (seeState === "not_applicable") {
      result.seeIt = "recheck";
      result.seeReason = "not_applicable before";
    } else if (seeState !== "pass" && seeState !== "fail") {
      result.seeIt = "rerun";
      result.seeReason = `no See it evidence: ${seeState || "missing"}`;
    } else if (typeof seeEntry.head !== "string" || !SHA.test(seeEntry.head) || seeEntry.head !== result.laneHead) {
      result.seeIt = "rerun";
      result.seeReason = `no See it evidence: ${seeState} at another head`;
    } else if (seeState === "fail" && !failFiled(seeEntry)) {
      result.seeIt = "rerun";
      result.seeReason = "no See it evidence: fail without every failed flow filed";
    } else if (incoming === null) {
      result.seeIt = "rerun";
      result.seeReason = "incoming paths unknown";
    } else if (!Array.isArray(opts.configPaths) || !opts.configPaths.length) {
      result.seeIt = "rerun";
      result.seeReason = "config path not placed in the lane";
    } else if (incoming.some((p) => opts.configPaths.some((c) => covers(p, c)))) {
      result.seeIt = "rerun";
      result.seeReason = "routing config changed on main";
    } else if (result.uiPaths.length) {
      result.seeIt = "rerun";
      result.seeReason = result.uiPaths[0];
    } else {
      const enabled = opts.config?.routing?.enabled;
      result.seeIt = enabled === false ? "carry" : "rerun";
      result.seeReason = enabled === false ? "" : enabled === true ? "routing on" : "routing unknown";
    }
  }
  function round(reason) {
    result.mergeReason = reason;
    return result;
  }
  function git(args) {
    const r = gitRunner(args);
    if (!r || typeof r.stdout !== "string" || !Number.isInteger(r.status))
      throw new Error("git did not return a status and text output");
    return r;
  }
  function error(r, fallback) {
    return new Error((r.stderr || "").trim().split(/\r?\n/)[0] || fallback);
  }
  function resolve(rev) {
    const r = git(["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]);
    if (r.status !== 0) throw error(r, `cannot resolve ${rev}`);
    const sha = r.stdout.trim();
    if (!SHA.test(sha)) throw new Error(`unreadable revision ${rev}`);
    return sha;
  }
  function ancestor(a, b) {
    const r = git(["merge-base", "--is-ancestor", a, b]);
    if (r.status !== 0 && r.status !== 1) throw error(r, "ancestor check failed");
    if (r.stdout.trim()) throw new Error("unreadable ancestor check");
    return r.status === 0;
  }
  function paths(base, side) {
    const r = git(["diff", "--name-only", "-z", "--no-renames", "--ignore-submodules=none", "--no-relative", base, side]);
    if (r.status !== 0) throw error(r, "path diff failed");
    if (!r.stdout) return [];
    if (!r.stdout.endsWith("\0")) throw new Error("unreadable path diff");
    const list = r.stdout.slice(0, -1).split("\0");
    if (list.some((p) => !p)) throw new Error("unreadable path diff");
    return list;
  }

  try {
    result.laneHead = resolve(opts.head);
    see();
    result.main = resolve(opts.main);
    // Placing the config asked git for the lane top: a failure there is a round too.
    if (opts.configPaths instanceof Error) throw opts.configPaths;
    const gate = state && state.stages && state.stages.gate;
    if (!gate || gate.state !== "pass" || typeof gate.head !== "string" || !SHA.test(gate.head) || gate.head !== result.laneHead)
      return round(`no gate PASS at ${result.laneHead.slice(0, 7)}`);

    const bases = git(["merge-base", "--all", result.laneHead, result.main]);
    if (bases.status !== 0 && bases.status !== 1) throw error(bases, "merge base failed");
    const baseList = bases.stdout.trim() ? bases.stdout.trim().split(/\r?\n/) : [];
    if (baseList.some((b) => !SHA.test(b))) throw new Error("unreadable merge base");
    if (baseList.length !== 1) return round("merge base");
    if (bases.status !== 0) throw error(bases, "merge base failed");
    if (ancestor(result.main, result.laneHead)) {
      result.mergeCheck = "none";
      result.mergeReason = "main is already in the lane";
      // Nothing merges, so there is no merge for See it to answer: Ship reads its evidence as usual.
      result.seeIt = "not checked";
      result.seeReason = "main is already in the lane";
      result.uiPaths = [];
      result.exitCode = 3;
      return result;
    }
    if (ancestor(result.laneHead, result.main)) return round("main already contains the lane");

    const base = baseList[0];
    const lanePaths = paths(base, result.laneHead);
    incoming = paths(base, result.main);
    see();
    const laneSet = new Set(lanePaths);
    result.shared = incoming.filter((p) => laneSet.has(p));
    if (result.shared.length) return round(`shared files: ${result.shared.join(", ")}`);

    const merge = git(["merge-tree", "--write-tree", result.laneHead, result.main]);
    if (merge.status === 1) {
      result.conflict = "yes";
      return round("conflict");
    }
    if (merge.status !== 0) throw error(merge, "merge-tree failed");
    if (!SHA.test(merge.stdout.trim())) throw new Error("unreadable merge-tree output");
    result.conflict = "no";
    result.mergeCheck = "check";
    result.exitCode = 0;
    return result;
  } catch (e) {
    return round(`git error: ${String(e.message).split(/\r?\n/)[0]}`);
  }
}

function readJSON(file, missing) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { return e.code === "ENOENT" ? missing : "unreadable"; }
}

function main(argv) {
  const flags = new Set(["--state", "--head", "--main", "--ui-prefix", "--config"]);
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!flags.has(argv[i]) || !argv[i + 1] || argv[i + 1].startsWith("--") || args[argv[i]] !== undefined) {
      console.error(`merge-check.cjs: unknown, duplicate or missing flag value: ${argv[i]}`);
      return 2;
    }
    args[argv[i]] = argv[i + 1];
  }
  if (!["--state", "--head", "--main"].every((f) => args[f])) {
    console.error("Usage: node merge-check.cjs --state <file> --head <rev> --main <rev> [--ui-prefix client/] [--config dstack.config.json]");
    return 2;
  }
  if (args["--ui-prefix"] !== undefined && uiFolder(args["--ui-prefix"]) === null) {
    console.error(`merge-check.cjs: --ui-prefix must name a folder inside the lane, not an absolute path or a path with a .. part: ${args["--ui-prefix"]}`);
    return 2;
  }
  const rawState = readJSON(args["--state"], null);
  const runner = (gitArgs) => spawnSync("git", gitArgs, {
    cwd: process.cwd(), encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  // The file read and the paths compared are the same file: backslashes are
  // separators on every system, then git places it in the lane.
  const configFile = (args["--config"] || "dstack.config.json").replace(/\\/g, "/");
  let placed;
  try { placed = configPaths(configFile, process.cwd(), runner); }
  catch (e) { placed = e instanceof Error ? e : new Error(String(e)); } // the decision makes it a round
  const result = decide(runner, {
    state: rawState === "unreadable" ? null : rawState,
    head: args["--head"], main: args["--main"], uiPrefix: args["--ui-prefix"] || "client/",
    config: readJSON(configFile, null),
    configPaths: placed,
  });
  // Keep the report at six lines even when git paths or errors contain newlines.
  const line = (s) => String(s).replace(/\r/g, "\\r").replace(/\n/g, "\\n");
  console.log(`LANE_HEAD: ${line(result.laneHead)}`);
  console.log(`MAIN: ${line(result.main)}`);
  console.log(`MERGE_CHECK: ${result.mergeCheck}${result.mergeCheck === "check" ? "" : ` (${line(result.mergeReason)})`}`);
  console.log(`SEE_IT: ${result.seeIt}${result.seeIt === "carry" ? "" : ` (${line(result.seeReason)})`}${result.seeIt === "recheck" && result.uiPaths.length ? ` ${result.uiPaths.map(line).join(", ")}` : ""}`);
  console.log(`SHARED_FILES: ${result.shared === null ? "not checked" : result.shared.length ? result.shared.map(line).join(", ") : "none"}`);
  console.log(`CONFLICT: ${result.conflict}`);
  return result.exitCode;
}

module.exports = { decide, configPaths };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
