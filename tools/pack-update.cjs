/* WHAT A PACKING IS TOLD OF ITS UPDATES, by two variables set for one packaging command; unset or empty, electron-builder.js's config is
 * returned as it is and the package is the ordinary one.
 *   ETIUDA_PACK_VERSION      x.y.z, or x.y.z-test.N in a test build: the package's version, E_VERSION in the packed engine and what Windows
 *                            shows. Written into copies in the output folder, so no tracked file changes.
 *   ETIUDA_PACK_UPDATE_ROOT  64 hex, a test build alone: a stand-in public key its update notes may be signed under, beside the vendor's.
 * A test build is the Test Service build (tools/test-service.cjs) or the installer legs' own (tools/test-identity.cjs); which one this is
 * is known only once the whole config is made, so it is judged before packing. tests/pack-update.mjs drives every path here. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const VERSION_VAR = "ETIUDA_PACK_VERSION", ROOT_VAR = "ETIUDA_PACK_UPDATE_ROOT";
/* The packed package.json's key the shell reads (shell/main.js noteWant). */
const UPDATE_ROOT_KEY = "etiudaUpdateRoot";
const STAGE = ".version";
const ENGINE = ["engine/etiuda.html", "engine/etiuda.csp.json"];
const VERSION_RE = /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){2}(-test\.[1-9][0-9]{0,2})?$/;
const ENGINE_VERSION_RE = /\bE_VERSION = "[^"]*"/g;

const given = (env, name) => { const v = env && env[name]; return typeof v === "string" ? v : ""; };
/** The version this packing is given, "" where none is; throws on one no update note could name. */
function versionGiven(env) {
  const v = given(env, VERSION_VAR);
  if (v && !VERSION_RE.test(v)) throw new Error(VERSION_VAR + " is not x.y.z or x.y.z-test.N"); /* plant:pack-version-shape */
  return v;
}
function rootGiven(env) {
  const v = given(env, ROOT_VAR);
  if (v && !/^[0-9a-f]{64}$/.test(v)) throw new Error(ROOT_VAR + " is not a public key of 64 hex");
  return v;
}
const isTest = v => /-test\./.test(v);

/** electron-builder.js's config with what the variables say; the same object where neither is set. */
function packUpdateConfig(base, env, root, output) {
  const version = versionGiven(env), key = rootGiven(env);
  if (!version && !key) return base; /* plant:pack-default */
  const out = Object.assign({}, base, { extraMetadata: Object.assign({}, base.extraMetadata, version ? { version } : {}, key ? { [UPDATE_ROOT_KEY]: key } : {}) });
  if (version) out.files = base.files.filter(f => ENGINE.indexOf(f) < 0)
    .concat({ from: path.resolve(root, output, STAGE, "engine"), to: "engine", filter: ENGINE.map(f => path.posix.basename(f)) });
  return out;
}

/** Before packing, over the config as every wrapper left it: refuses a key or a test number in a build that is not a test build, writes the
 *  packed engine's copies, and answers the line said. */
async function packUpdateStep(env, config, root, output) {
  const version = versionGiven(env), key = rootGiven(env), meta = (config && config.extraMetadata) || {};
  const test = !!(meta.etiudaTestService || meta.etiudaTestBuild);
  if (key && !test) throw new Error(ROOT_VAR + " is set, and only a test build takes an update note under another key"); /* plant:pack-root-test */
  if (isTest(version) && !test) throw new Error(VERSION_VAR + " is a test number, and only a test build carries one"); /* plant:pack-version-test */
  if (version) {
    const html = fs.readFileSync(path.join(root, ENGINE[0]), "utf8"), hits = html.match(ENGINE_VERSION_RE) || [];
    if (hits.length !== 1) throw new Error(VERSION_VAR + ": the built engine names E_VERSION " + hits.length + " times, not once");
    const said = html.replace(ENGINE_VERSION_RE, () => "E_VERSION = " + JSON.stringify(version));
    const { scriptHashes } = await import(require("node:url").pathToFileURL(path.join(__dirname, "build.mjs")).href);
    const pin = JSON.parse(fs.readFileSync(path.join(root, ENGINE[1]), "utf8"));
    pin.hashes = scriptHashes(said); /* plant:pack-version-pin */
    const to = path.resolve(root, output, STAGE, "engine");
    fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(path.join(to, "etiuda.html"), said, "utf8");
    fs.writeFileSync(path.join(to, "etiuda.csp.json"), JSON.stringify(pin) + "\n", "utf8");
  }
  return line(version || meta.version || JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version, key);
}
const line = (version, key) => "Version: " + version + "; update notes under " + (key ? "the vendor's key and a stand-in " + key.slice(0, 12) : "the vendor's key alone");

/** After packing: what the package itself says against what was asked, as problems, and the line read back. `read(name)` is a file's bytes
 *  out of the package's asar. */
function packUpdateBack(env, read) {
  const version = versionGiven(env), key = rootGiven(env), bad = [];
  const pkg = JSON.parse(read("package.json").toString("utf8")), has = String(pkg[UPDATE_ROOT_KEY] || "");
  const engine = (/\bE_VERSION = "([^"]*)"/.exec(read("engine/etiuda.html").toString("utf8")) || [])[1];
  if (version && pkg.version !== version) bad.push(VERSION_VAR + " is " + version + " and the package says " + pkg.version);
  if (engine !== pkg.version) bad.push("the package says version " + pkg.version + " and its engine says " + engine); /* plant:pack-back-engine */
  if (has !== key) bad.push(ROOT_VAR + " was " + (key ? "set" : "unset") + " and the package " + (has ? "carries a stand-in key" : "carries none"));
  return { bad, line: line(pkg.version, has) };
}
/** packUpdateBack's reader over the asar in `resources`. */
function asarReader(resources) {
  const { extractFile } = require("@electron/asar");
  return name => extractFile(path.join(resources, "app.asar"), path.normalize(name));
}

module.exports = { VERSION_VAR, ROOT_VAR, UPDATE_ROOT_KEY, STAGE, versionGiven, rootGiven, isTest, packUpdateConfig, packUpdateStep, packUpdateBack, asarReader };
