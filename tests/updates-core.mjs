/* AN UPDATE FROM INSIDE THE PROGRAM (shell/updates/updates.cjs), the state machine both programs use. Bare node: a server on this machine
 * stands for etiuda.dev, every folder is this run's own, and the helper is a stand-in; the real one is tests/update-helper.mjs's.
 *
 *     node tests/updates-core.mjs [case]        exit code is the number of failed checks, capped at 63
 *
 * Each case is a function of the module, so EVERY GUARD IS SHOWN RED by the case that holds it: its line is lifted from the text in memory
 * and the case is run again. Skipped under ETIUDA_PLANTS=off. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const DIR = path.join(ROOT, "shell", "updates"), TEXT = fs.readFileSync(path.join(DIR, "updates.cjs"), "utf8");
const N = require(path.join(DIR, "note.cjs")), LIB = require(path.join(DIR, "updates.cjs")), inDir = createRequire(path.join(DIR, "updates.cjs"));
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off", ONLY = process.argv[2] || "";
const LAB = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-updates-core-"));
const key = crypto.generateKeyPairSync("ed25519"), ROOT_HEX = key.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
const BODY = crypto.randomBytes(300000), sha = b => crypto.createHash("sha256").update(b).digest("hex");
const rest = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await rest(4)) if (f()) return true; return false; };

/* One server for every rig, each under a path of its own: `web` holds what it answers and `log` what it was asked. */
const rigs = new Map();
const server = http.createServer((req, res) => {
  const [, id, ...p] = req.url.split("/"), g = rigs.get(id), at = "/" + p.join("/");
  if (!g) { res.writeHead(500); return res.end(); }
  g.log.push(at.startsWith("/licence") ? "note" : "file " + (req.headers.range || "whole"));
  const a = at.startsWith("/licence") ? g.web.note : g.web.file;
  if (typeof a === "function") return a(req, res);
  if (a === undefined) { res.writeHead(404); return res.end(); }
  res.writeHead(200); res.end(a);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + server.address().port + "/";

/* A file served as a store serves one: Range answered with 206. `o.stop`: that many bytes and then nothing more (`o.cut`: the line drops). */
const store = (body, o = {}) => (req, res) => {
  const m = !o.whole && /^bytes=(\d+)-$/.exec(req.headers.range || ""), from = m ? +m[1] : 0, rest = body.subarray(from);
  res.writeHead(m ? 206 : 200, m ? { "Content-Range": "bytes " + (o.otherRange ? 0 : from) + "-" + (body.length - 1) + "/" + body.length } : {});
  if (o.stop === undefined || from >= o.stop) return res.end(rest);
  res.write(rest.subarray(0, o.stop - from), () => { if (o.cut) setTimeout(() => res.destroy(), 30); });
};
function noteText(o = {}) {
  const f = Object.assign({ app: "prog", service: "live", serial: 5, version: "2.0.1", released: "2026-12-01", body: BODY }, o);
  const n = { kind: N.NOTE_KIND, format: 2, app: "desk", service: f.service, serial: f.serial, version: f.version, released: f.released, page: "https://etiuda.dev/new/" + f.version.replace(/-.*/, "") + "/",
    files: (f.kinds || ["win", "deb"]).map(k => ({ for: k, url: "https://etiuda.dev/" + (f.service === "test" ? "files-staging" : "files") + "/desk/" + f.version + "/setup" + (k === "win" ? ".exe" : ".deb"), size: f.body.length, sha256: sha(f.body) })) };
  n.sig = { alg: "ed25519", keyId: "k", value: crypto.sign(null, N.noteBytes(n), key.privateKey).toString("hex") };
  return JSON.stringify(n);
}
let seq = 0;
/* One computer: its folders, its server, and a program over them, started again with `again`. */
function rig(lib, o = {}) {
  const id = "r" + ++seq, dir = path.join(LAB, id), g = { log: [], web: { note: noteText(o.note), file: store(BODY) }, told: [], spawned: [], loss: [], shown: [], dir };
  rigs.set(id, g);
  g.up = path.join(dir, "local", "updates"); g.down = path.join(dir, "Downloads"); g.user = path.join(dir, "roaming"); g.inst = path.join(dir, "Program");
  for (const d of [g.down, g.user, g.inst]) fs.mkdirSync(d, { recursive: true });
  g.helper = path.join(dir, "helper.exe"); fs.writeFileSync(g.helper, "helper");
  g.file = v => path.join(g.up, v || "2.0.1", "setup.exe"); g.part = v => g.file(v) + ".part";
  g.where = "user"; g.who = "limited"; g.free = Infinity;
  g.again = p => {
    const u = lib.createUpdates(Object.assign({
      app: "desk", service: "live", root: ROOT_HEX, noteUrl: "https://etiuda.dev/licence/v1/note/desk", kind: "win", room: 1000, userData: g.user, updatesDir: g.up, downloadsDir: () => g.down,
      program: path.join(g.inst, "prog.exe"), programArgs: ["--back"], installKey: "Software\\x", helper: g.helper, version: () => "2.0.0", built: () => "2026-11-15",
      lookOff: () => !!g.off, nonPersistent: () => !!g.pooled, busy: () => !!g.busy, wouldLose: () => !!g.typed, mayLose: y => g.loss.push(y),
      fetch: (u2, init) => fetch(String(u2).replace("https://etiuda.dev/", BASE + id + "/"), init), ask: async a => (g.asked = (g.asked || []).concat([a]), a[0] === "who" ? g.who : g.where),
      spawn: (file, args, opt) => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.unref = () => {}; g.spawned.push({ file, args, opt, c }); return c; },
      free: async () => g.free, words: v => ({ v }), showFolder: f => g.shown.push(f), tell: s => g.told.push(Object.assign({ t: Date.now() }, s)), idleMs: 400,
      setTimeout: (fn, ms) => setTimeout(fn, { 250: 5, 200: 5, 1000: 20, 5000: 20, 60000: 40 }[ms] || ms),
    }, o.with, p));
    g.u = u;
    return u;
  };
  g.again();
  g.is = () => g.u.state().is; g.cause = () => g.u.state().cause;
  g.kept = () => JSON.parse(fs.readFileSync(path.join(g.user, "update.json"), "utf8"));
  /* Downloaded and whole, as the second press finds it. */
  g.ready = async () => { await g.u.look(); await g.u.act("download"); return until(() => g.is() === "ready"); };
  g.outcome = (o2, v) => fs.writeFileSync(path.join(g.up, v || "2.0.1", "outcome.json"), JSON.stringify(o2));
  g.recorded = () => JSON.parse(fs.readFileSync(path.join(g.up, "2.0.1", "outcome.json"), "utf8"));
  return g;
}
const next = v => ({ version: () => v });
const begun = async g => { g.web.file = store(BODY, { stop: 100000 }); await g.u.look(); await g.u.act("download"); return until(() => g.is() === "downloading" && g.u.state().got === 100000); };

/* name: [what holds, the case, the guards it shows red as [tag, what stands in its place]] */
const CASES = {
  /* ---- the look ---- */
  offered: ["a look offers the newer version with its day and size, says how it is installed, and downloads nothing", async L => {
    const g = rig(L); const before = g.is(); await g.u.look(); const s = g.u.state();
    return before === "unchecked" && JSON.stringify(s) === JSON.stringify({ is: "out", version: "2.0.1", old: "2.0.0", released: "2026-12-01", size: BODY.length, got: 0, need: 0, cause: "", act: "restart", allUsers: false, closed: "", loses: false })
      && g.log.join() === "note" && !fs.existsSync(g.up) && g.told.length === 1 && g.u.pageUrl("pl") === "https://etiuda.dev/new/2.0.1/?lang=pl";
  }],
  again: ["what was offered is offered again at the next start, before any look, and a note changed on the disk is nothing kept", async L => {
    const g = rig(L); await g.u.look(); g.again(); const held = g.is();
    const f = path.join(g.user, "update.json"), t = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, t.replace("2.0.1/setup", "2.0.2/setup")); g.again(); const changed = g.is();
    fs.writeFileSync(f, "{"); g.again();
    return held === "out" && changed === "unchecked" && g.is() === "unchecked";
  }],
  heldrecord: ["a record another program holds is waited for, never read as nothing kept and never written over", async L => {
    const g = rig(L); await g.u.look(); const was = fs.readFileSync(path.join(g.user, "update.json"), "utf8"); let held = true;
    g.again({ read: f => { if (held) throw Object.assign(new Error("held"), { held: true }); return fs.readFileSync(f, "utf8"); } });
    const during = g.is(); g.web.note = noteText({ serial: 6, version: "2.0.2" }); await g.u.look();
    const kept = fs.readFileSync(path.join(g.user, "update.json"), "utf8") === was; held = false;
    return during === "unchecked" && kept && g.u.state().version === "2.0.1";
  }, [["note-held", "    catch { got = null; }"]]],
  origin: ["the note is asked of https://etiuda.dev alone; a test build asks its own service's address, one without an address asks nothing", async L => {
    const g = rig(L); let asked = 0;
    for (const u of ["http://etiuda.dev/n", "https://etiuda.dev:8443/n", "https://a@etiuda.dev/n", "https://www.etiuda.dev/n", "https://example.com/n", ""]) { g.again({ noteUrl: u, fetch: async () => { asked++; throw new Error("x"); } }); await g.u.look(); }
    const t = rig(L, { note: { service: "test", version: "2.0.1-test.1" } }); t.again({ service: "test", noteUrl: BASE + "r" + seq + "/licence" }); await t.u.look();
    return asked === 0 && t.u.state().version === "2.0.1-test.1";
  }, [["note-origin"]]],
  redirectnote: ["a redirect is not followed: neither a note's nor a file's", async L => {
    const g = rig(L), to = noteText(); g.web.note = (q, r) => { if (q.url.endsWith("/there")) return r.end(to); r.writeHead(302, { Location: q.url + "/there" }); r.end(); }; await g.u.look();
    return g.is() === "unchecked" && g.log.length === 1;
  }, [["note-redirect", '      const res = await o.fetch(u.href, { method: "GET", redirect: "follow", signal: ctl.signal });']]],
  long: ["a note past 4096 bytes is not read to its end, whether its length is said or not", async L => {
    const g = rig(L); let over = 0; g.web.note = (q, r) => { r.writeHead(200); r.on("close", () => { over++; }); const go = () => { if (!r.destroyed && r.writable) { r.write(Buffer.alloc(512, 32)); setTimeout(go, 1); } }; go(); };
    const t = Date.now(); const p = g.u.look(700); await p; const quick = Date.now() - t < 650;
    g.web.note = Buffer.concat([Buffer.from(noteText()), Buffer.alloc(4096, 32)]); await g.u.look();
    return quick && g.is() === "unchecked" && await until(() => over === 1, 2000);
  }, [["note-cap"]]],
  late: ["a look with no answer ends within its bound", async L => { const g = rig(L); g.web.note = () => {}; const t = Date.now(); const said = await g.u.look(60); return said === "failed" && Date.now() - t < 5000 && g.is() === "unchecked"; }],
  past: ["a note below the running version, or released before this build, is not kept, so it blocks no later one; the older one says nothing newer is published", async L => {
    const g = rig(L, { note: { serial: 9, version: "1.9.0" } }); const low = await g.u.look(), lowIs = g.is(); g.web.note = noteText({ serial: 8, released: "2020-06-01" }); const old = await g.u.look(), oldIs = g.is();
    g.web.note = noteText({ serial: 5 }); const real = await g.u.look();
    return low === "failed" && lowIs === "unchecked" && old === "older" && oldIs === "none" && real === "read" && g.is() === "out";
  }, [["note-weigh-before-keep", "        if (true) {"], ["note-released-built", "  const fresh = () => true;"], ["note-older-said", "        }"]]],
  unknown: ["a build whose own version cannot be read is offered nothing and says it could not be checked", async L => { const g = rig(L); g.again(next("")); await g.u.look(); return g.is() === "unchecked"; },
    [["note-known-running", "      if (got.note) {"]]],
  newest: ["the running version's own note says this is the newest; a note without this build's kind offers nothing", async L => {
    const g = rig(L); g.again(next("2.0.1")); await g.u.look(); const same = g.is(); const k = rig(L, { note: { kinds: ["deb"] } }); await k.u.look();
    return same === "newest" && k.u.state().version === "" && k.is() === "none";
  }],
  serial: ["a lower serial changes nothing, a higher one with a newer version replaces what was offered", async L => {
    const g = rig(L); await g.u.look(); g.web.note = noteText({ serial: 4, version: "2.0.3" }); const low = await g.u.look(), kept = g.u.state().version; g.web.note = noteText({ serial: 6, version: "2.0.2" }); await g.u.look();
    return low === "failed" && kept === "2.0.1" && g.u.state().version === "2.0.2";
  }],
  unsaved: ["a note that cannot be written is not offered", async L => { const g = rig(L); g.again({ write: () => { throw new Error("full"); } }); return await g.u.look() === "failed" && g.is() === "unchecked"; }],
  policy: ["where the company turned the look off nothing is offered and nothing starts, and what had come stays for when it is back on", async L => {
    const g = rig(L); if (!await g.ready()) return false; g.off = true; const off = g.is(), a = await g.u.act("restart"), b = await g.u.act("download"); g.again(); await g.u.start(); const kept = fs.existsSync(g.file()); g.off = false;
    return off === "unchecked" && a === "no" && b === "no" && kept && g.is() === "ready" && !g.spawned.length;
  }],
  /* ---- withdrawn, or replaced ---- */
  withdrawn: ["a note taken down after its file came: the file goes, the version is said to be withdrawn until that is closed; served again it is offered again", async L => {
    const g = rig(L); if (!await g.ready()) return false; g.web.note = undefined; await g.u.look(); const is = g.is(), gone = !fs.existsSync(path.join(g.up, "2.0.1")), v = g.u.state().version; g.again(); const still = g.is();
    await g.u.act("closed", "withdrawn"); const closed = g.is(); g.web.note = noteText(); await g.u.look();
    return is === "withdrawn" && v === "2.0.1" && gone && still === "withdrawn" && closed === "unchecked" && g.is() === "out";
  }, [["update-withdrawn"]]],
  quiet: ["one taken down before anything came simply goes, and with no note ever kept a 404 is no answer", async L => {
    const g = rig(L); await g.u.look(); g.web.note = undefined; await g.u.look(); const k = rig(L); k.web.note = undefined; return g.is() === "none" && await k.u.look() === "failed" && k.is() === "unchecked";
  }],
  replaced: ["a newer note stops the download of the older one, whose folder goes", async L => {
    const g = rig(L); if (!await begun(g)) return false; g.web.note = noteText({ serial: 6, version: "2.0.2" }); await g.u.look(); const s = g.u.state();
    return s.is === "out" && s.version === "2.0.2" && s.got === 0 && !fs.existsSync(path.join(g.up, "2.0.1"));
  }],
  /* ---- the download ---- */
  download: ["one press brings the file, whole and checked, under its own name; what came is told, at most four times a second", async L => {
    const g = rig(L, { with: { setTimeout } }); const ok = await g.ready(), s = g.u.state(), d = g.told.filter(x => x.is === "downloading");
    return ok && s.got === BODY.length && fs.readFileSync(g.file()).equals(BODY) && !fs.existsSync(g.part()) && g.log.join() === "note,file whole" && d.length >= 1 && d.slice(1).every((x, i) => x.t - d[i].t >= 200);
  }],
  resumed: ["the program closed in the middle: the next start keeps what came and starts nothing, and the next press goes on from there", async L => {
    const g = rig(L); if (!await begun(g)) return false; g.again(); await g.u.start(); const s = g.u.state(), asked = g.log.length; await rest(60);
    if (!(s.is === "out" && s.got === 100000 && g.log.length === asked)) return false; g.web.file = store(BODY); await g.u.act("download");
    return await until(() => g.is() === "ready") && g.log.at(-1) === "file bytes=100000-" && fs.readFileSync(g.file()).equals(BODY);
  }],
  cancel: ["Cancel in the middle stops it at once, keeps what came and says how much; a second press on Download goes on", async L => {
    const g = rig(L); if (!await begun(g)) return false; const a = await g.u.act("cancel"), s = g.u.state(), held = fs.statSync(g.part()).size; g.web.file = store(BODY); await g.u.act("download");
    return a === "done" && s.is === "out" && s.got === 100000 && held === 100000 && await until(() => g.is() === "ready") && await g.u.act("cancel") === "no";
  }],
  wholeagain: ["a server that answers a Range with the whole file starts it again from nothing", async L => {
    const g = rig(L); if (!await begun(g)) return false; await g.u.act("cancel"); g.web.file = store(BODY, { whole: true }); await g.u.act("download"); return await until(() => g.is() === "ready") && fs.readFileSync(g.file()).equals(BODY);
  }],
  otherrange: ["one that answers with another range than was asked is a cut line, and what came is kept", async L => {
    const g = rig(L); if (!await begun(g)) return false; await g.u.act("cancel"); g.web.file = store(BODY, { otherRange: true }); await g.u.act("download"); await until(() => g.is() !== "downloading");
    return g.is() === "stopped" && g.cause() === "cut" && g.u.state().got === 100000;
  }, [["update-range", "      if (res.status === 206 && j.got) { /* taken as it is */ }"]]],
  cut: ["a dropped line, a silent one and a refusal each stop it as cut, with what came kept", async L => {
    const g = rig(L); g.web.file = store(BODY, { stop: 90000, cut: true }); await g.u.look(); await g.u.act("download"); await until(() => g.is() === "stopped"); const a = g.u.state();
    g.web.file = store(BODY, { stop: 120000 }); await g.u.act("download"); await until(() => g.is() === "stopped"); const b = g.u.state(); g.web.file = undefined; await g.u.act("download"); await until(() => g.is() === "stopped"); const c = g.u.state();
    return a.cause === "cut" && a.got === 90000 && b.cause === "cut" && b.got === 120000 && c.cause === "cut" && c.got === 120000;
  }],
  redirectfile: ["a redirect of the file is not followed", async L => {
    const g = rig(L); g.web.file = (q, r) => { if (q.url.endsWith("/there")) return r.end(BODY); r.writeHead(302, { Location: q.url + "/there" }); r.end(); }; await g.u.look(); await g.u.act("download"); await until(() => g.is() !== "downloading");
    return g.is() === "stopped" && g.cause() === "cut" && g.log.length === 2;
  }, [["update-redirect", '      const init = { method: "GET", signal: req.signal, headers: j.got ? { Range: "bytes=" + j.got + "-" } : {} };']]],
  more: ["a file longer than was signed is cut at the signed size, removed, and never used", async L => {
    const g = rig(L); let most = 0; const real = fs.promises.open;
    g.again({ fs: Object.assign({}, fs, { promises: Object.assign({}, fs.promises, { open: async (...a) => { const h = await real(...a), w = h.write.bind(h); h.write = (b, o, n, at) => { most = Math.max(most, at + n); return w(b, o, n, at); }; return h; } }) }) });
    g.web.file = store(Buffer.concat([BODY, Buffer.alloc(200000)])); await g.u.look(); await g.u.act("download"); await until(() => g.is() !== "downloading");
    return g.is() === "stopped" && g.cause() === "check" && most > 0 && most <= BODY.length && !fs.existsSync(g.part()) && !fs.existsSync(g.file());
  }, [["update-size"]]],
  hash: ["a file of the signed size and other bytes is removed and never used", async L => {
    const g = rig(L), other = Buffer.from(BODY); other[299999] ^= 1; g.web.file = store(other); await g.u.look(); await g.u.act("download"); await until(() => g.is() !== "downloading");
    return g.is() === "stopped" && g.cause() === "check" && !fs.existsSync(g.part()) && !fs.existsSync(g.file());
  }, [["update-hash"]]],
  fulldisk: ["a disk that fills in the middle: the cause is space, with how much is needed, and the part goes", async L => {
    const g = rig(L); const real = fs.promises.open; let n = 0;
    g.again({ fs: Object.assign({}, fs, { promises: Object.assign({}, fs.promises, { open: async (...a) => { const h = await real(...a), w = h.write.bind(h); h.write = (...b) => { if (++n > 2) return Promise.reject(Object.assign(new Error("full"), { code: "ENOSPC" })); return w(...b); }; return h; } }) }) });
    await g.u.look(); await g.u.act("download"); await until(() => g.is() !== "downloading"); const s = g.u.state();
    return s.is === "stopped" && s.cause === "space" && s.need === 1000 && s.got === 0 && !fs.existsSync(g.part());
  }, [["update-full"]]],
  noroom: ["too little room is seen before anything is asked of the server, for the folder of the update and of the install", async L => {
    const g = rig(L); g.free = 999; await g.u.look(); await g.u.act("download"); await until(() => g.is() !== "downloading"); return g.is() === "stopped" && g.cause() === "space" && g.log.join() === "note";
  }, [["update-room", ""]]],
  /* ---- how it is installed here ---- */
  ways: ["an install of neither kind, a program with administrator rights and a computer where Windows never asks: by hand; all users without rights, or nothing kept between sessions: an administrator", async L => {
    const got = []; for (const [where, who, pooled, kind] of [["none", "limited"], ["user", "full"], ["machine", "plain-admin"], ["machine", "none"], ["user", "limited", true], ["user", "none"], ["machine", "limited"], ["both", "limited"], ["user", "limited", false, "deb"]]) {
      const g = rig(L); g.where = where; g.who = who; g.pooled = pooled; if (kind) g.again({ kind }); await g.u.look(); const s = g.u.state(); got.push(s.is + ":" + s.act + (s.allUsers ? ":all" : "")); }
    return got.join(" ") === "out:folder out:folder out:folder:all admin::all admin: out:restart out:restart:all out:restart:all out:folder";
  }, [["update-by-hand"]]],
  admin: ["where an administrator installs it there is no act", async L => { const g = rig(L); g.where = "machine"; g.who = "none"; await g.u.look(); return await g.u.act("download") === "no" && await g.u.act("restart") === "no" && g.log.join() === "note" && g.is() === "admin"; }],
  byhand: ["by hand the file goes to Downloads under a name nobody has, is shown in its folder, and is not installed", async L => {
    const g = rig(L); g.who = "full"; fs.writeFileSync(path.join(g.down, "setup.exe"), "theirs"); await g.u.look(); await g.u.act("download"); const ok = await until(() => g.is() === "downloaded"), at = path.join(g.down, "setup (2).exe"), shown = await g.u.act("folder");
    const no = await g.u.act("restart"); g.again(); await g.u.start(); const still = g.is(); g.web.note = undefined; await g.u.look();
    return ok && shown === "done" && g.shown.join() === at && no === "no" && still === "downloaded" && fs.readFileSync(path.join(g.down, "setup.exe"), "utf8") === "theirs" && fs.readFileSync(at).equals(BODY) && !fs.existsSync(at + ".part") && g.is() === "withdrawn";
  }],
  byhandpart: ["by hand too it stops, stays and goes on, and needs room for the file alone", async L => {
    const g = rig(L); g.who = "full"; g.free = BODY.length; if (!await begun(g)) return false; await g.u.act("cancel"); g.again(); await g.u.start(); const s = g.u.state(); g.free = 200000; g.web.file = store(BODY); await g.u.act("download");
    return s.got === 100000 && await until(() => g.is() === "downloaded") && fs.readdirSync(g.down).join() === "setup.exe";
  }],
  /* ---- the restart ---- */
  restart: ["Restart looks once more, then starts the helper's copy beside the setup with the plan: the file, its size and sum, the setup's arguments, the program", async L => {
    const g = rig(L); if (!await g.ready()) return false; const said = await g.u.act("restart"), r = g.spawned[0], dir = path.join(g.up, "2.0.1"), plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
    return said === "done" && g.is() === "preparing" && g.log.filter(x => x === "note").length === 2 && r.file === path.join(dir, "helper.exe") && fs.existsSync(r.file) && r.args.join() === "run," + path.join(dir, "plan.json") && r.opt.cwd === dir && r.opt.detached && r.opt.windowsHide
      && JSON.stringify(plan) === JSON.stringify({ setup: g.file(), size: BODY.length, sha256: sha(BODY), args: ["/S", "--updated", "/currentuser"], program: path.join(g.inst, "prog.exe"), programArgs: ["--back"], record: path.join(dir, "outcome.json"), words: { v: "2.0.1" } })
      && g.kept().asked.version === "2.0.1" && !g.loss.length && await g.u.act("restart") === "no" && await g.u.act("download") === "busy";
  }],
  allusers: ["for all users the setup is told so", async L => { const g = rig(L); g.where = "machine"; if (!await g.ready()) return false; await g.u.act("restart"); return g.u.state().allUsers && JSON.parse(fs.readFileSync(path.join(g.up, "2.0.1", "plan.json"), "utf8")).args[2] === "/allusers"; }],
  asks: ["typed work that cannot be kept is said beforehand and stops the press until the person's yes; the yes is taken back at every end that leaves the program open", async L => {
    const g = rig(L); g.typed = true; if (!await g.ready()) return false; const said = g.u.state().loses, a = await g.u.act("restart"), b = await g.u.act("restart", false), none = !g.spawned.length && !g.loss.length; await g.u.act("restart", true);
    const yes = g.loss.join(); g.spawned[0].c.emit("close"); return said && a === "asks" && b === "asks" && none && yes === "true" && g.loss.join() === "true,false";
  }, [["update-asks-first"]]],
  busy: ["work under way stops the press, and nothing starts", async L => { const g = rig(L); if (!await g.ready()) return false; g.busy = true; return await g.u.act("restart") === "busy" && g.is() === "ready" && !g.spawned.length; }],
  relook: ["withdrawn or replaced since the download: not installed; no answer does not stop a checked file", async L => {
    const g = rig(L); if (!await g.ready()) return false; g.web.note = undefined; await g.u.act("restart"); const a = g.is(); const k = rig(L); if (!await k.ready()) return false; k.web.note = noteText({ serial: 6, version: "2.0.2" }); await k.u.act("restart"); const b = k.u.state();
    const c = rig(L); if (!await c.ready()) return false; c.web.note = (q, r) => { r.writeHead(503); r.end(); }; await c.u.act("restart");
    return a === "withdrawn" && b.is === "out" && b.version === "2.0.2" && !g.spawned.length && !k.spawned.length && c.spawned.length === 1;
  }],
  codes: ["each end with the program still open has its cause, stays ready, and lets the helper go", async L => {
    const got = []; for (const code of [0, 740, 1223, 30, 31, 1618, 2, 26]) { const g = rig(L); if (!await g.ready()) return false; g.u.opened(); await g.u.act("restart"); g.outcome({ code, stage: "ended" }); g.spawned[0].c.stdout.emit("data", "checked\nstar"); g.spawned[0].c.stdout.emit("data", "ted\nended " + code + "\n");
      const s = g.u.state(); got.push(s.is === "refused" && fs.existsSync(g.file()) && g.recorded().opened && g.loss.join() === "false" && g.kept().asked === null ? s.cause : "?" + s.is); }
    return got.join() === "failed,permission,permission,other-person,not-closed,failed,failed,failed";
  }],
  starterr: ["a setup Windows would not start: no permission where it says so, else blocked", async L => {
    const got = []; for (const code of [740, 1223, 5, 1260, 225]) { const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); g.outcome({ code, stage: "start" }); g.spawned[0].c.emit("close"); got.push(g.cause()); }
    return got.join() === "permission,permission,blocked,blocked,blocked";
  }],
  helperblocked: ["a helper that is stopped, refused or gone at once is blocked, and one that does not answer who this is too", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); g.spawned[0].c.emit("error", new Error("denied")); const a = g.cause(); g.again({ spawn: () => { throw new Error("denied"); } }); await g.u.start(); await g.u.act("restart"); const b = g.cause();
    g.who = ""; g.again(); await g.u.start(); await g.u.act("restart"); return a === "blocked" && b === "blocked" && g.cause() === "blocked" && !g.spawned[1];
  }, [["update-blocked", '    child.on("error", () => {});']]],
  helpergone: ["a helper that ends without a word does not leave the program covered", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); g.spawned[0].c.emit("close"); const a = g.cause(); await g.u.act("restart"); g.spawned[1].c.stdout.emit("data", "checked\n"); g.spawned[1].c.emit("close"); return a === "blocked" && g.cause() === "failed";
  }, [["update-helper-gone", ""]]],
  changed: ["a file changed between the check and the start is removed, and is to be downloaded again", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); g.outcome({ code: 0, stage: "check" }); g.spawned[0].c.emit("close"); await until(() => g.is() !== "preparing"); const a = g.u.state();
    if (!fs.existsSync(g.file())) { await g.u.act("download"); await until(() => g.is() === "ready"); } fs.truncateSync(g.file(), 10); await g.u.act("restart"); return a.is === "stopped" && a.cause === "check" && a.got === 0 && g.spawned.length === 1;
  }],
  roomatrestart: ["too little room at Restart is said there, and it stays ready", async L => { const g = rig(L); if (!await g.ready()) return false; g.free = 10; await g.u.act("restart"); const s = g.u.state(); return s.is === "refused" && s.cause === "space" && s.need === 1000 && !g.spawned.length && fs.existsSync(g.file()); }],
  refusedfolder: ["a folder the setup refuses for good is said once, and from then on it is installed by hand", async L => {
    const g = rig(L); g.where = "machine"; if (!await g.ready()) return false; await g.u.act("restart"); g.spawned[0].c.stdout.emit("data", "ended 27\n"); await until(() => g.u.state().act === "folder"); const a = g.u.state(); await g.u.act("closed", "refused"); const b = g.u.state(); g.again(); await g.u.start(); const c = g.u.state();
    return a.is === "refused" && a.cause === "folder" && b.is === "out" && b.act === "folder" && c.act === "folder" && c.is === "out";
  }],
  cover: ["while a Restart is under way its version is what is said: a look already out changes nothing, no other is made, and neither does the look being forbidden", async L => {
    const g = rig(L); if (!await g.ready()) return false; let land = null; g.web.note = (q, r) => { land = () => { r.writeHead(404); r.end(); }; }; const out = g.u.look(); await until(() => land); g.web.note = noteText(); await g.u.act("restart");
    land(); await out; const a = g.u.state(), n = g.log.length; g.web.note = noteText({ serial: 6, version: "2.0.2" }); await g.u.look(); const b = g.u.state(), none = g.log.length === n; g.off = true; const c = g.u.state();
    return none && g.kept().withdrawn === "" && [a, b, c].every(s => s.is === "preparing" && s.version === "2.0.1" && s.size === BODY.length);
  }, [["update-preparing-first"], ["update-look-none"], ["update-look-waits"]]],
  endless: ["a setup that never ends does not keep the cover: after twenty minutes the running program goes on", async L => {
    const g = rig(L); if (!await g.ready()) return false; const waits = []; g.again({ setTimeout: (fn, ms) => setTimeout(fn, ms >= 1200000 ? (waits.push(ms), 80) : ms) }); await g.u.start(); await g.u.act("restart"); g.spawned[0].c.stdout.emit("data", "checked\nstarted\n"); await rest(20); const during = g.is();
    await until(() => g.is() !== "preparing", 2000); const s = g.u.state(); g.spawned[0].c.emit("close"); return during === "preparing" && s.is === "refused" && s.cause === "failed" && waits.join() === "1200000" && g.loss.join() === "false" && g.is() === "refused" && g.kept().asked === null;
  }, [["update-limit"]]],
  early: ["opened by the person before the record is written, the new version tells the helper so once it is", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart");
    /* The helper is still running, so its copy cannot be removed and what is said to it stays to be read. */
    const held = Object.assign({}, fs, { promises: Object.assign({}, fs.promises, { unlink: async f => { if (f.endsWith("helper.exe")) throw Object.assign(new Error("held"), { code: "EPERM" }); return fs.promises.unlink(f); } }) });
    g.again(Object.assign(next("2.0.1"), { fs: held })); await g.u.start(); g.u.opened(); await rest(60); g.outcome({ code: 0, stage: "ended" });
    return until(() => { try { return !!g.recorded().opened; } catch { return false; } }, 1500);
  }, [["update-opened-late"]]],
  openedheld: ["the record held by the helper's own read as the program answers: the answer is made again until it is written", async L => {
    const g = rig(L); if (!await g.ready()) return false; let no = 2;
    g.again({ write: (f, t) => { if (f.endsWith("outcome.json") && no-- > 0) throw Object.assign(new Error("read"), { code: "EPERM" }); fs.writeFileSync(f, t); } });
    await g.u.start(); g.u.opened(); await g.u.act("restart"); g.outcome({ code: 31, stage: "ended" }); g.spawned[0].c.stdout.emit("data", "ended 31\n"); await until(() => g.is() === "refused");
    const first = !g.recorded().opened; return await until(() => { try { return !!g.recorded().opened; } catch { return false; } }, 1500) && first && no === -1;
  }, [["update-opened-again"]]],
  alone: ["a helper ended while its setup works: the program stays covered and refuses a close, for three minutes from the setup's own first request, which no close of the person's starts; once the setup has ended it goes on", async L => {
    const g = rig(L); if (!await g.ready()) return false; let runs = true, t = 1000; const busy = { now: () => t, fs: Object.assign({}, fs, { openSync: (f, how, ...a) => { if (runs && how === "r+" && String(f).endsWith("setup.exe")) throw Object.assign(new Error("busy"), { code: "EBUSY" }); return fs.openSync(f, how, ...a); } }) };
    const closes = async () => { const got = [g.is() + " " + g.u.refuses()]; t += 200000; got.push(g.u.refuses(true)); t += 179000; got.push(g.u.refuses()); t += 2000; got.push(g.u.refuses()); return got.join(); };
    g.again(busy); await g.u.start(); await g.u.act("restart"); const before = g.u.refuses(); g.spawned[0].c.stdout.emit("data", "checked\nstarted\n"); g.spawned[0].c.emit("exit", 1); await rest(80); const a = await closes();
    fs.unlinkSync(path.join(g.up, "2.0.1", "helper.exe")); g.again(busy); await g.u.start(); await rest(60); const b = await closes(); runs = false; await until(() => g.is() !== "preparing", 3000);
    return !before && a === "preparing true,true,true,false" && b === a && g.is() === "refused" && g.cause() === "failed" && !g.u.refuses() && g.kept().asked === null;
  }, [["update-helper-exit"], ["update-setup-runs", "    return false;"], ["update-refuses", "      return true;"], ["update-refuses-from", "      if (!refusedFrom) refusedFrom = now();"]]],
  gone: ["a file gone at Restart is said to be gone, before the press, during it or by the helper, and the next act brings it again; one of another size failed its check; one that could not be opened is kept", async L => {
    const got = [], end = async (g, o2) => { g.outcome(o2); g.spawned[0].c.emit("close"); await until(() => g.is() !== "preparing"); return g.is() + "/" + g.cause() + (fs.existsSync(g.file()) ? "" : "!"); };
    const a = rig(L); if (!await a.ready()) return false; fs.unlinkSync(a.file()); await a.u.act("restart"); got.push(a.is() + "/" + a.cause()); const none = !a.spawned.length && a.kept().outcome === null; await a.u.act("download"); got.push(await until(() => a.is() === "ready") ? a.is() : a.is() + "?");
    const b = rig(L, { with: { free: async () => { if (b.pressed) try { fs.unlinkSync(b.file()); } catch { /* gone */ } return Infinity; } } }); if (!await b.ready()) return false; b.pressed = true; await b.u.act("restart"); got.push(b.is() + "/" + b.cause());
    const c = rig(L); if (!await c.ready()) return false; await c.u.act("restart"); fs.unlinkSync(c.file()); got.push(await end(c, { code: 2, stage: "start" }));
    const d = rig(L); if (!await d.ready()) return false; await d.u.act("restart"); got.push(await end(d, { code: 32, stage: "start" }));
    const e = rig(L); if (!await e.ready()) return false; await e.u.act("restart"); fs.unlinkSync(e.file()); got.push(await end(e, { code: 225, stage: "start" }));
    const f = rig(L); if (!await f.ready()) return false; fs.truncateSync(f.file(), 10); await f.u.act("restart"); got.push(f.is() + "/" + f.cause() + (fs.existsSync(f.file()) ? "" : "!"));
    if (ONLY) console.log("       " + got.join(" ")); return none && got.join(" ") === "stopped/gone ready stopped/gone stopped/gone! refused/blocked stopped/gone! stopped/check!";
  }, [["update-gone-before"], ["update-gone-during", ""], ["update-gone-blocked", ""]]],
  refusedplain: ["a folder refused for good, for a person without administrator rights: said with no act until it is closed, and an administrator installs it from then on", async L => {
    const g = rig(L); g.who = "none"; if (!await g.ready()) return false; await g.u.act("restart"); const n = g.asked.length; g.spawned[0].c.stdout.emit("data", "ended 27\n"); await until(() => g.asked.length > n && g.told[g.told.length - 1].is === "refused"); const a = g.u.state(), dl = await g.u.act("download");
    g.again(); await g.u.start(); const b = g.u.state(); await g.u.act("closed", "refused"); const c = g.u.state(); g.again(); await g.u.start(); const d = g.u.state();
    return [a, b].every(s => s.is === "refused" && s.cause === "folder" && s.act === "") && dl === "no" && [c, d].every(s => s.is === "admin" && s.version === "2.0.1") && g.log.filter(x => x.startsWith("file")).length === 1;
  }, [["update-folder-admin", "    if (all && who === \"none\") return { act: \"admin\", all, args: null };"], ["update-folder-said", "    if (way && way.act === \"admin\") return Object.assign(s, { is: \"admin\" });"]]],
  /* ---- the next start ---- */
  installed: ["the new version's first start says so once and is the newest, its page still to be opened, tells the helper it opened, and clears the setup once the helper lets go", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.start(); await g.u.act("restart"); g.outcome({ code: 0, stage: "ended" }); const dir = path.join(g.up, "2.0.1"); let held = true;
    g.again(Object.assign(next("2.0.1"), { fs: Object.assign({}, fs, { promises: Object.assign({}, fs.promises, { unlink: async f => { if (held && f.endsWith("helper.exe")) throw Object.assign(new Error("held"), { code: "EPERM" }); return fs.promises.unlink(f); } }) }) }));
    await g.u.start(); const s = g.u.state(), quiet = !g.recorded().opened; g.u.opened(); const said = !!g.recorded().opened; await rest(150); const kept = fs.existsSync(path.join(dir, "outcome.json")) && fs.existsSync(path.join(dir, "setup.exe")); held = false; const gone = await until(() => !fs.existsSync(dir), 3000);
    await g.u.act("closed", "installed"); const after = g.is(), page = g.u.pageUrl("en"); g.again(next("2.0.1")); await g.u.start(); return s.is === "installed" && s.version === "2.0.1" && quiet && said && kept && gone && after === "newest" && page === "https://etiuda.dev/new/2.0.1/?lang=en" && g.is() !== "installed";
  }, [["update-installed", "    installed = false;"], ["update-installed-newest", ""],
    ["update-page-newest", "      return noteHeld && s.version === noteHeld.version ? N.pageAddress(noteHeld, lang) : \"\";"], ["update-sweep-helper", "      await dropFile(path.join(dirOf(name), path.basename(o.helper)));"]]],
  heldfiles: ["the version they had opens again: held files where the setup says so after the close, else what the record says, and it is ready", async L => {
    const got = []; for (const out of [{ code: 1618, stage: "ended" }, { code: 31, stage: "ended" }, { code: 25, stage: "ended" }, null]) { const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); if (out) g.outcome(out); else fs.unlinkSync(path.join(g.up, "2.0.1", "helper.exe")); g.again(); await g.u.start(); g.u.opened(); await until(() => g.is() === "refused", 3000); got.push(g.cause() + (fs.existsSync(g.file()) ? "" : "!") + (!out || g.recorded().opened ? "" : "?")); }
    return got.join() === "held-files,not-closed,failed,failed";
  }, [["update-held-files", '  return "failed";']]],
  stillrunning: ["opened by hand while the setup is still at work, the program waits covered for the helper's record", async L => {
    const g = rig(L); if (!await g.ready()) return false; await g.u.act("restart"); g.again({ fs: Object.assign({}, fs, { openSync: (f, ...a) => { if (String(f).endsWith("helper.exe")) throw Object.assign(new Error("busy"), { code: "EBUSY" }); return fs.openSync(f, ...a); } }) });
    await g.u.start(); g.u.opened(); await rest(80); const a = g.is(); g.outcome({ code: 1618, stage: "ended" }); await until(() => g.is() === "refused", 3000); return a === "preparing" && g.cause() === "held-files" && !!g.recorded().opened;
  }, [["update-still-running", ""]]],
  sweep: ["only versions' own folders are cleared: another's file or folder there stays", async L => {
    const g = rig(L); await g.u.look(); for (const d of ["1.9.9", "2.0.1", "mine"]) fs.mkdirSync(path.join(g.up, d), { recursive: true }); fs.writeFileSync(path.join(g.up, "1.9.9", "setup.exe"), "x"); fs.writeFileSync(path.join(g.up, "note.txt"), "x"); await g.u.start();
    return fs.readdirSync(g.up).sort().join() === "2.0.1,mine,note.txt";
  }, [["update-sweep-own", "      if (keep.includes(name)) continue;"]]],
  reset: ["with the record gone, as after a Reset, no download is left", async L => { const g = rig(L); if (!await g.ready()) return false; fs.unlinkSync(path.join(g.user, "update.json")); g.again(); await g.u.start(); return !fs.existsSync(path.join(g.up, "2.0.1")) && g.is() === "unchecked"; }],
  /* ---- the page's acts ---- */
  bare: ["an act that hands an address, a path or a version is no act, and neither is an unknown one", async L => {
    const g = rig(L); await g.u.look(); const got = []; for (const [a, b] of [["download", "https://example.com/x.exe"], ["download", { url: "x" }], ["restart", "C:\\x.exe"], ["folder", "C:\\"], ["closed", "2.0.1"], [{ act: "download" }], ["look"], ["__proto__"]]) got.push(await g.u.act(a, b));
    return got.every(x => x === "no") && g.is() === "out" && g.log.join() === "note";
  }, [["update-act-bare"]]],
  closed: ["Close is for one step: closed when offered it is not closed when ready; a newer version starts again; a cause closed leaves the step it came from", async L => {
    const g = rig(L); await g.u.look(); const no = await g.u.act("closed", "ready"); await g.u.act("closed", "out"); const a = g.u.state().closed; g.again(); const b = g.u.state().closed; if (!await g.ready()) return false; const c = g.u.state(); await g.u.act("restart"); g.spawned[0].c.emit("close"); await g.u.act("closed", "refused"); const d = g.u.state();
    g.web.note = noteText({ serial: 6, version: "2.0.2" }); await g.u.look(); return no === "no" && a === "out" && b === "out" && c.closed === "out" && c.is === "ready" && d.is === "ready" && d.closed === "ready" && g.u.state().closed === "";
  }],
};

