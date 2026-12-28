/* The update where no Menu is on show: while the sign-in screen stands, the line at the foot says what About would, with its act.
 *
 *     node tests/update-door.mjs        exit code is the number of failed checks, capped at 63
 *
 * The built engine page in headless Chrome over a stand-in E_HOST, whose update and sign-in views this file pushes and whose acts it
 * records. The words are the designer's, copied here by hand.
 *
 * THE GUARD IS SHOWN RED (u-plant): the line carrying its plant tag is cut from a copy of the page built again. Skipped under
 * ETIUDA_PLANTS=off.
 */
process.removeAllListeners("warning");
process.on("warning", () => {});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as esbuild from "esbuild";
import puppeteer from "puppeteer-core";
import { OPTIONS } from "../tools/bundler-probe/build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const E = require("./engine.js");
const { seatedView } = require("./seat-page.js");
E.ensureOutputs();
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off";
const EXPECTED = 13 + (PLANTS_OFF ? 0 : 1);

let asserted = 0, failed = 0;
function check(ok, line) {
  asserted++;
  if (ok) console.log("  ok   " + line);
  else { failed++; console.log("  FAIL " + line); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MB = 1048576;
const ST = o => Object.assign({ is: "out", version: "2.1.0", old: "2.0.0", released: "2026-12-16", size: 256 * MB, got: 0, need: 0, cause: "", act: "restart", allUsers: false, closed: "", loses: false }, o);
const DAY = (lang) => (lang === "pl" ? "16 gru" : "16 Dec") + (new Date().getFullYear() === 2026 ? "" : " 2026");
const DOOR = { offered: ["microsoft", "google"], signedIn: "", works: false, registered: true, online: true, reached: true };
const ENGINE_URL = pathToFileURL(path.join(ROOT, "engine", "etiuda.html")).href;
let browser = null;

async function bootDoor(o) {
  const cfg = Object.assign({ url: ENGINE_URL, lang: "en", width: 1280, height: 800, state: ST() }, o);
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: cfg.width, height: cfg.height });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.evaluateOnNewDocument((c, view) => {
    let desk = { eTourDone_v3: "1", eTourInvite_v3: "1", eFirstSigninSeen: "1", eAgent: "Bench Agent", eNameAsked: "1", eTheme: "light", eUiLang: c.lang, eStill: "1", eRail: "1" };
    const U = window.__u = { state: c.state, view, acts: [], cb: null, told: null,
      push(s) { U.state = s; if (U.cb) U.cb(s); }, see(v) { U.view = v; if (U.told) U.told(v); } };
    window.E_HOST = {
      platform: "win32",
      deskRead: () => JSON.stringify(desk), deskSave: t => { desk = JSON.parse(t); return true; }, deskWrite: t => { desk = JSON.parse(t); return Promise.resolve(true); },
      deskPatch: () => true, onDeskSynced: () => {},
      signinState: () => U.view, onSignin: fn => { U.told = fn; return () => {}; }, signIn: async () => U.view, signinAct: async () => U.view,
      updateState: () => U.state, onUpdate: fn => { U.cb = fn; },
      updateAct: (n, a) => { U.acts.push(a === undefined || a === null ? n : n + ":" + a); return Promise.resolve("done"); },
      openUpdatePage: () => Promise.resolve(true), minimize: () => {}, maximize: () => {}, close: () => {}, quit: () => {},
    };
  }, cfg, DOOR);
  await page.goto(cfg.url, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => document.body.classList.contains("e-first-signin") && !document.querySelector(".e-launch-veil"), { timeout: 30000 });
  await sleep(300);
  page.done = () => ctx.close();
  return page;
}
const push = async (page, s) => { await page.evaluate(s => window.__u.push(s), s); await sleep(120); };
const see = async (page, v) => { await page.evaluate(v => window.__u.see(v), v); await sleep(400); };
const acts = page => page.evaluate(() => window.__u.acts.splice(0));
/* The foot as the eye reads it, or null where no update line stands. */
const foot = page => page.evaluate(() => {
  const f = document.querySelector("#stxUpdate");
  const sig = document.querySelector("#stxEvent");
  const bub = document.querySelector("#eUpdBub:not(.e-gone)");
  const out = { sig: sig.classList.contains("on") ? sig.textContent : "", bubble: !!bub, version: window.E_VERSION };
  if (!f || !f.getClientRects().length) return Object.assign(out, { there: false });
  const shown = x => !!x && x.getClientRects().length > 0 && getComputedStyle(x).visibility !== "hidden";
  const part = q => { const x = f.querySelector(q); return shown(x) ? x.textContent : ""; };
  const act = f.querySelector("button"), say = f.querySelector(".sf-say"), line = f.querySelector(".sf-line");
  const r = act && act.getBoundingClientRect(), hit = act && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return Object.assign(out, { there: true, cred: part(".sf-cred"), app: part(".sf-app"), line: part(".sf-line"), lic: part(".sf-lic"),
    acts: [...f.querySelectorAll("button")].map(x => x.textContent), at: r ? Math.round(r.left) : 0,
    whole: !!r && r.width > 0 && r.right <= innerWidth && act.scrollWidth <= act.clientWidth + 1 && hit === act,
    cut: !!line && line.getBoundingClientRect().width > say.clientWidth + 1, faded: !!say && say.classList.contains("cut-r"), tip: say ? say.title : "",
    focus: f.contains(document.activeElement) });
});
const norm = s => String(s).replace(/\s+/g, " ").trim();
const press = async page => { await page.click("#stxUpdate button"); await sleep(120); };
const here = page => page.evaluate(() => {
  const a = document.activeElement, d = document.querySelector("#firstSignin");
  const list = [...d.querySelectorAll("button:not(:disabled),input,a[href]")].filter(x => x.getClientRects().length);
  return a.closest("#stxUpdate") ? "act" : a === list[0] ? "first" : a === list[list.length - 1] ? "last" : d.contains(a) ? "door" : "out";
});

