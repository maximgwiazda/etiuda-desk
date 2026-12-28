/* WHAT A PACKING IS TOLD OF ITS UPDATES (tools/pack-update.cjs): the version given at the cut, and a test build's stand-in key for update
 * notes. Bare node: nothing is packaged, and everything written goes into a folder of this run's own.
 *
 *     node tests/pack-update.mjs        exit code is the number of failed checks, capped at 63 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
require("./engine.js").ensureOutputs();
const FILE = path.join(ROOT, "tools", "pack-update.cjs"), TEXT = fs.readFileSync(FILE, "utf8"), PU = require(FILE);
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off", PLANTS = 5, EXPECTED = 11 + (PLANTS_OFF ? 0 : PLANTS);
let asserted = 0, failed = 0;
function check(ok, line) { asserted++; if (!ok) failed++; console.log((ok ? "  ok   " : "  FAIL ") + line); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-pack-update-"));
const KEY = "ab".repeat(32), V = PU.VERSION_VAR, R = PU.ROOT_VAR;
const ENGINE = ["engine/etiuda.html", "engine/etiuda.csp.json"], sums = () => ENGINE.map(f => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, f))).digest("hex")).join();
const says = async f => { try { return await f(); } catch (e) { return e.message; } };
/* electron-builder.js as a packaging command loads it, or the installer legs' config over it. */
const cfgOf = (env, file) => {
  const r = spawnSync(process.execPath, ["-e", "const c=require(process.argv[1]);process.stdout.write(JSON.stringify(c))", path.join(ROOT, file || "electron-builder.js")],
    { cwd: ROOT, env: Object.assign({}, process.env, { [V]: "", [R]: "", ETIUDA_PACK_TEST_SERVICE: "", ETIUDA_GOOGLE_CLIENT_SECRET: "", ETIUDA_DIST: TMP }, env), encoding: "utf8", windowsHide: true });
  try { return JSON.parse(r.stdout); } catch { return { error: String(r.stderr) }; }
};
/* The step with tools/build.mjs reached from this file's place, whichever text of the tool is run. */
const toolOf = text => { const m = { exports: {} }; new Function("require", "module", "exports", "__dirname", text)(require, m, m.exports, path.join(ROOT, "tools")); return m.exports; };
const QA = "tools/electron-builder-test.cjs", TS = { extraMetadata: { etiudaTestService: { service: "x" } } };

