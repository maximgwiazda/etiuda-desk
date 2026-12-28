/* THE UPDATE NOTE'S ONE READER (shell/updates/note.cjs), which both programs use. Bare node, no file and no network.
 *
 *     node tests/update-note.mjs        exit code is the number of failed checks, capped at 63
 *
 * Every note here is signed by a key this file makes. A refusal is judged by the name the reader gives it, so a note refused for another
 * reason than the one under test is red. EVERY GUARD IS SHOWN RED (n-plants): its line is lifted from the module's text in memory and the
 * case it holds is read again. Skipped under ETIUDA_PLANTS=off. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const FILE = path.join(ROOT, "shell", "updates", "note.cjs"), TEXT = fs.readFileSync(FILE, "utf8");
const N = require(FILE);
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off", PLANTS = 14, EXPECTED = 19 + (PLANTS_OFF ? 0 : PLANTS);
let asserted = 0, failed = 0;
function check(ok, line) { asserted++; if (!ok) failed++; console.log((ok ? "  ok   " : "  FAIL ") + line); }

const pub = k => k.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
const vendor = crypto.generateKeyPairSync("ed25519"), standIn = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const signer = k => bytes => crypto.sign(null, bytes, k.privateKey).toString("hex");
const SHA = "ab".repeat(32);
/* A note's fields as the signing tool hands them, for either program and service. */
function fields(o) {
  const f = Object.assign({ app: "desk", service: "live", serial: 5, version: "2.0.1", released: "2026-12-01", page: "https://etiuda.dev/new/2.0.1/" }, o || {});
  const at = "https://etiuda.dev/" + (f.service === "test" ? "files-staging/" : "files/") + f.app + "/" + f.version + "/";
  if (!f.files) f.files = [{ for: "win", url: at + "etiuda-setup.exe", size: 268000000, sha256: SHA }, { for: "deb", url: at + "etiuda.deb", size: 5, sha256: SHA },
    { for: "appimage", url: at + "etiuda.AppImage", size: 6, sha256: SHA }];
  return f;
}
/* Signed as it stands, whatever it holds: the maker would refuse most of what the reader is shown here. `after` reshapes it once signed. */
function raw(o, key, after) {
  const f = fields(o), n = Object.assign({ kind: "etiuda-update-note", format: 2 }, f);
  const lines = [n.kind, n.format, n.app, n.service, n.serial, n.version, n.released, n.page];
  for (const x of n.files) lines.push(x.for, x.url, x.size, x.sha256);
  n.sig = { alg: "ed25519", keyId: "vendor-root", value: signer(key || vendor)(Buffer.from(lines.join("\n"), "utf8")) };
  const out = after ? after(n) : n;
  return typeof out === "string" ? out : JSON.stringify(out);
}
const LIVE = { app: "desk", service: "live", root: [pub(vendor)] }, TEST = { app: "desk", service: "test", root: [pub(vendor), pub(standIn)] };
const why = (text, want, lib) => { const r = (lib || N).readNote(text, want || LIVE); return r.note ? "held" : r.why; };
const file = (o, svc) => { const f = fields(svc ? { service: svc } : {}).files[0]; return [Object.assign({}, f, o)]; };
/* [label, text, what is wanted, the refusal] for each guard, read once here and once with its line lifted. */
const T = { service: "test", version: "2.0.1-test.3" };
const CASES = {
  "note-size": [raw({}, vendor, n => JSON.stringify(n) + " ".repeat(4096)), LIVE, "bytes"],
  "note-app": [raw({ app: "studio" }), LIVE, "app"],
  "note-service": [raw({ service: "test" }), LIVE, "service"],
  "note-test-number": [raw({ version: "2.0.1-test.3" }), LIVE, "version"],
  "note-page": [raw({ page: "https://etiuda.dev/" }), LIVE, "page"],
  "note-file-path": [raw({ files: file({ url: "https://example.com/files/desk/2.0.1/etiuda-setup.exe" }) }), LIVE, "url"],
  "note-kinds": [raw({ files: [...file({}), ...file({})] }), LIVE, "files"],
  "note-sig": [raw({}, other), LIVE, "signature"],
};

