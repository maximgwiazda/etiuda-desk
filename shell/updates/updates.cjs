/* AN UPDATE FROM INSIDE THE PROGRAM, the one state machine both programs use: look at the note, download at a press, restart at a press,
   and say at the next start how that ended. Everything outside is handed in, so nothing here names a program, a folder or Electron.

   WHAT IS KEPT, update.json in the user-data folder, written whole; one that does not read is nothing kept:
     note       the last note taken, as served ("" for none); its serial is the floor for the next
     withdrawn  "" | "offered" | "begun": the kept note was taken down, before or after its file had begun to come
     closed     { version, step } where the person last closed what is said; step is a state's `is`
     asked      { version } a Restart whose end is not read yet, or null
     outcome    { version, cause } the last Restart that changed nothing, or null
     opened     the version that opened last
     folder     an install folder whose setup refused it for good (its code 27)
     file       { version, sha256, path } the file downloaded to be run by hand, or null
   In the updates folder, one folder a version: the setup (".part" until whole and checked), the helper's copy, plan.json, and
   outcome.json, { at, code, stage } by the helper and `opened` by the program (HELPER, below). */
const path = require("node:path");
const crypto = require("node:crypto");
const N = require("./note.cjs");

const LOOK_MS = 30 * 1000;                     // one look at the note, whole
const RELOOK_MS = 8 * 1000;                    // the same at a press on Restart, which goes on without an answer
const IDLE_MS = 60 * 1000;                     // a download that brings nothing for this long is cut
const TELL_MS = 250;
const REFUSE_MS = 3 * 60 * 1000;                // a setup asks 21 times, a second apart and longer where each of its questions is slow
const HELPER_POLL_MS = 1000, HELPER_POLL_MAX = 20 * 60;
const SWEEP_AGAIN_MS = 60 * 1000;              // the helper holds its own copy for a while after a start
const PLAN = "plan.json", OUTCOME = "outcome.json";
const STEPS = ["out", "stopped", "ready", "refused", "withdrawn", "downloaded", "installed"];
const BUILDER_NS = "50e065bc-3134-11e6-9bab-38c9862bdaf3";

