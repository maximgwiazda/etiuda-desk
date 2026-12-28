"use strict";

/* THE UPDATE NOTE, one reader for every program that takes one: what is signed, how a note is made, read and compared. Pure: no file, no
   network, no Electron, and no program's name, address or key of its own; the caller hands in its app, its service and its root.

   { kind, format: 2, app: "desk"|"studio", service: "live"|"test", serial, version, released, page,
     files: [{ for: "win"|"deb"|"appimage", url, size, sha256 }], sig: { alg: "ed25519", keyId, value } }

   Exactly these keys at both levels, printable ASCII, at most NOTE_MAX bytes. The signed bytes are the values one a line, the note's own
   domain line first, so no other signed document reads as a note. A note is read whole or refused whole, by the name of what failed. */

const crypto = require("node:crypto");

const NOTE_KIND = "etiuda-update-note", NOTE_FORMAT = 2, NOTE_MAX = 4096, SIZE_MAX = 1073741824;
const FIELDS = ["kind", "format", "app", "service", "serial", "version", "released", "page", "files", "sig"];
const FILE_FIELDS = ["for", "url", "size", "sha256"];
const APPS = ["desk", "studio"], SERVICES = ["live", "test"];
/* The kinds in the order a note lists them, each with the ending its file's name has. */
const KINDS = ["win", "deb", "appimage"], ENDINGS = { win: ".exe", deb: ".deb", appimage: ".AppImage" };
const HOST = "https://etiuda.dev/", LIVE_SERVICE = HOST + "licence/v1/", FILES_AT = { live: HOST + "files/", test: HOST + "files-staging/" };
const PLAIN = "(?:0|[1-9][0-9]{0,2})\\.(?:0|[1-9][0-9]{0,2})\\.(?:0|[1-9][0-9]{0,2})";
const VERSION_RE = new RegExp("^" + PLAIN + "(-test\\.[1-9][0-9]{0,2})?$");
const PAGE_RE = new RegExp("^https://etiuda\\.dev/new/" + PLAIN + "/$");
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/, KEY_RE = /^[0-9a-f]{64}$/;
const SPKI = Buffer.from("302a300506032b6570032100", "hex");

const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
const exactly = (o, names) => Object.keys(o).length === names.length && names.every(k => Object.prototype.hasOwnProperty.call(o, k));

/** Whether `s` is a day of the calendar, "YYYY-MM-DD". */
function noteDay(s) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(typeof s === "string" ? s : "");
  if (!m || +m[1] < 2020 || +m[1] > 2099) return false;
  const at = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return at.getUTCFullYear() === +m[1] && at.getUTCMonth() === +m[2] - 1 && at.getUTCDate() === +m[3];
}

/** The bytes a note's signature is over. */
function noteBytes(n) {
  const lines = [NOTE_KIND, n.format, n.app, n.service, n.serial, n.version, n.released, n.page];
  for (const f of n.files) lines.push(f.for, f.url, f.size, f.sha256);
  return Buffer.from(lines.join("\n"), "utf8");
}

/* The name at the end of a file's address, "" where the address is not this note's own: the service's folder, then the app, the version and
   one name, so no other host, port, query, fragment or path passes. */
function nameOf(n, f) {
  const at = FILES_AT[n.service] + n.app + "/" + n.version + "/";
  if (typeof f.url !== "string" || !f.url.startsWith(at)) return ""; /* plant:note-file-path */
  const name = f.url.slice(at.length);
  return NAME_RE.test(name) && name.endsWith(ENDINGS[f.for]) ? name : "";
}
function filesWhy(n) {
  if (!Array.isArray(n.files) || n.files.length < 1 || n.files.length > KINDS.length) return "files";
  let last = -1;
  for (const f of n.files) {
    if (!plain(f) || !exactly(f, FILE_FIELDS)) return "files";
    const kind = KINDS.indexOf(f.for);
    if (kind <= last) return "files"; /* plant:note-kinds */
    last = kind;
    if (!nameOf(n, f)) return "url";
    if (!Number.isSafeInteger(f.size) || f.size < 1 || f.size > SIZE_MAX) return "size";
    if (typeof f.sha256 !== "string" || !KEY_RE.test(f.sha256)) return "sha256";
  }
  return "";
}
/* The first thing wrong with a note's own fields, "" where none is; its signature is not among them. */
function fieldsWhy(n) {
  if (n.kind !== NOTE_KIND) return "kind";
  if (n.format !== NOTE_FORMAT) return "format";
  if (APPS.indexOf(n.app) < 0) return "app";
  if (SERVICES.indexOf(n.service) < 0) return "service";
  if (!Number.isSafeInteger(n.serial) || n.serial < 1 || n.serial > 999999999) return "serial";
  const v = typeof n.version === "string" ? VERSION_RE.exec(n.version) : null;
  if (!v || (v[1] && n.service !== "test")) return "version"; /* plant:note-test-number */
  if (!noteDay(n.released)) return "released";
  if (typeof n.page !== "string" || !(PAGE_RE.test(n.page) || (n.service === "test" && n.page === HOST))) return "page"; /* plant:note-page */
  return filesWhy(n);
}

/** The note in `body`, a Buffer or a string, for this program: {note} where every check holds, else {why}, the first that failed.
 *  `want` is { app, service, root }, the root one public key of 64 hex or a list of them (rootsFor). */
