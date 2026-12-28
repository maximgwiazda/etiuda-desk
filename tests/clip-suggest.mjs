/* The score floor, on an invented catalog, for words selected in another program whatever their length.
 *
 *   node tests/clip-suggest.mjs
 *
 * The strip is the intents whose score is at or above SUGGEST_SCORE_FLOOR, five at most. A selection is
 * scored whole: no length, word count or shape keeps it from the scorer. Nothing of it is kept after the score.
 *   lw1 a word under three letters matches a whole word only, never the beginning of one
 *   lw2 with nine scenarios or more, a word among the scenario words of more than a third of them weighs nothing
 *   lw5 the little words of both languages score nothing, even where a scenario holds them whole
 * ETIUDA_PLANTS=off skips the three plants.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOD = path.join(ROOT, "src", "modules", "clip-suggest.js");
const CJS = path.join(ROOT, "shell", "clip-suggest.cjs");
const nodeRequire = createRequire(import.meta.url);

let checks = 0, failed = 0;
const check = (ok, what) => {
  checks++;
  console.log((ok ? "  ok   " : "  FAIL ") + what);
  if (!ok) failed++;
};

const api = await import(pathToFileURL(MOD).href);
const {
  SUGGEST_SCORE_FLOOR, SUGGEST_LIMIT, buildSuggestModel, scoreSuggestions
} = api;

check(SUGGEST_SCORE_FLOOR === 2.5 && SUGGEST_LIMIT === 5,
  "the floors are the named constants: " + [SUGGEST_SCORE_FLOOR, SUGGEST_LIMIT].join(", "));


/* Thirteen cards, so a word on one of them is under the 8% weight cut. The topic word
   lantern is on no card, so its weight stays 1 and one exact tier-1 hit scores 4.
   brasswick is a keyword on one card only, a tier-2 hit, which scores 2.5 and stays hidden. */
function filler(n) {
  const cards = [];
  for (let i = 0; i < n; i++) {
    cards.push({
      title: { en: "Filler shade " + i, pl: "Wypelniacz " + i },
      k: "filler" + i,
      body: { en: "A plain note about shade " + i + " and nothing else.", pl: "" },
      requests: i === 0 ? ["t:wick"] : []
    });
  }
  return cards;
}
const catalog = {
  cards: filler(12).concat([{
    title: { en: "Wick trim", pl: "Przyciecie knota" },
    k: "brasswick",
    body: { en: "Trim the wick before lighting.", pl: "" },
    requests: ["t:wick"]
  }]),
  tags: [{
    kind: "request", id: "t:wick", name: "Wick trim",
    topic: { en: "lantern", pl: "latarnia" },
    clause: { en: "trimming a wick", pl: "przycinanie knota" },
    action: { en: "trimmed", pl: "przycieto" }
  }, {
    kind: "request", id: "t:shade", name: "Shade cloth",
    topic: { en: "shade", pl: "abażur" },
    clause: { en: "a cloth shade", pl: "abażur z tkaniny" },
    action: { en: "fitted", pl: "zalozono" }
  }]
};
const labels = { suggest: "Suggested from the selected words", suggestTip: "None is chosen until one is clicked." };
const model = buildSuggestModel(catalog, labels);
const hidden = scoreSuggestions("please send brasswick soonish", model);
const shown = scoreSuggestions("please mend lantern today", model);
/* Moved 2026-11-22 (old: a tier-2 exact at the floor stays hidden; new: a selection matching only a card keyword, at the floor, is offered). */
check(hidden.length === 1 && hidden[0].id === "t:wick" && hidden[0].score === SUGGEST_SCORE_FLOOR, "a tier-2 exact at the floor is offered: " + JSON.stringify(hidden));
check(shown.length === 1 && shown[0].id === "t:wick" && shown[0].score > SUGGEST_SCORE_FLOOR && shown[0].name === "Wick trim",
  "a tier-1 exact above the floor is offered: " + JSON.stringify(shown));
const nameScore = scoreSuggestions("Ada Maria Quinn", model);
check(nameScore.length === 0, "a three-word name leaves the strip empty: " + JSON.stringify(nameScore));
/* Text that is no customer's sentence is scored like any other selection, and offers nothing here. */
for (const [name, text] of [["bare code", "X7K2P9"], ["labelled code", "Booking code X7K2P9"], ["dialling digits", "07700 900123"],
  ["email", "ada@example.com"], ["url", "https://example.com/lamps"], ["card", "4242 4242 4242 4242"], ["one name", "Ada"],
  ["two names", "Ada Lovelace"], ["code and two names", "X7K2P9 Ada Lovelace"], ["empty", ""], ["blank", "   "]]) {
  check(scoreSuggestions(text, model).length === 0, name + " offers no intent: " + JSON.stringify(text));
}
check(scoreSuggestions("please mend the lantern today", model).length <= SUGGEST_LIMIT, "at most five are offered");