/* The registry key an electron-builder setup writes for this app id, under either hive: UUID v5 in the packer's namespace. */
function installKey(appId) {
  const h = crypto.createHash("sha1").update(Buffer.from(BUILDER_NS.replace(/-/g, ""), "hex")).update(String(appId), "utf8").digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  return "Software\\" + h.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/* What a Restart that ended says of itself. `closed` is true where the program had closed for it. */
function causeOf(out, closed) {
  const code = out && Number(out.code), stage = out && out.stage;
  if (stage === "check") return "check";
  if (code === 740 || code === 1223) return "permission";
  if (stage === "start") return "blocked";
  if (code === 30) return "other-person";
  if (code === 27) return "folder";
  if (code === 31) return "not-closed";
  return code === 1618 && closed ? "held-files" : "failed"; /* plant:update-held-files */
}

/** One program's updates. `o` hands in: app, service, root and noteUrl (note.cjs); kind "win" | "deb" | "appimage"; room, the free bytes a
 *  setup needs; userData, updatesDir, downloadsDir(); program (this exe), programArgs, installKey, helper (update-helper.exe);
 *  version(), built(), lookOff(), nonPersistent(), busy(); fetch(url, init); ask(args), the helper's one word or ""; spawn;
 *  wouldLose(), whether typed work open now cannot be kept; mayLose(yes), the person's word that it may be lost, taken back with false; words(version), the helper's boxes;
 *  showFolder(file); tell(state). For tests: fs, read, write, free(dir), now, setTimeout, clearTimeout. */
function createUpdates(o) {
  const F = o.fs || require("node:fs"), P = F.promises;
  const setT = o.setTimeout || setTimeout, clearT = o.clearTimeout || clearTimeout, now = o.now || Date.now;
  const want = { app: o.app, service: o.service, root: o.root }, recordFile = path.join(o.userData, "update.json");
  const later = (fn, ms) => { const t = setT(fn, ms); if (t && t.unref) t.unref(); return t; };
  const readRecord = o.read || (f => F.readFileSync(f, "utf8"));
  const writeRecord = o.write || ((f, text) => { F.writeFileSync(f + ".tmp", text); F.renameSync(f + ".tmp", f); });
  const sizeOf = f => { try { const s = F.statSync(f); return s.isFile() ? s.size : 0; } catch { return 0; } };
  const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

  let rec = null, noteHeld = null;             // what is kept, and its note read
  let look = "";                               // how the latest look went: "" | "read" | "older" | "failed"
  let way = null;                              // how a file is installed here: { act, all, args }
  let job = null, stopped = null;              // the download under way; why the last one stopped, { version, cause, need }
  let whole = "";                              // the version whose file was last seen whole, so its loss is told
  let preparing = null;                        // the release a Restart is installing, until its end is known
  let alone = false, refusedFrom = 0;          // the helper has gone and its setup works on; the setup's first request since
  let installed = false, pageUp = false, owed = "", starting = false;

  /* ---- what is kept ---- */
  const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const text = v => (typeof v === "string" ? v : "");
  function shaped(v) {
    const r = obj(v) || {}, c = obj(r.closed), a = obj(r.asked), u = obj(r.outcome), f = obj(r.file);
    return {
      note: text(r.note), withdrawn: r.withdrawn === "offered" || r.withdrawn === "begun" ? r.withdrawn : "",
      closed: c && N.isVersion(c.version) && STEPS.includes(c.step) ? { version: c.version, step: c.step } : null,
      asked: a && N.isVersion(a.version) ? { version: a.version } : null,
      outcome: u && N.isVersion(u.version) && text(u.cause) ? { version: u.version, cause: u.cause } : null,
      opened: N.isVersion(r.opened) ? r.opened : "", folder: text(r.folder),
      file: f && N.isVersion(f.version) && text(f.sha256) && path.isAbsolute(text(f.path)) ? { version: f.version, sha256: f.sha256, path: f.path } : null,
    };
  }
  /* Held by another program it is asked for again at the next need; `weighs` throws then, since nothing may be written over what was not read. */
  function kept(weighs) {
    if (rec) return rec;
    let got = null;
    try { got = JSON.parse(readRecord(recordFile)); }
    catch (e) { if (e.held && weighs) throw e; if (e.held) return shaped(null); got = null; } /* plant:note-held */
    rec = shaped(got);
    const n = N.readNote(rec.note, want);
    noteHeld = n.note || null;
    if (!noteHeld) rec.note = "";
    return rec;
  }
  function save(change) {
    const r = kept(true), was = Object.assign({}, r);
    Object.assign(r, change);
    try { writeRecord(recordFile, JSON.stringify(r)); } catch (e) { Object.assign(r, was); throw e; }
  }
  const saveQuietly = change => { try { save(change); } catch { try { Object.assign(kept(), change); } catch { /* held */ } } };

  /* ---- what is offered ---- */
  const fresh = n => !!n && N.noteDay(o.built()) && !(n.released < o.built()); /* plant:note-released-built */
  /* The kept note's file for this build, where it is newer than what runs; what is offered also asks that the look is allowed. */
  function standing() {
    const r = kept();
    if (!noteHeld || r.withdrawn || !fresh(noteHeld) || !N.versionAbove(noteHeld.version, o.version())) return null;
    const file = N.fileFor(noteHeld, o.kind);
    return file ? { version: noteHeld.version, released: noteHeld.released, file } : null;
  }
  const offered = () => (o.lookOff() ? null : standing());
  const sameFile = (a, b) => !!a && !!b && a.version === b.version && a.file.sha256 === b.file.sha256 && a.file.name === b.file.name;
  const dirOf = version => path.join(o.updatesDir, version);
  /* Where the offered file is or will be, how much of it is here, and whether it is whole. A setup's part becomes the setup only once checked. */
  function here(off) {
    let at = path.join(dirOf(off.version), off.file.name);
    if (way && way.act === "folder") {
      const f = kept().file;
      if (!f || f.version !== off.version || f.sha256 !== off.file.sha256) return { at: "", part: 0, whole: false };
      at = f.path;
    }
    return { at, part: sizeOf(at + ".part"), whole: sizeOf(at) === off.file.size };
  }
  function state() {
    const r = kept(), off = offered();
    const s = { is: "none", version: "", old: o.version(), released: "", size: 0, got: 0, need: 0, cause: "", act: "", allUsers: !!(way && way.all), closed: "", loses: false };
    if (preparing) return Object.assign(s, { is: "preparing", version: preparing.version, released: preparing.released, size: preparing.file.size, got: preparing.file.size, act: "restart" }); /* plant:update-preparing-first */
    if (!off) {
      const gone = r.withdrawn === "begun" && noteHeld && !o.lookOff() && N.versionAbove(noteHeld.version, o.version());
      if (gone && !(r.closed && r.closed.version === noteHeld.version && r.closed.step === "withdrawn")) return Object.assign(s, { is: "withdrawn", version: noteHeld.version });
      if (installed) return Object.assign(s, { is: "installed", version: o.version() });
      return Object.assign(s, { is: o.lookOff() || (look !== "read" && look !== "older") ? "unchecked"
        : look === "older" || (noteHeld && N.versionAbove(noteHeld.version, o.version())) ? "none" : "newest" });
    }
    Object.assign(s, { version: off.version, released: off.released, size: off.file.size });
    const said = r.outcome && r.outcome.version === off.version ? r.outcome.cause : "";
    if (way && way.act === "admin" && said !== "folder") return Object.assign(s, { is: "admin" }); /* plant:update-folder-said */
    s.act = way && way.act !== "admin" ? way.act : "";
    s.closed = r.closed && r.closed.version === off.version ? r.closed.step : "";
    if (job) return Object.assign(s, { is: "downloading", got: job.got });
    s.loses = s.act === "restart" && loses();
    const h = here(off);
    if (h.whole) whole = off.version;
    if (said === "folder" || (h.whole && said)) return Object.assign(s, { is: "refused", cause: said, got: s.size, need: said === "space" ? o.room : 0 });
    if (h.whole) return Object.assign(s, { is: s.act === "folder" ? "downloaded" : "ready", got: s.size });
    s.got = Math.min(h.part, s.size);
    if (stopped && stopped.version === off.version) return Object.assign(s, { is: "stopped", cause: stopped.cause, need: stopped.need || 0 });
    return Object.assign(s, { is: "out" });
  }
  const loses = () => { try { return !!o.wouldLose && o.wouldLose() === true; } catch { return false; } };
  let soon = null;
  function tell() { if (soon) { clearT(soon); soon = null; } try { o.tell(state()); } catch { /* no page */ } }
  function tellSoon() { if (!soon) soon = later(() => { soon = null; tell(); }, TELL_MS); }

  /* ---- the look ---- */
  /* The note's bytes: one GET, no redirect followed, nothing cached, no cookie, a 200 alone answered, the body read up to NOTE_MAX bytes and
     refused past them, the whole within `ms`. An ordinary build asks etiuda.dev over https; a test build its own service's address alone. */
  async function fetchNote(ms) {
    let u;
    try { u = new URL(String(o.noteUrl)); } catch { throw new Error("not an address"); }
    const live = u.protocol === "https:" && u.hostname === "etiuda.dev" && !u.port && !u.username && !u.password;
    if (!live && o.service !== "test") throw new Error("the note is read from https://etiuda.dev only"); /* plant:note-origin */
    const ctl = new AbortController();
    let timer = null;
    const late = new Promise((_, no) => { timer = later(() => { ctl.abort(); no(new Error("the note did not arrive in time")); }, ms || LOOK_MS); });
    const read = (async () => {
      const res = await o.fetch(u.href, { method: "GET", redirect: "error", cache: "no-store", credentials: "omit", signal: ctl.signal }); /* plant:note-redirect */
      if (!res || res.status !== 200) throw Object.assign(new Error("the note was answered " + (res ? res.status : "with nothing")), { status: res ? res.status : 0 });
      const long = () => { ctl.abort(); return new Error("the note is longer than it may be"); };
      if (Number(res.headers && res.headers.get("content-length")) > N.NOTE_MAX) throw long();
      if (!res.body) return Buffer.alloc(0);
      const reader = res.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const step = await reader.read();
        if (step.done) return Buffer.concat(parts);
        got += step.value.length;
        if (got > N.NOTE_MAX) throw long(); /* plant:note-cap */
        parts.push(Buffer.from(step.value));
      }
    })();
    try { return await Promise.race([read, late]); }
    finally { clearT(timer); read.catch(() => {}); late.catch(() => {}); }
  }
  /* A note taken down is withdrawn, and what had come of its file goes; with none kept, no answer can be told from none published. */
  async function takenDown() {
    kept(true);
    if (!noteHeld) return "failed";
    const off = standing();
    if (off) {
      const h = here(off), begun = !!job || h.part > 0 || h.whole;
      save({ withdrawn: begun ? "begun" : "offered", outcome: null });
      await stopJob();
      await dropPart(h);
      await sweep();
    }
    return "older";
  }
  /* `own` is the Restart's look; any other waits for its end, and one already out is dropped, or it would take the file from under the setup. */
  async function lookNow(ms, own) {
    let said = "failed", body = null, status = 0;
    if (preparing && !own) return look; /* plant:update-look-none */
    try { body = await fetchNote(ms); } catch (e) { status = e && e.status; }
    if (preparing && !own) return look; /* plant:update-look-waits */
    try {
      if (status === 404) said = await takenDown(); /* plant:update-withdrawn */
      const got = N.readNote(body, want), running = o.version();
      if (got.note && N.isVersion(running) && N.noteDay(o.built())) { /* plant:note-known-running */
        const r = kept(true);
        /* A note below the running version, or released before this build, proves nothing of newer releases, and kept it would be a floor. */
        if (!N.versionAbove(running, got.note.version) && fresh(got.note)) { /* plant:note-weigh-before-keep */
          const take = N.keepNote(got.note, noteHeld), before = standing(), h = before && here(before);
          if (take === "same" && r.withdrawn) save({ withdrawn: "" });
          if (take === "taken") {
            save({ note: body.toString("utf8"), withdrawn: "" });
            noteHeld = got.note;
            if (before && !sameFile(before, standing())) { await stopJob(); stopped = null; await dropPart(h); await sweep(); }
          }
          if (take !== "refused") said = "read";
        } else if (!fresh(got.note)) said = "older"; /* plant:note-older-said */
      }
    } catch { said = "failed"; }
    look = said;
    if (offered()) await settleWay();
    tell();
    return said;
  }

  /* ---- how it is installed here ---- */
  async function wayOf() {
    if (o.kind !== "win") return { act: "folder", all: false, args: null };
    if (await o.nonPersistent()) return { act: "admin", all: false, args: null };
    const dir = path.dirname(o.program), where = await o.ask(["where", o.installKey, dir]), who = await o.ask(["who"]);
    const all = where === "machine" || where === "both", folder = kept().folder, refused = !!folder && sameDir(folder, dir);
    if (where === "none" || who === "full" || who === "plain-admin") return { act: "folder", all, args: null }; /* plant:update-by-hand */
    if ((all || refused) && who === "none") return { act: "admin", all, args: null }; /* plant:update-folder-admin */
    if (refused) return { act: "folder", all, args: null };
    /* A helper that does not answer is told at the press on Restart. */
    return { act: "restart", all, args: where && who ? ["/S", "--updated", all ? "/allusers" : "/currentuser"] : null };
  }
  async function settleWay() { if (!way || (way.act === "restart" && !way.args)) { try { way = await wayOf(); } catch { way = null; } } }
  /* Whether every folder a file will go to has `bytes` free; one that cannot be asked is not in the way. */
  async function roomIn(dirs, bytes) {
    const free = o.free || (async d => {
      for (let at = path.resolve(d); ; at = path.dirname(at)) {
        try { const s = await P.statfs(at); return s.bavail * s.bsize; } catch (e) { if (at === path.dirname(at)) throw e; }
      }
    });
    for (const d of dirs) { let have = Infinity; try { have = await free(d); } catch { have = Infinity; } if (have < bytes) return false; } /* plant:update-room */
    return true;
  }

  /* ---- the download ---- */
  const dropFile = async f => { try { await P.unlink(f); } catch { /* not there, or held: the sweep asks again */ } };
  async function dropPart(h) { if (h && h.at) await dropFile(h.at + ".part"); }
  async function stopJob() { if (job) { const j = job; j.ctl.abort(); await j.done; } }
  /* `p`, or a throw where the job is cancelled or nothing came for IDLE_MS. */
  function within(j, p) {
    return new Promise((yes, no) => {
      const over = () => done(no, new Error("cancelled")), timer = later(() => done(no, new Error("nothing came")), o.idleMs || IDLE_MS);
      const done = (f, v) => { clearT(timer); j.ctl.signal.removeEventListener("abort", over); f(v); };
      j.ctl.signal.addEventListener("abort", over, { once: true });
      if (j.ctl.signal.aborted) over();
      Promise.resolve(p).then(v => done(yes, v), e => done(no, e));
    });
  }
  /* A name of its own in the person's folder: nothing there is ever written over. */
  function freeName(dir, name) {
    const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
    for (let i = 1; ; i++) { const at = path.join(dir, i === 1 ? name : stem + " (" + i + ")" + ext); if (!F.existsSync(at) && !F.existsSync(at + ".part")) return at; }
  }
  async function fetchFile(j, part) {
    const f = j.off.file, req = new AbortController(), stop = () => req.abort();
    j.ctl.signal.addEventListener("abort", stop, { once: true });
    let file = null;
    try {
      const init = { method: "GET", redirect: "error", cache: "no-store", credentials: "omit", signal: req.signal, headers: j.got ? { Range: "bytes=" + j.got + "-" } : {} }; /* plant:update-redirect */
      const res = await within(j, o.fetch(f.url, init));
      if (res.status === 206 && j.got) { if (!String(res.headers.get("content-range")).startsWith("bytes " + j.got + "-")) throw new Error("another range"); } /* plant:update-range */
      else if (res.status === 200) j.got = 0; /* the whole file, from its start */
      else { if (res.status === 416) await dropFile(part); throw new Error("the file was answered " + res.status); }
      if (!res.body) throw new Error("no file");
      file = await P.open(part, j.got ? "r+" : "w");
      const reader = res.body.getReader();
      for (;;) {
        const step = await within(j, reader.read());
        if (step.done) break;
        if (j.got + step.value.length > f.size) throw Object.assign(new Error("more than was signed"), { why: "check" }); /* plant:update-size */
        await file.write(step.value, 0, step.value.length, j.got);
        j.got += step.value.length;
        tellSoon();
      }
      if (j.got < f.size) throw new Error("the file ended early");
      await file.sync();
    } finally { req.abort(); j.ctl.signal.removeEventListener("abort", stop); if (file) await file.close().catch(() => {}); }
  }
  async function sumOf(file, j) {
    const h = crypto.createHash("sha256");
    for await (const b of F.createReadStream(file, { signal: j.ctl.signal })) h.update(b);
    return h.digest("hex");
  }
  async function fetchWhole(j) {
    const f = j.off.file, byHand = way.act === "folder";
    let h = here(j.off);
    if (byHand && !h.part) {
      const at = freeName(o.downloadsDir(), f.name);
      save({ file: { version: j.off.version, sha256: f.sha256, path: at } });
      h = { at, part: 0, whole: false };
    }
    const part = h.at + ".part", need = byHand ? f.size - Math.min(h.part, f.size) : o.room;
    if (!(await roomIn(byHand ? [path.dirname(h.at)] : [o.updatesDir, path.dirname(o.program)], need))) throw Object.assign(new Error("no room"), { why: "space", need });
    try {
      await P.mkdir(path.dirname(h.at), { recursive: true });
      if (h.part > f.size) await dropFile(part); else j.got = h.part;
      if (j.got < f.size) await fetchFile(j, part);
      if (await sumOf(part, j) !== f.sha256) throw Object.assign(new Error("another file"), { why: "check" }); /* plant:update-hash */
      if (j.ctl.signal.aborted) return;
      if (byHand && F.existsSync(h.at)) { h.at = freeName(path.dirname(h.at), f.name); save({ file: { version: j.off.version, sha256: f.sha256, path: h.at } }); }
      await P.rename(part, h.at);
    } catch (e) {
      if (e && (e.code === "ENOSPC" || e.code === "EDQUOT")) { e.why = "space"; e.need = need; } /* plant:update-full */
      if (e && e.why && !j.ctl.signal.aborted) await dropFile(part);
      throw e;
    }
  }
  async function download() {
    if (job || preparing || starting) return "busy";
    const off = offered();
    if (!off) return "no";
    starting = true;
    try { await settleWay(); } finally { starting = false; }
    const act = state();
    if (!way || way.act === "admin" || (act.is !== "out" && act.is !== "stopped" && !(act.is === "refused" && act.cause === "folder"))) { tell(); return "no"; }
    const j = job = { off, ctl: new AbortController(), got: Math.min(here(off).part, off.file.size), done: null };
    stopped = null; whole = "";
    saveQuietly({ outcome: null });
    j.done = fetchWhole(j).then(() => null, e => e).then(e => {
      job = null;
      if (e && !j.ctl.signal.aborted) stopped = { version: off.version, cause: e.why || "cut", need: e.need || 0 };
      tell();
    });
    tell();
    return "done";
  }

  /* ---- the restart ---- */
  /* The program goes on: nothing was changed. "" where there is nothing to say but the state itself. */
  function goesOn(version, cause) {
    preparing = null; alone = false; refusedFrom = 0;
    try { o.mayLose(false); } catch { /* nothing was held */ }
    const off = standing();
    if (cause === "blocked" && off && off.version === version && !sizeOf(here(off).at)) cause = "gone"; /* plant:update-gone-blocked */
    if (cause === "check" || cause === "gone") { stopped = { version, cause, need: 0 }; whole = ""; cause = ""; } /* the next act is a download */
    const change = { asked: null, outcome: cause ? { version, cause } : null };
    if (cause === "folder") { change.folder = path.dirname(o.program); way = null; }
    saveQuietly(change);
    if (cause === "folder") settleWay().then(tell, tell); else tell();
    return cause || "no";
  }
  /* The same, once a file that failed its check has been removed. */
  async function ends(version, cause) {
    const off = standing();
    if (cause === "check" && off && off.version === version) await dropFile(here(off).at);
    return goesOn(version, cause);
  }
  const lost = off => ends(off.version, sizeOf(here(off).at) ? "check" : "gone");
  const outcomeIn = version => { try { return obj(JSON.parse(F.readFileSync(path.join(dirOf(version), OUTCOME), "utf8"))); } catch { return null; } };
  /* The helper waits for this: the program it opened, or left open, has a page that answers. It reads the record twice a second, and Windows
     refuses a write that meets a read, so one refused is made again at once: unanswered, the helper would open a program closed meanwhile. */
  let again = null;
  function sayOpened() {
    clearT(again);
    const out = owed && pageUp && outcomeIn(owed);
    if (!out) return;
    if (!out.opened) { try { writeRecord(path.join(dirOf(owed), OUTCOME), JSON.stringify(Object.assign(out, { opened: new Date(now()).toISOString() }))); } catch {
      again = later(sayOpened, TELL_MS); /* plant:update-opened-again */
      return;
    } }
    owed = "";
  }
  async function restart(lose) {
    const was = state(), off = offered();
    if (!preparing && was.is === "out" && was.act === "restart" && off && whole === off.version) return lost(off); /* plant:update-gone-before */
    if (preparing || (was.is !== "ready" && was.is !== "refused") || was.act !== "restart") return "no";
    if (o.busy && o.busy()) return "busy";
    if (loses() && lose !== true) return "asks"; /* plant:update-asks-first */
    preparing = off;
    tell();
    try {
      await lookNow(RELOOK_MS, true);
      if (!sameFile(offered(), off)) return goesOn(off.version, "");
      way = await wayOf();
      if (way.act !== "restart") return goesOn(off.version, "");
      if (!way.args) return goesOn(off.version, "blocked");
      if (!(await roomIn([o.updatesDir, path.dirname(o.program)], o.room))) return goesOn(off.version, "space");
      if (!here(off).whole) return lost(off); /* plant:update-gone-during */
      const dir = dirOf(off.version), helper = path.join(dir, path.basename(o.helper)), plan = path.join(dir, PLAN), record = path.join(dir, OUTCOME);
      await dropFile(record);
      for (let i = 1; ; i++) {
        try { await P.copyFile(o.helper, helper); break; }
        catch (e) { if (e.code === "ENOSPC") return goesOn(off.version, "space"); if (i >= 10) return goesOn(off.version, "blocked"); await new Promise(r => setT(r, 200)); }
      }
      F.writeFileSync(plan, JSON.stringify({ setup: here(off).at, size: off.file.size, sha256: off.file.sha256, args: way.args, program: o.program, programArgs: o.programArgs, record, words: o.words(off.version) }));
      save({ asked: { version: off.version }, outcome: null });
      if (lose === true && loses()) o.mayLose(true);
      runHelper(helper, plan, dir, off);
      return "done";
    } catch (e) { return goesOn(off.version, e && e.code === "ENOSPC" ? "space" : "failed"); }
  }
  function runHelper(helper, plan, dir, off) {
    let over = false, checked = false, line = "", child = null, limit = null, poll = null;
    const end = cause => {
      if (over) return;
      over = true;
      clearT(limit);
      owed = off.version;
      sayOpened();
      if (cause === "check") ends(off.version, cause); else goesOn(off.version, cause);
    };
    try { child = o.spawn(helper, ["run", plan], { cwd: dir, detached: true, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); }
    catch { return end("blocked"); }
    limit = later(() => end("failed"), HELPER_POLL_MAX * HELPER_POLL_MS); /* plant:update-limit */
    child.on("error", () => end("blocked")); /* plant:update-blocked */
    if (child.stdout) child.stdout.on("data", d => {
      const lines = (line + String(d)).split(/\r?\n/);
      line = lines.pop();
      for (const l of lines) {
        if (l === "checked") checked = true;
        const m = /^ended (-?\d{1,11})$/.exec(l);
        if (m) end(causeOf({ stage: "ended", code: Number(m[1]) }, false));
      }
    });
    /* A helper that ended without a record while its setup works on leaves the program covered until the setup has ended too. */
    const ended = () => {
      if (over) return;
      const out = outcomeIn(off.version);
      clearT(poll);
      alone = !out && setupRuns(off.version);
      if (alone) { checked = true; poll = later(ended, HELPER_POLL_MS); return; }
      end(out ? causeOf(out, false) : checked ? "failed" : "blocked");
    };
    child.on("close", ended); /* plant:update-helper-gone */
    /* The setup holds the helper's output open after it, so no close is heard then; what the helper said is still to be read at its exit. */
    child.on("exit", () => { clearT(poll); poll = later(ended, TELL_MS); }); /* plant:update-helper-exit */
    if (child.unref) child.unref();
  }

  /* ---- the start ---- */
  /* A program that cannot be opened for writing is running. */
  const runs = f => { try { F.closeSync(F.openSync(f, "r+")); return false; } catch (e) { return e.code !== "ENOENT"; } };
  const helperRuns = version => runs(path.join(dirOf(version), path.basename(o.helper)));
  function setupRuns(version) {
    let plan = null;
    try { plan = obj(JSON.parse(F.readFileSync(path.join(dirOf(version), PLAN), "utf8"))); } catch { return false; }
    return !!plan && !!text(plan.setup) && runs(plan.setup); /* plant:update-setup-runs */
  }
  function releaseOf(version) { const off = standing(); return off && off.version === version ? off : { version, released: "", file: { size: 0 } }; }
  /* The last Restart's end, where the version it asked for is not the one running. Its setup may still be at work: the program was opened by
     hand meanwhile, and the helper's record is waited for. */
  function settleAsked(version, left) {
    const out = outcomeIn(version), helper = !out && helperRuns(version);
    alone = !out && !helper && setupRuns(version);
    if ((helper || alone) && left > 0) { preparing = preparing || releaseOf(version); later(() => settleAsked(version, left - 1), HELPER_POLL_MS); return; } /* plant:update-still-running */
    sayOpened();
    ends(version, out ? causeOf(out, true) : "failed");
  }
  async function start() {
    const running = o.version();
    if (!N.isVersion(running)) return;
    let r;
    try { r = kept(true); } catch { later(start, HELPER_POLL_MS * 5); return; }
    installed = !!r.opened && N.versionAbove(running, r.opened); /* plant:update-installed */
    /* The note kept is the last one read: what it names is the newest until the first look, a minute after the start, corrects it. */
    if (installed && noteHeld && noteHeld.version === running && !look) look = "read"; /* plant:update-installed-newest */
    const asked = r.asked;
    if (asked) owed = asked.version;
    if (asked && !N.versionAbove(asked.version, running)) saveQuietly({ asked: null, outcome: null, opened: running });
    else if (r.opened !== running) saveQuietly({ opened: running });
    if (standing()) await settleWay();
    if (asked && N.versionAbove(asked.version, running)) settleAsked(asked.version, HELPER_POLL_MAX);
    sayOpened();
    tell();
    await sweep();
  }
  /* Every version's folder but the one on offer goes, the helper's copy first: while that is held the rest stays, since the helper reads it. */
  async function sweep() {
    let names = [], left = false;
    sayOpened(); /* plant:update-opened-late */
    try { kept(true); names = await P.readdir(o.updatesDir); } catch { return; }
    const off = standing(), keep = [off && !(way && way.act === "folder") ? off.version : "", kept().asked ? kept().asked.version : "", owed];
    for (const name of names) {
      if (!N.isVersion(name) || keep.includes(name)) continue; /* plant:update-sweep-own */
      try { await P.unlink(path.join(dirOf(name), path.basename(o.helper))); } catch (e) { if (e.code !== "ENOENT") { left = true; continue; } } /* plant:update-sweep-helper */
      try { await P.rm(dirOf(name), { recursive: true, force: true }); } catch { left = true; }
    }
    if (left || owed) later(sweep, SWEEP_AGAIN_MS);
  }

  /* ---- the page's acts ---- */
  function closedAt(step) {
    const s = state();
    if (step !== s.is || !s.version) return "no";
    if (step === "installed") installed = false;
    if (step === "stopped") stopped = null;
    const next = step === "refused" ? "ready" : step === "stopped" ? "out" : step;
    try { save({ closed: { version: s.version, step: next }, outcome: step === "refused" ? null : kept().outcome }); } catch { /* it comes back at the next start */ }
    tell();
    return "done";
  }
  /* One act by its name, with Restart's yes or the step closed and nothing else: no address, path or version is ever the page's. */
  async function act(name, arg) {
    if (typeof name !== "string" || (arg !== undefined && arg !== null && typeof arg !== "boolean" && !STEPS.includes(arg))) return "no"; /* plant:update-act-bare */
    if (name === "download") return download();
    if (name === "cancel") { if (!job) return "no"; await stopJob(); return "done"; }
    if (name === "restart") return restart(arg === true);
    if (name === "folder") { const off = offered(), s = state(); if (!off || s.is !== "downloaded") return "no"; o.showFolder(here(off).at); return "done"; }
    if (name === "closed") return closedAt(arg);
    return "no";
  }
  return {
    state, act, start, look: ms => lookNow(ms),
    /* The page is up: what the helper waits for is said, once. */
    opened() { pageUp = true; sayOpened(); },
    /* Whether a close is refused now: the setup works on and its helper has gone, so nobody would open the program again. The setup gives up
       by itself, with nothing changed. Its own request (`asked`) starts REFUSE_MS, past which closing works as ever; the person's close does not. */
    refuses(asked) {
      if (!alone) return false;
      if (asked && !refusedFrom) refusedFrom = now(); /* plant:update-refuses-from */
      return !refusedFrom || now() - refusedFrom < REFUSE_MS; /* plant:update-refuses */
    },
    /* The page about the offered release, or the running one just installed, in `lang`; "" where there is none. */
    pageUrl(lang) {
      const s = state(), about = s.is === "newest" ? o.version() : s.version;
      return noteHeld && about && s.is !== "withdrawn" && about === noteHeld.version ? N.pageAddress(noteHeld, lang) : ""; /* plant:update-page-newest */
    },
  };
}

module.exports = { createUpdates, installKey, causeOf, PLAN, OUTCOME, STEPS };