/* The engine built again with one marked line of update-offer.js lifted. */
async function builtWithout(tag, out) {
  const rel = "src/modules/update-offer.js", lines = fs.readFileSync(path.join(ROOT, rel), "utf8").split("\n");
  const marked = new RegExp("plant:" + tag + "(?![A-Za-z0-9_-])"), at = lines.findIndex(l => marked.test(l));
  if (at < 0 || lines.findIndex((l, i) => i > at && marked.test(l)) >= 0) throw new Error("plant:" + tag + " is not in " + rel + " once");
  lines.splice(at, 1);
  const built = await esbuild.build({ ...OPTIONS, entryPoints: [path.join(ROOT, "src", "main.js")],
    plugins: [{ name: "lift-" + tag, setup(b) { b.onLoad({ filter: /[\\/]src[\\/]modules[\\/]update-offer\.js$/ }, () => ({ contents: lines.join("\n"), loader: "js" })); } }] });
  const js = built.outputFiles[0].text.split('"@E_BUILT@"').join('"2026-11-26"').split('"@EULA_EN@"').join('""').split('"@EULA_PL@"').join('""');
  fs.writeFileSync(out, fs.readFileSync(path.join(ROOT, "src", "template.html"), "utf8").replace("/*@APP*/\n", () => js), "utf8");
}

