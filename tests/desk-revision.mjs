/* A new revision of the catalog arrives (the Desk).
 *
 *   node tests/desk-revision.mjs
 *
 * Headless Chrome on the built engine page. A small catalog is taken through the offer, the desk writes its own wording over some of its
 * replies, and later revisions are loaded by the accept a gap between conversations runs.
 *   r1  the agent's wording stays in use and the new text stands under it, after a restart too
 *   r2  a second revision offers the newest text and keeps what the agent wrote over; one that puts the old text back ends the question
 *   r3  Keep mine and Take the new text, each with its Undo
 *   r4  a copy does not answer; a paraphrase and an own Quick facts edit stand beside the question
 *   r5  a withdrawn reply is asked about again once it is back
 *   r6  an answer given in the panel before the load is not asked again, after a restart too
 *   r7  words written back to the team's, and new words after, raise no old question
 *   r8  with two languages reworded, an answer is for the one on screen
 *   b1  one bubble at the catalog's name speaks of a load, by itself between conversations, the leader's note in it
 *   b2  a key typed elsewhere folds it into the dot, and the name brings it back
 *   b3  it comes back after a restart until it has been read
 *   b4  while a conversation is open it does not open; it does once that ends
 *   b5  a desk that needs updating says so beside the name, once in the bubble
 *   b6  a long revision scrolls between the heading and the buttons in a low window, the bubble and its pointer unclipped
 *   b7  in a window too low for the heading and the buttons, the whole scrolls inside the bubble and nothing spills
 *   f1  a flagged reply the revision removes is named once in the bubble; one only retired is not said to be removed
 *   m1  a reply's new words stay marked until it is next copied, over a later revision that left it alone
 *   s1  a reply filed in a category this desk does not know reads No category, its stored key kept, and is back in it when it returns
 *   t1 to t9  two computers of one person, one a revision behind: the layer is handed from one page to the other as the sync does.
 *       Edits, stars and the order made over the later revision stand, and a second hand-over of the same content changes nothing.
 * Plants, each in a copy of the built page, turn their own t check red.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const E = require("./engine.js");
const { seatPage } = require("./seat-page.js");
const puppeteer = require("puppeteer-core");

E.belowNormal();
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off";
let fails = 0, checks = 0, skipped = 0;
const check = (ok, what, detail) => {
  checks++;
  console.log((ok ? "  ok   " : "  FAIL ") + what + (ok || detail === undefined ? "" : ": " + JSON.stringify(detail)));
  if (!ok) fails++;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EXPECTED = 57;

const reply = (id, en, pl) => ({ id, shelf: "t-a", title: { en: "Reply " + id, pl: "Odpowiedź " + id }, body: { en, pl }, bodyShape: "plain" });
const BASE = {
  "c-a": ["Your parcel arrives in two days.", "Paczka dotrze w dwa dni."],
  "c-b": ["Returns are free for 30 days.", "Zwroty są bezpłatne przez 30 dni."],
  "c-w": ["We deliver in the evening.", "Dostarczamy wieczorem."],
  "c-k": ["The glass is hand blown.", "Szkło jest dmuchane ręcznie."],
  "c-n": ["The base is solid oak.", "Podstawa jest z litego dębu."]
};
/* `change` maps an id to its two texts, and a shape where it is not one text; `gone` lists the ids this revision has withdrawn. */
const catalog = (rev, change = {}, gone = []) => ({
  format: 2, kind: "etiuda-catalog", id: "harbour-test", rev, date: "2026-12-" + String(rev).padStart(2, "0"),
  langs: [{ code: "en", label: "EN" }, { code: "pl", label: "PL" }], commentLang: "en",
  tags: [{ id: "t-a", kind: "shelf", label: { en: "Orders", pl: "Zamówienia" }, icon: "parcel", hue: 3 }],
  cards: Object.keys(BASE).map(id => {
    const t = change[id] || BASE[id], c = reply(id, t[0], t[1]);
    if (t[2]) c.bodyShape = t[2];
    if (gone.indexOf(id) > -1) c.retired = true;
    return c;
  })
});

const MINE = { "c-a": "It is on its way, two days at most.", "c-b": "You have a month to send it back, free.", "c-w": "Evenings are when we come round.",
  "c-k": "Every glass is blown by hand.", "c-n": "Solid oak, all of it." };
const THEIRS = "Your parcel arrives in three days.", THEIRS2 = "Your parcel arrives in four days.", B13 = "Returns are free for 45 days.";

const lab = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-revision-"));
fs.copyFileSync(E.ENGINE_PATH, path.join(lab, "etiuda.html"));
const url = "file:///" + path.join(lab, "etiuda.html").replace(/\\/g, "/");
let browser = null;