const LIFTS = Object.values(CASES).reduce((n, c) => n + (c[2] || []).length, 0), EXPECTED = Object.keys(CASES).length + 1 + (PLANTS_OFF ? 0 : LIFTS);
let asserted = 0, failed = 0;
function check(ok, line) { asserted++; if (!ok) failed++; console.log((ok ? "  ok   " : "  FAIL ") + line); }
function lifted(tag, to) {
  const lines = TEXT.split("\n"), i = lines.findIndex(l => l.includes("plant:" + tag + " "));
  if (i < 0 || lines.some((l, j) => j > i && l.includes("plant:" + tag + " "))) throw new Error("plant:" + tag + " is not in updates.cjs once");
  lines.splice(i, 1, ...(to === undefined ? [] : [to]));
  const m = { exports: {} };
  new Function("require", "module", "exports", lines.join("\n"))(inDir, m, m.exports);
  return m.exports;
}
const run = async (f, lib) => { try { return await f(lib) === true; } catch (e) { return ONLY ? (console.log(e), false) : false; } };
try {
  const P = require("./install-plan.js");
  check(["app.etiuda.desktop", "app.etiuda.studio"].every(a => LIB.installKey(a) === "Software\\" + P.appGuid(a)), "the install's registry key is the packer's own for an app id");
  for (const [name, [label, f, lifts]] of Object.entries(CASES)) {
    if (ONLY && ONLY !== name) continue;
    check(await run(f, LIB), name + ": " + label);
    if (!PLANTS_OFF) for (const [tag, to] of lifts || []) check(!await run(f, lifted(tag, to)), "plant " + tag + " lifted turns " + name + " red");
  }
  if (PLANTS_OFF) console.log("  NOT RUN plants: ETIUDA_PLANTS=off");
} finally {
  server.closeAllConnections(); server.close();
  try { fs.rmSync(LAB, { recursive: true, force: true }); } catch { /* left for the system's temp sweep */ }
}
const short = !ONLY && asserted < EXPECTED;
console.log("\nupdates-core: " + (asserted - failed) + "/" + asserted + " passed" + (short ? ", expected " + EXPECTED + " checks: NOT COMPLETE" : ""));
process.exit(Math.min(63, failed + (short ? 1 : 0)));