const LAB = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-update-door-"));
try {
  browser = await puppeteer.launch({ executablePath: E.browserPath("chrome"), headless: true, args: ["--hide-scrollbars"], protocolTimeout: 120000 });

  {
    const page = await bootDoor();
    const a = await foot(page);
    await sleep(7000);
    const later = await foot(page);
    check(a.there && norm(a.cred) === "Created by Max Gwiazda © 2026 ·" && norm(a.app) === "Etiuda Desk " + a.version + " ·"
      && a.line === "Version 2.1.0 is available. " + DAY("en") + ", 256 MB." && a.acts.join() === "Download" && norm(a.lic) === "· Etiuda Source-Available Licence 1.0"
      && !a.sig && !a.bubble && !a.focus && later.there && later.line === a.line,
      "d1 the sign-in screen says the offered version at its foot, past the signature's time, with Download and no bubble: " + JSON.stringify(a));
    await press(page);
    const sent = await acts(page);
    await push(page, ST({ is: "downloading", got: 1 * MB }));
    const low = await foot(page);
    await push(page, ST({ is: "downloading", got: 200 * MB }));
    const high = await foot(page);
    await press(page);
    const stop = await acts(page);
    check(sent.join() === "download" && low.acts.join() === "Cancel" && low.line === "Downloading version 2.1.0. 1 of 256 MB."
      && high.line === "Downloading version 2.1.0. 200 of 256 MB." && low.at === high.at && stop.join() === "cancel",
      "d2 Download and Cancel each reach the shell once, and the act does not move as the numbers change: " + JSON.stringify([sent, low, high.at, stop]));

    await push(page, ST({ is: "stopped", cause: "check" }));
    const s = await foot(page);
    await press(page);
    const again = await acts(page);
    await push(page, ST({ is: "downloaded", act: "folder" }));
    const d = await foot(page);
    await press(page);
    const shown = await acts(page);
    check(s.line === "Version 2.1.0 was not downloaded. The file failed its check and was not used." && s.acts.join() === "Try again" && again.join() === "download"
      && d.acts.join() === "Show in folder" && shown.join() === "folder",
      "d3 a stopped download says why, and Try again and Show in folder each reach the shell once: " + JSON.stringify([s, again, d, shown]));

    await push(page, ST({ is: "admin", act: "" }));
    const adm = await foot(page);
    await push(page, ST({ is: "out", act: "folder" }));
    const hand = await foot(page);
    await push(page, ST({ is: "refused", cause: "blocked", got: 256 * MB }));
    const no = await foot(page);
    check(adm.there && adm.line === "Newest available: 2.1.0. An administrator installs it on this computer." && adm.acts.length === 0
      && hand.line === "Newest available: 2.1.0. On this computer it is installed by running its installer." && hand.acts.join() === "Download"
      && no.line.indexOf("Version 2.1.0 was not installed. An antivirus or company settings stopped") === 0 && no.acts.join() === "Try again" && !no.bubble,
      "d4 the administrator's two cases and a refusal are said as About says them: " + JSON.stringify([adm.line, adm.acts, hand.line, hand.acts, no.line]));

    await push(page, ST({ is: "ready", got: 256 * MB }));
    const before = await here(page);
    const walk = [];
    for (let i = 0; i < 9 && walk[walk.length - 1] !== "act"; i++) { await page.keyboard.press("Tab"); walk.push(await here(page)); }
    await page.keyboard.press("Enter");
    await sleep(150);
    const sentR = await acts(page);
    await page.keyboard.press("Tab");
    const round = await here(page);
    await page.keyboard.down("Shift"); await page.keyboard.press("Tab"); await page.keyboard.up("Shift");
    const back = await here(page);
    check(before !== "act" && walk[walk.length - 1] === "act" && walk[walk.length - 2] === "last" && sentR.join() === "restart" && round === "first" && back === "act",
      "d5 Tab reaches the act after the screen's own last control, Enter sends Restart once, and Tab goes round: " + JSON.stringify([before, walk, sentR, round, back]));

    await push(page, ST({ is: "withdrawn", version: "2.1.0" }));
    const w = await foot(page);
    await push(page, ST());
    await see(page, seatedView());
    const inside = await foot(page);
    await sleep(900);
    const marks = await page.evaluate(() => ({ dot: !document.querySelector("#updDot").hidden, menu: document.querySelector("#settingsBtn").getClientRects().length > 0 }));
    await see(page, DOOR);
    const raised = await foot(page);
    check(!w.there && !w.sig && !inside.there && marks.menu && marks.dot && raised.there && raised.acts.join() === "Download" && !raised.bubble,
      "d6 withdrawn is not said; where the Menu is on show the line is gone and the mark stands, and it returns with the sign-in screen: " + JSON.stringify([w, inside, marks, raised]));
    await page.done();
  }

  {
    const page = await bootDoor({ state: ST({ is: "newest", version: "" }) });
    const a = await foot(page);
    check(!a.there && a.sig === "Created by Max Gwiazda © 2026 · Etiuda Desk " + a.version + " · Etiuda Source-Available Licence 1.0",
      "d7 with nothing offered the foot is the signature alone: " + JSON.stringify(a));
    await push(page, ST());
    const b = await foot(page);
    check(b.there && !b.sig, "d8 a version offered while the signature shows takes its place: " + JSON.stringify(b));
    await page.done();
  }

  {
    const page = await bootDoor({ state: ST({ is: "refused", cause: "blocked", got: 256 * MB }) });
    const seen = [];
    for (const width of [1280, 1000, 700, 420]) {
      await page.setViewport({ width, height: 800 });
      await sleep(250);
      seen.push(Object.assign(await foot(page), { width }));
    }
    const [wide, mid, small, narrow] = seen;
    const title = "Version 2.1.0 was not installed. ", whole = wide.line;
    check(seen.every(x => x.there && x.whole && !!x.cred === !!x.lic && !x.cred) && whole.indexOf(title) === 0 && !wide.cut && !wide.tip
      && mid.line === whole.slice(title.length) && !mid.cut && !mid.faded && mid.tip === whole
      && [small, narrow].every(x => x.line === mid.line && x.cut && x.faded && x.tip === whole),
      "d9 short of width the maker and the licence leave first, then a refusal's title, then the sentence fades; the tooltip keeps the whole and the act stays: "
      + JSON.stringify(seen.map(x => [x.width, !!x.cred, x.line.indexOf(title) === 0, x.cut, x.tip === whole, x.whole])));
    await page.done();
  }

  {
    const page = await bootDoor({ state: ST({ is: "ready", got: 256 * MB }) });
    await page.setViewport({ width: 1900, height: 800 });
    await sleep(250);
    const a = await foot(page);
    await push(page, ST({ is: "ready", got: 256 * MB, allUsers: true }));
    const all = await foot(page);
    check(a.line === "Version 2.1.0 is ready." && a.acts.join() === "Restart" && !!a.cred && !!a.lic && !a.cut && !a.tip
      && all.line === "Version 2.1.0 is ready. Windows may ask for permission." && all.acts.join() === "Restart",
      "d10 ready is said without the sentence about Restart, with what Windows may ask between them: " + JSON.stringify([a, all.line]));
    await page.done();
  }

  {
    const page = await bootDoor({ lang: "pl" });
    const a = await foot(page);
    check(norm(a.line) === "Dostępna jest wersja 2.1.0. " + DAY("pl") + ", 256 MB." && a.acts.join() === "Pobierz" && norm(a.cred) === "Autorstwa Maksa Gwiazdy © 2026 ·",
      "d11 the line in Polish: " + JSON.stringify(a));
    await page.done();
  }

  {
    const page = await bootDoor({ state: ST({ is: "ready", got: 256 * MB, loses: true }) });
    await press(page);
    const q = await page.evaluate(() => {
      const b = document.querySelector("#eUpdBub:not(.e-gone)"), f = document.querySelector("#stxUpdate button");
      if (!b) return null;
      const r = b.getBoundingClientRect(), a = f.getBoundingClientRect();
      return { title: b.querySelector("h3").textContent, above: r.bottom <= a.top, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 };
    });
    const held = await acts(page);
    await page.click('#eUpdBub [data-up="unask"]');
    await sleep(400);
    const gone = await foot(page);
    await press(page);
    await page.click('#eUpdBub [data-up="sure"]');
    await sleep(150);
    const sure = await acts(page);
    await push(page, ST({ is: "refused", cause: "permission", got: 256 * MB }));
    const no = await foot(page);
    check(!!q && q.title === "Restart Etiuda Desk?" && q.above && q.inside && held.length === 0 && !gone.bubble && gone.focus && sure.join() === "restart:true" && !no.bubble
      && no.line.indexOf("Windows did not give permission.") >= 0,
      "d12 where something would be lost Restart is asked at the act, and a refusal is said at the foot with no bubble: " + JSON.stringify([q, held, gone, sure, no]));
    await page.done();
  }

  {
    const page = await bootDoor();
    /* The stand-in answers Download as the shell does, with the next state a moment later. */
    await page.evaluate(s => {
      const act = window.E_HOST.updateAct;
      window.E_HOST.updateAct = (n, x) => { const r = act(n, x); if (n === "download") setTimeout(() => window.__u.push(s), 10); return r; };
    }, ST({ is: "downloading", got: 1 * MB }));
    const at = await page.$eval("#stxUpdate button", b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.click(at[0], at[1]);
    await sleep(120);
    const under = await page.evaluate(p => { const x = document.elementFromPoint(p[0], p[1]); return x ? x.textContent : ""; }, at);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await sleep(120);
    const sent = await acts(page);
    await page.focus("#stxUpdate button");
    await page.keyboard.press("Enter");
    await sleep(120);
    const keyed = await acts(page);
    check(under === "Cancel" && sent.join() === "download" && keyed.join() === "cancel",
      "d13 the second press of a double press on Download does not cancel it, and a key press still does: " + JSON.stringify([under, sent, keyed]));
    await page.done();
  }

  if (PLANTS_OFF) console.log("  NOT RUN u-plant: ETIUDA_PLANTS=off");
  else {
    const out = path.join(LAB, "no-menu.html");
    await builtWithout("update-no-menu", out);
    const page = await bootDoor({ url: pathToFileURL(out).href });
    const a = await foot(page);
    check(!a.there, "u-plant update-no-menu lifted leaves the sign-in screen without the update: " + JSON.stringify(a));
    await page.done();
  }
} catch (e) {
  check(false, "the leg stopped: " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" / ") : String(e)));
} finally {
  if (browser) await browser.close();
  try { fs.rmSync(LAB, { recursive: true, force: true }); } catch { /* left for the system's temp sweep */ }
}

const complete = asserted === EXPECTED;
console.log("\nupdate-door: " + (asserted - failed) + "/" + asserted + " passed" + (complete ? "" : ", expected " + EXPECTED + " checks: NOT COMPLETE"));
process.exit(failed > 0 ? Math.min(failed, 63) : complete ? 0 : 78);