async function ready(page) {
  await page.waitForFunction(() => document.querySelectorAll("#list .card").length > 0 && !document.querySelector(".e-launch-veil"), { timeout: 30000 });
  await page.evaluate(() => { document.documentElement.classList.add("e-still"); });
}
async function restart(page) { await page.reload({ waitUntil: "load" }); await ready(page); }
/* The next revision, loaded as loadLeadNow loads it. `before` runs on the parsed catalog first, as the panel behind the offer does. */
async function load(page, doc, before) {
  await page.evaluate(async (text, before) => {
    const c = parseCatalogFile(text), held = storedCatalog(), sig = eCatalogSignature(c);
    if (before) new Function("c", before)(c);
    acceptOffer(c, sig, { accept: () => activateCatalog(c, { sig }) }, { held, changes: editionChanges(held, c, pack), name: editionNameOf(c), told: true });
  }, JSON.stringify(doc), before || "");
  await sleep(500);
}
const card = (page, id) => page.evaluate(id => {
  const el = document.querySelector('#list .card[data-id="' + id + '"]');
  if (!el) return null;
  const own = el.querySelector(".e-own"), txt = el.querySelector(".txt");
  /* The hidden words name a struck and a marked span for the ear alone. */
  const bare = n => { const x = n.cloneNode(true); x.querySelectorAll(".e-vh, del, .tag, .troom").forEach(y => y.remove()); return x.textContent.replace(/\s+/g, " ").trim(); };
  return { text: txt ? bare(txt) : "", offered: own ? bare(own.querySelector(".e-own-t")) : "", struck: own ? Array.from(own.querySelectorAll("del")).map(d => { const x = d.cloneNode(true); x.querySelectorAll(".e-vh").forEach(y => y.remove()); return x.textContent; }).join(" ") : "",
    head: own ? own.querySelector(".e-own-h").textContent : "", buttons: own ? Array.from(own.querySelectorAll("button")).map(b => b.textContent) : [], badge: !!el.querySelector(".cbadge.edn") };
}, id);
const press = async (page, id, what) => { await page.click('#list .card[data-id="' + id + '"] button[data-choice="' + what + '"]'); await sleep(300); };
const undo = async page => { await page.click("#eUndoBtn"); await sleep(400); };
const stored = (page, id) => page.evaluate(id => ({ o: (pack.overrides || {})[id] || null, q: (pack.unanswered || {})[id] || null }), id);

/* A desk of its own, its own storage, with revision 12 taken through the offer; `first` another catalog, `file` another page. */
async function desk(first, file) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument(() => {
    try { for (const [k, v] of [["eTourDone_v3", "1"], ["eTourInvite_v3", "1"], ["eFirstSigninSeen", "1"], ["eAgent", "Bench Agent"], ["eNameAsked", "1"], ["eStill", "1"], ["eUiLang", "en"]]) localStorage.setItem(k, v); } catch (e) {}
  });
  await seatPage(page);
  await E.seedCatalog(page, JSON.stringify(first || catalog(12)));
  await page.goto(file || url, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("#ecYes", { timeout: 30000 });
  await page.click("#ecYes");
  await ready(page);
  return page;
}
const bubbles = page => page.evaluate(() => Array.from(document.querySelectorAll(".bub-ask")).filter(n => !n.classList.contains("e-gone")).map(n => ({ id: n.id, text: n.innerText.replace(/\s+/g, " ").trim() })));
const nameAt = page => page.evaluate(() => { const n = document.getElementById("catNow"); return { dot: !!n.querySelector(".cn-dot"), chip: (n.querySelector(".cn-chip") || {}).textContent || "", role: n.getAttribute("role"), title: n.getAttribute("title") || "" }; });
const marked = (page, id) => page.evaluate(id => Array.from(document.querySelectorAll('#list .card[data-id="' + id + '"] .txt .e-ins')).map(x => { const y = x.cloneNode(true); y.querySelectorAll(".e-vh").forEach(z => z.remove()); return y.textContent; }).join(" "), id);
const settle = () => sleep(1500);
/* Every conversation closed, and the Undo that closing offers put away. */
async function endTalk(page) {
  await page.evaluate(() => { tabs.slice().forEach(x => closeTabById(x.id)); });
  await sleep(400);
  await page.evaluate(() => { const u = document.getElementById("eUndoX"); if (u) u.click(); });
}