/* ---- n1: what is signed, made and read ---- */
const made = N.makeNote(fields(), "vendor-root", signer(vendor)), read = N.readNote(made, LIVE);
check(!!read.note && why(Buffer.from(made)) === "held" && N.noteBytes(read.note).toString() === ["etiuda-update-note", 2, "desk", "live", 5, "2.0.1", "2026-12-01", "https://etiuda.dev/new/2.0.1/",
  "win", "https://etiuda.dev/files/desk/2.0.1/etiuda-setup.exe", 268000000, SHA, "deb", "https://etiuda.dev/files/desk/2.0.1/etiuda.deb", 5, SHA,
  "appimage", "https://etiuda.dev/files/desk/2.0.1/etiuda.AppImage", 6, SHA].join("\n"),
  "n1a a note made from its fields is read back, and its signature is over its values, one a line, each file's four after the note's own");
const throws = f => { try { N.makeNote(f, "vendor-root", signer(vendor)); return ""; } catch (e) { return e.message; } };
check(/page/.test(throws(fields({ page: "https://etiuda.dev/" }))) && /version/.test(throws(fields({ version: "2.0.1-test.1" }))) && /files/.test(throws(fields({ files: [] }))),
  "n1b a note a reader would refuse is not made, and the refusal names the field");
check(N.NOTE_MAX === 4096 && Buffer.byteLength(made) < 1500 && why(raw({}, vendor, n => { const t = JSON.stringify(n); return t + " ".repeat(4096 - t.length); })) === "held",
  "n1c a note with all three files is well inside 4096 bytes, and one of exactly 4096 is read");

/* ---- n2: every refusal by its own name ---- */
const held = Object.entries(CASES).filter(([, [t, w, r]]) => why(t, w) !== r).map(([k, [t, w, r]]) => k + ": " + r + "->" + why(t, w));
check(!held.length, "n2a too long, the other program's, the other service's, a test number or the bare page in a live note, another host, a kind twice, another key: each refused by name" + (held.length ? ": " + held.join(", ") : ""));
check(why(raw({ service: "live" }), TEST) === "service" && why(raw({ service: "test" }), LIVE) === "service", "n2b a test build refuses a live note as an ordinary one refuses a test note");
const at = "https://etiuda.dev/files/desk/2.0.1/", urls = ["http://etiuda.dev/files/desk/2.0.1/a.exe", "https://etiuda.dev:8443/files/desk/2.0.1/a.exe", "https://user@etiuda.dev/files/desk/2.0.1/a.exe",
  "https://etiuda.dev.example/files/desk/2.0.1/a.exe", "https://etiuda.dev/files-staging/desk/2.0.1/a.exe", "https://etiuda.dev/files/studio/2.0.1/a.exe", "https://etiuda.dev/files/desk/2.0.2/a.exe",
  at + "x/a.exe", at + "../a.exe", at + "a.exe?x=1", at + "a.exe#x", at + "a%2Fb.exe", at + ".exe", at + "a.msi", at + "a.deb", at + "a b.exe", at + "a".repeat(120) + ".exe", at];
const urlWhy = urls.map(u => why(raw({ files: file({ url: u }) })));
check(urlWhy.every(w => w === "url"), "n2c a file's address off https, off etiuda.dev, with a port, user, query or fragment, of the other service, program or version, a deeper or climbing path, or another ending: " + urlWhy.join(" "));
const files = [["size", { size: 0 }], ["size", { size: 1073741825 }], ["size", { size: 1.5 }], ["size", { size: "5" }], ["sha256", { sha256: SHA.toUpperCase() }], ["sha256", { sha256: "ab" }], ["files", { for: "mac" }], ["files", { note: 1 }]];
const fileWhy = files.map(([w, o]) => why(raw({ files: file(o) })) === w);
check(fileWhy.every(Boolean) && why(raw({ files: [] })) === "files" && why(raw({ files: fields().files.slice().reverse() })) === "files" && why(raw({}, vendor, n => { n.files = {}; return n; })) === "files",
  "n2d a file's size outside 1 to 1 GiB, a hash not 64 lower-case hex, an unknown kind or key, none at all, or kinds out of order: " + fileWhy.join());
