#!/usr/bin/env node
// Real histories under the OS temp directory, with no user git configuration.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { decide, configPaths } = require("./merge-check.cjs");
const script = path.join(__dirname, "merge-check.cjs");

function fixture(run) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "dstack-merge-")));
  try {
    const empty = path.join(dir, "empty-config");
    fs.writeFileSync(empty, "");
    const repo = path.join(dir, "repo");
    fs.mkdirSync(repo);
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith("GIT_")));
    Object.assign(env, {
      GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_SYSTEM: empty, GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      GIT_AUTHOR_DATE: "2026-12-21T12:00:00+0000", GIT_COMMITTER_DATE: "2026-12-21T12:00:00+0000",
    });
    const runner = (args) => spawnSync("git", args, { cwd: repo, env, encoding: "utf8" });
    function git(...args) {
      const r = runner(args);
      if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr || r.error || r.status}`);
      return r.stdout.trim();
    }
    function write(file, data) {
      const target = path.join(repo, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
    }
    function commit(message) {
      git("add", "--all");
      git("commit", "-m", message);
      return git("rev-parse", "HEAD");
    }
    git("init", "--initial-branch=main", "--template=");
    git("config", "diff.renames", "true");
    write("seed.txt", "seed\n");
    write("a", Array.from({ length: 30 }, (_, i) => `line ${i}\n`).join(""));
    write("binary", Buffer.from([0, 1, 2, 3]));
    const base = commit("base");
    git("branch", "lane", base);
    const stateFile = path.join(dir, "state.json");
    const configFile = path.join(repo, "dstack.config.json");
    function options(head, main, changes = {}) {
      const opts = Object.assign({
        head, main, state: { stages: { gate: { state: "pass", head }, see: { state: "pass", head } } },
        config: { routing: { enabled: false } }, configPaths: ["dstack.config.json"],
      }, changes);
      fs.writeFileSync(stateFile, JSON.stringify(opts.state));
      if (opts.config === null) {
        if (fs.existsSync(configFile)) fs.unlinkSync(configFile);
      } else fs.writeFileSync(configFile, opts.config === "unreadable" ? "not json" : JSON.stringify(opts.config));
      return opts;
    }
    function cli(opts, extra = [], cwd = repo) {
      return spawnSync(process.execPath, [script, "--state", stateFile, "--head", opts.head, "--main", opts.main, ...extra],
        { cwd, env, encoding: "utf8" });
    }
    const f = { dir, repo, runner, git, write, commit, base, options, cli, stateFile };
    return run(f);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function disjoint(f, incoming = "main.txt") {
  f.git("checkout", "lane");
  f.write("lane.txt", "lane\n");
  const head = f.commit("lane");
  f.git("checkout", "main");
  f.write(incoming, "main\n");
  const main = f.commit("main");
  return f.options(head, main);
}

function lines(r) { return r.stdout.trim().split(/\r?\n/); }
// The message a call throws, or null when it returns.
function thrown(fn) { try { fn(); return null; } catch (e) { return e instanceof Error ? e.message : String(e); } }
// A folder link: a junction on Windows, which needs no symlink rights.
function linkDir(target, link) { fs.symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir"); }
// A file link, or null where Windows has no symlink rights.
function linkFile(target, link, name) {
  try { fs.symlinkSync(target, link); return true; }
  catch (e) { if (process.platform !== "win32" || e.code !== "EPERM") throw e; console.log(`  note: ${name} not checked: EPERM on Windows`); return false; }
}

const CASES = [
  ["(a) disjoint changes get a merge check and carry See it", () => fixture((f) => {
    const opts = disjoint(f);
    const r = decide(f.runner, opts), cli = f.cli(opts);
    const expected = [`LANE_HEAD: ${opts.head}`, `MAIN: ${opts.main}`, "MERGE_CHECK: check", "SEE_IT: carry", "SHARED_FILES: none", "CONFLICT: no"];
    const resolved = decide(f.runner, Object.assign({}, opts, { head: "lane", main: "main" }));
    return [r.mergeCheck === "check", r.exitCode === 0, r.seeIt === "carry", r.conflict === "no", cli.status === 0,
      JSON.stringify(lines(cli)) === JSON.stringify(expected), resolved.laneHead === opts.head, resolved.mergeCheck === "check"];
  })],
  ["(b) a shared file needs a round even when it merges cleanly", () => fixture((f) => {
    f.git("checkout", "lane");
    f.write("a", fs.readFileSync(path.join(f.repo, "a"), "utf8").replace("line 0\n", "lane\n"));
    const head = f.commit("lane edit");
    f.git("checkout", "main");
    f.write("a", fs.readFileSync(path.join(f.repo, "a"), "utf8").replace("line 29\n", "main\n"));
    const opts = f.options(head, f.commit("main edit"));
    const r = decide(f.runner, opts), cli = f.cli(opts);
    return [f.runner(["merge-tree", "--write-tree", head, opts.main]).status === 0,
      r.mergeCheck === "round", r.mergeReason === "shared files: a", r.conflict === "not checked", cli.status === 1,
      JSON.stringify(lines(cli)) === JSON.stringify([`LANE_HEAD: ${head}`, `MAIN: ${opts.main}`, "MERGE_CHECK: round (shared files: a)", "SEE_IT: carry", "SHARED_FILES: a", "CONFLICT: not checked"])];
  })],
  ["(c) disjoint paths can have a file against directory conflict", () => fixture((f) => {
    f.git("checkout", "lane"); f.write("x/y", "lane\n"); const head = f.commit("directory");
    f.git("checkout", "main"); f.write("x", "main\n"); const opts = f.options(head, f.commit("file"));
    const r = decide(f.runner, opts);
    return [r.shared.length === 0, r.mergeCheck === "round", r.mergeReason === "conflict", r.conflict === "yes"];
  })],
  ["(d) incoming UI paths rerun See it", () => fixture((f) => {
    const opts = disjoint(f, "client/app.js"), r = decide(f.runner, opts);
    const custom = decide(f.runner, Object.assign({}, opts, { uiPrefix: "views/" }));
    return [r.mergeCheck === "check", r.seeIt === "rerun", r.seeReason === "client/app.js", custom.seeIt === "carry"];
  })],
  ["(e) a bad sha or any unreadable git result routes up", () => fixture((f) => {
    const opts = disjoint(f);
    const bad = f.options(opts.head, "not-a-revision");
    const r = decide(f.runner, bad), cli = f.cli(bad);
    const fail = decide((args) => args[0] === "diff" ? { status: 128, stdout: "", stderr: "path read failed\nmore" } : f.runner(args), opts);
    const broken = decide((args) => args[0] === "diff" ? { status: 0, stdout: "unterminated", stderr: "" } : f.runner(args), opts);
    const badTree = decide((args) => args[0] === "merge-tree" ? { status: 0, stdout: "not a tree", stderr: "" } : f.runner(args), opts);
    const unknownSee = decide(f.runner, Object.assign({}, opts, { state: { stages: { gate: { state: "pass", head: opts.head }, see: { state: "pending" } } } }));
    return [r.mergeCheck === "round", /^git error:/.test(r.mergeReason), cli.status === 1, lines(cli).length === 6,
      lines(cli)[1] === "MAIN: not-a-revision (unresolved)", lines(cli)[4] === "SHARED_FILES: not checked",
      fail.mergeCheck === "round", fail.mergeReason === "git error: path read failed", broken.mergeCheck === "round",
      badTree.mergeCheck === "round", unknownSee.seeIt === "rerun", unknownSee.seeReason === "no See it evidence: pending"];
  })],
  ["(f) a rename lists the old path as shared with a main edit", () => fixture((f) => {
    f.git("checkout", "lane"); f.git("mv", "a", "b"); const head = f.commit("rename");
    f.git("checkout", "main"); f.write("a", fs.readFileSync(path.join(f.repo, "a"), "utf8") + "main\n");
    const opts = f.options(head, f.commit("edit old path")), r = decide(f.runner, opts);
    return [r.mergeCheck === "round", r.mergeReason === "shared files: a"];
  })],
  ["(g) deleting a file edited on main needs a round", () => fixture((f) => {
    f.git("checkout", "lane"); f.git("rm", "a"); const head = f.commit("delete");
    f.git("checkout", "main"); f.write("a", "changed\n"); const opts = f.options(head, f.commit("edit"));
    const r = decide(f.runner, opts);
    return [r.mergeCheck === "round", r.mergeReason === "shared files: a"];
  })],
  ["(h) binary changes on both sides need a round", () => fixture((f) => {
    f.git("checkout", "lane"); f.write("binary", Buffer.from([0, 4, 2, 3])); const head = f.commit("lane binary");
    f.git("checkout", "main"); f.write("binary", Buffer.from([0, 5, 2, 3])); const opts = f.options(head, f.commit("main binary"));
    const r = decide(f.runner, opts);
    return [r.mergeCheck === "round", r.mergeReason === "shared files: binary"];
  })],
  ["(i) an earlier merge uses the new merge base", () => fixture((f) => {
    f.git("checkout", "lane"); f.write("lane.txt", "lane\n"); f.commit("lane");
    f.git("checkout", "main"); f.write("earlier.txt", "earlier\n"); const earlier = f.commit("earlier main");
    f.git("checkout", "lane"); f.git("merge", "--no-ff", "main", "-m", "earlier merge"); const head = f.git("rev-parse", "HEAD");
    f.git("checkout", "main"); f.write("next.txt", "next\n"); const opts = f.options(head, f.commit("next main"));
    const r = decide(f.runner, opts);
    return [f.git("merge-base", "--all", head, opts.main) === earlier, r.mergeCheck === "check", r.shared.length === 0];
  })],
  ["(j) real criss-cross bases require a round despite clean disjoint changes", () => fixture((f) => {
    // Equal trees at distinct base commits keep either single-base diff
    // disjoint, so only counting both bases can catch this history.
    f.git("checkout", "lane"); f.write("both.txt", "both\n"); const left = f.commit("left");
    f.git("checkout", "main"); f.write("both.txt", "both\n"); const right = f.commit("right");
    f.git("checkout", "lane"); f.git("merge", "--no-ff", right, "-m", "left merge");
    const leftMerge = f.git("rev-parse", "HEAD"), tree = f.git("rev-parse", "HEAD^{tree}");
    const rightMerge = f.git("commit-tree", tree, "-p", right, "-p", left, "-m", "right merge");
    f.git("checkout", "-B", "main", rightMerge); f.write("main-after.txt", "main\n"); const main = f.commit("main after");
    f.git("checkout", "lane"); f.write("lane-after.txt", "lane\n"); const head = f.commit("lane after");
    const opts = f.options(head, main), r = decide(f.runner, opts);
    const bases = f.git("merge-base", "--all", head, main).split(/\r?\n/);
    const leftPaths = new Set(f.git("diff", "--name-only", bases[0], head).split(/\r?\n/));
    const rightPaths = f.git("diff", "--name-only", bases[0], main).split(/\r?\n/);
    return [leftMerge !== rightMerge, bases.length === 2, f.runner(["merge-tree", "--write-tree", head, main]).status === 0,
      rightPaths.every((p) => !leftPaths.has(p)), r.mergeCheck === "round", r.mergeReason === "merge base"];
  })],
  ["(k) main already in the lane is none, exit 3", () => fixture((f) => {
    f.git("checkout", "lane"); f.write("lane.txt", "lane\n"); const opts = f.options(f.commit("lane"), f.base);
    const r = decide(f.runner, opts), cli = f.cli(opts);
    return [r.mergeCheck === "none", r.exitCode === 3, cli.status === 3, r.seeIt === "not checked",
      JSON.stringify(lines(cli)) === JSON.stringify([`LANE_HEAD: ${opts.head}`, `MAIN: ${opts.main}`, "MERGE_CHECK: none (main is already in the lane)",
        "SEE_IT: not checked (main is already in the lane)", "SHARED_FILES: not checked", "CONFLICT: not checked"])];
  })],
  ["(l) only a verified gate PASS at this head may use a check", () => fixture((f) => {
    const opts = disjoint(f);
    const states = [null, { stages: { gate: { state: "block", head: opts.head } } },
      { stages: { gate: { state: "pass", head: f.base } } },
      { stages: { gate: { state: "pass", head: "lane" } } },
      { stages: { gate: { state: "pass", head: opts.head.slice(0, 7) } } }];
    const checks = states.map((state) => decide(f.runner, Object.assign({}, opts, { state })));
    fs.writeFileSync(f.stateFile, "not json"); const unreadable = f.cli(opts);
    fs.unlinkSync(f.stateFile); const missing = f.cli(opts);
    return [checks.every((r) => r.mergeCheck === "round" && r.mergeReason === `no gate PASS at ${opts.head.slice(0, 7)}`),
      unreadable.status === 1, missing.status === 1];
  })],
  ["(m) routing on reruns See it even without UI paths", () => fixture((f) => {
    const original = disjoint(f), opts = f.options(original.head, original.main, { config: { routing: { enabled: true } } });
    const r = decide(f.runner, opts);
    return [r.mergeCheck === "check", r.seeIt === "rerun", r.seeReason === "routing on"];
  })],
  ["(n) missing, unreadable or untyped routing reruns See it", () => fixture((f) => {
    const original = disjoint(f);
    const results = [null, "unreadable", {}, { routing: false }, { routing: { enabled: "false" } }].map((config) => {
      const opts = f.options(original.head, original.main, { config });
      const r = decide(f.runner, opts), cli = f.cli(opts);
      return r.mergeCheck === "check" && r.seeIt === "rerun" && r.seeReason === "routing unknown" && lines(cli)[3] === "SEE_IT: rerun (routing unknown)";
    });
    return results;
  })],
  ["(o) not_applicable with incoming UI is rechecked with the path", () => fixture((f) => {
    const original = disjoint(f, "client/app.js");
    const opts = f.options(original.head, original.main, { state: { stages: { gate: { state: "pass", head: original.head }, see: { state: "not_applicable" } } } });
    const r = decide(f.runner, opts), cli = f.cli(opts);
    return [r.mergeCheck === "check", r.seeIt === "recheck", r.seeReason === "not_applicable before",
      r.uiPaths[0] === "client/app.js", lines(cli)[3] === "SEE_IT: recheck (not_applicable before) client/app.js"];
  })],
  ["(p) not_applicable without UI still rechecks and never carries", () => fixture((f) => {
    const original = disjoint(f);
    const opts = f.options(original.head, original.main, { state: { stages: { gate: { state: "pass", head: original.head }, see: { state: "not_applicable" } } } });
    const r = decide(f.runner, opts), cli = f.cli(opts);
    const usage = spawnSync(process.execPath, [script, "--unknown"], { cwd: f.repo, encoding: "utf8" });
    const missing = spawnSync(process.execPath, [script], { cwd: f.repo, encoding: "utf8" });
    return [r.mergeCheck === "check", r.seeIt === "recheck", r.uiPaths.length === 0,
      lines(cli)[3] === "SEE_IT: recheck (not_applicable before)", usage.status === 2, missing.status === 2];
  })],
  ["(q) shared gitlinks remain visible when config ignores submodules", () => fixture((f) => {
    f.git("config", "diff.ignoreSubmodules", "all");
    f.git("update-index", "--add", "--cacheinfo", `160000,${f.base},sub`);
    f.git("commit", "-m", "gitlink base");
    const common = f.git("rev-parse", "HEAD");
    f.git("branch", "-f", "lane", common);
    const target = f.git("commit-tree", f.git("rev-parse", "HEAD^{tree}"), "-p", common, "-m", "sub target");
    f.git("checkout", "lane");
    f.write("lane.txt", "lane\n"); f.git("add", "lane.txt");
    f.git("update-index", "--add", "--cacheinfo", `160000,${target},sub`);
    f.git("commit", "-m", "lane gitlink");
    const head = f.git("rev-parse", "HEAD");
    f.git("checkout", "main");
    f.write("main.txt", "main\n"); f.git("add", "main.txt");
    f.git("update-index", "--add", "--cacheinfo", `160000,${target},sub`);
    f.git("commit", "-m", "main gitlink");
    const opts = f.options(head, f.git("rev-parse", "HEAD")), r = decide(f.runner, opts);
    return [r.mergeCheck === "round", r.mergeReason === "shared files: sub"];
  })],
  ["(r) main changing the config reruns See it, whatever form --config takes", () => fixture((f) => {
    const opts = disjoint(f, "dstack.config.json");
    const want = "SEE_IT: rerun (routing config changed on main)";
    const r = decide(f.runner, opts), cli = f.cli(opts);
    fs.mkdirSync(path.join(f.repo, "sub"));
    const forms = ["./dstack.config.json", ".\\dstack.config.json", "././dstack.config.json",
      path.join(f.repo, "dstack.config.json")].map((form) => f.cli(opts, ["--config", form]));
    // A `..` part places nothing (fixture v), so these rerun for that reason instead.
    const notPlaced = "SEE_IT: rerun (config path not placed in the lane)";
    const dotdot = f.cli(opts, ["--config", "sub/../dstack.config.json"]);
    const fromSub = f.cli(opts, ["--config", "../dstack.config.json"], path.join(f.repo, "sub"));
    // From a subfolder, a path with no `..` is placed from that folder.
    const subRel = configPaths("inner.json", path.join(f.repo, "sub"), f.runner);
    // A link to the config places nothing, which also reruns. Windows without symlink rights cannot make one.
    let link = null;
    try { fs.symlinkSync("dstack.config.json", path.join(f.repo, "cfg-link.json")); link = f.cli(opts, ["--config", "cfg-link.json"]); }
    catch (e) { if (process.platform !== "win32" || e.code !== "EPERM") throw e; console.log("  note: (r) symlink form not checked: EPERM on Windows"); }
    // A config main adds while the lane has none is still placed by its path.
    const absent = f.options(opts.head, opts.main, { config: null }), added = f.cli(absent);
    return [r.mergeCheck === "check", r.seeIt === "rerun", r.seeReason === "routing config changed on main",
      cli.status === 0, lines(cli)[3] === want, forms.every((c) => c.status === 0 && lines(c)[3] === want),
      dotdot.status === 0 && lines(dotdot)[3] === notPlaced, fromSub.status === 0 && lines(fromSub)[3] === notPlaced, JSON.stringify(subRel) === JSON.stringify(["sub/inner.json"]), link === null || lines(link)[3] === "SEE_IT: rerun (config path not placed in the lane)", lines(added)[3] === want];
  })],
  ["(s) carry requires See it evidence at this head and every failed flow filed", () => fixture((f) => {
    const opts = disjoint(f);
    function withSee(see) {
      return decide(f.runner, Object.assign({}, opts, { state: { stages: { gate: opts.state.stages.gate, see } } }));
    }
    const wrongPass = withSee({ state: "pass", head: f.base });
    const wrongFail = withSee({ state: "fail", head: f.base });
    const shortPass = withSee({ state: "pass", head: opts.head.slice(0, 7) });
    const head = opts.head;
    const checkout = { flow: "checkout", issue: "https://example.invalid/issues/1" };
    const settings = { flow: "settings", issue: "https://example.invalid/issues/2" };
    const invalid = [
      { state: "fail", head, failed: 1, failed_flows: ["checkout"] },
      { state: "fail", head, failed: 1, filed_minors: [checkout] },
      { state: "fail", head, failed: 0, failed_flows: [], filed_minors: [] },
      { state: "fail", head, failed: 1.5, failed_flows: ["checkout"], filed_minors: [checkout] },
      { state: "fail", head, failed: 2, failed_flows: ["checkout", "settings"], filed_minors: [checkout] },
      { state: "fail", head, failed: 1, failed_flows: ["checkout", "settings"], filed_minors: [checkout] },
      { state: "fail", head, failed: 2, failed_flows: ["checkout", "settings"], filed_minors: [checkout, checkout] },
      { state: "fail", head, failed: 2, failed_flows: ["checkout", "checkout"], filed_minors: [checkout, settings] },
      { state: "fail", head, failed: 1, failed_flows: ["settings"], filed_minors: [checkout] },
      { state: "fail", head, failed: 1, failed_flows: ["checkout"], filed_minors: [{ flow: "checkout", issue: " " }] },
      { state: "fail", head, failed: 1, failed_flows: [" "], filed_minors: [{ flow: " ", issue: "issue" }] },
      { state: "fail", head, failed: 1, failed_flows: [" "], filed_minors: [{ flow: "checkout", issue: " " }] },
      { state: "fail", head, failed: 1, failed_flows: ["checkout"], filed_minors: [null] },
    ].map(withSee);
    const complete = withSee({ state: "fail", head, failed: 1, failed_flows: ["checkout"], filed_minors: [checkout] });
    const both = withSee({ state: "fail", head, failed: 2, failed_flows: ["settings", " checkout "], filed_minors: [checkout, settings] });
    const unresolved = decide(f.runner, Object.assign({}, opts, { head: "not-a-revision" }));
    return [wrongPass.seeIt === "rerun", wrongPass.seeReason === "no See it evidence: pass at another head",
      wrongFail.seeIt === "rerun", wrongFail.seeReason === "no See it evidence: fail at another head",
      shortPass.seeReason === wrongPass.seeReason,
      ...invalid.map((r) => r.mergeCheck === "check" && r.seeIt === "rerun" && r.seeReason === "no See it evidence: fail without every failed flow filed"),
      complete.mergeCheck === "check", complete.seeIt === "carry", both.seeIt === "carry",
      unresolved.seeIt === "rerun", unresolved.seeReason === "lane head unresolved"];
  })],
  ["(t) a config under a path main replaces, in another case, or outside the lane reruns See it", () => fixture((f) => {
    const opts = disjoint(f, "conf");
    const withPaths = (paths) => decide(f.runner, Object.assign({}, opts, { configPaths: paths }));
    const under = withPaths(["conf/dstack.config.json"]), caseOnly = withPaths(["CONF"]), sibling = withPaths(["conference.json"]);
    const none = withPaths([]), missing = withPaths(undefined);
    const outsideFile = path.join(f.dir, "outside.json");
    fs.writeFileSync(outsideFile, JSON.stringify({ routing: { enabled: false } }));
    const outside = f.cli(opts, ["--config", outsideFile]);
    const placed = configPaths("dstack.config.json", f.repo, f.runner);
    const unreadable = "git did not return a status and text output", noTop = "unreadable lane top";
    const throwsBy = [
      [() => ({ status: 128, stdout: `${f.repo}\n`, stderr: "fatal: refused" }), "fatal: refused"], // failed, though it printed a path
      [() => ({ status: 0, stdout: "\n", stderr: "" }), noTop],
      [() => ({ status: 0, stdout: `${f.repo}\n${f.repo}\n`, stderr: "" }), noTop],
      [() => { throw new Error("spawn failed"); }, "spawn failed"],
      [() => ({ status: 0, stdout: null, stderr: "" }), unreadable],
      [() => null, unreadable],
    ].map(([runner, want]) => thrown(() => configPaths("dstack.config.json", f.repo, runner)) === want);
    // An empty answer is not the current folder: asked from the folder that holds the
    // file, as the command line does, it still throws.
    const emptyTop = thrown(() => configPaths("dstack.config.json", process.cwd(), () => ({ status: 0, stdout: "\n", stderr: "" }))) === noTop;
    // The folder above the lane, named without a `..` part, is outside it too.
    const notFiles = [".", "..", f.dir].map((p) => configPaths(p, f.repo, f.runner));
    // On Windows a path on a drive that is not there places nothing.
    const otherDrive = process.platform === "win32" ? configPaths("Z:/elsewhere/dstack.config.json", f.repo, f.runner) : [];
    const changed = "routing config changed on main", unplaced = "config path not placed in the lane";
    return [under.mergeCheck === "check", under.seeIt === "rerun", under.seeReason === changed, caseOnly.seeReason === changed,
      sibling.seeIt === "carry", none.seeReason === unplaced, missing.seeReason === unplaced,
      outside.status === 0, lines(outside)[3] === `SEE_IT: rerun (${unplaced})`,
      JSON.stringify(placed) === JSON.stringify(["dstack.config.json"]),
      ...throwsBy, emptyTop, ...notFiles.map((p) => p.length === 0), otherDrive.length === 0];
  })],
  ["(u) a git error placing the config is a round, not a check", () => fixture((f) => {
    const opts = disjoint(f);
    const given = decide(f.runner, Object.assign({}, opts, { configPaths: new Error("fatal: placed nothing") }));
    // Inside the .git folder git answers every other question but refuses the lane top.
    const inGit = f.cli(opts, [], path.join(f.repo, ".git"));
    return [given.mergeCheck === "round", given.mergeReason === "git error: fatal: placed nothing", given.exitCode === 1,
      given.laneHead === opts.head, given.main === opts.main,
      inGit.status === 1, /^MERGE_CHECK: round \(git error: .+\)$/.test(lines(inGit)[2]), lines(inGit).length === 6];
  })],
  ["(v) a link on the config path reruns See it even when main changes nothing", () => fixture((f) => {
    const opts = disjoint(f);
    const notPlaced = "SEE_IT: rerun (config path not placed in the lane)";
    const off = JSON.stringify({ routing: { enabled: false } });
    f.write("real/dstack.config.json", off);
    f.write("sub/dstack.config.json", off);
    fs.mkdirSync(path.join(f.repo, "sub", "deeper"));
    linkDir(path.join(f.repo, "real"), path.join(f.repo, "linkdir"));
    linkDir(path.join(f.repo, "sub", "deeper"), path.join(f.repo, "ldir"));
    linkDir(path.join(f.repo, "sub"), path.join(f.repo, "same"));
    const plain = f.cli(opts), inFolder = f.cli(opts, ["--config", "real/dstack.config.json"]);
    const folder = f.cli(opts, ["--config", "linkdir/dstack.config.json"]);
    // A `..` part places nothing on every system: `same/..` lands on the lane's own config
    // on Linux (the same place the written path names), and `ldir/..` on sub; a plain
    // `sub/..` with no link is refused the same way.
    const up = f.cli(opts, ["--config", "ldir/../dstack.config.json"]);
    const sameUp = f.cli(opts, ["--config", "same/../dstack.config.json"]);
    const plainUp = configPaths("sub/../dstack.config.json", f.repo, f.runner);
    const absUp = configPaths(`${f.repo}/same/../dstack.config.json`, f.repo, f.runner); // not path.join, which drops the `..`
    const backUp = configPaths("sub\\..\\dstack.config.json", f.repo, f.runner);
    let fileLinks = true;
    if (linkFile("dstack.config.json", path.join(f.repo, "cfg-link.json"), "(v) file link")) {
      fs.symlinkSync("cfg-b.json", path.join(f.repo, "cfg-a.json"));
      fs.symlinkSync("dstack.config.json", path.join(f.repo, "cfg-b.json"));
      const direct = f.cli(opts, ["--config", "cfg-link.json"]), chain = f.cli(opts, ["--config", "cfg-a.json"]);
      fileLinks = lines(direct)[3] === notPlaced && lines(chain)[3] === notPlaced && direct.status === 0 && chain.status === 0
        && configPaths("cfg-a.json", f.repo, f.runner).length === 0;
    }
    // A missing config is placed by its folder only when that folder is reached without a link.
    const missingReal = configPaths("real/added.json", f.repo, f.runner), missingLinked = configPaths("linkdir/added.json", f.repo, f.runner);
    // Windows matches names without regard to case and places the file by its real name;
    // Linux treats another case as another (here missing) file.
    const otherCase = configPaths("DSTACK.CONFIG.JSON", f.repo, f.runner);
    const caseWant = process.platform === "win32" ? ["dstack.config.json"] : ["DSTACK.CONFIG.JSON"];
    // The lane top git prints may itself be reached through a link: it is resolved before the comparison.
    linkDir(f.repo, path.join(f.dir, "alias"));
    const viaAlias = configPaths("dstack.config.json", f.repo, () => ({ status: 0, stdout: `${path.join(f.dir, "alias")}\n`, stderr: "" }));
    return [lines(plain)[3] === "SEE_IT: carry", lines(inFolder)[3] === "SEE_IT: carry", lines(folder)[3] === notPlaced,
      folder.status === 0, lines(up)[3] === notPlaced, lines(sameUp)[3] === notPlaced, sameUp.status === 0,
      plainUp.length === 0, absUp.length === 0, backUp.length === 0, fileLinks,
      JSON.stringify(missingReal) === JSON.stringify(["real/added.json"]), missingLinked.length === 0,
      JSON.stringify(otherCase) === JSON.stringify(caseWant), JSON.stringify(viaAlias) === JSON.stringify(["dstack.config.json"])];
  })],
  ["(w) a UI folder that changes as one path, or under another case, reruns See it", () => fixture((f) => {
    // Main alone adds a gitlink at the path given, so nothing is shared with the lane.
    function gitlinkOnMain(at) {
      f.git("checkout", "lane");
      f.write("lane.txt", "lane\n");
      const head = f.commit("lane");
      f.git("checkout", "main");
      f.git("update-index", "--add", "--cacheinfo", `160000,${f.base},${at}`);
      f.git("commit", "-m", `gitlink ${at}`);
      return f.options(head, f.git("rev-parse", "HEAD"));
    }
    const opts = gitlinkOnMain("client");
    const r = decide(f.runner, opts), cli = f.cli(opts);
    const slash = decide(f.runner, Object.assign({}, opts, { uiPrefix: "client" }));
    const above = decide(f.runner, Object.assign({}, opts, { uiPrefix: "client/web/" }));
    const other = decide(f.runner, Object.assign({}, opts, { uiPrefix: "views/" }));
    // A prefix that names no folder cannot rule a path out, so every incoming path counts.
    const none = decide(f.runner, Object.assign({}, opts, { uiPrefix: "/" }));
    return [r.mergeCheck === "check", r.seeIt === "rerun", r.seeReason === "client", lines(cli)[3] === "SEE_IT: rerun (client)",
      slash.seeReason === "client", above.seeIt === "rerun", above.seeReason === "client", other.seeIt === "carry",
      none.seeIt === "rerun", none.seeReason === "client"];
  })],
  ["(x) the UI test ignores case and keeps the folder boundary", () => fixture((f) => {
    const upper = disjoint(f, "Client/app.js"), r = decide(f.runner, upper);
    return [r.seeIt === "rerun", r.seeReason === "Client/app.js"];
  })],
  ["(y) a folder whose name only starts with the UI folder's name is not a UI path", () => fixture((f) => {
    const near = disjoint(f, "clientele/app.js"), r = decide(f.runner, near);
    return [r.mergeCheck === "check", r.seeIt === "carry", r.uiPaths.length === 0];
  })],
  ["(z) every spelling of the UI folder names the same folder, and one outside the lane is refused", () => fixture((f) => {
    const opts = disjoint(f, "client/web/app.js"), bs = String.fromCharCode(92);
    const spell = (p) => decide(f.runner, Object.assign({}, opts, { uiPrefix: p }));
    // Each names client/web or the client folder above it.
    const same = ["./client/", "client//web/", `.${bs}client${bs}web${bs}`, "./client/./web/", "./CLIENT//"].map(spell);
    const other = spell("./views//");
    const cli = (p) => f.cli(opts, ["--ui-prefix", p]);
    const dot = cli("./client/"), refused = ["../client", "/client", "C:/client", `client${bs}..${bs}web`].map(cli);
    return [...same.map((r) => r.seeIt === "rerun" && r.seeReason === "client/web/app.js"), other.seeIt === "carry",
      dot.status === 0, lines(dot)[3] === "SEE_IT: rerun (client/web/app.js)",
      ...refused.map((r) => r.status === 2 && r.stdout === "" && /--ui-prefix must name a folder inside the lane/.test(r.stderr))];
  })],
  ["(z2) a UI folder that is the whole lane, or outside it, counts every incoming path", () => fixture((f) => {
    // The incoming path is under no UI folder, so only counting every path reruns See it.
    const opts = disjoint(f, "notes/readme.txt");
    const outside = ["../client", "client/../web", "/client", "C:/client"].map((p) => decide(f.runner, Object.assign({}, opts, { uiPrefix: p })));
    const whole = f.cli(opts, ["--ui-prefix", "."]), plain = decide(f.runner, opts);
    return [...outside.map((r) => r.seeIt === "rerun" && r.seeReason === "notes/readme.txt"),
      whole.status === 0, lines(whole)[3] === "SEE_IT: rerun (notes/readme.txt)", plain.seeIt === "carry"];
  })],
];

let pass = 0;
for (const [name, fn] of CASES) {
  try {
    const checks = fn();
    if (!checks.every(Boolean)) throw new Error(`check ${checks.findIndex((c) => !c) + 1} of ${checks.length} failed`);
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}: ${e.message}`);
  }
}
console.log(`Dstack merge-check fixtures ${pass === CASES.length ? "OK" : "FAILED"}: ${pass} of ${CASES.length}`);
process.exitCode = pass === CASES.length ? 0 : 1;