async function bubbleRuns() {
  const page = await desk();
  await page.evaluate(() => { bumpUseCount("c-a", "en", 0); });
  await endTalk(page);
  const note = doc => Object.assign(doc, { notes: { en: "Slower from today." } });
  await load(page, note(catalog(13, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]] })));
  await settle();
  let up = await bubbles(page);
  check(up.length === 1 && up[0].id === "eRevNews" && up[0].text.indexOf("Rev 13 loaded: 1 reply you use has changed") === 0 && up[0].text.indexOf("Slower from today.") > -1 && up[0].text.indexOf("three days") > -1,
    "b1 one bubble opens by itself, with the count, the note and the words that moved", up);
  check(await marked(page, "c-a") === "three", "m1 the new words are marked on the reply", await marked(page, "c-a"));
  await page.click("#pax");
  await page.keyboard.type("x");
  await settle();
  let at = await nameAt(page);
  check((await bubbles(page)).length === 0 && at.dot && at.role === "button", "b2 a key typed elsewhere folds it into the dot, and it stays folded", { at, up: await bubbles(page) });
  await page.click("#catNow");
  await sleep(300);
  up = await bubbles(page);
  check(up.length === 1 && up[0].id === "eRevNews", "b2 the name brings it back", up);
  await restart(page);
  await endTalk(page);
  await settle();
  up = await bubbles(page);
  check(up.length === 1 && up[0].text.indexOf("Rev 13 loaded") === 0, "b3 unread, it opens again after a restart", up);
  await page.click('#eRevNews [data-rv-act="0"]');
  await restart(page);
  await settle();
  at = await nameAt(page);
  check((await bubbles(page)).length === 0 && !at.dot && at.title === "Show what changed in rev 13", "b3 read, it stays away and the name still opens it", { at });
  await load(page, catalog(14, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": ["Returns are free for 60 days.", BASE["c-b"][1]] }));
  check(await marked(page, "c-a") === "three", "m1 a later revision that left the reply alone keeps its mark", await marked(page, "c-a"));
  await page.evaluate(() => { bumpUseCount("c-a", "en", 0); });
  check(await marked(page, "c-a") === "", "m1 a copy takes the mark away", await marked(page, "c-a"));
  await page.evaluate(() => { pax.value = "Adam"; pax.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.evaluate(() => { if (document.getElementById("eRevNews")) document.querySelector('#eRevNews [data-rv-act="0"]').click(); });
  await sleep(300);
  await load(page, catalog(15, { "c-a": [THEIRS2, BASE["c-a"][1]] }));
  await settle();
  up = await bubbles(page); at = await nameAt(page);
  const open = await page.evaluate(() => { snapshotActiveTab(); return tabs.filter(tabHasWork).length; });
  check(open > 0 && up.every(b => b.id !== "eRevNews") && at.dot, "b4 with a conversation open it waits in the dot", { open, up, at });
  await endTalk(page);
  await settle();
  up = await bubbles(page);
  check(up.some(b => b.id === "eRevNews" && b.text.indexOf("Rev 15") === 0), "b4 it opens once the conversation ends", up);
  await page.evaluate(() => { document.querySelector('#eRevNews [data-rv-act="0"]').click(); revisionBlocked("newer", { key: "9.0.0", version: "9.0.0" }); });
  await settle();
  up = await bubbles(page); at = await nameAt(page);
  check(at.chip === "update needed" && up.length === 1 && up[0].text.indexOf("needs Etiuda Desk 9.0.0") > -1, "b5 a needed update is a word beside the name and one bubble", { at, up });
  await page.click('#eRevNews [data-rv-act="0"]');
  await settle();
  check((await nameAt(page)).chip === "update needed" && (await bubbles(page)).length === 0, "b5 closed, the word stays", await nameAt(page));
}

/* The bubble in a window 500px high: what it draws, what scrolls, and whether the arrow keys reach the rest. */
const shape = (page, id) => page.evaluate(id => {
  const el = document.getElementById(id), body = el.querySelector(".e-rv-body"), box = el.getBoundingClientRect();
  const part = body && (body.querySelector(".ec-change") || body);
  const seen = sel => { const r = el.querySelector(sel).getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom + 0.5 && r.bottom <= innerHeight; };
  const by = part && document.getElementById(part.getAttribute("aria-labelledby"));
  return { role: part && part.getAttribute("role"), named: !!by && by === el.querySelector("h3"), own: getComputedStyle(el).overflowY, side: el.getAttribute("data-side"), seen: seen("h3") && seen(".tour-actions"),
    scrolls: !!part && part.scrollHeight > part.clientHeight + 1, outer: !!body && body.scrollHeight > body.clientHeight + 1,
    stop: !!part && part.getAttribute("tabindex") === "0", fades: !!part && part.classList.contains("eh-more"),
    wide: !!body && [body, part].some(n => n.scrollWidth > n.clientWidth) };
}, id);
async function arrowsReach(page, sel) {
  await page.focus(sel);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await sleep(400);
  return page.$eval(sel, n => n.scrollTop);
}
async function lowRuns() {
  const page = await desk();
  await page.setViewport({ width: 1280, height: 500 });
  await page.evaluate(() => { bumpUseCount("c-a", "en", 0); });
  await endTalk(page);
  const long = Array.from({ length: 60 }, (_, i) => "Line " + (i + 1) + " of what changed this week.").join(" ");
  const next = rev => Object.assign(catalog(rev, { "c-a": [rev % 2 ? THEIRS : THEIRS2, BASE["c-a"][1]] }), { notes: { en: rev === 13 ? "Slower." : long } });
  await load(page, next(13));
  await settle();
  let got = await shape(page, "eRevNews");
  check(got.own === "visible" && !got.scrolls && !got.stop && !got.role && !got.fades && got.seen, "b6 a short revision has nothing that scrolls or takes a tab stop", got);
  await page.click('#eRevNews [data-rv-act="0"]');
  await load(page, next(14));
  await settle();
  got = await shape(page, "eRevNews");
  const moved = got.scrolls ? await arrowsReach(page, "#eRevNews .e-rv-body") : 0;
  check(got.own === "visible" && got.side === "below" && got.seen && got.scrolls && got.stop && got.role === "group" && got.named && got.fades && !got.wide && moved > 0,
    "b6 a long one scrolls between the heading and the buttons, by the arrow keys too, and the pointer stands", { got, moved });
  await page.setViewport({ width: 1280, height: 180 });
  await sleep(600);
  const low = () => page.evaluate(() => {
    const el = document.getElementById("eRevNews"), all = el.querySelector(".e-rv-all"), box = el.getBoundingClientRect();
    const inside = sel => { const r = el.querySelector(sel).getBoundingClientRect(); return r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.bottom <= innerHeight; };
    return { side: el.getAttribute("data-side"), box: box.bottom <= innerHeight, head: inside("h3"), acts: inside(".tour-actions"),
      stop: !!all && all.getAttribute("tabindex") === "0" && all.getAttribute("role") === "group" };
  });
  const top = await low();
  if (top.stop) { await page.focus("#eRevNews .e-rv-all"); await page.keyboard.press("End"); await sleep(900); }
  const end = await low();
  check(top.side === "below" && top.box && top.head && top.stop && end.acts,
    "b7 the heading stands inside the bubble and the End key brings the buttons there, the pointer kept", { top, end });
}

/* Two languages reworded and both changed by the revision: an answer is for the one on screen, and the other is asked about there. */
async function languageRuns() {
  const page = await desk(), MY = ["My own words.", "Moja własna treść."], PL45 = "Zwroty są bezpłatne przez 45 dni.";
  await page.evaluate(my => {
    ["c-a", "c-b"].forEach(id => { const b = baseCard(id); putOverride(id, overrideAgainstBase(b, Object.assign({}, b, { en: my[0], pl: my[1] }))); });
    savePack(); rebuildCards();
  }, MY);
  await load(page, catalog(13, { "c-a": ["[alt]\nIt comes today.\n[alt]\nIt comes tomorrow.", "[alt]\nDotrze dziś.\n[alt]\nDotrze jutro.", "alts"], "c-b": [B13, PL45] }));
  await press(page, "c-a", "take");
  await press(page, "c-b", "keep");
  const en = await card(page, "c-a"), kept = await card(page, "c-b"), s = await stored(page, "c-a");
  const blocks = await page.$$eval('#list .card[data-id="c-a"] .txt', n => n.length);
  await page.click('#seg button[data-l="pl"]'); await sleep(400);
  const pl = await card(page, "c-a"), plKept = await card(page, "c-b");
  // No button here is the fault the check below reports, not a run that stopped.
  await page.evaluate(() => { const b = document.querySelector('#list .card[data-id="c-b"] button[data-choice="keep"]'); if (b) b.click(); });
  await sleep(300);
  const done = await card(page, "c-b");
  check(en.offered === "" && blocks === 2 && s.o && s.o.en === undefined && s.o.pl === MY[1] && s.q && Object.keys(s.q.was).join() === "pl"
    && pl.text === MY[1] && pl.offered.indexOf("Dotrze jutro.") > -1
    && kept.offered === "" && kept.badge && plKept.offered === PL45 && done.offered === "" && !done.badge,
    "r8 an answer is for the language on screen: the other keeps its words, its question and the mark, and taken alternatives copy one at a time", { en, blocks, s, pl, kept, plKept, done });
}

/* The flags are written as card-flag.js keeps them; c-n leaves the file, c-w is only retired. */
async function flagRuns() {
  const page = await desk();
  await page.evaluate(() => {
    bumpUseCount("c-a", "en", 0);
    lsSet(eLayer() + "Flags", JSON.stringify(["c-n", "c-w"].map((card, i) => ({ card, lang: "en", seen: "x", r: String(i) }))));
  });
  await endTalk(page);
  const without = doc => Object.assign(doc, { cards: doc.cards.filter(c => c.id !== "c-n") });
  const said = async () => { const up = await bubbles(page); return up.length === 1 && up[0].id === "eRevNews" ? up[0].text : ""; };
  await load(page, without(catalog(13, { "c-a": [THEIRS, BASE["c-a"][1]] }, ["c-w"])));
  await settle();
  const first = await said(), line = await page.evaluate(() => Array.from(document.querySelectorAll("#eRevNews .e-rv-lost")).map(n => n.textContent));
  check(JSON.stringify(line) === JSON.stringify(["Removed replies you had reported: \u201cReply c-n\u201d."]),
    "f1 the bubble names the flagged reply the revision removed, and not the one it only retired", { first, line });
  await page.evaluate(() => { document.querySelector('#eRevNews [data-rv-act="0"]').click(); });
  await load(page, without(catalog(14, { "c-a": [THEIRS2, BASE["c-a"][1]] }, ["c-w"])));
  await settle();
  const next = await said();
  check(next.indexOf("Rev 14") === 0 && next.indexOf("you had reported") < 0, "f1 the next revision does not say it again", next);
  await page.browserContext().close();
}

/* Two replies filed in categories this desk has never heard of, as a merge can leave them. */
async function strayRuns() {
  const page = await desk();
  await page.evaluate(() => {
    ["uc_gone", "uc_also"].forEach((c, i) => {
      const m = Object.assign({}, cards[0], { id: "u:s" + (i + 1), c });
      Object.keys(m).filter(k => k[0] === "_").forEach(k => { delete m[k]; });
      pack.custom.push(m);
    });
    savePack(); rebuildCards();
  });
  const seen = () => page.evaluate(() => {
    const el = document.querySelector('#list .card[data-id="u:s1"]'), slot = el && el.querySelector(".cat-slot");
    return { heads: Array.from(document.querySelectorAll('#list .e-catsep span[data-k]')).filter(s => s.getAttribute("data-k") !== "t-a")
        .map(s => [s.getAttribute("data-k"), s.textContent, !!s.querySelector("svg"), s.getAttribute("data-ec")]),
      mark: slot && [el.getAttribute("data-ec"), slot.getAttribute("title"), slot.innerHTML],
      stored: pack.custom.filter(m => m.id.indexOf("u:s") === 0).map(m => m.c) };
  });
  const editorSays = id => page.evaluate(async id => {
    openCardEditor(id);
    await new Promise(r => setTimeout(r, 400));
    const s = document.querySelector('.edp-s[data-sec="cat"] .edp-says'), said = s && s.textContent;
    closeModal(); await new Promise(r => setTimeout(r, 300));
    return said;
  }, id);
  const en = await seen(), out = await page.evaluate(() => currentCatalog({ asIs: true }).cards.filter(m => m.id.indexOf("u:s") === 0).map(m => m.c));
  const held = await editorSays("u:s1"), fresh = await editorSays();
  check(JSON.stringify(en.heads) === JSON.stringify([["", "No category", false, null]]) && JSON.stringify(en.mark) === JSON.stringify([null, "No category", ""])
    && en.stored.join() === "uc_gone,uc_also" && out.join() === "uc_gone,uc_also" && held === "No category" && fresh === "none yet",
    "s1 a reply of an unknown category reads No category on the list, the card and the editor, with no mark or colour, and keeps its stored key", { en, out, held, fresh });
  await page.evaluate(() => { setUiLang("pl"); }); await sleep(600);
  const pl = await seen(), heldPl = await editorSays("u:s1");
  check(JSON.stringify(pl.heads) === JSON.stringify([["", "Bez kategorii", false, null]]) && pl.mark && pl.mark[1] === "Bez kategorii" && heldPl === "Bez kategorii",
    "s1 in Polish it reads Bez kategorii", { pl, heldPl });
  await page.evaluate(() => { setUiLang("en"); }); await sleep(600);
  await load(page, catalog(13));
  await settle();
  const after = await page.evaluate(() => Object.keys(pack.customCats || {}));
  await page.evaluate(() => { pack.customCats.uc_gone = "Gone shelf"; savePack(); rebuildCards(); });
  const back = await seen();
  check(after.length === 0 && back.heads.some(h => h[0] === "uc_gone" && h[1] === "Gone shelf") && back.mark && back.mark[1] === "Gone shelf",
    "s1 a revision makes no category out of the key, and the reply is back under its category when that returns", { after, back });
  await page.browserContext().close();
}

/* TWO COMPUTERS OF ONE PERSON. Revision 13 adds a reply and a scenario. What one page stores of the layer is put on the other, as the
   sync does; a page "wrote nothing" where it then stores what it was handed. */
const REQUEST = (id, en) => ({ id, kind: "request", clause: { en, pl: en }, topic: { en, pl: en } });
const two = (rev, change) => {
  const c = catalog(rev, change);
  c.tags.push(REQUEST("t-one", "a lamp"), REQUEST("t-two", "a vase"));
  if (rev > 12) { c.tags.push(REQUEST("t-new", "a new matter")); c.cards.push(reply("c-new", "New in thirteen.", "Nowa w trzynastej.")); }
  return c;
};
const LAYER = ["Pack", "CatOrder", "IntentOrder"];
const layerOf = page => page.evaluate(names => JSON.stringify(names.map(n => lsGet(eLayer() + n))), LAYER);
async function hand(from, to) {
  const held = await layerOf(from);
  await to.evaluate((names, held) => {
    const keys = names.map(n => eLayer() + n);
    JSON.parse(held).forEach((v, i) => { if (v == null) lsDel(keys[i]); else lsSet(keys[i], v); });
    takeSyncedDesk(keys);
  }, LAYER, held);
  await sleep(400);
  return held;
}
/* Both on revision 12, the first then taking 13 where `ahead` is set. */
async function pair(file, ahead) {
  const a = await desk(two(12), file), b = await desk(two(12), file);
  if (ahead) await load(a, two(13));
  return [a, b];
}
const shut = async pages => { for (const p of pages) await p.browserContext().close(); };
const edit = (page, id, words) => page.evaluate((id, words) => {
  const b = baseCard(id);
  putOverride(id, overrideAgainstBase(b, Object.assign({}, b, { en: words })));
  savePack(); rebuildCards();
}, id, words);
const mineOf = page => page.evaluate(() => ({ over: Object.fromEntries(Object.entries(pack.overrides || {}).map(([k, v]) => [k, v.en])),
  own: (pack.custom || []).length, stars: pack.favourites || [], scen: pack.intentFavourites || [], asked: Object.keys(pack.unanswered || {}) }));

async function editsBehind(file) {
  const [a, b] = await pair(file);
  await load(a, two(13, { "c-a": [THEIRS, BASE["c-a"][1]] }));
  await edit(a, "c-new", "My words for the new one.");
  await edit(a, "c-a", BASE["c-a"][0]);
  const held = await hand(a, b);
  await restart(b);
  const got = await mineOf(b), now = await layerOf(b);
  await shut([a, b]);
  return { t1: got.over["c-new"] === "My words for the new one." && got.own === 0, t2: got.over["c-a"] === BASE["c-a"][0] && now === held, got };
}
async function starsBehind(file) {
  const [a, b] = await pair(file, true);
  await a.evaluate(() => { toggleFavourite("c-new"); toggleIntentFavourite("t:t-new"); });
  await hand(a, b);
  await restart(b);
  await sleep(2000);
  const said = await b.evaluate(() => (document.getElementById("toast") || {}).textContent || "");
  await b.evaluate(() => { toggleFavourite("c-k"); });
  const one = await mineOf(b);
  await b.evaluate(() => { toggleIntentFavourite("t:t-one"); });
  const got = await mineOf(b), held = await hand(b, a), now = await layerOf(a);
  await shut([a, b]);
  return { t3: one.stars.indexOf("c-new") > -1 && !/off your list/.test(said) && now === held, t4: got.scen.indexOf("t:t-new") > -1, got, said };
}
const orderOf = page => page.evaluate(() => JSON.parse(lsGet(eLayer() + "IntentOrder") || "[]"));
async function orderBehind(file) {
  const [a, b] = await pair(file, true);
  // The newer computer handed an order made without the new scenario, and the older one an order that holds it.
  await b.evaluate(() => { lsSet(eLayer() + "IntentOrder", JSON.stringify(["t:t-two", "t:t-one"])); });
  const short = await hand(b, a), kept = await layerOf(a);
  await a.evaluate(() => { lsSet(eLayer() + "IntentOrder", JSON.stringify(["t:t-new", "t:t-one", "t:t-two"])); });
  const full = await hand(a, b), same = await layerOf(b);
  // A real drag on the older computer: the second row above the first.
  const at = await b.evaluate(() => Array.from(document.querySelectorAll("#intentRailList .rail-item[data-si]")).map(n => { const r = n.getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; }));
  if (at.length === 2) {
    await b.mouse.move(at[1][0], at[1][1]); await b.mouse.down();
    await b.mouse.move(at[1][0], at[1][1] - 8, { steps: 3 }); await b.mouse.move(at[0][0], at[0][1], { steps: 8 });
    await sleep(300); await b.mouse.up(); await sleep(300);
  }
  const moved = await orderOf(b);
  await shut([a, b]);
  return { t5: kept === short && same === full, t6: moved.join() === "t:t-new,t:t-two,t:t-one", moved, rows: at.length };
}
const CHANGED = { "c-a": [THEIRS, BASE["c-a"][1]] };
/* Answered on one computer while the other is still on revision 12, which then takes 13. */
async function answeredBehind(file) {
  const [a, b] = await pair(file);
  await edit(a, "c-a", MINE["c-a"]);
  await hand(a, b);
  await load(a, two(13, CHANGED));
  await press(a, "c-a", "keep");
  await hand(a, b);
  await load(b, two(13, CHANGED));
  const at = await card(b, "c-a"), asked = (await mineOf(b)).asked;
  await shut([a, b]);
  return { t7: at.offered === "" && at.text === MINE["c-a"] && !asked.length, at, asked };
}
async function askedBehind(file) {
  const [a, b] = await pair(file);
  await edit(a, "c-a", MINE["c-a"]);
  await hand(a, b);
  await load(a, two(13, CHANGED));
  const open = await hand(a, b);
  const at = await card(b, "c-a");
  await restart(b);
  const older = at.offered === "" && (await card(b, "c-a")).offered === "" && (await layerOf(b)) === open;
  await shut([a, b]);
  return { t9: older, at };
}
/* Answered two revisions on, the other computer standing between: it took 13, and the answer is to 14's text. */
async function answeredBetween(file) {
  const [a, b] = await pair(file);
  await edit(a, "c-a", MINE["c-a"]);
  await hand(a, b);
  await load(b, two(13, CHANGED));
  await load(a, two(14, { "c-a": ["It is on its way, a week at most.", BASE["c-a"][1]] }));
  await press(a, "c-a", "keep");
  const done = await hand(a, b);
  await restart(b);
  const at = await card(b, "c-a"), now = await layerOf(b);
  await shut([a, b]);
  return { t8: at.offered === "" && now === done, at };
}
const TWO = {
  t1: [editsBehind, "t1 a computer behind, started again, keeps the edit of a reply it does not have yet and makes no second reply"],
  t2: [editsBehind, "t2 and keeps an edit that says what its older text says, writing nothing"],
  t3: [starsBehind, "t3 a star on a reply it does not have yet stands through its start and another star, and nothing is said"],
  t4: [starsBehind, "t4 and so does a star on a scenario it does not have yet"],
  t5: [orderBehind, "t5 an order of scenarios taken from the other computer is drawn and not written again, either way"],
  t6: [orderBehind, "t6 a scenario moved on the computer behind leaves the one it does not have in its place"],
  t7: [answeredBehind, "t7 Keep mine answered on one computer is not asked on the other once it takes the revision"],
  t8: [answeredBetween, "t8 nor does a computer between the two revisions ask after the answer or write anything"],
  t9: [askedBehind, "t9 while behind it offers no text, and leaves the other's question standing"]
};
/* Each check's mend taken out of a copy of the built page: [check, the built text, what stands in its place]. */
const PLANTS = [
  ["t1", "if (behindEdit(id, rev)) return;", "void 0;"],
  ["t2", "if (!took && behindEdit(id, rev)) return;", "void 0;"],
  ["t3", "const hasCatalog = (cards || []).some((m) => m && !m._custom);", "const hasCatalog = (cards || []).some((m) => m && !m._custom); if (hasCatalog) pack.favourites = (pack.favourites || []).filter((id) => alive.has(id));"],
  ["t4", "pack.intentHidden = (pack.intentHidden || []).filter((x) => x !== id);\n    }\n    savePack();\n    drawIntentRail();", "pack.intentHidden = (pack.intentHidden || []).filter((x) => x !== id);\n    }\n    pack.intentFavourites = pack.intentFavourites.filter((x) => Array.from({ length: intentCount() }, (_, j) => intentIdAt(j)).includes(x));\n    savePack();\n    drawIntentRail();"],
  ["t5", "for (let i = 0; i < intentCount(); i++) place2(i);\n    setIntentOrder(out);", "for (let i = 0; i < intentCount(); i++) place2(i);\n    setIntentOrder(out); saveIntentOrder();"],
  ["t6", "if (intentIdxFromId(id) < 0) out.splice(at, 0, id);", "void 0;"],
  ["t7", "left = left.filter((k) => seen[k] !== teamTextHash(m[k]));", "void 0;"],
  ["t8", "if (rev != null) next.kept = Math.max(rec.kept == null ? rev : rec.kept, rev);", "void 0;"],
  ["t9", "if (theirs === over) return null;\n    const rev = revOf(storedCatalog());\n    if (rev != null && rec.r != null && rec.r > rev) return null;", "void 0;"]
];
async function twoRuns() {
  const seen = new Map();
  for (const [id, [run, line]] of Object.entries(TWO)) {
    if (!seen.has(run)) seen.set(run, await run());
    check(seen.get(run)[id] === true, line, seen.get(run));
  }
  const page = fs.readFileSync(E.ENGINE_PATH, "utf8");
  for (const [id, from, to] of PLANTS) {
    const line = "p " + id + " its mend taken out turns " + id + " red";
    if (PLANTS_OFF) { skipped++; checks++; console.log("  SKIP " + line); continue; }
    const n = page.split(from).length - 1;
    let got = "the plant's anchor is there " + n + " times", red = false;
    if (n === 1) {
      fs.writeFileSync(path.join(lab, "planted-" + id + ".html"), page.split(from).join(to));
      const r = await TWO[id][0](url.replace("etiuda.html", "planted-" + id + ".html"));
      red = r[id] === false; got = r;
    }
    check(red, line, got);
  }
}

try {
  browser = await puppeteer.launch({ executablePath: E.browserPath("chrome"), headless: true, args: ["--hide-scrollbars"], protocolTimeout: 120000 });
  const page = await desk();

  await page.evaluate(mine => {
    Object.keys(mine).forEach(id => { const b = baseCard(id); putOverride(id, overrideAgainstBase(b, Object.assign({}, b, { en: mine[id] }))); });
    pack.facts = "DELIVERY\nMy own note.";
    savePack(); rebuildCards();
  }, MINE);

  await load(page, catalog(13, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]] }, ["c-w"]));
  let a = await card(page, "c-a"), k = await card(page, "c-k");
  check(a && a.text === MINE["c-a"] && a.offered === THEIRS && a.head === "Changed in rev 13. Your own wording is in use." && a.buttons.join("|") === "Keep mine|Take the new text",
    "r1 the agent's wording stays in use and the new text stands under it", a);
  check(k && k.offered === "" && (await card(page, "c-w")) === null, "r1 an unchanged reply asks nothing and a withdrawn one is not listed", k);
  await restart(page);
  a = await card(page, "c-a");
  check(a && a.text === MINE["c-a"] && a.offered === THEIRS, "r1 the question stands after a restart", a);

  await page.evaluate(() => { rewordKeep("c-b", { L: "en", from: findCard("c-b").en, text: "A paraphrase.", act: "shorter", at: eLayer() }); rebuildCards(); });
  let b = await card(page, "c-b");
  check(b && b.text === "A paraphrase." && b.offered === B13, "r4 a paraphrase stands above the question", b);
  await page.evaluate(() => { revertReword("c-b"); });

  await load(page, catalog(14, { "c-a": [THEIRS2, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]] }, ["c-w"]));
  a = await card(page, "c-a"); b = await card(page, "c-b");
  let s = await stored(page, "c-a");
  check(a && a.text === MINE["c-a"] && a.offered === THEIRS2 && a.head.indexOf("rev 14") > -1 && s.q && s.q.was.en === BASE["c-a"][0],
    "r2 a second revision offers the newest text and keeps what was written over", { a, q: s.q });
  check(b && b.offered === B13 && b.head.indexOf("rev 13") > -1, "r2 one the second revision left alone still asks, under its own rev", b);
  await load(page, catalog(15, { "c-b": [B13, BASE["c-b"][1]] }, ["c-w"]));
  a = await card(page, "c-a"); s = await stored(page, "c-a");
  const told = await page.evaluate(() => ((newsNow() || {}).items || []).some(x => x.id === "c-a"));
  check(a && a.text === MINE["c-a"] && a.offered === "" && !a.badge && !told && !s.q && s.o && s.o.en === MINE["c-a"],
    "r2 a revision that puts the old text back takes the question, the mark and the news of it away, and the words stay", { a, told, s });

  await page.evaluate(() => { bumpUseCount("c-b", "en", 0); });
  b = await card(page, "c-b");
  check(b && b.offered === B13, "r4 a copy does not answer", b);

  await load(page, catalog(16, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]], "c-w": ["We deliver after six.", BASE["c-w"][1]] }));
  let w = await card(page, "c-w");
  check(w && w.text === MINE["c-w"] && w.offered === "We deliver after six.", "r5 a withdrawn reply is asked about once it is back", w);
  const facts = await page.evaluate(() => pack.facts);
  check(/My own note\./.test(facts || ""), "r4 the agent's own Quick facts edit is still theirs beside it", facts);

  await press(page, "c-a", "take");
  a = await card(page, "c-a"); s = await stored(page, "c-a");
  check(a.text === THEIRS && a.offered === "" && !s.o && !s.q && a.badge, "r3 Take the new text puts it in use and the question goes", { a, s });
  await undo(page);
  a = await card(page, "c-a");
  check(a.text === MINE["c-a"] && a.offered === THEIRS, "r3 its Undo gives the wording and the question back", a);
  await press(page, "c-a", "keep");
  a = await card(page, "c-a"); s = await stored(page, "c-a");
  check(a.text === MINE["c-a"] && a.offered === "" && s.o && !s.q && !a.badge, "r3 Keep mine leaves the wording and the question goes", { a, s });
  await undo(page);
  a = await card(page, "c-a");
  check(a.offered === THEIRS && a.badge, "r3 its Undo asks again, the mark back with it", a);
  await press(page, "c-a", "keep");
  await restart(page);
  a = await card(page, "c-a");
  check(a.text === MINE["c-a"] && a.offered === "", "r3 an answer is kept over a restart", a);

  await load(page, catalog(17, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]], "c-k": ["The glass is mouth blown.", BASE["c-k"][1]] }), "takeTeamText(c,'c-k',false)");
  k = await card(page, "c-k");
  check(k.text === MINE["c-k"] && k.offered === "", "r6 Keep mine in the panel is not asked again on the card", k);
  await restart(page);
  k = await card(page, "c-k");
  check(k.offered === "", "r6 nor after a restart", k);

  await load(page, catalog(18, { "c-a": [THEIRS, BASE["c-a"][1]], "c-b": [B13, BASE["c-b"][1]], "c-n": ["The base is solid ash.", BASE["c-n"][1]] }));
  await page.evaluate(() => { putOverride("c-n", null); savePack(); putOverride("c-n", { en: "Ash now, all of it." }); savePack(); rebuildCards(); });
  const n = await card(page, "c-n");
  check(n.text === "Ash now, all of it." && n.offered === "", "r7 new words after the team's own raise no old question", n);
  await bubbleRuns();
  await languageRuns();
  await lowRuns();
  await flagRuns();
  await strayRuns();
  await twoRuns();
} catch (e) {
  check(false, "the run finished", String(e && e.stack || e).slice(0, 600));
} finally {
  if (browser) await browser.close();
}

if (checks !== EXPECTED) { console.log("  FAIL " + checks + " checks ran of " + EXPECTED + " expected"); fails++; }
console.log((fails ? "FAIL " : "PASS ") + checks + " checks, " + fails + " failed" + (skipped ? ", " + skipped + " plants skipped" : ""));
process.exit(E.exitOf(fails));