const secret = "zebraquill please mend the lantern glass today";
const rows = scoreSuggestions(secret, model);
const held = JSON.stringify(rows) + JSON.stringify(model);
check(held.indexOf("zebraquill") < 0 && held.indexOf(secret) < 0,
  "the score and the model hold none of the message");
const src = readFileSync(MOD, "utf8");
check(!/\b(?:writeFile|appendFile|readFile|console)\s*[.(]/.test(src) && !/\bclipboard\s*\./.test(src) && !/\brequire\s*\(/.test(src),
  "the module neither writes, logs, nor reads a clipboard");

/* The window leg's catalog is two cards and one unlinked topic. A word on one of two cards
   would be dropped by the weight cut, so the topic must be on neither card. */
const two = {
  cards: [
    { title: { en: "Lamp delivery" }, body: { en: "Your lamp leaves the workshop on Monday." }, requests: [] },
    { title: { en: "Care of brass" }, body: { en: "Brass wants a dry cloth." }, requests: [] }
  ],
  tags: [{
    kind: "request", id: "t:t-wick", name: "lantern",
    topic: { en: "lantern" }, clause: { en: "trimming a wick" }, action: { en: "trimmed" }
  }]
};
const twoModel = buildSuggestModel(two, labels);
const twoShown = scoreSuggestions("Please mend lantern today", twoModel);
check(twoShown.length === 1 && twoShown[0].id === "t:t-wick" && twoShown[0].name === "lantern" && twoShown[0].score > SUGGEST_SCORE_FLOOR,
  "two cards and an unlinked topic still clear the floor: " + JSON.stringify(twoShown));
check(scoreSuggestions("Your lamp leaves the workshop on Monday", twoModel).length === 0,
  "the lamp card's own sentence scores no intent");

const cjs = nodeRequire(CJS);
const again = cjs.scoreSuggestions("please mend lantern today", cjs.buildSuggestModel(catalog, labels));
check(JSON.stringify(again) === JSON.stringify(shown),
  "the shell's copy scores the same row: " + JSON.stringify(again));

/* Row 4: A 5-card, 3-intent catalog whose intent topic is the customer's noun suggests that intent. */
const smallCat = {
  cards: [
    { title: { en: "Kettle order" }, body: { en: "The kettle arrives tomorrow." }, requests: ["t:kettle"] },
    { title: { en: "Whistle order" }, body: { en: "The whistle arrives tomorrow." }, requests: ["t:whistle"] },
    { title: { en: "Handle order" }, body: { en: "The handle arrives tomorrow." }, requests: ["t:handle"] },
    { title: { en: "Filler pack one" }, body: { en: "Plain package one." }, requests: [] },
    { title: { en: "Filler pack two" }, body: { en: "Plain package two." }, requests: [] }
  ],
  tags: [
    { kind: "request", id: "t:kettle", name: "Kettle spouts", topic: { en: "kettle" }, clause: { en: "a kettle spout" } },
    { kind: "request", id: "t:whistle", name: "Steam whistle", topic: { en: "whistle" }, clause: { en: "a brass whistle" } },
    { kind: "request", id: "t:handle", name: "Timber handle", topic: { en: "handle" }, clause: { en: "wooden grip" } }
  ]
};
const smallModel = buildSuggestModel(smallCat, labels);
const smallShown = scoreSuggestions("Please send kettle today", smallModel);
check(smallShown.length === 1 && smallShown[0].id === "t:kettle",
  "a 5-card, 3-intent catalog whose intent topic is the customer's noun suggests that intent");
const smallCjs = cjs.scoreSuggestions("Please send kettle today", cjs.buildSuggestModel(smallCat, labels));
check(smallCjs.length === 1 && smallCjs[0].id === "t:kettle",
  "the shell copy suggests the small catalog's intent as well");

/* Row 8a: A German-only fixture catalog (invented words, never a real catalog) suggests its intent. */
const deCat = {
  cards: [
    { title: { de: "Schraube paket" }, body: { de: "Ihre schrauben kommen bald." }, requests: ["t:schraube"] },
    { title: { de: "Andere sache" }, body: { de: "Ein anderes paket." }, requests: [] }
  ],
  tags: [
    { kind: "request", id: "t:schraube", name: "Schraubenlieferung", topic: { de: "schraube" }, clause: { de: "lieferung von schrauben" } }
  ]
};
const deModel = buildSuggestModel(deCat, labels);
const deShown = scoreSuggestions("Guten tag schraube bitte", deModel);
check(deShown.length === 1 && deShown[0].id === "t:schraube",
  "a German-only fixture catalog (invented words, never a real catalog) suggests its intent");
const deCjs = cjs.scoreSuggestions("Guten tag schraube bitte", cjs.buildSuggestModel(deCat, labels));
check(deCjs.length === 1 && deCjs[0].id === "t:schraube",
  "the shell copy suggests the German-only intent as well");

/* A CATALOG'S OWN WORDS past the built-in pair: the greeting it brings opens a message without counting, and a word it says to
   ignore never scores. Invented words. */
const thirdCat = {
  cards: [{ title: { en: "Filler crate" }, body: { en: "A plain crate." }, requests: [] }],
  tags: [
    { kind: "request", id: "t:evening", name: "Evening round", topic: { de: "Abend" }, clause: { de: "Abendrunde" } },
    { kind: "request", id: "t:please", name: "Please note", topic: { de: "bitte" }, clause: { de: "bitte" } }
  ],
  stop: { de: ["bitte"] }, greet: { de: ["Guten Abend"] }
};
const third = buildSuggestModel(thirdCat, labels), thirdCjs = cjs.buildSuggestModel(thirdCat, labels);
const thirdIds = (t, m, f) => (f || scoreSuggestions)(t, m).map(r => r.id).join(",");
const thirdGot = ["Guten Abend, bitte.", "Bitte, ich warte bis zum Abend."].map(t => thirdIds(t, third));
check(thirdGot.join("|") === "|t:evening" && thirdIds("Guten Abend, bitte.", thirdCjs, cjs.scoreSuggestions) === "",
  "a third language's greeting and ignored words are the catalog's own, in the module and the shell's copy: " + JSON.stringify(thirdGot));

/* A huge selection is read on its first MESSAGE_MAX_CHARS only: the same rows as that slice, the words past it
   never seen, and the cost of a long message rather than of its megabytes. */
const head = "please mend lantern today. ";
let body = head;
while (body.length < api.MESSAGE_MAX_CHARS) body += "and then a few more words ";
const huge = body + " brass kettle schraube ".repeat(250000);
const t0 = process.hrtime.bigint();
const hugeRows = scoreSuggestions(huge, model);
const hugeMs = Number(process.hrtime.bigint() - t0) / 1e6;
const sliceRows = scoreSuggestions(huge.slice(0, api.MESSAGE_MAX_CHARS), model);
const cjsRows = cjs.scoreSuggestions(huge, cjs.buildSuggestModel(catalog, labels));
check(api.MESSAGE_MAX_CHARS === 1500 && huge.length > 5e6 && sliceRows.length > 0
    && JSON.stringify(hugeRows) === JSON.stringify(sliceRows) && JSON.stringify(cjsRows) === JSON.stringify(sliceRows) && hugeMs < 200,
  "a " + Math.round(huge.length / 1e6) + " MB selection is scored on its first " + api.MESSAGE_MAX_CHARS + " characters only, in "
  + hugeMs.toFixed(1) + " ms: " + JSON.stringify(hugeRows));

/* csw1 to csw4: SELECTED TEXT IS SCORED WHOLE, whatever its length. An invented catalog whose intent is named by a
   three-letter abbreviation, a two-word Polish phrase and a seven-letter word: each alone offers that intent. */
const sowCat = {
  cards: [
    { title: { en: "Sowing day", pl: "Dzien siewu" }, body: { en: "We note the day your seeds went in.", pl: "" }, requests: ["t:sow"] },
    { title: { en: "Filler crate" }, body: { en: "A plain crate." }, requests: [] }
  ],
  tags: [{ kind: "request", id: "t:sow", name: "Sowing date", topic: { en: "sowing date dos", pl: "data siewu" },
    clause: { en: "the seedbed record", pl: "zapis grzadki" } }]
};
const sowModel = buildSuggestModel(sowCat, labels), sowCjs = cjs.buildSuggestModel(sowCat, labels);
const sowIds = (t, m) => scoreSuggestions(t, m).map(r => r.id).join(",");
const cjsIds = t => cjs.scoreSuggestions(t, sowCjs).map(r => r.id).join(",");
check(sowIds("dos", sowModel) === "t:sow" && cjsIds("dos") === "t:sow",
  "csw1 a three-letter selection offers its intent, in the module and the shell's copy: " + sowIds("dos", sowModel) + " / " + cjsIds("dos"));
check(sowIds("data siewu", sowModel) === "t:sow" && cjsIds("data siewu") === "t:sow",
  "csw2 two selected Polish words offer their intent: " + sowIds("data siewu", sowModel) + " / " + cjsIds("data siewu"));
check(sowIds("seedbed", sowModel) === "t:sow" && sowIds("lantern", model) === "t:wick",
  "csw3 one seven-letter word is a word, not a code: " + sowIds("seedbed", sowModel) + ", " + sowIds("lantern", model));
check(!("readsLikeMessage" in api) && !("MESSAGE_WORD_MIN" in api) && !("MESSAGE_LETTER_SHARE" in api) && !/clipboard/i.test(src),
  "csw4 the module has no message test and no word of a clipboard: " + Object.keys(api).join(","));

/* LITTLE AND SHARED WORDS. Invented words throughout. `of` is the module to ask: the tree's own, or a planted copy. */
const planted = async (mark, from, to) => {
  const lines = src.split("\n"), hits = lines.filter(l => l.indexOf("plant:" + mark) >= 0).length;
  const text = lines.map(l => (l.indexOf("plant:" + mark) >= 0 ? l.replace(from, to) : l)).join("\n");
  const body = text.replace('"./words.js"', JSON.stringify(pathToFileURL(path.join(path.dirname(MOD), "words.js")).href));
  return { ok: hits === 1 && text !== src, api: await import("data:text/javascript;charset=utf-8," + encodeURIComponent(body)) };
};
const idsOf = (of, cat, text) => of.scoreSuggestions(text, of.buildSuggestModel(cat, labels)).map(r => r.id).join(",");

const little = { cards: [], tags: [
  { kind: "request", id: "t:bill", topic: { en: "invoice" }, clause: { en: "invoice copy" } },
  { kind: "request", id: "t:id", topic: { en: "ID" }, clause: { en: "proof of identity" } }
] };
const lw1 = of => [idsOf(of, little, "pr ok"), idsOf(of, little, "my id")];
check(JSON.stringify(lw1(api)) === '["","t:id"]' && JSON.stringify(lw1(cjs)) === '["","t:id"]',
  "lw1 a word of two letters begins no other word, and one held whole still offers its scenario, in the module and the shell's copy: " + JSON.stringify([lw1(api), lw1(cjs)]));

const NOUNS = ["kettle", "whistle", "handle", "saucer", "ladle", "thimble", "bellows", "trivet", "funnel"];
const spread = n => ({
  cards: [{ title: { en: "Wobble note" }, body: { en: "A wobble." }, requests: ["t:kettle"] }],
  tags: NOUNS.slice(0, n).map((w, i) => ({ kind: "request", id: "t:" + w, topic: { en: w }, clause: { en: (i < 4 ? "wobble " : i < 7 ? "fettle " : "") + w } }))
});
const lw2 = of => [idsOf(of, spread(9), "wobble"), idsOf(of, spread(9), "fettle").split(",").length, idsOf(of, spread(8), "wobble").split(",").length];
check(JSON.stringify(lw2(api)) === '["",3,4]' && JSON.stringify(lw2(cjs)) === '["",3,4]',
  "lw2 of nine scenarios a word in four weighs nothing, not even from a reply's title, a word in three still counts, and eight are too few to judge: " + JSON.stringify([lw2(api), lw2(cjs)]));

const wordy = { cards: [], tags: [
  { kind: "request", id: "t:abroad", topic: { en: "delivery to you", pl: "wysyłka za granicę" }, clause: { en: "it is not for you", pl: "to nie na to" } }
] };
const lw5 = of => [idsOf(of, wordy, "it is not for you"), idsOf(of, wordy, "za to nie na"), idsOf(of, wordy, "delivery")];
check(JSON.stringify(lw5(api)) === '["","","t:abroad"]' && JSON.stringify(lw5(cjs)) === '["","","t:abroad"]',
  "lw5 little words of either language offer no scenario that holds them, and its own word still does: " + JSON.stringify([lw5(api), lw5(cjs)]));

if (process.env.ETIUDA_PLANTS === "off") console.log("  SKIP  the three plants (ETIUDA_PLANTS=off)");
else {
  const a = await planted("clip-little-word", "term.length < 3 ? word === term : ", "");
  check(a.ok && lw1(a.api)[0] !== "", "lw3 lifting plant:clip-little-word turns lw1 red: " + JSON.stringify(lw1(a.api)));
  const b = await planted("clip-shared-word", "n * 3 > tags.length", "false");
  check(b.ok && lw2(b.api)[0] !== "", "lw4 lifting plant:clip-shared-word turns lw2 red: " + JSON.stringify(lw2(b.api)));
  const c = await planted("clip-stop-little", "if (LITTLE_STOP.has(folded)) return true; ", "");
  check(c.ok && lw5(c.api)[0] !== "", "lw6 lifting plant:clip-stop-little turns lw5 red: " + JSON.stringify(lw5(c.api)));
}

console.log("\n#counts checks=" + checks + " failed=" + failed);
process.exit(failed ? 1 : 0);
