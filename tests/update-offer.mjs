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
 * THE PAGE'S HALF is the built engine page in headless Chrome, over a stand-in E_HOST whose state this file pushes and whose
 * acts it records: the bubble, the mark, About's version row, the question before Restart and the cover. The words are the
 * designer's, copied here by hand.
 *
 * EVERY GUARD IS SHOWN RED (u-plants): the line carrying its plant tag is cut from the sliced text, or from a copy of the
 * page built again, or put in another form, and the same case is read again; nothing tracked is touched. Skipped under
 * ETIUDA_PLANTS=off.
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
import * as esbuild from "esbuild";
import puppeteer from "puppeteer-core";
import { OPTIONS } from "../tools/bundler-probe/build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
createRequire(import.meta.url)("./engine.js").ensureOutputs(); /* the outputs are this source's first (tests/engine.js ensureOutputs) */
const MAIN = shellText(ROOT);
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off";
const PLANTS = 14;
/* The floor: every check below runs, or the file says it did not complete. */
const EXPECTED = 82 + (PLANTS_OFF ? 0 : PLANTS);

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
/* ---- u6: the page ------------------------------------------------------------------------------------------------------ */
const E = createRequire(import.meta.url)("./engine.js");
const { seatPage } = createRequire(import.meta.url)("./seat-page.js");
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, "shell", "sample-catalog.ec"), "utf8"));
const urlOf = f => pathToFileURL(f).href;
const ENGINE_URL = urlOf(path.join(ROOT, "engine", "etiuda.html"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MB = 1048576;
const ST = o => Object.assign({ is: "out", version: "2.1.0", old: "2.0.0", released: "2026-12-16", size: 256 * MB, got: 0, need: 0, cause: "", act: "restart", allUsers: false, closed: "", loses: false }, o);
/* The short month and day of the release, the year only where it is another one, from tables of this file's own. */
const DAY = { en: "16 Dec", pl: "16 gru" };
const day = lang => DAY[lang] + (new Date().getFullYear() === 2026 ? "" : " 2026");
let browser = null;

async function bootPage(o) {
  const cfg = Object.assign({ url: ENGINE_URL, lang: "en", theme: "light", width: 1280, height: 860, platform: "win32", state: ST({ is: "newest", version: "" }) }, o);
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: cfg.width, height: cfg.height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(c => {
    let desk = { eTourDone_v3: "1", eTourInvite_v3: "1", eFirstSigninSeen: "1", eAgent: "Bench Agent", eNameAsked: "1", eTheme: c.theme, eUiLang: c.lang, eStill: "1", eRail: "1" };
    const U = window.__u = { state: c.state, acts: [], pages: 0, mini: 0, cb: null, reply: "done", push(s) { U.state = s; if (U.cb) U.cb(s); } };
    window.E_HOST = {
      platform: c.platform,
      deskRead: () => JSON.stringify(desk), deskSave: t => { desk = JSON.parse(t); return true; }, deskWrite: t => { desk = JSON.parse(t); return Promise.resolve(true); },
      deskPatch: (t, now) => { const p = JSON.parse(t); Object.keys(p).forEach(k => { if (p[k] === null) delete desk[k]; else desk[k] = p[k]; }); return now ? true : Promise.resolve(true); },
      onDeskSynced: () => {},
      updateState: () => U.state, onUpdate: fn => { U.cb = fn; },
      updateAct: (n, a) => { U.acts.push(a === undefined || a === null ? n : n + ":" + a); return Promise.resolve(n === "restart" ? U.reply : "done"); },
      openUpdatePage: () => { U.pages++; return Promise.resolve(true); },
      minimize: () => { U.mini++; }, maximize: () => {}, close: () => {}, quit: () => {},
    };
  }, cfg);
  /* Every toast as it shows, from the page's start. */
  await page.evaluateOnNewDocument(() => {
    window.__toasts = [];
    addEventListener("DOMContentLoaded", () => {
      const el = document.querySelector("#toast");
      new MutationObserver(() => { if (el.classList.contains("show") && window.__toasts.indexOf(el.textContent) < 0) window.__toasts.push(el.textContent); }).observe(el, { attributes: true, childList: true, subtree: true });
    });
  });
  await seatPage(page);
  await E.seedCatalog(page, SAMPLE);
  await page.goto(cfg.url, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => !!document.getElementById("ecYes") || document.querySelectorAll("#list .card").length > 0, { timeout: 30000 });
  if (await page.$("#ecYes")) { await page.click("#ecYes"); await page.waitForNavigation({ waitUntil: "load", timeout: 1500 }).catch(() => null); }
  await page.waitForFunction(() => document.querySelectorAll("#list .card").length > 0 && !document.getElementById("ecYes") && !document.querySelector(".e-launch-veil"), { timeout: 30000 });
  await page.evaluate(() => document.documentElement.classList.add("e-still"));
  page.done = () => ctx.close();
  return page;
}
const push = (page, state) => page.evaluate(s => window.__u.push(s), state);
const acts = page => page.evaluate(() => window.__u.acts.slice());
/* The bubble as the eye reads it, or null. */
const bubble = page => page.evaluate(() => {
  const b = document.querySelector("#eUpdBub:not(.e-gone)");
  if (!b) return null;
  const r = b.getBoundingClientRect(), last = b.querySelector(".upq-a>button:last-child").getBoundingClientRect();
  return { title: b.querySelector("h3").textContent, line: b.querySelector(".upb-p").textContent, acts: [...b.querySelectorAll("[data-up]")].map(x => x.textContent),
    role: b.getAttribute("role"), width: Math.round(r.width), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
    last: [Math.round(last.right), Math.round(last.top)], side: b.getAttribute("data-side"), bar: !b.querySelector(".upb-bar").hasAttribute("data-off"),
    focusIn: b.contains(document.activeElement), focused: b.contains(document.activeElement) ? document.activeElement.textContent : "" };
});
async function until(page, test, ms) {
  const end = Date.now() + (ms || 3000);
  for (;;) {
    const b = await bubble(page);
    if (test(b)) return b;
    if (Date.now() > end) return b;
    await sleep(100);
  }
}
const press = (page, what) => page.click('#eUpdBub [data-up="' + what + '"]');
const about = page => page.evaluate(() => {
  const r = document.querySelector("#screenHost .about-ver");
  if (!r || !r.getClientRects().length) return null;
  const line = r.querySelector(".about-up");
  return { line: line ? line.textContent : "", acts: [...r.querySelectorAll(".up-ab button")].map(x => x.textContent) };
});
const marks = page => page.evaluate(() => ["#updDot", "#updRow"].map(q => { const d = document.querySelector(q); return d.hidden ? "" : d.classList.contains("ring") ? "ring:" + d.style.getPropertyValue("--got") : "dot"; }).join(","));
const openAbout = async page => { await page.evaluate(() => openSettings("about")); await sleep(300); };
const toList = async page => { await page.evaluate(() => { const t = document.querySelector("#tabsBar .tab[data-tid]"); if (t) t.click(); }); await sleep(300); };
const toMenu = async page => { await page.click("#settingsBtn"); await sleep(250); };

const gap = (page, sel) => page.evaluate(sel => {
  const b = document.querySelector("#eUpdBub:not(.e-gone)"), c = document.querySelector(sel), tip = b.querySelector(":scope > .bub-tip").getBoundingClientRect(), r = c.getBoundingClientRect(), side = b.getAttribute("data-side");
  const along = side === "below" ? tip.left + tip.width / 2 : tip.top + tip.height / 2, lo = side === "below" ? r.left : r.top, hi = side === "below" ? r.right : r.bottom;
  return { side, on: along >= lo - 1 && along <= hi + 1 };
}, sel);

/* About's two sentences where someone else, or the installer run by hand, installs it. */
const ROW13 = "Newest available: 2.1.0. An administrator installs it on this computer.";
const ROW13C = "Newest available: 2.1.0. On this computer it is installed by running its installer.";
const GONE = "The downloaded file is gone; an antivirus may have removed it. Nothing was changed.";
const GONE_PL = "Pobranego pliku już nie ma; mógł go usunąć antywirus. Nic się nie zmieniło.";

/* Every case the page's plants lift is a function of the page's address alone, answering true where the guard holds. */
const CASES = {
  async closed(url) {
    const page = await bootPage({ url, state: ST({ is: "ready", closed: "ready", got: 256 * MB }) });
    await sleep(1500);
    const a = await bubble(page);
    await push(page, ST({ is: "ready", closed: "out", got: 256 * MB }));
    const b = await until(page, x => !!x);
    await page.done();
    return { ok: a === null && !!b && b.title === "Version 2.1.0 is ready", a, b };
  },
  async underAbout(url) {
    const page = await bootPage({ url });
    await push(page, ST({}));
    const first = await until(page, x => !!x);
    await openAbout(page);
    const under = await bubble(page);
    await page.done();
    return { ok: !!first && under === null, first: !!first, under };
  },
  async afterRevision(url) {
    const page = await bootPage({ url });
    const due = await page.evaluate(() => { keepNewsNow({ r: 9, e: "2026-12-20", unread: true, owed: false, items: [], notes: { en: "A note." } }); return revisionDue(); });
    await push(page, ST({}));
    await sleep(1500);
    const held = await bubble(page);
    await page.evaluate(() => newsSeen());
    const after = await until(page, x => !!x);
    await page.done();
    return { ok: due === true && held === null && !!after, due, held, after: !!after };
  },
  async question(url) {
    const page = await bootPage({ url });
    await push(page, ST({ is: "ready", got: 256 * MB }));
    await until(page, x => !!x);
    await page.evaluate(() => {
      const c = document.querySelector("#list .card[data-id]"), m = findCard(c.dataset.id), L = cardLang(m);
      rewordKeep(c.dataset.id, { L, from: cardText(m, "body", L), text: "Said another way.", act: "rephrase", how: "", at: eLayer() }, rewordConv());
    });
    await press(page, "restart");
    await sleep(300);
    const q = await bubble(page), sent = await acts(page);
    await page.done();
    return { ok: !!q && q.title === "Restart Etiuda Desk?" && !sent.length, q, sent };
  },
  async inert(url) {
    const page = await bootPage({ url });
    await push(page, ST({ is: "preparing", got: 256 * MB }));
    await sleep(300);
    const r = await page.evaluate(() => {
      const out = q => { const e = document.querySelector(q); return !!e && !!e.closest("[inert]"); };
      return { list: out("#list"), menu: out("#settingsBtn"), close: out("#winClose"), max: out("#winMax"), tabs: out("#tabsBar"), min: out("#winMin") };
    });
    await page.done();
    return { ok: r.list && r.menu && r.close && r.max && r.tabs && !r.min, r };
  },
  async answersPress(url) {
    const page = await bootPage({ url });
    await push(page, ST({ is: "ready", got: 256 * MB }));
    await until(page, x => !!x);
    await press(page, "restart");
    await push(page, ST({ is: "preparing", got: 256 * MB }));
    await sleep(200);
    /* No gap now: a conversation holds work. */
    await page.evaluate(() => { document.querySelector("#pax").value = "A traveller"; document.querySelector("#pax").dispatchEvent(new Event("input", { bubbles: true })); });
    await push(page, ST({ is: "refused", cause: "permission", got: 256 * MB }));
    const b = await until(page, x => !!x, 1500);
    await page.done();
    return { ok: !!b && b.title === "Version 2.1.0 was not installed", b };
  },
  async aboutFolder(url) {
    const page = await bootPage({ url });
    await push(page, ST({ is: "refused", cause: "folder", act: "folder", got: 256 * MB }));
    await openAbout(page);
    const a = await about(page);
    await page.done();
    return { ok: !!a && a.line === ROW13C && a.acts.join() === "Download,See what's new", a };
  },
  async barRoom(url) {
    const page = await bootPage({ url });
    await push(page, ST({}));
    const a = await until(page, x => !!x);
    await press(page, "download");
    await push(page, ST({ is: "downloading", got: 94 * MB }));
    const b = await until(page, x => !!x && x.bar);
    await push(page, ST({ is: "ready", got: 256 * MB }));
    const c = await until(page, x => !!x && !x.bar);
    await page.done();
    const same = !!a && !!b && !!c && [b, c].every(x => x.last[0] === a.last[0] && x.last[1] === a.last[1]);
    return { ok: same, last: [a && a.last, b && b.last, c && c.last] };
  },
  async doublePress(url) {
    const page = await bootPage({ url });
    /* The stand-in answers Download as the shell does, with the next state a moment later. */
    await page.evaluate(s => {
      const act = window.E_HOST.updateAct;
      window.E_HOST.updateAct = (n, x) => { const r = act(n, x); if (n === "download") setTimeout(() => window.__u.push(s), 10); return r; };
    }, ST({ is: "downloading", got: 10 * MB }));
    /* Two presses of one double press at one point, and what stands under it between them. */
    const twice = async sel => {
      const at = await page.$eval(sel, b => { const r = b.getBoundingClientRect(); return [r.right - 8, r.top + r.height / 2]; });
      await page.mouse.click(at[0], at[1]);
      await sleep(150);
      const under = await page.evaluate(p => { const x = document.elementFromPoint(p[0], p[1]); return x ? x.textContent : ""; }, at);
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
      await sleep(150);
      return { under, sent: (await page.evaluate(() => window.__u.acts.splice(0))).join() };
    };
    await push(page, ST({}));
    await until(page, x => !!x);
    const inBubble = await twice('#eUpdBub [data-up="download"]');
    await page.focus('#eUpdBub [data-up="cancel"]');
    await page.keyboard.press("Enter");
    await sleep(150);
    const keyed = (await page.evaluate(() => window.__u.acts.splice(0))).join();
    await push(page, ST({ is: "ready", got: 256 * MB, loses: true }));
    await until(page, x => !!x && x.title === "Version 2.1.0 is ready");
    const asked = await twice('#eUpdBub [data-up="restart"]');
    const q = await bubble(page);
    if (q && q.title === "Restart Etiuda Desk?") await press(page, "unask");
    await push(page, ST({}));
    await openAbout(page);
    const inAbout = await twice('#screenHost .up-ab [data-up="download"]');
    await page.done();
    const ok = inBubble.under === "Cancel" && inBubble.sent === "download" && keyed === "cancel" && asked.under === "Cancel" && asked.sent === ""
      && !!q && q.title === "Restart Etiuda Desk?" && inAbout.under === "Cancel" && inAbout.sent === "download";
    return { ok, inBubble, keyed, asked, q: q && q.title, inAbout };
  },
};

async function pageLegs() {
  browser = await puppeteer.launch({ executablePath: E.browserPath("chrome"), headless: true, args: ["--hide-scrollbars"], protocolTimeout: 120000 });
  try {
    const page = await bootPage();
    await push(page, ST({}));
    const out = await until(page, x => !!x);
    check(!!out && out.title === "Version 2.1.0 is available" && out.line === day("en") + ", 256 MB" && out.acts.join() === "See what's new,Close,Download"
      && out.role === "status" && out.width === 344 && out.inside && !out.focusIn && !out.bar,
      "u6a at the gap an offer comes by itself, 344 wide, taking no focus: " + JSON.stringify(out));
    const under = await gap(page, "#settingsBtn"), m0 = await marks(page);
    check(under.side === "below" && under.on && m0 === "dot,dot" && await page.$eval("#settingsBtn", b => b.getAttribute("aria-describedby") === "updDot"),
      "u6b it hangs under the Menu's button, which wears the dot: " + JSON.stringify([under, m0]));
    await toMenu(page);
    const beside = await gap(page, '#settingsMenu [data-act="about"]'), rowDot = await page.$eval("#updRow", d => d.getClientRects().length > 0);
    await page.click("#eUpdBub h3");
    await sleep(200);
    const stillOpen = await page.$eval("#settingsMenu", m => !m.hidden);
    check(beside.side === "left" && beside.on && rowDot, "u6c with the Menu open it stands beside the About row, which wears the dot: " + JSON.stringify(beside));
    check(stillOpen, "u6d a press inside the bubble does not shut the Menu");
    await page.click("#settingsBtn");
    await sleep(250);
    const back = await gap(page, "#settingsBtn");
    check(back.side === "below" && back.on, "u6e and back under the button when the Menu shuts: " + JSON.stringify(back));
    await press(page, "download");
    await push(page, ST({ is: "downloading", got: 94 * MB }));
    const busy = await until(page, x => !!x && x.bar);
    const stop = await page.$('#eUpdBub [data-up="cancel"]');
    await push(page, ST({ is: "downloading", got: 128 * MB }));
    const busy2 = await until(page, x => !!x && x.line === "128 of 256 MB");
    const kept = await stop.evaluate(b => b.isConnected), m1 = await marks(page);
    check(!!busy && busy.title === "Downloading version 2.1.0" && busy.line === "94 of 256 MB" && busy.acts.join() === "See what's new,Close,Cancel" && busy2.line === "128 of 256 MB"
      && kept && m1 === "ring:0.500,ring:0.500" && (await acts(page)).join() === "download",
      "u6f Download asks for it, the bubble stays with Cancel on the same node while the numbers move, and the ring fills: " + JSON.stringify([busy, m1]));
    await press(page, "cancel");
    await push(page, ST({ got: 94 * MB }));
    const part = await until(page, x => !!x && !x.bar);
    check(!!part && part.line === "94 of 256 MB downloaded" && part.acts.join() === "See what's new,Close,Download", "u6g after Cancel it says how much came: " + JSON.stringify(part));
    await push(page, ST({ is: "ready", got: 256 * MB }));
    const ready = await until(page, x => !!x && x.title === "Version 2.1.0 is ready");
    check(!!ready && ready.line === "Restart installs it." && ready.acts.join() === "See what's new,Close,Restart", "u6h ready: " + JSON.stringify(ready));
    await push(page, ST({ is: "ready", got: 256 * MB, allUsers: true }));
    const all = await until(page, x => !!x && x.line.indexOf("Windows") > 0);
    check(!!all && all.line === "Restart installs it. Windows may ask for permission.", "u6i for all users Windows may ask: " + (all && all.line));
    await press(page, "see");
    check((await page.evaluate(() => window.__u.pages)) === 1 && !!(await bubble(page)), "u6j See what's new opens the page and the bubble stays");
    await press(page, "close");
    await sleep(300);
    const gone = await bubble(page), sent = await acts(page);
    check(gone === null && sent[sent.length - 1] === "closed:ready" && (await marks(page)) === "dot,dot",
      "u6k Close tells the shell the step, the bubble goes and the dot stays: " + JSON.stringify(sent));
    await push(page, ST({ is: "ready", got: 256 * MB }));
    await openAbout(page);
    const a1 = await about(page);
    check(!!a1 && a1.line === "Version 2.1.0 is ready. Restart installs it." && a1.acts.join() === "Restart,See what's new",
      "u6l About says the same, with the act and See what's new: " + JSON.stringify(a1));
    const cap = () => page.evaluate(() => document.querySelector("#screenHost .about-cap").innerText.split("\n"));
    const c1 = await cap();
    check(c1.length === 2 && /^the version on this computer, built on \d{1,2} [A-Z][a-z]{2}( \d{4})?$/.test(c1[0]) && c1[1] === a1.line,
      "u6l2 About says the version and its day in one line, the update's sentence under it: " + JSON.stringify(c1));
    await push(page, ST({ is: "ready", got: 256 * MB, allUsers: true }));
    await sleep(200);
    const a2 = await about(page);
    check(!!a2 && a2.line === "Version 2.1.0 is ready. Windows may ask for permission.", "u6m for all users About says Windows may ask: " + (a2 && a2.line));
    await push(page, ST({}));
    await sleep(200);
    await page.click('#screenHost .up-ab [data-up="download"]');
    await push(page, ST({ is: "downloading", got: 10 * MB }));
    await sleep(200);
    const node = await page.$('#screenHost .up-ab [data-up="cancel"]');
    await push(page, ST({ is: "downloading", got: 20 * MB }));
    await sleep(200);
    const a3 = await about(page), same = !!node && await node.evaluate(b => b.isConnected);
    await toList(page);
    await sleep(1200);
    const none = await bubble(page);
    check(!!a3 && a3.line === "Downloading version 2.1.0. 20 of 256 MB." && a3.acts.join() === "Cancel,See what's new" && same && none === null,
      "u6n About moves while open, its button the same node, and a download begun there brings no bubble: " + JSON.stringify([a3, none]));
    await push(page, ST({ is: "ready", got: 256 * MB }));
    const again = await until(page, x => !!x);
    check(!!again && again.title === "Version 2.1.0 is ready", "u6o at ready it comes: " + JSON.stringify(again && again.title));
    await page.done();

    /* ---- folding ---- */
    const f = await bootPage();
    await push(f, ST({}));
    await until(f, x => !!x);
    await f.keyboard.press("Shift");
    const afterShift = await bubble(f);
    await f.click("#pax");
    await sleep(100);
    const afterPress = await bubble(f), foldActs = await acts(f);
    check(!!afterShift && afterPress === null && !foldActs.length, "u6p a press elsewhere folds one that came by itself, and the shell is not told: " + JSON.stringify([afterPress, foldActs]));
    await sleep(1300);
    const stays = await bubble(f);
    await f.keyboard.type("Ann");
    await sleep(900);
    await f.evaluate(() => { const p = document.querySelector("#pax"); p.value = ""; p.dispatchEvent(new Event("input", { bubbles: true })); });
    const later = await until(f, x => !!x);
    check(stays === null && !!later, "u6q and it comes again after the next conversation: " + JSON.stringify([stays, !!later]));
    await press(f, "download");
    await push(f, ST({ is: "downloading", got: MB }));
    await until(f, x => !!x && x.bar);
    await f.click(".brand");
    const afterAct = await bubble(f);
    await f.click("#pax");
    await f.keyboard.type("A");
    const afterType = await bubble(f);
    check(!!afterAct && afterType === null, "u6r one opened by an act stays through a press elsewhere and folds as the person goes on typing: " + JSON.stringify([!!afterAct, afterType]));
    await f.done();

    /* ---- Escape, and Escape with the keyboard elsewhere ---- */
    const k = await bootPage();
    await push(k, ST({}));
    await until(k, x => !!x);
    await k.focus('#eUpdBub [data-up="download"]');
    await k.keyboard.press("Escape");
    await sleep(200);
    check(await bubble(k) === null && (await acts(k)).join() === "closed:out", "u6s Escape with the keyboard in it closes it: " + JSON.stringify(await acts(k)));
    await k.done();

    /* ---- the question before Restart ---- */
    const q = await CASES.question(ENGINE_URL);
    check(q.ok && q.q.line === "A paraphrase that is not saved will be lost." && q.q.acts.join() === "Restart,Cancel" && q.q.role === "alertdialog" && q.q.focused === "Cancel",
      "u6t a paraphrase still to be used asks before anything is sent, with Restart quiet and Cancel taking the focus: " + JSON.stringify(q.q));
    const w = await bootPage();
    await push(w, ST({ is: "ready", got: 256 * MB }));
    await until(w, x => !!x);
    await w.evaluate(() => {
      [...document.querySelectorAll("#list .card[data-id]")].slice(0, 2).forEach(c => {
        const m = findCard(c.dataset.id), L = cardLang(m);
        rewordKeep(c.dataset.id, { L, from: cardText(m, "body", L), text: "Said another way.", act: "rephrase", how: "", at: eLayer() }, rewordConv());
      });
    });
    await press(w, "restart");
    const two = await until(w, x => !!x && x.role === "alertdialog");
    check(!!two && two.line === "Paraphrases that are not saved will be lost: 2.", "u6u several are counted: " + (two && two.line));
    await press(w, "unask");
    const cancelled = await until(w, x => !!x && x.role === "status");
    check(!!cancelled && cancelled.title === "Version 2.1.0 is ready" && !(await acts(w)).length, "u6v Cancel goes back to the bubble and sends nothing");
    await push(w, ST({ is: "ready", got: 256 * MB, loses: true }));
    await press(w, "restart");
    const typed = await until(w, x => !!x && x.role === "alertdialog");
    check(!!typed && typed.line === "Unsaved text will be lost.", "u6w typed work that cannot be kept is said alone, a paraphrase awaited or not: " + (typed && typed.line));
    await press(w, "sure");
    check((await acts(w)).join() === "restart:true", "u6x the yes is restart with true: " + (await acts(w)).join());
    await w.done();
    const x = await bootPage();
    await x.evaluate(() => { window.__u.reply = "asks"; });
    await push(x, ST({ is: "ready", got: 256 * MB }));
    await until(x, y => !!y);
    await press(x, "restart");
    const asks = await until(x, y => !!y && y.role === "alertdialog");
    check(!!asks && asks.line === "Unsaved text will be lost.", "u6y an answer of asks opens the same question: " + (asks && asks.line));
    await x.done();
    /* Asked at About's own Restart when it was pressed there. */
    const ab = await bootPage();
    await push(ab, ST({ is: "ready", got: 256 * MB, loses: true }));
    await openAbout(ab);
    await ab.click('#screenHost .up-ab [data-up="restart"]');
    await sleep(200);
    const atAbout = await gap(ab, '#screenHost .up-ab [data-up="restart"]');
    check(atAbout.on && (await bubble(ab)).role === "alertdialog", "u6z from About the question points at About's own Restart: " + JSON.stringify(atAbout));
    await ab.keyboard.press("Escape");
    await sleep(150);
    check(await bubble(ab) === null && await ab.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-up") === "restart") && !(await acts(ab)).length,
      "u6aa Escape there answers Cancel and gives the focus back to About's Restart");
    await ab.done();

    /* ---- the cover ---- */
    const c = await bootPage();
    await push(c, ST({ is: "ready", got: 256 * MB }));
    await until(c, y => !!y);
    await toMenu(c);
    await push(c, ST({ is: "preparing", got: 256 * MB }));
    await sleep(300);
    const cov = await c.evaluate(() => {
      const v = document.querySelector("#eUpdCover"), bar = document.querySelector("#winMin").closest(".row").getBoundingClientRect();
      return v && { title: v.querySelector("b").textContent, line: v.querySelector("p").textContent, top: Math.round(v.getBoundingClientRect().top), bar: Math.round(bar.bottom),
        bottom: Math.round(v.getBoundingClientRect().bottom), h: innerHeight, menu: !document.querySelector("#settingsMenu").hidden, bubble: !!document.querySelector("#eUpdBub:not(.e-gone)") };
    });
    check(!!cov && cov.title === "Preparing version 2.1.0" && cov.line === "Etiuda\u00a0Desk then closes and opens again." && cov.top === cov.bar && cov.bottom === cov.h && !cov.menu && !cov.bubble,
      "u6ab the cover stands under the window's own bar, and the Menu and bubble go: " + JSON.stringify(cov));
    const line = () => c.evaluate(() => { const i = document.querySelector("#eUpdCover i"); return !!i && i.getClientRects().length > 0; });
    const still = await line();
    await c.evaluate(() => document.documentElement.classList.remove("e-still"));
    const moving = await line();
    await c.evaluate(() => document.documentElement.classList.add("e-still"));
    check(!still && moving, "u6ab2 with motion off the cover has no line, and with it on the line is there: " + JSON.stringify([still, moving]));
    const inert = await CASES.inert(ENGINE_URL);
    check(inert.ok, "u6ac everything beneath is inert, and of the bar's buttons only minimise is not: " + JSON.stringify(inert.r));
    const added = await c.evaluate(async () => { const n = document.createElement("div"); document.body.appendChild(n); await new Promise(r => setTimeout(r, 50)); const held = n.inert; n.remove(); return held; });
    check(added, "u6ad what is added meanwhile goes inert too");
    const tabs = () => c.evaluate(() => document.querySelectorAll("#tabsBar .tab").length);
    const before = await tabs();
    await c.keyboard.down("Control"); await c.keyboard.press("t"); await c.keyboard.up("Control");
    await c.keyboard.type("abc");
    await c.keyboard.press("Escape");
    const after = await tabs(), search = await c.evaluate(() => document.querySelector("#intent").value + document.querySelector("#pax").value);
    check(before === after && search === "", "u6ae no key or shortcut acts: " + JSON.stringify([before, after, search]));
    await c.keyboard.press("Tab");
    const onMin = await c.evaluate(() => document.activeElement && document.activeElement.id);
    await c.keyboard.press("Enter");
    check(onMin === "winMin" && (await c.evaluate(() => window.__u.mini)) === 1, "u6af the keyboard reaches minimise alone, and presses it: " + onMin);
    await push(c, ST({ is: "ready", got: 256 * MB }));
    await sleep(200);
    const lifted = await c.evaluate(() => ({ cover: !!document.querySelector("#eUpdCover"), inert: !!document.querySelector("#list").closest("[inert]") }));
    check(!lifted.cover && !lifted.inert, "u6ag the cover goes when the state leaves preparing, and nothing stays inert: " + JSON.stringify(lifted));
    await c.done();

    /* ---- a Restart pressed here that changed nothing is answered at once ---- */
    const ans = await CASES.answersPress(ENGINE_URL);
    check(ans.ok, "u6ah a refusal of a Restart pressed here comes at once, gap or no: " + JSON.stringify(ans.b));
    const s = await bootPage();
    await s.evaluate(() => { document.querySelector("#pax").value = "A traveller"; document.querySelector("#pax").dispatchEvent(new Event("input", { bubbles: true })); });
    await push(s, ST({ is: "refused", cause: "permission", got: 256 * MB }));
    await sleep(1500);
    const waited = await bubble(s);
    await s.evaluate(() => { document.querySelector("#pax").value = ""; document.querySelector("#pax").dispatchEvent(new Event("input", { bubbles: true })); });
    const came = await until(s, y => !!y);
    check(waited === null && !!came, "u6ai with no Restart pressed here, as at a start, the same state waits for the gap: " + JSON.stringify([waited, !!came]));
    await s.done();

    /* ---- the words of each cause, the bubble's and About's ---- */
    const t = await bootPage();
    const causes = [
      [{ is: "stopped", cause: "cut" }, "Version 2.1.0 was not downloaded", "The download did not finish."],
      [{ is: "stopped", cause: "space", need: 2e9 }, "Version 2.1.0 was not downloaded", "About 2 GB of free space is needed."],
      [{ is: "stopped", cause: "check" }, "Version 2.1.0 was not downloaded", "The file failed its check and was not used."],
      [{ is: "refused", cause: "space", need: 2e9 }, "Version 2.1.0 was not installed", "About 2 GB of free space is needed. Nothing was changed."],
      [{ is: "refused", cause: "permission" }, "Version 2.1.0 was not installed", "Windows did not give permission. Nothing was changed, and the new version is still ready."],
      [{ is: "refused", cause: "other-person" }, "Version 2.1.0 was not installed", "Another person signed in on this computer has Etiuda Desk open. The new version can be installed once they quit it."],
      [{ is: "refused", cause: "blocked" }, "Version 2.1.0 was not installed", "An antivirus or company settings stopped the installation. If trying again does not help, whoever manages this computer can allow it."],
      [{ is: "refused", cause: "folder", act: "folder" }, "Version 2.1.0 was not installed", "On this computer only an administrator can install it. Nothing was changed."],
      [{ is: "refused", cause: "not-closed" }, "Version 2.1.0 was not installed", "Etiuda Desk could not be closed just now. The new version is still ready."],
      [{ is: "refused", cause: "failed" }, "Version 2.1.0 was not installed", "The installation could not be completed. Nothing was changed."],
      [{ is: "refused", cause: "held-files" }, "Version 2.1.0 was not installed", "Another program was using Etiuda Desk's files, so version 2.0.0 opened again. The new version is still ready."],
      [{ is: "withdrawn", act: "" }, "Version 2.1.0 has been withdrawn", "It was not installed. Etiuda Desk stays at version 2.0.0."],
    ];
    const wrong = [];
    for (const [state, title, line] of causes) {
      await push(t, ST({ is: "newest", version: "" }));
      await toList(t);
      await push(t, ST(state));
      const b = await until(t, y => !!y && y.title === title);
      if (!b || b.title !== title || b.line.replace(/\u00a0/g, " ") !== line) wrong.push([state.is, state.cause, b]);
      await openAbout(t);
      const a = await about(t);
      /* About speaks of a refused folder as of a computer where the installer is run by hand. */
      if (!a || a.line !== (state.cause === "folder" ? ROW13C : title + ". " + line)) wrong.push(["about", state.is, state.cause, a]);
    }
    check(!wrong.length, "u6aj each cause says the designer's title and sentence in the bubble and in About: " + JSON.stringify(wrong.slice(0, 3)));
    await push(t, ST({ is: "refused", cause: "folder", act: "folder" }));
    await toList(t);
    const folder = await until(t, y => !!y);
    await openAbout(t);
    const folderAbout = await about(t);
    check(!!folder && folder.acts.join() === "See what's new,Close" && !!folderAbout && folderAbout.line === ROW13C && folderAbout.acts.join() === "Download,See what's new"
      && (await marks(t)) === ",",
      "u6ak a setup that refused the folder is said once with Close alone, and About says the installer is run by hand, with Download: " + JSON.stringify([folder && folder.acts, folderAbout]));
    await toList(t);
    await push(t, ST({ is: "newest", version: "" }));
    await push(t, ST({ is: "refused", cause: "folder", act: "" }));
    const admins = await until(t, y => !!y);
    await openAbout(t);
    const adminsAbout = await about(t);
    check(!!admins && admins.acts.join() === "See what's new,Close" && !!adminsAbout && adminsAbout.line === ROW13 && adminsAbout.acts.join() === "See what's new"
      && (await marks(t)) === ",",
      "u6ak2 and where an administrator installs, About says so with no act, and no mark: " + JSON.stringify([admins && admins.acts, adminsAbout]));
    await t.done();

    /* ---- the downloaded file gone at Restart ---- */
    const g = await bootPage();
    await push(g, ST({ is: "ready", got: 256 * MB }));
    await until(g, y => !!y);
    await press(g, "restart");
    await push(g, ST({ is: "preparing", got: 256 * MB }));
    await sleep(200);
    await g.evaluate(() => { document.querySelector("#pax").value = "A traveller"; document.querySelector("#pax").dispatchEvent(new Event("input", { bubbles: true })); });
    await push(g, ST({ is: "stopped", cause: "gone" }));
    const went = await until(g, y => !!y, 1500);
    check(!!went && went.title === "Version 2.1.0 was not installed" && went.line === GONE && went.acts.join() === "See what's new,Close,Download" && (await marks(g)) === "dot,dot",
      "u6al2 a downloaded file gone at Restart is said at once, with Download: " + JSON.stringify(went));
    if (went && went.acts.indexOf("Download") >= 0) await press(g, "download");
    await openAbout(g);
    const goneAbout = await about(g), goneActs = await acts(g);
    check(goneActs.join() === "restart,download" && !!goneAbout && goneAbout.line === "Version 2.1.0 was not installed. " + GONE && goneAbout.acts.join() === "Download,See what's new",
      "u6al3 Download asks for it again, and About says the same: " + JSON.stringify([goneActs, goneAbout]));
    await g.done();

    /* ---- administrators and by hand ---- */
    const h = await bootPage({ state: ST({ is: "admin", act: "" }) });
    await sleep(1500);
    const admin = [await bubble(h), await marks(h)];
    await openAbout(h);
    const adminAbout = await about(h);
    check(admin[0] === null && admin[1] === "," && !!adminAbout && adminAbout.line === "Newest available: 2.1.0. An administrator installs it on this computer." && adminAbout.acts.join() === "See what's new",
      "u6al an administrator's install is About's line alone: no act, no mark, no bubble: " + JSON.stringify([admin, adminAbout]));
    await toList(h);
    await push(h, ST({ act: "folder" }));
    await sleep(1500);
    const hand = [await bubble(h), await marks(h)];
    await openAbout(h);
    const handAbout = await about(h);
    check(hand[0] === null && hand[1] === "," && handAbout.line === "Newest available: 2.1.0. On this computer it is installed by running its installer." && handAbout.acts.join() === "Download,See what's new",
      "u6am by hand on Windows is About alone, with Download: " + JSON.stringify([hand, handAbout]));
    await push(h, ST({ is: "downloaded", act: "folder", got: 256 * MB }));
    await sleep(200);
    const dl = await about(h);
    await h.click('#screenHost .up-ab [data-up="folder"]');
    check(dl.line === "Version 2.1.0 is downloaded. The file is in Downloads." && dl.acts.join() === "Show in folder,See what's new" && (await acts(h)).join() === "folder" && (await marks(h)) === ",",
      "u6an then Show in folder: " + JSON.stringify(dl));
    await h.done();
    const l = await bootPage({ platform: "linux" });
    await push(l, ST({ is: "downloaded", act: "folder", got: 256 * MB }));
    const lin = await until(l, y => !!y);
    check(!!lin && lin.title === "Version 2.1.0 is downloaded" && lin.line === "The file is in Downloads." && lin.acts.join() === "See what's new,Close,Show in folder" && (await marks(l)) === "dot,dot",
      "u6ao on Linux the same acts come with the bubble and the dot: " + JSON.stringify(lin));
    await l.done();

    /* ---- installed, newest, none, unchecked ---- */
    const i = await bootPage({ state: ST({ is: "installed", version: "2.1.0", act: "" }) });
    await i.waitForFunction(() => window.__toasts.indexOf("Version 2.1.0 is installed") >= 0, { timeout: 8000 }).catch(() => null);
    const said = await i.evaluate(() => window.__toasts.filter(x => x.indexOf("installed") >= 0).join("|"));
    check(said === "Version 2.1.0 is installed" && (await acts(i)).join() === "closed:installed" && await bubble(i) === null && (await marks(i)) === ",",
      "u6ap the new version is said once in a toast, and closed: " + JSON.stringify([said, await acts(i)]));
    await push(i, ST({ is: "newest", version: "" }));
    await openAbout(i);
    const newest = await about(i);
    check(newest.line === "This is the newest version." && newest.acts.join() === "See what's new", "u6aq About then says the newest, with See what's new: " + JSON.stringify(newest));
    const plain = [];
    for (const [is, line] of [["none", "No version newer than this build has been published."], ["unchecked", "Whether a newer version exists could not be checked just now."]]) {
      await push(i, ST({ is, version: "" }));
      await sleep(150);
      const a = await about(i);
      plain.push(a.line === line && !a.acts.length);
    }
    await push(i, ST({ is: "out", version: "<b>2</b>" }));
    await sleep(150);
    const bad = await about(i);
    check(plain.every(Boolean) && bad.line === "Whether a newer version exists could not be checked just now.", "u6ar none and unchecked keep their sentences, and an answer not shaped as a release says unchecked: " + JSON.stringify(plain));
    await i.done();

    /* ---- the test release, the other day format, and Polish, dark, narrow ---- */
    const p = await bootPage({ lang: "pl", theme: "dark", width: 700 });
    await push(p, ST({ version: "2.1.0-test.3" }));
    const po = await until(p, y => !!y);
    check(!!po && po.title === "Dostępna jest wersja 2.1.0-test.3" && po.line === day("pl") + ", 256\u00a0MB" && po.acts.join() === "Co nowego,Zamknij,Pobierz" && po.inside && po.width === 344,
      "u6as in Polish, dark and 700 wide, with a test version as it is: " + JSON.stringify(po));
    await push(p, ST({ is: "stopped", cause: "gone" }));
    const pg = await until(p, y => !!y && y.title.indexOf("zainstalowana") > 0);
    await openAbout(p);
    const pa = await about(p), pc = await p.evaluate(() => document.querySelector("#screenHost .about-cap").innerText.split("\n")[0]);
    check(!!pg && pg.title === "Wersja 2.1.0 nie została zainstalowana" && pg.line.replace(/\u00a0/g, " ") === GONE_PL && pg.acts.join() === "Co nowego,Zamknij,Pobierz"
      && !!pa && pa.line.replace(/\u00a0/g, " ") === "Wersja 2.1.0 nie została zainstalowana. " + GONE_PL && /^wersja na tym komputerze, z \d{1,2} \S+( \d{4})?$/.test(pc),
      "u6as2 the gone file and About's one line in Polish: " + JSON.stringify([pg, pa, pc]));
    await toList(p);
    await push(p, ST({ is: "stopped", cause: "space", need: 1.1e9 }));
    const gb = await until(p, y => !!y && y.line.indexOf("GB") > 0);
    check(!!gb && gb.line === "Potrzeba około 1,1\u00a0GB wolnego miejsca.", "u6at GB of a thousand million, a comma in Polish: " + (gb && gb.line));
    await toMenu(p);
    const narrow = await bubble(p), nr = await gap(p, '#settingsMenu [data-act="about"]');
    check(narrow.inside && nr.side === "left" && nr.on, "u6au at 700 wide it still stands beside the About row, whole: " + JSON.stringify([narrow, nr]));
    await p.done();

    /* ---- the guards, each also a plant's case ---- */
    for (const [name, id, says] of [["closed", "u6av", "a step closed does not come back, and the next one does"], ["underAbout", "u6aw", "no bubble while About is in front"],
      ["afterRevision", "u6ax", "it waits for the revision's bubble"], ["barRoom", "u6ay", "the last button stands in one place between out, downloading and ready"], ["aboutFolder", "u6az", "About never names an administrator beside Download"],
      ["doublePress", "u6ba", "in the bubble and in About the second press of a double press does nothing, and a key press counts"]]) {
      const r = await CASES[name](ENGINE_URL);
      check(r.ok, id + " " + says + ": " + JSON.stringify(r));
    }

    /* ---- u7: the markup ---- */
    const tpl = fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8"), built = fs.readFileSync(path.join(ROOT, "engine", "etiuda.html"), "utf8");
    check(!/menuUpdate|update-see/.test(tpl) && !/menuUpdate|update-see/.test(built) && /id="settingsBtn"[^>]*>(?:(?!<\/button>)[\s\S])*id="updDot"/.test(tpl)
      && /data-act="about"[^>]*>About Etiuda Desk<span class="upd-dot in-row" id="updRow"/.test(tpl),
      "u7a the update's Menu row is gone, and both marks stand on their buttons");

    /* ---- u-plants of the page: one marked line lifted, the page built again, the case read red ---- */
    if (PLANTS_OFF) console.log("  NOT RUN the page's u-plants: ETIUDA_PLANTS=off");
    else {
      for (const [tag, rel, name, put] of [["update-closed-step", "src/modules/update-offer.js", "closed"], ["update-not-under-about", "src/modules/update-offer.js", "underAbout", "const behind=false;"],
        ["update-after-revision", "src/modules/update-offer.js", "afterRevision"], ["update-question", "src/modules/update-offer.js", "question"],
        ["update-inert", "src/modules/update-offer.js", "inert"], ["update-answers-press", "src/modules/update-offer.js", "answersPress"],
        ["update-about-folder", "src/modules/update-offer.js", "aboutFolder", "  const known=false;"],
        ["update-bar-room", "src/template.html", "barRoom", ".upb-bar[data-off]{display:none}"], ["update-double-press", "src/modules/update-offer.js", "doublePress"]]) {
        const out = path.join(LAB, tag + ".html");
        await builtWithout(rel, tag, put, out);
        const r = await CASES[name](urlOf(out));
        check(!r.ok, "u-plant " + tag + " turns its case red: " + JSON.stringify(r).slice(0, 300));
      }
    }
  } finally {
    await browser.close();
  }
}

/* The engine built again with one marked line of one module lifted, or put in another form. */
async function builtWithout(rel, tag, put, out) {
  const lines = fs.readFileSync(path.join(ROOT, rel), "utf8").split("\n");
  const marked = new RegExp("plant:" + tag + "(?![A-Za-z0-9_-])"), at = lines.findIndex(l => marked.test(l));
  if (at < 0 || lines.findIndex((l, i) => i > at && marked.test(l)) >= 0) throw new Error("plant:" + tag + " is not in " + rel + " once");
  lines.splice(at, 1, ...(put === undefined ? [] : [put]));
  const fromTemplate = rel === "src/template.html", changed = lines.join("\n");
  const built = await esbuild.build({ ...OPTIONS, entryPoints: [path.join(ROOT, "src", "main.js")],
    plugins: fromTemplate ? [] : [{ name: "lift-" + tag, setup(b) { b.onLoad({ filter: /[\\/]src[\\/]modules[\\/]update-offer\.js$/ }, () => ({ contents: changed, loader: "js" })); } }] });
  const js = built.outputFiles[0].text.split('"@E_BUILT@"').join('"2026-11-26"').split('"@EULA_EN@"').join('""').split('"@EULA_PL@"').join('""');
  const template = fromTemplate ? changed : fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8");
  fs.writeFileSync(out, template.replace("/*@APP*/\n", () => js), "utf8");
}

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
  const said = b => [b.silent.title, b.back.title, b.back.text].join(" | ");
  check(boxes.every(b => [b.missing, b.silent, b.back].every(x => Object.values(x).every(v => typeof v === "string" && v && v.indexOf("{") < 0)))
    && said(boxes[0]) === "Etiuda Desk 2.0.2 did not start | Etiuda Desk 2.0.0 did not start | Version 2.0.2 was not installed."
    && said(boxes[1]) === "Etiuda Desk 2.0.2 nie uruchomiła się | Etiuda Desk 2.0.0 nie uruchomiła się | Wersja 2.0.2 nie została zainstalowana.",
    "u5c4 the helper's three boxes have their words in both languages: " + boxes.map(said).join(" / "));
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

  await pageLegs();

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