function readNote(body, want) {
  const buf = Buffer.isBuffer(body) ? body : typeof body === "string" ? Buffer.from(body, "utf8") : null;
  if (!buf) return { why: "shape" };
  if (buf.length > NOTE_MAX) return { why: "bytes" }; /* plant:note-size */
  for (const b of buf) if (!(b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e))) return { why: "bytes" };
  let n;
  try { n = JSON.parse(buf.toString("utf8")); } catch { return { why: "json" }; }
  if (!plain(n)) return { why: "json" };
  if (!exactly(n, FIELDS)) return { why: "fields" };
  const why = fieldsWhy(n);
  if (why) return { why };
  if (n.app !== want.app) return { why: "app" }; /* plant:note-app */
  if (n.service !== want.service) return { why: "service" }; /* plant:note-service */
  const s = n.sig;
  if (!plain(s) || !exactly(s, ["alg", "keyId", "value"]) || s.alg !== "ed25519" || typeof s.keyId !== "string"
    || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(s.keyId) || typeof s.value !== "string" || !/^[0-9a-f]{128}$/.test(s.value)) return { why: "sig" };
  if (![].concat(want.root).some(key => signedBy(n, key))) return { why: "signature" }; /* plant:note-sig */
  return { note: n };
}
function signedBy(n, key) {
  try {
    return typeof key === "string" && KEY_RE.test(key) && crypto.verify(null, noteBytes(n),
      crypto.createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(key, "hex")]), format: "der", type: "spki" }),
      Buffer.from(n.sig.value, "hex")) === true;
  } catch { return false; }
}

/** A note's text from its fields (all but kind, format and sig), `sign` answering the signature of the bytes it is handed, 128 hex.
 *  Throws, naming the field, where a reader would refuse it. */
function makeNote(fields, keyId, sign) {
  const n = { kind: NOTE_KIND, format: NOTE_FORMAT, app: fields.app, service: fields.service, serial: fields.serial, version: fields.version,
    released: fields.released, page: fields.page, files: fields.files };
  const why = fieldsWhy(n);
  if (why) throw new Error("the update note's " + why + " would be refused");
  n.sig = { alg: "ed25519", keyId: String(keyId), value: sign(noteBytes(n)) };
  const text = JSON.stringify(n) + "\n";
  if (Buffer.byteLength(text, "utf8") > NOTE_MAX) throw new Error("the update note is longer than it may be");
  return text;
}

/** A note that held, against the one kept: "taken" over none or a lower serial, "same" for the same serial and signed bytes, else "refused",
 *  which changes nothing. */
function keepNote(note, kept) {
  if (!kept) return "taken";
  if (note.serial < kept.serial) return "refused"; /* plant:note-serial */
  if (note.serial === kept.serial) return noteBytes(note).equals(noteBytes(kept)) ? "same" : "refused";
  if (versionAbove(kept.version, note.version)) return "refused"; /* plant:note-downgrade */
  if (note.released < kept.released) return "refused"; /* plant:note-released-older */
  return "taken";
}

const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
/** Whether `v` is a release at all. */
function isVersion(v) { return SEMVER_RE.test(String(v)); }
/** Whether release `a` is above release `b` under semver precedence; false where either is not a release. */
function versionAbove(a, b) {
  const x = SEMVER_RE.exec(String(a)), y = SEMVER_RE.exec(String(b));
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
  if (!x[4] && y[4]) return true; /* plant:note-prerelease */
  if (x[4] && !y[4]) return false;
  if (x[4] && y[4]) {
    const ax = x[4].split("."), ay = y[4].split(".");
    for (let i = 0; i < ax.length && i < ay.length; i++) {
      if (ax[i] === ay[i]) continue;
      const nx = /^(0|[1-9][0-9]*)$/.test(ax[i]), ny = /^(0|[1-9][0-9]*)$/.test(ay[i]);
      if (nx && ny) return +ax[i] > +ay[i];
      if (nx !== ny) return !nx;
      return ax[i] > ay[i];
    }
    return ax.length > ay.length;
  }
  return false; /* plant:note-equal */
}

/** The roots a build of `service` takes: the vendor's, and beside it a stand-in only in a test build. */
function rootsFor(service, vendor, standIn) {
  return service === "test" && typeof standIn === "string" && KEY_RE.test(standIn) ? [vendor, standIn] : [vendor]; /* plant:note-stand-in */
}
/** Where a program's note is served: under the licence service's address, the live one where none is given. */
function noteAddress(app, service) { return (service || LIVE_SERVICE) + "note/" + app; }
/** The page a note names, in the program's own language. */
function pageAddress(note, lang) { return note.page + "?lang=" + (lang === "pl" ? "pl" : "en"); }
/** The note's file for a kind, {for, url, size, sha256, name}, or null where it lists none. */
function fileFor(note, kind) {
  const f = note && note.files.find(x => x.for === kind);
  return f ? Object.assign({ name: nameOf(note, f) }, f) : null;
}

module.exports = { NOTE_KIND, NOTE_FORMAT, NOTE_MAX, SIZE_MAX, KINDS, noteDay, noteBytes, readNote, makeNote, keepNote, isVersion, versionAbove,
  rootsFor, noteAddress, pageAddress, fileFor };
