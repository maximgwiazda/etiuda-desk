/* SILENT UPDATE NEVER STRANDS A DESK: updates-8 condition of 2026-11-01, Board 958 row A7.
 *
 *   node tests/silent-update-desk.js
 *
 * WHAT IT PROVES.
 * An installer-style close (running the executable with --update-close, followed by
 * taskkill without /F) with a tab holding a draft and an editor holding unsaved words exits within the
 * installer's wait (20s) without a modal, and the next start restores both.
 *
 * THE DESK IS SEATED (tests/seat-shell.mjs), on both of its starts: an unseated one shows the sign-in door, which swallows
 * every key aimed at the desk behind it, so a leg on such a desk types nothing and then finds nothing kept. What was typed is
 * read back before the close, so a key that never arrived is said there and not taken for a loss.
 *
 * WHAT IT CANNOT SEE, said rather than implied. The harness's placed windows are never held (shell/main.js closeHeld,
 * PLACED_ASIDE), so off screen a shell without the fix closes at once and 1152l is green there too: this leg proves the
 * close ends in time, and tests/desk-ipc.mjs 1152f and 1152g prove the hold itself, on a window not placed aside. On such a
 * shell 1152m and 1152n are the reds: the draft does not come back, and a first instance opens a window.
 *
 * WALLED BEHIND THE WINDOW WALL. Never opens a window when the variable is not set.
 *
 * Exit code is the number of failed checks, capped at 63; 78 where the run produced no verdict.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const puppeteer = require("puppeteer-core");
const E = require("./engine.js");
const { waitLaunchGone } = require("./launch-wait.js");
const { openShellSeat, stubShellBrowser } = require("./seat-shell.mjs");
const sleep = ms => new Promise(r => setTimeout(r, ms));

const WHO = "tests/silent-update-desk.js";
E.windowWall(WHO);

const PRIO = E.belowNormal();
console.log("       this run at " + (PRIO.below ? "below-normal" : "priority " + PRIO.priority) + " priority");

const PORT = E.portBlock("silent-update-desk");
E.refuseWhileElectronLive(WHO);
const LEASED = E.takeLeases(["ports:" + PORT], 20, WHO);
console.log("       debugging port(s) count up from " + PORT + "; leases: " + LEASED.said);

let checks = 0, fails = 0;
const check = (ok, what) => { checks++; console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails++; };

function electronExe() {
  const dir = path.join(E.ROOT, "node_modules", "electron");
  return path.join(dir, "dist", fs.readFileSync(path.join(dir, "path.txt"), "utf8").trim());
}

/* The desk's debugging port, waited for as tests/desk.js waits: a busy machine brings the window up late. */
async function connected(port, proc) {
  return E.connectShell({ port: port, child: proc });
}

/* The page a step is being made on, for a step that finds nothing there: what stood on it goes to the log. */
let looking = null;
async function standing() {
  if (!looking) return "no page in hand";
  try {
    const seen = looking.evaluate(() => JSON.stringify({ body: document.body.className, cards: document.querySelectorAll("#list .card").length,
      dialog: !!document.querySelector("#modal:not([hidden])"), text: document.body.innerText.replace(/\s+/g, " ").slice(0, 1500) }));
    return await Promise.race([seen, sleep(5000).then(() => "the page did not answer in 5 s")]);
  } catch (e) { return "the page could not be read: " + e.message; }
}

