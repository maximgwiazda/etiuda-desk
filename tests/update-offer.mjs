/* The update offer (board 991): the version note the desk reads from etiuda.dev, judged by the shell, and what the page
 * shows of it. Bare node, no window and no network.
 *
 *     node tests/update-offer.mjs        exit code is the number of failed checks, capped at 63
 *
 * THE SHELL'S HALF IS SLICED, as tests/join-policy.mjs slices the policy door: the version note's section of shell/main.js,
 * from its heading to the next section, evaluated with every name it reaches handed in here. The root key is passed in
 * by replacing the one constant in the sliced text with a stand-in key this file makes; the
 * shipped constant is held to relay/core.cjs's ROOT_PUB, and a note under the stand-in is refused under it. The fetch is a
 * stand-in answering from memory, so nothing leaves this machine. What a note is, field by field, is tests/update-note.mjs's, and the
 * look, the download and the restart are tests/updates-core.mjs's: here is what the shell hands them and lets the page ask.
 *
 * THE PAGE'S HALF is src/modules/update-offer.js imported over a stand-in window, its storage in memory: the dot, the
 * Menu's row and Settings' About lines.
 *
 * EVERY GUARD IS SHOWN RED (u-plants): the line carrying its plant tag is cut from the sliced text, or put in another form,
 * and the same case is read again in memory; nothing on disk is touched. Skipped under ETIUDA_PLANTS=off.
 */
process.removeAllListeners("warning");
process.on("warning", () => {});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { shellText, fileOf, sectionOf } from "./shell-code.cjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
createRequire(import.meta.url)("./engine.js").ensureOutputs(); /* the outputs are this source's first (tests/engine.js ensureOutputs) */
const MAIN = shellText(ROOT);
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off";
const PLANTS = 5;
/* The floor: every check below runs, or the file says it did not complete. */
const EXPECTED = 38 + (PLANTS_OFF ? 0 : PLANTS);

let asserted = 0, failed = 0;
function check(ok, line) {
  asserted++;
  if (ok) console.log("  ok   " + line);
  else { failed++; console.log("  FAIL " + line); }
}

/* ---- the shell's section, sliced ------------------------------------------------------------------------------------ */
/* From the link rule, which the release page leaves by, to the end of the version note's section. */
const FROM = "/* A WEB ADDRESS LEAVES ONLY FOR A CLICK ON IT.";
const HEAD = "/* ---- the version note (board 991)";
const TAIL = "\n/* THE HARNESS'S OWN WINDOW";
/* The two stretches are read wherever each sits in the shell's code, and joined (tests/shell-code.cjs, sectionOf). */
function section(src) {
  return [FROM, HEAD].map(h => sectionOf(src, h, [FROM, HEAD, TAIL])).join("\n");
}
const META_FROM = "let engineVersionRead = null;";
const META_TAIL = "\n/* AN EDITION FOR A NEWER ENGINE";
function metaSection(src) {
  src = fileOf(src, META_FROM);
  const from = src.indexOf(META_FROM), end = src.indexOf(META_TAIL, from);
  if (from < 0 || src.indexOf(META_FROM, from + 1) >= 0 || end < 0)
    throw new Error("engineVersion is not in shell/main.js once before catalogWaitNewer");
  return src.slice(from, end);
}
function engineMetaOf(o) {
  const opt = o || {};
  const text = opt.text || metaSection(MAIN);
  const env = {
    fs: opt.fs || fs,
    ENGINE: opt.enginePath || path.join(ROOT, "engine", "etiuda.html"),
  };
  const names = Object.keys(env);
  return new Function(...names, text + "\nreturn { engineVersion, engineBuilt, needsNewerEngine };")(...names.map(n => env[n]));
}
const req = createRequire(import.meta.url), NOTE = req("../shell/updates/note.cjs");
const SHELL_WORDS = new Function(/const SHELL_WORDS = \{[\s\S]*?\n\};/.exec(MAIN)[0] + " return SHELL_WORDS;")();
const SHIPPED_ROOT = (() => {
  const m = /const NOTE_ROOT = "([0-9a-f]{64})";/.exec(section(MAIN));
  return m ? m[1] : "";
})();

const pubHex = k => k.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
const root = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const ROOT_HEX = pubHex(root.publicKey);

/* One shell: the section evaluated over a user-data folder of its own, the engine's release, a window that hears what the
   shell sends, and stand-ins for ipcMain, the frame check and the browser. */
