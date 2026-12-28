/* THE UPDATE HELPER (shell/updates/update-helper.cs), compiled here as electron-builder.js compiles it and driven against a setup and a
 * program compiled here too, in a folder of this run's own. No setup is run, no window is opened and no registry value is written.
 *
 *     node tests/update-helper.mjs        Windows alone; exit code is the number of failed checks, capped at 63
 *
 * EVERY GUARD IS SHOWN RED: its line is put another way in a copy of the source, compiled beside it. Skipped under ETIUDA_PLANTS=off. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

if (process.platform !== "win32") { console.log("update-helper: Windows only, nothing to run here"); process.exit(0); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SRC = fs.readFileSync(path.join(ROOT, "shell", "updates", "update-helper.cs"), "utf8");
const CSC = path.join(process.env.WINDIR || "C:/Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
if (!fs.existsSync(CSC)) { console.log("update-helper: no C# compiler here, so no verdict"); process.exit(78); }
const PLANTS_OFF = process.env.ETIUDA_PLANTS === "off", EXPECTED = 20 + (PLANTS_OFF ? 0 : 8);
const LAB = fs.mkdtempSync(path.join(os.tmpdir(), "etiuda-update-helper-"));
let asserted = 0, failed = 0;
function check(ok, line) { asserted++; if (!ok) failed++; console.log((ok ? "  ok   " : "  FAIL ") + line); }
const rest = ms => new Promise(r => setTimeout(r, ms)), started = new Set();
/* The one place a program is started, so each is known until it ends. */
function begin(...a) { const c = spawn(...a); if (c.pid) { started.add(c.pid); c.on("exit", () => started.delete(c.pid)); } return c; }
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await rest(20)) if (f()) return true; return false; };
function compile(name, text) {
  const cs = path.join(LAB, name + ".cs"), exe = path.join(LAB, name + ".exe");
  fs.writeFileSync(cs, text);
  const r = spawnSync(CSC, ["-noconfig", "-nologo", "-optimize", "-target:winexe", "-platform:anycpu", "-r:System.dll", "-r:System.Drawing.dll", "-r:System.Windows.Forms.dll", "-r:System.Web.Extensions.dll", "-out:" + exe, cs], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(name + " does not compile: " + r.stdout);
  return exe;
}
/* The setup: says its arguments and folder in ran.txt, waits while wait.txt stands, and ends with the code in code.txt. */
const SETUP = `using System; using System.IO; using System.Threading; static class S { static int Main(string[] a) { string d = AppDomain.CurrentDomain.BaseDirectory;
  File.WriteAllText(Path.Combine(d, "ran.txt"), string.Join("|", a) + "\\n" + Environment.CurrentDirectory); for (int i = 0; i < 600 && File.Exists(Path.Combine(d, "wait.txt")); i++) Thread.Sleep(50); return int.Parse(File.ReadAllText(Path.Combine(d, "code.txt"))); } }`;
/* The program: appends its arguments and process id to runs.txt, then does what do.txt says: "open <record>" says it opened and stays a
   while, "die" ends at once, "live" stays without a word; "die <ms>" ends then. */
const PROGRAM = `using System; using System.Diagnostics; using System.IO; using System.Threading; static class P { static void Main(string[] a) { string d = AppDomain.CurrentDomain.BaseDirectory;
  File.AppendAllText(Path.Combine(d, "runs.txt"), Process.GetCurrentProcess().Id + " " + string.Join("|", a) + "\\n"); string[] w = File.ReadAllText(Path.Combine(d, "do.txt")).Split(new char[] { ' ' }, 2);
  if (w[0] == "die") { if (w.Length > 1) Thread.Sleep(int.Parse(w[1])); return; }
  if (w[0] == "open") { for (int i = 0; i < 200 && !File.Exists(w[1]); i++) Thread.Sleep(20); File.WriteAllText(w[1], File.ReadAllText(w[1]).Replace("{", "{\\"opened\\":\\"now\\",")); Thread.Sleep(1500); return; }
  Thread.Sleep(20000); } }`;
/* Another program over a file: held whole for so long, once it has said so. */
const HOLDER = `using System; using System.IO; using System.Threading; static class H { static void Main(string[] a) { using (new FileStream(a[0], FileMode.Open, FileAccess.Read, FileShare.None)) { File.WriteAllText(a[0] + ".held", ""); Thread.Sleep(int.Parse(a[1])); } } }`;
const sha = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
let n = 0;
/* One update folder and one install, and the helper's run over them. */
function lab(o = {}) {
  const dir = path.join(LAB, "u" + ++n), inst = path.join(LAB, "i" + n, "Program Ż"), g = { dir, inst, out: "" };
  fs.mkdirSync(dir); fs.mkdirSync(inst, { recursive: true });
  g.setup = path.join(dir, "setup.exe"); g.program = path.join(inst, "prog" + n + ".exe"); g.record = path.join(dir, "outcome.json"); g.helper = path.join(dir, "update-helper.exe");
  fs.copyFileSync(o.helper || HELPER, g.helper); if (o.notExe) fs.writeFileSync(g.setup, "MZ and no more"); else fs.copyFileSync(SETUP_EXE, g.setup);
  fs.writeFileSync(path.join(dir, "code.txt"), String(o.code || 0)); fs.copyFileSync(PROGRAM_EXE, g.program); fs.writeFileSync(path.join(inst, "do.txt"), o.does || "open " + g.record);
  const plan = Object.assign({ setup: g.setup, size: fs.statSync(g.setup).size, sha256: sha(g.setup), args: ["/S", "--updated", "/currentuser"], program: g.program, programArgs: ["--back", "a b"], record: g.record, waits: [1500, 3000, 4000, 40, 3000] }, o.plan);
  fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan));
  g.start = () => { const c = g.child = begin(g.helper, ["run", path.join(dir, "plan.json")], { cwd: dir, detached: true, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); started.add(c.pid);
    c.stdout.on("data", d => { g.out += d; }); g.end = new Promise(r => c.on("exit", code => { started.delete(c.pid); r(code); })); return g; };
  g.ended = ms => Promise.race([g.end, rest(ms || 25000).then(() => "still running")]);
  g.lines = () => g.out.trim().split(/\r?\n/).join(","); g.runs = () => { try { return fs.readFileSync(path.join(inst, "runs.txt"), "utf8").trim().split("\n"); } catch { return []; } };
  g.outcome = () => { try { return JSON.parse(fs.readFileSync(g.record, "utf8")); } catch { return null; } };
  g.ran = () => fs.existsSync(path.join(dir, "ran.txt"));
  g.alone = () => { const c = begin(g.program, [], { windowsHide: true, stdio: "ignore" }); started.add(c.pid); c.on("exit", () => started.delete(c.pid)); return c; };
  return g;
}
const may = f => { try { f(); return "done"; } catch (e) { return e.code; } };
let HELPER, SETUP_EXE, PROGRAM_EXE;
/* The setup is asked, while it runs, whether it can still be changed; the answers, each refused or not. */
async function heldBy(helper) {
  const g = lab({ helper }); fs.writeFileSync(path.join(g.dir, "wait.txt"), ""); g.start(); await until(g.ran);
  const got = [may(() => fs.closeSync(fs.openSync(g.setup, "r+"))), may(() => fs.renameSync(g.setup, g.setup + "2")), may(() => fs.unlinkSync(g.setup)), may(() => fs.renameSync(g.dir, g.dir + "x"))];
  const free = may(() => { fs.renameSync(g.inst, g.inst + "x"); fs.renameSync(g.inst + "x", g.inst); });
  fs.unlinkSync(path.join(fs.existsSync(g.dir) ? g.dir : g.dir + "x", "wait.txt")); await g.ended();
  return { got, free };
}
const changed = async helper => { const g = lab({ helper }), b = fs.readFileSync(g.setup); b[b.length - 1] ^= 1; fs.writeFileSync(g.setup, b); const code = await g.start().ended(); return { code, ran: g.ran(), out: g.outcome(), runs: g.runs().length, lines: g.lines() }; };
try {
  HELPER = compile("helper", SRC); SETUP_EXE = compile("setup", SETUP); PROGRAM_EXE = compile("program", PROGRAM); const HOLDER_EXE = compile("holder", HOLDER);
  const word = (...a) => { const r = spawnSync(HELPER, a, { encoding: "utf8", windowsHide: true, timeout: 20000 }); return r.status + " " + r.stdout; };
  check(/^0 (limited|full|plain-admin|none)\n$/.test(word("who")) && word("where", "Software\\etiuda-no-such-key", LAB) === "0 none\n" && word() === "64 " && word("run") === "64 ", "uh1 who answers one word of four, where answers none for a key that is not there, and anything else is refused: " + word("who").trim());

  const a = lab().start(), ac = await a.ended(), ao = a.outcome();
  check(ac === 0 && a.lines() === "checked,started,ended 0" && ao.code === 0 && ao.stage === "ended" && !isNaN(Date.parse(ao.at)), "uh2 a checked setup runs to its end, each step is said, and the record holds its code and stage: " + a.lines());
  /* The folder may have been handed over by a short name; the setup is started by its long one. */
  const real = d => { try { return fs.realpathSync.native(d); } catch { return d; } }, [aRan, aIn] = fs.readFileSync(path.join(a.dir, "ran.txt"), "utf8").split("\n");
  check(aRan === "/S|--updated|/currentuser" && real(aIn) === real(a.dir) && a.runs().length === 1 && a.runs()[0].endsWith(" --back|a b"), "uh3 it runs with its arguments, in the update's folder; then the program is opened once, with its own arguments whole: " + JSON.stringify([aRan, aIn, a.dir, a.runs()]));
  const h = await heldBy(HELPER);
  check(h.got.every(x => x !== "done") && h.free === "done", "uh4 from the check to its end the setup cannot be written, renamed, deleted or moved with its folder, and nothing in the install folder is held: " + h.got.join(" ") + ", " + h.free);
  const c1 = await changed(HELPER), s1 = lab({ plan: { size: 5 } }).start(), c2 = await s1.ended(), m1 = lab(); fs.unlinkSync(m1.setup); const c3 = await m1.start().ended();
  check(c1.code === 1 && !c1.ran && c1.out.stage === "check" && c1.runs === 0 && c1.lines === "" && c2 === 1 && !s1.ran() && c3 === 2 && m1.outcome().stage === "start" && m1.outcome().code === 2 && m1.lines() === "", "uh5 a file changed since or of another size is never run: the record says check; one that is gone is told with Windows' own code, at once; the program is left as it is");
  const heldFor = async (ms, helper, waits) => { const g = lab({ helper, plan: { waits: [1500, 3000, 4000, 40, waits] } }), c = begin(HOLDER_EXE, [g.setup, String(ms)], { windowsHide: true, stdio: "ignore" }); started.add(c.pid); const end = new Promise(r => c.on("exit", () => { started.delete(c.pid); r(); })); await until(() => fs.existsSync(g.setup + ".held"));
    const code = await g.start().ended(); await end; return { code, ran: g.ran(), out: g.outcome(), there: fs.existsSync(g.setup) }; };
  const w1 = await heldFor(700, HELPER, 6000), w2 = await heldFor(2500, HELPER, 300);
  check(w1.code === 0 && w1.ran && w2.code === 2 && !w2.ran && w2.there && w2.out.stage === "start" && w2.out.code === 32, "uh16 a setup another program holds is waited for and then run; held past the wait it is told with Windows' own code, and is kept: " + JSON.stringify(w2.out));
  const x = lab({ notExe: true }).start(), xc = await x.ended();
  check(xc === 2 && x.outcome().stage === "start" && x.outcome().code > 0 && x.lines() === "checked", "uh6 one Windows will not start is told with Windows' own code: " + JSON.stringify(x.outcome()));
  /* The version's folder is a link, turned to another program between the check and the start. The helper's source is given a stop there. */
  const PAUSED = to => compile("paused" + ++n, to(SRC).replace('Say("checked");', 'Say("checked"); for (int i = 0; i < 500 && !File.Exists(record + ".go"); i++) Thread.Sleep(20);'));
  const turned = async helper => {
    const g = lab(), other = lab(), link = path.join(LAB, "link" + n), plan = JSON.parse(fs.readFileSync(path.join(g.dir, "plan.json"), "utf8")); let out = "";
    fs.symlinkSync(g.dir, link, "junction"); plan.setup = path.join(link, "setup.exe"); fs.writeFileSync(path.join(g.dir, "plan.json"), JSON.stringify(plan));
    const c = begin(helper, ["run", path.join(g.dir, "plan.json")], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }), end = new Promise(r => c.on("exit", code => { started.delete(c.pid); r(code); })); started.add(c.pid); c.stdout.on("data", d => { out += d; });
    await until(() => /checked/.test(out)); fs.rmdirSync(link); fs.symlinkSync(other.dir, link, "junction"); fs.writeFileSync(g.record + ".go", ""); const code = await Promise.race([end, rest(25000).then(() => "still running")]); fs.rmdirSync(link);
    return { code, ran: g.ran(), other: other.ran() };
  };
  const t1 = await turned(PAUSED(s => s)); check(t1.code === 0 && t1.ran && !t1.other, "uh17 the file that was checked is the one started, though the folder it was reached by leads elsewhere by then: " + JSON.stringify(t1));
  /* The box's one button that runs something, pressed: the source is given the answer in place of the box, so no window is drawn. */
  const WORDS = { missing: { caption: "c", title: "t", text: "x", run: "Run", close: "Close" } };
  const PRESSED = to => compile("pressed" + ++n, to(SRC).replace("f.ShowDialog() == DialogResult.OK", 'Shown(f, run != null, record0)').replace("static bool Same(", 'static string record0; static bool Shown(Form f, bool run, string at) { File.WriteAllText(at + ".box", run ? "run" : "close"); for (int i = 0; i < 500 && !File.Exists(at + ".press"); i++) Thread.Sleep(20); return true; }\n  static bool Same(').replace("int code;", "int code; record0 = record;"));
  const byHand = async (helper, spoil) => {
    const g = lab({ helper, plan: { words: WORDS } }), ran = path.join(g.dir, "ran.txt"), wait = path.join(g.dir, "wait.txt"); fs.unlinkSync(g.program); g.start(); await until(() => fs.existsSync(ran)); await until(() => fs.existsSync(g.record + ".box")); fs.unlinkSync(ran);
    if (spoil === "at the press") { const b = fs.readFileSync(g.setup); b[b.length - 1] ^= 1; fs.writeFileSync(g.setup, b); }
    fs.writeFileSync(wait, ""); fs.writeFileSync(g.record + ".press", ""); await until(() => fs.existsSync(ran), spoil ? 1500 : 20000); await rest(200); const held = fs.existsSync(ran) ? may(() => fs.renameSync(g.setup, g.setup + "2")) : "", args = fs.existsSync(ran) ? fs.readFileSync(ran, "utf8").split("\n")[0] : null;
    fs.unlinkSync(wait); return { code: await g.ended(), box: fs.readFileSync(g.record + ".box", "utf8"), args, held };
  };
  const HAND = PRESSED(s => s), h1 = await byHand(HAND), h2 = await byHand(HAND, "at the press");
  check(h1.code === 0 && h1.box === "run" && h1.args === "" && h1.held !== "done" && h2.code === 0 && h2.args === null, "uh18 Run installer checks the file again, starts it as a person would and holds it to its end; one changed meanwhile is not started: " + JSON.stringify([h1, h2]));
  const LATE = PRESSED(s => s.replace('if (box != "") Box(', 'for (int i = 0; i < 500 && !File.Exists(record + ".go"); i++) Thread.Sleep(20); if (box != "") Box('));
  const h3 = lab({ helper: LATE, plan: { words: WORDS } }); fs.unlinkSync(h3.program); h3.start(); await until(() => /ended 0/.test(h3.out)); fs.truncateSync(h3.setup, 10); fs.writeFileSync(h3.record + ".go", ""); await until(() => fs.existsSync(h3.record + ".box"));
  const h3box = fs.readFileSync(h3.record + ".box", "utf8"); fs.writeFileSync(h3.record + ".press", ""); await h3.ended();
  check(h3box === "close", "uh19 where the file no longer holds, the box offers Close alone: " + h3box);
  const back = async helper => { const g = lab({ helper, code: 1618, does: "die" }).start(); await g.ended(); return g.lines().split(",").pop(); };
  const bk = await back(); check(bk === "box back", "uh20 after a setup that changed nothing it is the version they had that did not start, and its own box says so: " + bk);
  const open = lab({ code: 31, does: "open " }), rec = open.record; fs.writeFileSync(path.join(open.inst, "do.txt"), "open " + rec); open.alone(); await until(() => open.runs().length === 1); const oc = await open.start().ended();
  check(oc === 0 && open.lines() === "checked,started,ended 31" && open.runs().length === 1, "uh7 a program that stayed open is not opened a second time, and once it says so the helper ends: " + open.runs().length);
  const old = lab({ does: "die 700" }); old.alone(); await until(() => old.runs().length === 1); fs.writeFileSync(path.join(old.inst, "do.txt"), "open " + old.record); const olc = await old.start().ended();
  check(olc === 0 && old.runs().length === 2 && old.lines() === "checked,started,ended 0", "uh8 an old copy still closing is waited out, then the program is opened");
  const die = lab({ does: "die" }).start(), dc = await die.ended(); check(dc === 0 && die.runs().length === 1 && /ended 0,box silent$/.test(die.lines()), "uh9 a program that ends without a word is said to have not started, and is not tried again: " + die.lines());
  const gone = lab(); fs.unlinkSync(gone.program); const gc = await gone.start().ended(); check(gc === 0 && /ended 0,box missing$/.test(gone.lines()), "uh10 a program whose file is not there is said to be missing: " + gone.lines());
  const live = lab({ does: "live" }).start(), lc = await live.ended(); check(lc === 0 && live.lines() === "checked,started,ended 0" && live.runs().length === 1, "uh11 one that lives and says nothing is waited for within the bound, and then left without a word");
  live.runs().forEach(r => { try { process.kill(+r.split(" ")[0]); } catch { /* ended */ } });
  const deaf = lab(); deaf.start(); deaf.child.stdout.destroy(); const df = await deaf.ended(); check(df === 0 && deaf.outcome().code === 0 && deaf.runs().length === 1, "uh12 with nobody left to hear it, it goes on to the end");

  /* The state machine and the helper together: a file brought and checked, the helper's copy started, the setup giving up with the program open. */
  {
    const require = createRequire(import.meta.url), { createUpdates } = require("../shell/updates/updates.cjs"), N = require("../shell/updates/note.cjs");
    const k = crypto.generateKeyPairSync("ed25519"), g = lab({ does: "live" }), body = fs.readFileSync(SETUP_EXE), up = path.join(LAB, "both", "updates"), user = path.join(LAB, "both", "user"), kids = [];
    fs.mkdirSync(user, { recursive: true });
    const note = N.makeNote({ app: "desk", service: "live", serial: 1, version: "2.0.1", released: "2026-12-01", page: "https://etiuda.dev/new/2.0.1/", files: [{ for: "win", url: "https://etiuda.dev/files/desk/2.0.1/setup.exe", size: body.length,
      sha256: crypto.createHash("sha256").update(body).digest("hex") }] }, "k", b => crypto.sign(null, b, k.privateKey).toString("hex"));
    const made = (version, more) => createUpdates(Object.assign({ app: "desk", service: "live", root: k.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"), noteUrl: N.noteAddress("desk"), kind: "win", room: 1, userData: user, updatesDir: up, downloadsDir: () => LAB,
      program: g.program, programArgs: ["--back"], installKey: "Software\\x", helper: HELPER, version: () => version, built: () => "2026-11-01", lookOff: () => false, nonPersistent: () => false, mayLose: () => {}, words: () => ({}), showFolder: () => {}, tell: () => {},
      fetch: async a => new Response(a.endsWith(".exe") ? body : note, { status: 200 }), ask: async a => (a[0] === "where" ? "user" : "limited"),
      spawn: (...a) => { const c = begin(...a); kids.push(new Promise(d => c.on("exit", code => { started.delete(c.pid); d(code); }))); started.add(c.pid); return c; } }, more)), u = made("2.0.0");
    const own = g.alone(); await until(() => g.runs().length === 1);
    await u.start(); u.opened(); await u.look(); await u.act("download"); const ready = await until(() => u.state().is === "ready");
    fs.writeFileSync(path.join(up, "2.0.1", "code.txt"), "31"); const went = await u.act("restart"), covered = u.state().is; await until(() => u.state().is !== "preparing"); const s = u.state(), left = await Promise.race([kids[0], rest(15000).then(() => "still running")]);
    try { own.kill(); } catch { /* ended */ }
    check(ready && went === "done" && covered === "preparing" && s.is === "refused" && s.cause === "not-closed" && left === 0 && g.runs().length === 1, "uh13 the state machine and the helper together: covered from the press, then ready again with its cause, and the helper gone: " + [ready, went, covered, s.is, s.cause, left].join(" "));

    /* The helper is ended from outside while the setup works: the setup holds the pipe, so only the helper's exit is heard. */
    const dir = path.join(up, "2.0.1"), wait = path.join(dir, "wait.txt"), ran = path.join(dir, "ran.txt"), hold = () => { fs.writeFileSync(wait, ""); try { fs.unlinkSync(ran); } catch { /* none */ } };
    hold(); let cut = null; const lone = made("2.0.0", { spawn: (...a) => (cut = begin(...a)) });
    await lone.start(); lone.opened(); const pressed = await lone.act("restart"); await until(() => fs.existsSync(ran)); const calm = lone.refuses(); cut.kill(); await until(() => lone.refuses()); await rest(1500);
    const mid = [lone.state().is, lone.refuses()].join(); fs.unlinkSync(wait); await until(() => lone.state().is !== "preparing"); const after = lone.state();
    check(pressed === "done" && !calm && mid === "preparing,true" && after.is === "refused" && after.cause === "failed" && !lone.refuses(), "uh15 the helper ended while the setup works: still covered and the setup's close refused, until the setup has ended: " + [pressed, calm, mid, after.is, after.cause].join(" "));

    /* The program is quit while the setup works: it installs, the new one is opened once, and says it is installed. */
    const last = g.alone(); await until(() => g.runs().length === 2);
    fs.writeFileSync(path.join(dir, "code.txt"), "0"); hold();
    let child = null; const quits = made("2.0.0", { spawn: (...a) => { child = begin(...a); const pid = child.pid; started.add(pid); kids.push(new Promise(d => child.on("exit", code => { started.delete(pid); d(code); }))); return child; } });
    await quits.start(); quits.opened(); const again = await quits.act("restart"); await until(() => fs.existsSync(path.join(dir, "ran.txt")));
    child.stdout.destroy(); last.kill(); await rest(300); fs.unlinkSync(wait); await until(() => g.runs().length === 3);
    const next = made("2.0.1"); await next.start(); const seen = next.state(); next.opened(); const over = await Promise.race([kids[1], rest(15000).then(() => "still running")]);
    g.runs().forEach(r => { try { process.kill(+r.split(" ")[0]); } catch { /* ended */ } });
    check(again === "done" && g.runs().length === 3 && g.runs()[2].endsWith(" --back") && seen.is === "installed" && seen.version === "2.0.1" && over === 0, "uh14 the program quit while the setup works: the new one is opened once and says it is installed, and the helper ends: " + [again, g.runs().length, seen.is, over].join(" "));
  }

  if (PLANTS_OFF) console.log("  NOT RUN uh-plants: ETIUDA_PLANTS=off");
  else {
    const lifted = (tag, to) => { const l = SRC.split("\n"), i = l.findIndex(y => y.includes("plant:" + tag)); if (i < 0) throw new Error(tag); l.splice(i, 1, to); return compile(tag, l.join("\n")); };
    const p1 = await heldBy(lifted("helper-holds", "try { refused = 0; return new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); }"));
    check(p1.got.some(y => y === "done"), "uh-plant helper-holds turned leaves the setup open to others while it runs: " + p1.got.join(" "));
    const p2 = await changed(lifted("helper-checks", "")); check(p2.ran, "uh-plant helper-checks lifted runs a changed file");
    const p8 = await back(lifted("helper-back", "")); check(p8 === "box silent", "uh-plant helper-back lifted names the new version in the box: " + p8);
    const p6 = await byHand(PRESSED(s => s.replace("if (s == null || !Right(s, size, sum)) return; //", "//")), "at the press"); check(p6.args === "", "uh-plant helper-hand-checks lifted runs a file changed since");
    const p7 = await byHand(PRESSED(s => s.replace("if (p != null) p.WaitForExit(); //", "{ } //"))); check(p7.held === "done", "uh-plant helper-hand-holds lifted lets the file be changed while it runs");
    const p5 = await turned(PAUSED(s => s.replace("string itself = Final(held);", "string itself = setup;"))); check(p5.other && !p5.ran, "uh-plant helper-final turned starts another program by the same path");
    const p4 = await heldFor(700, lifted("helper-waits", "return null;"), 6000); check(!p4.ran, "uh-plant helper-waits turned gives up on a held file at once");
    const p3 = lab({ does: "live", helper: lifted("helper-ends", "") }).start(), pc = await p3.ended(8000); check(pc === "still running", "uh-plant helper-ends lifted waits on");
    try { process.kill(p3.child.pid); } catch { /* ended */ } p3.runs().forEach(r => { try { process.kill(+r.split(" ")[0]); } catch { /* ended */ } });
  }
} finally {
  for (const pid of started) { try { process.kill(pid); } catch { /* ended */ } }
  await rest(300);
  try { fs.rmSync(LAB, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* left for the system's temp sweep */ }
}
console.log("\nupdate-helper: " + (asserted - failed) + "/" + asserted + " passed" + (asserted < EXPECTED ? ", expected " + EXPECTED + " checks: NOT COMPLETE" : ""));
process.exit(Math.min(63, failed + (asserted < EXPECTED ? 1 : 0)));