const bad = [["{", "json"], ["[]", "json"], ["null", "json"], [raw({}, vendor, n => Object.assign(n, { extra: 1 })), "fields"], [raw({}, vendor, n => { delete n.page; return n; }), "fields"],
  [raw({}, vendor, n => Object.assign(n, { kind: "etiuda-relay-grant" })), "kind"], [raw({}, vendor, n => Object.assign(n, { format: 1 })), "format"], [raw({ app: "relay" }), "app"], [raw({ service: "lab" }), "service"],
  [raw({ serial: 0 }), "serial"], [raw({ serial: 1.5 }), "serial"], [raw({ version: "02.0.1" }), "version"], [raw({ version: "2.0.1-beta" }), "version"], [raw({ released: "2026-02-30" }), "released"],
  [raw({}, vendor, n => JSON.stringify(n).replace("/new/", "/new" + String.fromCharCode(0xe9) + "/")), "bytes"], [raw({}, vendor, n => { n.sig.alg = "rsa"; return n; }), "sig"],
  [raw({}, vendor, n => { n.sig.value = n.sig.value.toUpperCase(); return n; }), "sig"], [raw({}, vendor, n => { n.files[0].size += 1; return n; }), "signature"],
  [raw({}, vendor, n => { n.files[0].sha256 = "cd".repeat(32); return n; }), "signature"]];
const badGot = bad.map(([t, w]) => (why(t) === w ? "" : w + "->" + why(t))).filter(Boolean);
check(!badGot.length, "n2e not JSON, a field more or fewer, the old format, a value out of its bounds, and a size or a hash changed after signing are each refused by name" + (badGot.length ? ": " + badGot.join(", ") : ""));
const pages = ["https://etiuda.dev/new/2.0.1", "https://etiuda.dev/new/2.0.1/?lang=en", "https://etiuda.dev/new/2.0.1-test.1/", "https://etiuda.dev/news/2.0.1/", "http://etiuda.dev/new/2.0.1/", "https://etiuda.dev/new/2.0.1/x"];
check(pages.every(p => why(raw({ page: p })) === "page" && why(raw(Object.assign({}, T, { page: p })), TEST) === "page") && why(raw({ page: "https://etiuda.dev/new/2.1.0/" })) === "held",
  "n2f a page without its slash, with a query, or anywhere but new/<x.y.z>/ is refused in both services, and it may be another version's page");

/* ---- n3: a test note, and the roots ---- */
check(why(raw(T), TEST) === "held" && why(raw(Object.assign({}, T, { page: "https://etiuda.dev/" })), TEST) === "held" && why(raw({ service: "test", version: "2.0.1" }), TEST) === "held"
  && ["-test.0", "-test.1000", "-test.01", "-test"].every(x => why(raw({ service: "test", version: "2.0.1" + x }), TEST) === "version"),
  "n3a a test note may carry a test number of 1 to 999 and the site's bare address, or an ordinary version");
check(why(raw(T, standIn), TEST) === "held" && why(raw(T, other), TEST) === "signature" && why(raw({}, standIn), LIVE) === "signature", "n3b a stand-in root holds a test build's note and no other");
check(JSON.stringify(N.rootsFor("test", "v", SHA)) === JSON.stringify(["v", SHA]) && JSON.stringify(N.rootsFor("live", "v", SHA)) === "[\"v\"]" && N.rootsFor("test", "v", "").length === 1 && N.rootsFor("test", "v", undefined).length === 1,
  "n3c a live build takes the vendor's root alone whatever it was handed, a test build one more where it is a key");
check(why(raw({}, vendor, n => { n.sig.keyId = "another-name"; return n; })) === "held", "n3d the signature's key name is outside what is signed, and a note is read whatever it says");

/* ---- n4: against the note kept ---- */
const noteOf = o => N.readNote(raw(o), LIVE).note, kept = noteOf({ serial: 5 });
const keep = (o, lib) => (lib || N).keepNote(noteOf(o), kept);
const V = v => ({ version: v, page: "https://etiuda.dev/new/2.0.1/" });
check(keep(Object.assign({ serial: 4 }, V("2.0.2"))) === "refused" && keep(Object.assign({ serial: 5 }, V("2.0.2"))) === "refused" && keep({ serial: 5 }) === "same" && keep(Object.assign({ serial: 6 }, V("2.0.2"))) === "taken" && N.keepNote(kept, null) === "taken",
  "n4a a lower serial, or the same one over other bytes, is refused; the same bytes are the same; a higher serial is taken");