try {
  const base = { files: ["package.json", ...ENGINE], extraMetadata: { version: "2.0.0-dev" } }, before = sums();
  const plain = cfgOf({});
  check(PU.packUpdateConfig(base, {}, ROOT, TMP) === base && PU.packUpdateConfig(base, { [V]: "", [R]: "" }, ROOT, TMP) === base
    && plain.extraMetadata.version === "2.0.0-dev" && plain.extraMetadata[PU.UPDATE_ROOT_KEY] === undefined && ENGINE.every(f => plain.files.includes(f)),
    "pu1a with neither variable the config is the very object, at the tree's version, with the tree's engine and no key");
  const given = cfgOf({ [V]: "2.1.0" }), from = path.resolve(TMP, PU.STAGE, "engine");
  check(given.extraMetadata.version === "2.1.0" && !ENGINE.some(f => given.files.includes(f)) && JSON.stringify(given.files.at(-1)) === JSON.stringify({ from, to: "engine", filter: ["etiuda.html", "etiuda.csp.json"] })
    && given.files.length === plain.files.length - 1, "pu1b a version given is the package's, and the packed engine comes from the copies in the output folder, the rest of the list as it was");
  const qa = cfgOf({ [V]: "2.0.0-test.1", [R]: KEY }, QA);
  check(qa.extraMetadata.version === "2.0.0-test.1" && qa.extraMetadata[PU.UPDATE_ROOT_KEY] === KEY && !!qa.extraMetadata.etiudaTestBuild, "pu1c the installer legs' build carries both under its own identity");
  const shapes = ["2.0", "v2.0.0", "2.0.0-dev", "2.0.0-test.0", "2.0.0-test.1000", "2.0.0-test.01", "02.0.0", "2.0.0 "];
  const shapeSaid = shapes.map(v => { try { PU.versionGiven({ [V]: v }); return "taken"; } catch { return "refused"; } });
  check(shapeSaid.every(s => s === "refused") && PU.versionGiven({ [V]: "2.0.0-test.999" }) === "2.0.0-test.999" && /64 hex/.test(await says(() => PU.packUpdateStep({ [R]: "ab" }, TS, ROOT, TMP))),
    "pu2a a version no note could name, or a key not of 64 hex, stops the packing: " + shapeSaid.join(" "));

  /* ---- before packing ---- */
  const step = (env, cfg, lib) => says(() => (lib || PU).packUpdateStep(env, cfg, ROOT, TMP));
  const ordinary = { extraMetadata: { version: "2.0.0-dev" } };
  check(/only a test build takes/.test(await step({ [R]: KEY }, ordinary)) && /stand-in abababababab/.test(await step({ [R]: KEY }, TS)) && /stand-in/.test(await step({ [R]: KEY }, qa)),
    "pu3a a stand-in key stops an ordinary packing, and is taken by the Test Service build and the installer legs' own");
  check(/only a test build carries/.test(await step({ [V]: "2.0.0-test.1" }, ordinary)) && /^Version: 2\.0\.0-test\.1;/.test(await step({ [V]: "2.0.0-test.1" }, TS)), "pu3b so does a test number");
  check(/^Version: 2\.0\.0-dev; update notes under the vendor's key alone$/.test(await step({}, ordinary)), "pu3c with neither, the line says the tree's version and the vendor's key alone");
  const said = await step({ [V]: "2.1.0" }, ordinary), html = fs.readFileSync(path.join(from, "etiuda.html"), "utf8"), tree = fs.readFileSync(path.join(ROOT, ENGINE[0]), "utf8");
  const { scriptHashes } = await import("../tools/build.mjs");
  const pinOf = () => JSON.parse(fs.readFileSync(path.join(from, "etiuda.csp.json"), "utf8"));
  check(/^Version: 2\.1\.0;/.test(said) && html.replace('E_VERSION = "2.1.0"', 'E_VERSION = "2.0.0-dev"') === tree && html !== tree, "pu4a the packed engine is the tree's with its version and nothing else changed");
  check(JSON.stringify(pinOf().hashes) === JSON.stringify(scriptHashes(html)) && JSON.stringify(scriptHashes(html)) !== JSON.stringify(scriptHashes(tree)) && pinOf().kind === "etiuda-script-hashes" && sums() === before,
    "pu4b its script policy names the script it holds, so the page runs, and no tracked file changed");

  /* ---- after packing: an asar made here by @electron/asar, read back ---- */
  const asarOf = async (name, pkg, engine) => {
    const src = path.join(TMP, name + "-src"), out = path.join(TMP, name);
    for (const d of [path.join(src, "engine"), out]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(src, "package.json"), JSON.stringify(pkg)); fs.writeFileSync(path.join(src, "engine", "etiuda.html"), 'E_VERSION = "' + engine + '";');
    await require("@electron/asar").createPackage(src, path.join(out, "app.asar"));
    return out;
  };
  const back = (env, dir, lib) => (lib || PU).packUpdateBack(env, PU.asarReader(dir)).bad.length;
  const good = await asarOf("good", { version: "2.1.0" }, "2.1.0"), split = await asarOf("split", { version: "2.1.0" }, "2.0.0-dev"), keyed = await asarOf("keyed", { version: "2.1.0", etiudaUpdateRoot: KEY }, "2.1.0");
  check(back({ [V]: "2.1.0" }, good) === 0 && back({ [V]: "2.2.0" }, good) === 1 && back({}, split) === 1 && back({ [R]: KEY }, good) === 1 && back({}, keyed) === 1 && back({ [R]: KEY }, keyed) === 0,
    "pu5a a package at another version than the one given, an engine at another than its package, and a key lost or not asked for are each refused");
  /* The packer's own reading of a list of names and a folder: the copies land where the tree's files would, and once. */
  const { getFileMatchers } = require(path.join(ROOT, "node_modules", "app-builder-lib", "out", "fileMatcher.js"));
  const ms = getFileMatchers(given, "files", path.join(TMP, "app"), { macroExpander: s => s, customBuildOptions: {}, globalOutDir: TMP, defaultSrc: ROOT });
  const lands = (m, f) => m.createFilter()(f, fs.statSync(f));
  check(ms.length === 2 && ms[0].from === ROOT && lands(ms[0], path.join(ROOT, "shell", "main.js")) && !ENGINE.some(f => lands(ms[0], path.join(ROOT, f)))
    && path.resolve(ms[1].from) === from && path.resolve(ms[1].to) === path.join(TMP, "app", "engine") && ["etiuda.html", "etiuda.csp.json"].every(f => lands(ms[1], path.join(from, f))),
    "pu5b electron-builder takes the two engine files from the copies into engine/, and not from the tree as well");

  if (PLANTS_OFF) console.log("  NOT RUN pu-plants: ETIUDA_PLANTS=off");
  else {
    const lifted = (tag, to) => {
      const lines = TEXT.split("\n"), i = lines.findIndex(l => l.includes("plant:" + tag + " "));
      if (i < 0) throw new Error("plant:" + tag + " is not in the tool");
      lines.splice(i, 1, ...(to === undefined ? [] : [to]));
      return toolOf(lines.join("\n"));
    };
    check(!/only a test build/.test(await step({ [R]: KEY }, ordinary, lifted("pack-root-test"))), "pu-plant pack-root-test lifted packs a stand-in key into an ordinary build");
    check(!/only a test build/.test(await step({ [V]: "2.0.0-test.1" }, ordinary, lifted("pack-version-test"))), "pu-plant pack-version-test lifted packs a test number into an ordinary build");
    await step({ [V]: "2.1.0" }, ordinary, lifted("pack-version-pin"));
    check(JSON.stringify(pinOf().hashes) !== JSON.stringify(scriptHashes(fs.readFileSync(path.join(from, "etiuda.html"), "utf8"))), "pu-plant pack-version-pin lifted leaves the tree's hashes, which name no script the packed page holds");
    check(back({}, split, lifted("pack-back-engine")) === 0, "pu-plant pack-back-engine lifted passes an engine at another version");
    check(lifted("pack-version-shape").versionGiven({ [V]: "2.0.0-dev" }) === "2.0.0-dev", "pu-plant pack-version-shape lifted takes a version no note could name");
  }
} finally { fs.rmSync(TMP, { recursive: true, force: true }); }
console.log("\npack-update: " + (asserted - failed) + "/" + asserted + " passed" + (asserted < EXPECTED ? ", expected " + EXPECTED + " checks: NOT COMPLETE" : ""));
process.exit(Math.min(63, failed + (asserted < EXPECTED ? 1 : 0)));