async function main() {
  const lab = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-silent-update-"));
  const ud = path.join(lab, "user-data");
  const docs = path.join(lab, "documents");
  fs.mkdirSync(ud, { recursive: true });
  fs.mkdirSync(docs, { recursive: true });
  /* The shell as committed with the pinned engine, in a folder of the leg's own, so that the seat's press opens no browser. */
  const app = path.join(lab, "app");
  for (const d of ["shell", "engine"]) fs.mkdirSync(path.join(app, d), { recursive: true });
  E.copyShellApp(app);
  if (stubShellBrowser(app) !== 1) throw new Error("the shell's browser call could not be stubbed once, so the seat's press could reach this machine's browser");
  fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "etiuda-silent-update-probe", version: "0.0.0", main: "shell/main.js" }), "utf8");
  E.ensureOutputs();
  for (const f of ["etiuda.html", "etiuda.csp.json"]) fs.copyFileSync(path.join(E.ROOT, "engine", f), path.join(app, "engine", f));
  E.pinCatalogFolder(ud, docs);

  // Mark the first-run tour done so it does not hold back the catalog offer or typing
  const deskDoc = JSON.parse(fs.readFileSync(path.join(ud, "desk.json"), "utf8"));
  Object.assign(deskDoc.keys, { eTourDone_v3: "1", eTourInvite_v3: "1", eFirstSigninSeen: "1", eNameAsked: "1", eAgent: "Probe" });
  fs.writeFileSync(path.join(ud, "desk.json"), JSON.stringify(deskDoc), "utf8");

  // Give the leg a catalog as the tree's other window legs do
  const FIX = E.fixturesDir() ? E.fixtures("catalogEc", "sampleEc") : E.fixtures("sampleEc");
  const catSource = FIX.catalogEc || FIX.sampleEc;
  fs.copyFileSync(catSource, path.join(docs, "etiuda-catalog.ec"));

  let child = null, child2 = null, browser = null, seat = null;
  try {
    seat = await openShellSeat({ dir: path.join(lab, "signin-lab") });
    const env = () => E.offscreenEnv(Object.assign({ ETIUDA_TEST_DOCUMENTS: docs }, seat.env));
    const heard = c => { for (const o of [c.stdout, c.stderr]) o.on("data", d => seat.hear(String(d))); return c; };
    const port = PORT;
    const args = [
      app,
      "--user-data-dir=" + ud,
      "--remote-debugging-port=" + port
    ];

    child = E.shellLaunch(WHO, electronExe(), args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: env()
    });
    heard(child);
    browser = await connected(port, child);
    E.lowerTree(child.pid);

    const pages = await browser.pages();
    const page = pages[0];
    looking = page;
    await waitLaunchGone(page, { who: WHO, ready: "typeof window.E_VERSION === \"string\"" });

    await seat.seat(page);

    // Accept the catalog offer so the desk loads its cards
    const ecYes = await page.waitForSelector("#ecYes", { timeout: 15000 });
    await ecYes.click();
    await page.waitForFunction(() => document.querySelectorAll("#list .card").length > 0, { timeout: 15000 });

    await page.waitForSelector("#pax", { timeout: 10000 });
    await page.type("#pax", "Draft Customer A");
    await page.waitForSelector("#intent", { timeout: 10000 });
    await page.type("#intent", "Customer draft message in progress");
    await sleep(700);

    // An editor with words not saved, the last of them typed as the installer asks
    // (opened by its id: the message typed above narrows the list, and can leave no card in it to press)
    await page.evaluate(() => openCardEditor(cards[0].id));
    await page.waitForSelector("#modalCard .edp", { timeout: 10000 });
    await page.click('#modalCard .edp-s[data-sec="keys"]');
    await page.waitForSelector("#modalCard #me_k", { visible: true, timeout: 10000 });
    await page.type("#modalCard #me_k", " lantern harbour");
    const typed = await page.evaluate(() => ({ pax: document.querySelector("#pax").value, draft: document.querySelector("#intent").value,
      keys: document.querySelector("#modalCard #me_k").value }));
    check(typed.pax === "Draft Customer A" && typed.draft.includes("Customer draft message") && typed.keys.includes("lantern harbour"),
      "1152p the desk has the draft and the editor's words before it is asked to close: " + JSON.stringify(typed));

    // Disconnect Puppeteer before sending the installer signal so CDP does not hold the process
    looking = null;
    browser.disconnect();
    browser = null;

    // Real installer signal: second instance launched with --update-close
    const t0 = Date.now();
    const second = E.shellLaunch(WHO + " 2nd", electronExe(),
      [app, "--user-data-dir=" + ud, "--update-close"],
      { stdio: ["ignore", "pipe", "pipe"], env: env() });
    await new Promise(resolve => {
      if (second.exitCode !== null) return resolve();
      second.on("exit", () => resolve());
      setTimeout(resolve, 3000);
    });

    // Followed by installer taskkill if the process has not yet exited
    if (E.pidAlive(child.pid)) {
      try { execFileSync("taskkill.exe", ["/PID", String(child.pid)]); } catch (_) {}
    }

    // Must exit within installer's wait (20s) without modal blocking it
    let exited = false;
    while (Date.now() - t0 < 20000) {
      if (!E.pidAlive(child.pid)) { exited = true; break; }
      await sleep(200);
    }
    const elapsed = Date.now() - t0;
    check(exited && elapsed < 20000,
      "1152l an installer-style close with a draft exits within the installer's wait (" + elapsed + " ms)");

    // Relaunch the desk on the same user-data folder
    child2 = E.shellLaunch(WHO + " 2", electronExe(), args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: env()
    });
    heard(child2);
    const browser2 = await connected(port, child2);
    E.lowerTree(child2.pid);
    const pages2 = await browser2.pages();
    const page2 = pages2[0];
    looking = page2;
    await waitLaunchGone(page2, { who: WHO + " 2", ready: "typeof window.E_VERSION === \"string\"" });

    await page2.waitForSelector("#pax", { timeout: 10000 });
    await page2.waitForSelector("#intent", { timeout: 10000 });
    await page2.waitForFunction(() => {
      const p = document.querySelector("#pax");
      const i = document.querySelector("#intent");
      return p && p.value === "Draft Customer A" && i && i.value.includes("Customer draft message");
    }, { timeout: 10000 }).catch(() => null);
    const restoredPax = await page2.$eval("#pax", el => el.value);
    const restoredDraft = await page2.$eval("#intent", el => el.value);

    check(restoredPax === "Draft Customer A" && restoredDraft.includes("Customer draft message"),
      "1152m restarting the desk restores the draft tab (" + restoredPax + ")");

    const editor = await page2.waitForFunction(() => {
      const k = document.querySelector('#modalCard #me_k, #modal [data-ed-id="me_k"]');
      return k && k.value.includes("lantern harbour") ? k.value : false;
    }, { timeout: 10000 }).then(h => h.jsonValue()).catch(() => "");
    check(editor.includes("lantern harbour"), "1152q and the editor with the words not saved, the last ones too (" + JSON.stringify(editor) + ")");

    browser2.disconnect();
    E.killTree(child2.pid);

    // First instance launched with --update-close exits at once with no window
    const tFirst = Date.now();
    const first = E.shellLaunch(WHO + " 1st", electronExe(),
      [app, "--user-data-dir=" + ud, "--update-close"],
      { stdio: ["ignore", "pipe", "pipe"], env: env() });
    let firstExited = false;
    await new Promise(resolve => {
      if (first.exitCode !== null) { firstExited = true; return resolve(); }
      first.on("exit", () => { firstExited = true; resolve(); });
      setTimeout(resolve, 3000);
    });
    const elapsedFirst = Date.now() - tFirst;
    const firstCleanExit = firstExited && first.exitCode === 0 && elapsedFirst < 3000;
    if (!firstExited && E.pidAlive(first.pid)) E.killTree(first.pid);
    check(firstCleanExit,
      "1152n a first instance with --update-close exits at once with no window (" + elapsedFirst + " ms)");
  } catch (e) {
    console.log("       on the page as it stopped: " + await standing());
    throw e;
  } finally {
    if (browser) { try { browser.disconnect(); } catch {} }
    if (child && E.pidAlive(child.pid)) E.killTree(child.pid);
    if (child2 && E.pidAlive(child2.pid)) E.killTree(child2.pid);
    if (seat) seat.close();
    try { fs.rmSync(lab, { recursive: true, force: true }); } catch {}
  }

  console.log("#counts checks=" + checks + " failed=" + fails + " expected=5");
  process.exit(fails || checks !== 5 ? Math.min(fails || 1, 63) : 0);
}

main().catch(err => {
  console.error("  FAIL " + (err && err.stack || err));
  console.log("#counts checks=" + checks + " failed=" + fails);
  process.exit(1);
});