check(keep(Object.assign({ serial: 6 }, V("2.0.0"))) === "refused" && keep({ serial: 6, page: "https://etiuda.dev/new/2.0.0/" }) === "taken" && keep({ serial: 6, released: "2026-11-20" }) === "refused",
  "n4b a higher serial with a lower version or an earlier day is refused, the same version again is taken");
const A = N.versionAbove;
check(A("2.0.1", "2.0.0") && A("2.10.0", "2.9.9") && !A("2.0.1", "2.0.1") && !A("2.0.1", "") && A("2.0.0", "2.0.0-dev") && !A("2.0.0-dev", "2.0.0") && A("2.0.0-test.1", "2.0.0-dev") && A("2.0.0-test.10", "2.0.0-test.9")
  && A("2.0.0", "2.0.0-test.9") && A("2.0.0-dev", "1.9.9"), "n4c releases compare by semver: a test number is above -dev and below its release, and .10 is above .9");

/* ---- n5: addresses ---- */
check(N.noteAddress("desk") === "https://etiuda.dev/licence/v1/note/desk" && N.noteAddress("studio", "https://etiuda.dev/licence-staging/v1/") === "https://etiuda.dev/licence-staging/v1/note/studio", "n5a a note is asked at its build's own service, the live one unless another is named");
check(N.pageAddress(kept, "pl") === "https://etiuda.dev/new/2.0.1/?lang=pl" && N.pageAddress(kept, "de") === "https://etiuda.dev/new/2.0.1/?lang=en", "n5b the page opens in the program's language");
check(N.fileFor(kept, "deb").name === "etiuda.deb" && N.fileFor(kept, "deb").size === 5 && N.fileFor(noteOf({ files: file({}) }), "deb") === null, "n5c a kind's file comes with its name, and a kind the note does not list is none");

/* ---- n-plants ---- */
if (PLANTS_OFF) console.log("  NOT RUN n-plants: ETIUDA_PLANTS=off");
else {
  const lifted = (tag, to) => {
    const lines = TEXT.split("\n"), i = lines.findIndex(l => l.includes("plant:" + tag + " "));
    if (i < 0 || lines.some((l, j) => j > i && l.includes("plant:" + tag + " "))) throw new Error("plant:" + tag + " is not in note.cjs once");
    lines.splice(i, 1, ...(to === undefined ? [] : [to]));
    const m = { exports: {} };
    new Function("require", "module", "exports", lines.join("\n"))(require, m, m.exports);
    return m.exports;
  };
  const PUT = { "note-test-number": '  if (!v) return "version";', "note-page": "", "note-file-path": "" };
  for (const [tag, [t, w, r]] of Object.entries(CASES)) {
    /* The address's start lifted, the rest of it is still read: what stands there is a name of its own. */
    const P = lifted(tag, PUT[tag]), text = tag === "note-file-path" ? raw({ files: file({ url: "h".repeat(at.length) + "a.exe" }) }) : t;
    check(why(text, w) === (tag === "note-file-path" ? "url" : r) && why(text, w, P) === "held", "n-plant " + tag + " lifted lets its case through: " + why(text, w, P));
  }
  check(keep(Object.assign({ serial: 4 }, V("2.0.2")), lifted("note-serial")) === "taken", "n-plant note-serial lifted takes a lower serial");
  check(keep(Object.assign({ serial: 6 }, V("2.0.0")), lifted("note-downgrade")) === "taken", "n-plant note-downgrade lifted takes a lower version");
  check(keep({ serial: 6, released: "2026-11-20" }, lifted("note-released-older")) === "taken", "n-plant note-released-older lifted takes an earlier day");
  check(lifted("note-prerelease").versionAbove("2.0.0", "2.0.0-dev") === false, "n-plant note-prerelease lifted leaves a release level with its pre-release");
  check(lifted("note-equal", "  return true;").versionAbove("2.0.1", "2.0.1") === true, "n-plant note-equal turned counts a release above itself");
  check(lifted("note-stand-in", "  return [vendor, standIn];").rootsFor("live", "v", SHA).length === 2, "n-plant note-stand-in turned gives a live build a second root");
}
console.log("\nupdate-note: " + (asserted - failed) + "/" + asserted + " passed" + (asserted < EXPECTED ? ", expected " + EXPECTED + " checks: NOT COMPLETE" : ""));
process.exit(Math.min(63, failed + (asserted < EXPECTED ? 1 : 0)));