function shellOf(o) {
  const opt = o || {};
  let text = opt.text || section(MAIN);
  if (opt.root !== false) {
    const from = 'const NOTE_ROOT = "' + SHIPPED_ROOT + '";';
    if (text.split(from).length !== 2) throw new Error("NOTE_ROOT is not in the section once");
    text = text.replace(from, 'const NOTE_ROOT = "' + (opt.rootHex || ROOT_HEX) + '";');
  }
  const ud = opt.ud || fs.mkdtempSync(path.join(LAB, "ud-"));
  const sent = [], opened = [], on = {}, handle = {};
  const env = {
    Buffer, crypto, URL, AbortController, clearTimeout, fs, path, console: { error: () => {}, log: () => {} },
    setTimeout: opt.setTimeout || setTimeout,
    require: req, __dirname: opt.dir || path.join(ROOT, "shell"),
    testServiceOn: !!opt.lab, testIdentityBuild: () => !!opt.qa, storeServiceAt: r => opt.lab + r, shellWords: () => Object.assign({}, SHELL_WORDS[opt.lang || "en"]),
    app: { getPath: k => (k === "downloads" ? path.join(ud, "Downloads") : ud), isPackaged: true },
    engineVersion: () => (opt.running === undefined ? "2.0.0" : opt.running),
    engineBuilt: () => (opt.built === undefined ? "2026-11-15" : opt.built),
    readOwn: (f, enc) => fs.readFileSync(f, enc),
    writeReplacing: (f, t) => fs.writeFileSync(f, t, "utf8"),
    theWindow: { isDestroyed: () => false, webContents: { send: (ch, v) => sent.push([ch, v]) } },
    PLACED_ASIDE: !!opt.aside,
    harnessLaunch: () => !!opt.harness,
    updateLookOff: () => !!opt.policyOff,
    updateLookUnsure: () => !!opt.policyUnread,
    managedPolicy: () => ({ nonPersistent: !!opt.pooled }),
    POLICY_REREAD_MS: 60 * 60 * 1000,
    net: { fetch: () => { throw new Error("no network in a leg"); } },
    deskFetch: opt.fetch || (() => Promise.reject(new Error("no network in a leg"))),
    process: { platform: opt.platform || "win32", argv: ["desk.exe"].concat(opt.argv || []), env: { LOCALAPPDATA: path.join(ud, "local") }, execPath: path.join(ud, "Desk", "desk.exe"), resourcesPath: path.join(ud, "Desk", "resources") },
    deskAppId: () => "app.etiuda.desktop", setImmediate: f => f(), hidePicker: () => { sent.push(["picker hidden"]); },
    execFile: (file, args, o2, done) => { sent.push(["helper", path.basename(file), args]); done(opt.noHelper ? new Error("gone") : null, args[0] === "who" ? "limited\r\n" : "user\r\n"); },
    spawn: (...a) => { sent.push(["spawn", ...a]); return { on() {}, stdout: { on() {} }, unref() {} }; },
    updateWouldLose: opt.wouldLose, confirmUpdateLoss: () => { sent.push(["may lose"]); }, forgetUpdateLoss: () => { sent.push(["may not lose"]); },
    ipcMain: { on: (ch, fn) => { on[ch] = fn; }, handle: (ch, fn) => { handle[ch] = fn; } },
    fromEngine: e => !!(e && e.engine),
    shell: { openExternal: async u => { opened.push(u); }, showItemInFolder: f => { sent.push(["shown", f]); } },
  };
  const names = Object.keys(env);
  const api = new Function(...names, text + "\nreturn { noteWant, updates, updateFolder, updateKind, updateBoxWords, armNoteLook, NOTE_FIRST_MS };")(
    ...names.map(n => env[n]));
  return Object.assign(api, { ud, sent, opened, on, handle, readNote: t => NOTE.readNote(t, api.noteWant()) });
}

/* A note as the signing command would make it, signed by `key`; `body` reshapes the served JSON after signing. */
function note(fields, key, body) {
  const n = Object.assign({ kind: "etiuda-update-note", format: 2, app: "desk", service: "live", serial: 5, version: "2.0.1", released: "2026-12-01" }, fields || {});
  if (!n.page) n.page = "https://etiuda.dev/new/" + n.version.replace(/-.*/, "") + "/";
  if (!n.files) n.files = [{ for: "win", url: "https://etiuda.dev/" + (n.service === "test" ? "files-staging/" : "files/") + n.app + "/" + n.version + "/setup.exe", size: 9, sha256: "ab".repeat(32) }];
  n.sig = { alg: "ed25519", keyId: "vendor-root", value: crypto.sign(null, NOTE.noteBytes(n), (key || root).privateKey).toString("hex") };
  return body ? body(n) : JSON.stringify(n);
}
/* A fetch from memory: `answer(url, init)` gives {status, body, length?, stream?}, and every call is kept. */
function fetchOf(answer) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const a = await answer(url, init);
    const bytes = Buffer.from(a.body == null ? "" : a.body);
    if (a.stream) {
      const rs = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 256) c.enqueue(new Uint8Array(bytes.subarray(i, i + 256))); c.close(); } });
      return new Response(rs, { status: a.status || 200 });
    }
    return new Response(bytes, { status: a.status || 200 });
  };
  f.calls = calls;
  return f;
}
const serve = text => fetchOf(() => ({ status: 200, body: text }));

const LAB = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-update-offer-"));
const MOD = n => pathToFileURL(path.join(ROOT, "src", "modules", n)).href;
/* The shell's own timers are unref'd, so the leg holds the process open while it waits on them. */
const keepAlive = setInterval(() => {}, 60000);

try {
  /* ---- u1: the key, the route and the shape ------------------------------------------------------------------------ */
  const relayRoot = (/const ROOT_PUB = "([0-9a-f]{64})";/.exec(fs.readFileSync(path.join(ROOT, "relay", "core.cjs"), "utf8")) || [])[1];
  check(!!SHIPPED_ROOT && SHIPPED_ROOT === relayRoot, "u1a the shell's root key is relay/core.cjs's ROOT_PUB (" + SHIPPED_ROOT.slice(0, 12) + ")");
  const S0 = shellOf();
  const LIVE = S0.noteWant().url, LAB_AT = "https://etiuda.dev/licence-staging/v1/", STAND_IN = pubHex(other.publicKey);
  /* A package.json of this leg's own, read where the shell reads its package's. */
  const packed = fs.mkdtempSync(path.join(LAB, "pkg-"));
  fs.writeFileSync(path.join(packed, "package.json"), JSON.stringify({ etiudaUpdateRoot: STAND_IN }));
  fs.cpSync(path.join(ROOT, "shell", "updates"), path.join(packed, "shell", "updates"), { recursive: true });
  const wants = o => { const w = shellOf(Object.assign({ dir: path.join(packed, "shell") }, o)).noteWant(); return [w.app, w.service, w.root.length, w.root[1] === STAND_IN, w.url].join(" "); };
  check(wants({}) === "desk live 1 false https://etiuda.dev/licence/v1/note/desk" && wants({ lab: LAB_AT }) === "desk test 2 true " + LAB_AT + "note/desk" && wants({ qa: true }) === "desk test 2 true "
    && S0.noteWant().root[0] === ROOT_HEX,
    "u1b an ordinary build takes the live service's notes under the vendor's root alone, whatever its package carries; a Test Service build its own service's test notes, under its stand-in key too; the legs' build has no address");
  const real = shellOf({ root: false });
  check(real.readNote(note()).why === "signature" && S0.readNote(note()).note,
    "u1c a note under the stand-in key holds where the stand-in is passed in, and is refused under the shipped root key");

  /* u4o, u4p (review finding 3): an unreadable engine version is not cached as "", and makes the look fail (updates-core's unknown). */
  let engineBody = null;
  const metaRead = engineMetaOf({
    enginePath: "/fake/etiuda.html",
    fs: { readFileSync: () => { if (engineBody === null) throw new Error("ENOENT"); return engineBody; } }
  });
  const evMiss = metaRead.engineVersion();
  engineBody = "<html>no marker here</html>";
  const evNoMarker = metaRead.engineVersion();
  engineBody = 'var E_VERSION = "2.0.0";';
  const evOk = metaRead.engineVersion();
  engineBody = null;
  const evCached = metaRead.engineVersion();
  check(evMiss === "" && evNoMarker === "" && evOk === "2.0.0" && evCached === "2.0.0",
    "u4o a failed read of the engine version is not cached as empty, while a good read is cached: " + JSON.stringify([evMiss, evNoMarker, evOk, evCached]));

  /* u4s, u4t, u4u (review finding 1): E_BUILT is read without caching failures, and a note released before E_BUILT is refused. */
  let builtBody = null;
  const builtRead = engineMetaOf({
    enginePath: "/fake/etiuda.html",
    fs: { readFileSync: () => { if (builtBody === null) throw new Error("ENOENT"); return builtBody; } }
  });
  const ebMiss = typeof builtRead.engineBuilt === "function" ? builtRead.engineBuilt() : "missing-fn";
  builtBody = 'var E_BUILT = "@E_BUILT@";';
  const ebPlaceholder = typeof builtRead.engineBuilt === "function" ? builtRead.engineBuilt() : "missing-fn";
  builtBody = 'var E_BUILT = "2026-02-30";';
  const ebBadDay = typeof builtRead.engineBuilt === "function" ? builtRead.engineBuilt() : "missing-fn";
  builtBody = 'var E_BUILT = "2026-11-15";';
  const ebOk = typeof builtRead.engineBuilt === "function" ? builtRead.engineBuilt() : "missing-fn";
  builtBody = null;
  const ebCached = typeof builtRead.engineBuilt === "function" ? builtRead.engineBuilt() : "missing-fn";
  check(ebMiss === "" && ebPlaceholder === "" && ebBadDay === "" && ebOk === "2026-11-15" && ebCached === "2026-11-15",
    "u4s a failed or unbuilt read of E_BUILT is not cached as empty, while a real calendar day is cached: " + JSON.stringify([ebMiss, ebPlaceholder, ebBadDay, ebOk, ebCached]));

  /* ---- u5: what the shell hands the core, what the page may ask, and the timer ------------------------------------ */
  const offering = async o => { const S = shellOf(Object.assign({ fetch: serve(note({ version: "2.0.2" })) }, o)); await S.updates().look(); return S; };
  const S4 = await offering(), ask = (S, engine) => { const e = { engine }; S.on["etiuda:update-state"](e); return e.returnValue; };
  const open = S4.handle["etiuda:update-open"], click = ev => { const e = Object.assign({}, ev); S4.on["etiuda:update-click"](e); return e; };
  const unclicked = open({ engine: true }), openedBefore = S4.opened.length;
  click({ engine: false });
  const otherFrameClick = open({ engine: true }), openedOther = S4.opened.length;
  click({ engine: true });
  const notEngine = open({ engine: false });
  const okOpen = open({ engine: true });
  const spent = open({ engine: true });
  check(unclicked === false && openedBefore === 0 && otherFrameClick === false && openedOther === 0 && notEngine === false
    && okOpen === true && spent === false && S4.opened.length === 1 && S4.opened[0] === "https://etiuda.dev/new/2.0.2/?lang=en",
    "u5a the release page leaves for a click on its button alone, from the engine's own frame, once a click, at the kept note's address: "
    + JSON.stringify(S4.opened));
  const S5 = shellOf({ fetch: () => Promise.reject(new Error("no line")) });
  await S5.updates().look();
  S5.on["etiuda:update-click"]({ engine: true });
  check(S5.handle["etiuda:update-open"]({ engine: true }) === false && S5.opened.length === 0,
    "u5b with no offer standing, a click on the button opens nothing");
  const told = ask(S4, true), pushed = S4.sent.filter(x => x[0] === "etiuda:update").at(-1);
  check(told && told.is === "out" && told.version === "2.0.2" && told.act === "restart" && ask(S4, false) === null && JSON.stringify(pushed[1]) === JSON.stringify(told)
    && !/https|setup|[\\/]/.test(JSON.stringify(told)), "u5c the page asks the one state and is sent it at each change, with no address or path in it; another frame is told nothing: " + JSON.stringify(told));
  const act = (S, engine, ...a) => S.handle["etiuda:update-act"]({ engine }, ...a);
  const down = shellOf({ ud: S4.ud, fetch: async () => { throw new Error("no line"); } }), acts = [await act(down, false, "download"), await act(down, true, "download", "https://example.com/x.exe"), await act(down, true, "restart")];
  const before = ask(down, true).is, real2 = await act(down, true, "download");
  check(acts.join() === "no,no,no" && before === "out" && real2 === "done", "u5c2 an act is taken from the engine's own frame and with no address in it: " + acts.concat(real2).join());
  const LA = path.join(S4.ud, "local", path.basename(S4.ud), "updates");
  check(S4.updateFolder() === LA && shellOf({ ud: S4.ud, argv: ["--user-data-dir=" + S4.ud] }).updateFolder() === path.join(S4.ud, "updates") && S4.updateKind() === "win" && shellOf({ platform: "linux" }).updateKind() === "deb"
    && S4.sent.filter(x => x[0] === "helper").map(x => x[1] + ":" + x[2][0]).join() === "update-helper.exe:where,update-helper.exe:who",
    "u5c3 a download goes to the account's local folder, never the roaming profile, or beside a user-data folder a start names; how it is installed is asked of the helper beside the program");
  const boxes = ["en", "pl"].map(lang => shellOf({ lang }).updateBoxWords("2.0.2"));
  check(boxes.every(b => Object.values(b.missing).concat(Object.values(b.silent)).every(v => typeof v === "string" && v && v.indexOf("{") < 0)) && boxes[0].silent.title === "Etiuda Desk 2.0.2 did not start" && boxes[1].silent.title === "Etiuda Desk 2.0.2 nie uruchamia się",
    "u5c4 the helper's two boxes have their words in both languages");
  /* The whole press: a note, its file, and Restart, over this shell's own hands. */
  const BODY = Buffer.from("a setup of nine"), full = note({ version: "2.0.2", files: [{ for: "win", url: "https://etiuda.dev/files/desk/2.0.2/setup.exe", size: BODY.length, sha256: crypto.createHash("sha256").update(BODY).digest("hex") }] });
  const press = async wouldLose => {
    const S = shellOf({ wouldLose, fetch: async u => new Response(/note\/desk$/.test(u) ? full : BODY, { status: 200 }) });
    fs.mkdirSync(path.join(S.ud, "Desk", "resources"), { recursive: true }); fs.writeFileSync(path.join(S.ud, "Desk", "resources", "update-helper.exe"), "x");
    await S.updates().look(); await act(S, true, "download");
    for (let i = 0; i < 400 && ask(S, true).is !== "ready"; i++) await new Promise(r2 => setTimeout(r2, 10));
    return S;
  };
  const P1 = await press(), s1 = await act(P1, true, "restart"), sp = P1.sent.find(x => x[0] === "spawn"), dir1 = path.join(P1.updateFolder(), "2.0.2");
  check(s1 === "done" && sp && sp[1] === path.join(dir1, "update-helper.exe") && sp[2][0] === "run" && sp[3].cwd === dir1 && P1.sent.some(x => x[0] === "picker hidden") && !P1.sent.some(x => x[0] === "may lose")
    && JSON.parse(fs.readFileSync(path.join(dir1, "plan.json"), "utf8")).programArgs.join() === "--after-update", "u5c5 Restart starts the helper's copy in the update's own folder, and Quick replies closes with the press");
  const P2 = await press(() => true), s2 = ask(P2, true).loses, a2 = await act(P2, true, "restart"), a3 = await act(P2, true, "restart", true);
  check(s2 === true && a2 === "asks" && a3 === "done" && P2.sent.filter(x => /lose/.test(x[0])).map(x => x[0]).join() === "may lose", "u5c6 typed work that cannot be kept is told in the state, stops a press without the person's yes, and with it lets the close go on: " + [s2, a2, a3].join());
  const timers = [];
  const fakeTimer = (fn, ms) => { timers.push(ms); return { unref() {} }; };
  const S5a = shellOf({ aside: true, setTimeout: fakeTimer, net: { fetch: () => { throw new Error("reached"); } } });
  S5a.armNoteLook();
  const S5b = shellOf({ setTimeout: fakeTimer, net: { fetch: () => { throw new Error("reached"); } } });
  S5b.armNoteLook(); S5b.armNoteLook();
  check(timers.length === 1 && timers[0] === 60 * 1000 && S5b.NOTE_FIRST_MS === 60000,
    "u5d the first look is armed a minute after the window opens, once, and never from the harness's own window: " + JSON.stringify(timers));
  /* u5d2: any harness start (--user-data-dir, ETIUDA_TEST_DOCUMENTS and the rest, harnessLaunch) arms no look, so a leg past a
     minute never asks production etiuda.dev (04147d77). */
  const harnessTimers = [];
  const S5e = shellOf({ harness: true, setTimeout: (fn, ms) => { harnessTimers.push(ms); return { unref() {} }; }, net: { fetch: () => { throw new Error("reached"); } } });
  S5e.armNoteLook();
  check(harnessTimers.length === 0, "u5d2 a harness start arms no look at all: " + JSON.stringify(harnessTimers));
  /* u5d3: machine policy turns the look off (DeskNoUpdateCheck, decision 10): no look is armed,
     and a note kept before the policy was set offers nothing. */
  const offTimers = [];
  const S5f = shellOf({ policyOff: true, setTimeout: (fn, ms) => { offTimers.push(ms); return { unref() {} }; }, net: { fetch: () => { throw new Error("reached"); } } });
  S5f.armNoteLook();
  check(offTimers.length === 0, "u5d3 machine policy that turns the look off arms no look at all: " + JSON.stringify(offTimers));
  const S5g = shellOf({ ud: S4.ud, policyOff: true });
  check(S5g.updates().state().is === "unchecked" && shellOf({ ud: S4.ud }).updates().state().version === "2.0.2",
    "u5d4 under that policy a note kept before offers nothing, and the same folder without it still offers 2.0.2");
  /* u5d5: a policy key there and unread keeps the look off, and the look is asked again once the shell would read the key
     again (review 17 of the update offer, finding 4): the read then working and naming no switch arms the first look. */
  const unsureTimers = [], unsureOpt = { policyOff: true, policyUnread: true, net: { fetch: () => { throw new Error("reached"); } },
    setTimeout: (fn, ms) => { unsureTimers.push({ fn: fn, ms: ms }); return { unref() {} }; } };
  const S5h = shellOf(unsureOpt);
  S5h.armNoteLook();
  const waited = unsureTimers.map(t => t.ms);
  unsureOpt.policyOff = false; unsureOpt.policyUnread = false;
  if (unsureTimers[0]) unsureTimers[0].fn();
  check(JSON.stringify(waited) === JSON.stringify([3600000]) && unsureTimers.length === 2 && unsureTimers[1].ms === 60000,
    "u5d5 an unread policy key arms no look and asks again in an hour, and the read then naming no switch arms the first look: "
    + JSON.stringify(unsureTimers.map(t => t.ms)));
  /* The preload: a trusted click whose path holds the release page's button tells main so; an untrusted one, or a middle
     click, does not; and E_HOST carries the four verbs. */
  const pre = { sync: [], invoke: [], listeners: {} };
  const savedWindow = globalThis.window;
  globalThis.window = { addEventListener: (t, fn) => { pre.listeners[t] = fn; } };
  const bridge = {};
  new Function("require", "process", fs.readFileSync(path.join(ROOT, "shell", "preload.js"), "utf8"))(
    n => (n === "electron" ? {
      contextBridge: { exposeInMainWorld: (k, v) => { bridge[k] = v; }, executeInMainWorld: () => {} },
      ipcRenderer: { sendSync: (ch, ...a) => { pre.sync.push(ch); return ch === "etiuda:host" ? { platform: "win32" } : null; },
        invoke: (ch, ...a) => { pre.invoke.push(ch); return Promise.resolve(true); }, send: () => {}, on: () => {} },
      webUtils: { getPathForFile: () => "" } } : null),
    { argv: ["electron", "."] });
  const button = { localName: "button", dataset: { eOpen: "update" } }, plainBtn = { localName: "button", dataset: {} };
  const fire = (type, trusted, pathNodes, btn) => pre.listeners[type] && pre.listeners[type]({ type, isTrusted: trusted, button: btn || 0, composedPath: () => pathNodes });
  const base = pre.sync.length;
  fire("click", false, [button]); fire("click", true, [plainBtn]); fire("auxclick", true, [button], 1);
  const quiet = pre.sync.slice(base).length;
  fire("click", true, [{ localName: "span", dataset: {} }, button]);
  const heard = pre.sync.slice(base);
  const H = bridge.E_HOST || {};
  H.updateState(); H.updateAct("restart", true); H.openUpdatePage();
  globalThis.window = savedWindow;
  check(quiet === 0 && heard.length === 1 && heard[0] === "etiuda:update-click" && pre.sync[pre.sync.length - 1] === "etiuda:update-state"
    && pre.invoke[pre.invoke.length - 1] === "etiuda:update-open" && pre.invoke.includes("etiuda:update-act") && typeof H.onUpdate === "function",
    "u5e the preload tells main of a trusted click on the release page's button alone, and E_HOST asks the state, an act and the open");

  /* ---- u6: the page ------------------------------------------------------------------------------------------------ */
  const mem = new Map();
  const store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(String(k), String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i] || null, get length() { return mem.size; } };
  const els = {};
  const el = id => (els["#" + id] = { id, hidden: true, attrs: {}, textContent: "", title: "",
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } });
  ["settingsBtn", "updDot", "menuUpdate", "menuUpdateT", "menuUpdateSee", "menuUpdateSep"].forEach(el);
  let hostState = { is: "out", version: "2.0.1" }, onUpdate = null, pageOpened = 0;
  const host = { updateState: () => hostState, onUpdate: fn => { onUpdate = fn; }, openUpdatePage: () => { pageOpened++; return Promise.resolve(true); } };
  globalThis.window = { localStorage: store, sessionStorage: store, addEventListener() {}, removeEventListener() {}, E_HOST: host };
  globalThis.localStorage = store;
  globalThis.document = { querySelector: s => els[s] || null, addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };
  store.setItem("eUiLang", "en");
  const UP = await import(MOD("update-offer.js"));
  UP.wireUpdateOffer();
  const dot = els["#updDot"], row = els["#menuUpdate"];
  check(!dot.hidden && !row.hidden && !els["#menuUpdateSep"].hidden && els["#menuUpdateT"].textContent === "Etiuda Desk 2.0.1 is available"
    && els["#menuUpdateSee"].textContent === "See what's new" && els["#menuUpdateSee"].title === "Opens the page of this release",
    "u6a an offer shows the dot and the Menu's first row: Etiuda Desk 2.0.1 is available, and See what's new");
  check(dot.getAttribute("aria-label") === "A newer Etiuda Desk is available: 2.0.1" && dot.title === "A newer Etiuda Desk is available: 2.0.1"
    && els["#settingsBtn"].getAttribute("aria-describedby") === "updDot",
    "u6b the dot says itself in words, to the pointer and to a screen reader through the Menu button");
  UP.openUpdatePage();
  check(pageOpened === 1, "u6c See what's new asks the shell to open the release page, naming no address");
  const stays = ["downloading", "stopped", "ready", "preparing", "refused", "downloaded", "admin"].filter(is => { onUpdate({ is, version: "2.0.1" }); return dot.hidden || row.hidden || UP.updateOffered() !== "2.0.1"; });
  check(!stays.length && UP.updateLater === undefined && store.getItem("eUpdateLater") === null, "u6d the release stays on offer through every part of its way, and nothing puts it off" + stays.join());
  const aboutOff = UP.updateAbout("2.0.0");
  check(aboutOff && aboutOff.lines.join(" | ") === "This version: 2.0.0 | Newest available: 2.0.1" && aboutOff.offer === "2.0.1",
    "u6g About shows the running and the offered release one above the other: " + (aboutOff && aboutOff.lines.join(" | ")));
  onUpdate({ is: "newest", version: "" });
  check(dot.hidden && row.hidden && UP.updateAbout("2.0.0").lines[1] === "This is the newest version.",
    "u6h with nothing newer the dot and the row go, and About says This is the newest version.");
  onUpdate({ is: "none", version: "" });
  check(dot.hidden && row.hidden && UP.updateAbout("2.0.0").lines[1] === "No version newer than this build has been published.",
    "u6n a build newer than every published note shows nothing, and About says No version newer than this build has been published., not that the check failed");
  onUpdate({ is: "unchecked", version: "" });
  const failLine = "Whether a newer version exists could not be checked just now.";
  check(dot.hidden && row.hidden && UP.updateAbout("2.0.0").lines[1] === failLine, "u6i a look that failed shows nothing but About's could-not-check line");
  onUpdate({});
  check(UP.updateAbout("2.0.0").lines[1] === failLine, "u6j before any look ends, About says the same line");
  onUpdate({ is: "out", version: "<b>2</b>" });
  check(dot.hidden && row.hidden, "u6k an answer not shaped as a release shows nothing");
  store.setItem("eUiLang", "pl");
  onUpdate({ is: "out", version: "2.0.2" });
  const pl = UP.updateAbout("2.0.0").lines.join(" | ");
  check(els["#menuUpdateT"].textContent === "Dostępna jest nowa wersja Etiudy Desk: 2.0.2" && els["#menuUpdateSee"].textContent === "Co nowego"
    && dot.getAttribute("aria-label") === "Dostępna jest nowsza Etiuda Desk: 2.0.2"
    && pl === "Ta wersja: 2.0.0 | Najnowsza dostępna: 2.0.2",
    "u6l in Polish the row, the dot and About read the copywriter's words: " + pl);
  store.setItem("eUiLang", "en");
  window.E_HOST = undefined;
  UP.syncUpdateOffer();
  check(dot.hidden && row.hidden && UP.updateAbout("2.0.0") === null, "u6m in a browser nothing is shown and About keeps its bare version");
  window.E_HOST = host;

  /* ---- u7: the markup the page draws into ------------------------------------------------------------------------- */
  const tpl = fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8");
  const menuAt = tpl.indexOf('<div class="menu" id="settingsMenu"'), firstBtn = tpl.indexOf("<button", menuAt), rowAt = tpl.indexOf('id="menuUpdate"', menuAt);
  check(menuAt > 0 && rowAt > menuAt && rowAt < firstBtn && /<button type="button" role="menuitem" data-act="update-see" data-e-open="update" id="menuUpdateSee"><\/button><\/div>/.test(tpl) && !/update-later/.test(tpl),
    "u7a the row stands first in the Menu, its action an ordinary button the Menu's keys walk, marked for the preload");
  check(/id="settingsBtn"[^>]*>(?:(?!<\/button>)[\s\S])*<span class="upd-dot" id="updDot" role="img" data-i18n-skip hidden><\/span><\/button>/.test(tpl),
    "u7b the dot is inside the Menu button, hidden until an offer stands");
  const hm = fs.readFileSync(path.join(ROOT, "src", "modules", "header-menus.js"), "utf8");
  check(/act==="update-see"\)\{ closeSettingsMenu\(\); openUpdatePage\(\); \}/.test(hm)
    && /function syncSettingsMenu\(\)\{[^}]*syncUpdateOffer\(\);/.test(hm),
    "u7c the Menu's action opens the page, and every open of the Menu reads the offer afresh");
  const built = fs.readFileSync(path.join(ROOT, "engine", "etiuda.html"), "utf8");
  check(built.indexOf("Whether a newer version exists could not be checked just now.") > 0 && built.indexOf('id="menuUpdateSee"') > 0,
    "u7d the built engine carries the offer's words and markup");

  /* ---- u8: the page is told of the edition that waits for a newer Etiuda, and told when it is gone ------------------------------ */
  /* The shell's section for it (waitNewer, newerKey, sayNewer), evaluated over stand-ins; `gone` clears the wait as each read of the folder does. */
  const newerText = sectionOf(MAIN, "/* AN EDITION FOR A NEWER ENGINE IS KEPT AND NOT READ", ["function refusedByEngine"]);
  const newerShell = () => {
    const sent = [], env = { path, editionRev: d => d.rev, openedWith: null, refuseOpened: () => {} };
    const api = new Function(...Object.keys(env), newerText + "\nreturn { waitNewer, sayNewer, gone: () => { catalogWaitNewer = null; } };")(...Object.values(env));
    return Object.assign(api, { sent, win: { isDestroyed: () => false, webContents: { send: (ch, v) => sent.push([ch, v]) } } });
  };
  {
    const a = newerShell();
    a.waitNewer("C:/lab/lamp-2.ec", "99.0.0", { rev: 2 });
    a.sayNewer(a.win); a.sayNewer(a.win);
    check(a.sent.length === 1 && a.sent[0][0] === "etiuda:catalog-newer" && a.sent[0][1].name === "lamp-2.ec" && a.sent[0][1].version === "99.0.0",
      "u8a the waiting edition is told to the page once: its name and the release it needs");
    a.gone(); a.sayNewer(a.win); a.sayNewer(a.win);
    check(a.sent.length === 2 && a.sent[1][0] === "etiuda:catalog-newer" && a.sent[1][1] === null,
      "u8b when the waiting edition is gone the page is told null, once, so the problem the page stood on its account is taken down");
    const b = newerShell();
    b.sayNewer(b.win); b.gone(); b.sayNewer(b.win);
    check(b.sent.length === 0, "u8c with no edition ever waiting, nothing is told");
  }

  /* ---- u-plants: each guard lifted in memory, its case read again ------------------------------------------------- */
  if (PLANTS_OFF) console.log("  NOT RUN u-plants: ETIUDA_PLANTS=off");
  else {
    const SEC = section(MAIN);
    const lifted = (tag, replacement, o) => {
      const lines = SEC.split("\n"), at = lines.findIndex(l => l.indexOf(tag) >= 0);
      if (at < 0 || lines.findIndex((l, i) => i > at && l.indexOf(tag) >= 0) >= 0) throw new Error(tag + " is not in the section once");
      lines.splice(at, 1, ...(replacement === undefined ? [] : [replacement]));
      return shellOf(Object.assign({ text: lines.join("\n") }, o || {}));
    };
    const frame = lifted("plant:update-frame", "", { ud: S4.ud }), seen = { engine: false };
    frame.on["etiuda:update-state"](seen);
    check(!!seen.returnValue, "u-plant update-frame lifted tells the state to another frame");
    const PF = lifted("plant:update-act-frame", "", { ud: S4.ud, fetch: async () => { throw new Error("no line"); } });
    check(await act(PF, false, "download") === "done", "u-plant update-act-frame lifted takes another frame's act");
    const want = lifted("plant:note-service-follows", '  const service = "live";', { lab: LAB_AT }).noteWant();
    check(want.url === LIVE, "u-plant note-service-follows turned has a Test Service build ask the live service for its note");
    const rearm = [];
    lifted("plant:look-rearm", undefined, { policyOff: true, policyUnread: true, net: { fetch: () => { throw new Error("reached"); } },
      setTimeout: (fn, ms) => { rearm.push(ms); return { unref() {} }; } }).armNoteLook();
    check(rearm.length === 0, "u-plant look-rearm lifted leaves an unread key's look off for the run: " + JSON.stringify(rearm));
    const metaLines = metaSection(MAIN).split("\n"), mvAt = metaLines.findIndex(l => l.indexOf("plant:engine-version-nocache") >= 0);
    if (mvAt < 0 || metaLines.findIndex((l, i) => i > mvAt && l.indexOf("plant:engine-version-nocache") >= 0) >= 0)
      throw new Error("plant:engine-version-nocache is not in engineVersion once");
    metaLines.splice(mvAt, 1, '  if (!m) { engineVersionRead = ""; return ""; }');
    let pBody = null;
    const metaLifted = engineMetaOf({
      text: metaLines.join("\n"),
      enginePath: "/fake/etiuda.html",
      fs: { readFileSync: () => { if (pBody === null) throw new Error("ENOENT"); return pBody; } }
    });
    metaLifted.engineVersion();
    pBody = 'var E_VERSION = "2.0.0";';
    check(metaLifted.engineVersion() === "", "u-plant engine-version-nocache lifted keeps caching empty on a failed read");
  }
} catch (e) {
  check(false, "the leg stopped: " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" / ") : String(e)));
} finally {
  clearInterval(keepAlive);
  try { fs.rmSync(LAB, { recursive: true, force: true }); } catch { /* left for the system's temp sweep */ }
}

const complete = asserted === EXPECTED;
console.log("\nupdate-offer: " + (asserted - failed) + "/" + asserted + " passed" + (complete ? "" : ", expected " + EXPECTED + " checks: NOT COMPLETE"));
process.exit(failed > 0 ? Math.min(failed, 63) : complete ? 0 : 78);
