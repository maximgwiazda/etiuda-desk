// THE UPDATE HELPER, Windows only: it checks a downloaded setup, holds it so nothing can change it, runs it to its end and opens the
// program again. updates.cjs copies it beside the setup and starts that copy, so it holds nothing in the install folder. Never elevated.
//   update-helper.exe who                    one word, the account's rights: limited | full | plain-admin | none
//   update-helper.exe where <key> <folder>   one word, whose install the folder is: user | machine | both | none; the registry is read as it
//                                            stands, since reg.exe prints a name in the console's code page
//   update-helper.exe run <plan.json>        { setup, size, sha256, args, program, programArgs, record, words }; says "checked", "started" and
//                                            "ended <code>", and writes the record { at, code, stage }: stage "check" (another size or
//                                            sum), "start" (it could not be opened or started, code Windows' error) or "ended" (code the setup's)
// Exit codes: 0 answered, or the setup ended; 1 the setup is not the file checked; 2 it could not be opened or started; 64 no such mode; 70 anything else.
// Built by electron-builder.js with the C# compiler Windows carries.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

static class UpdateHelper {
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int kind, out int value, int size, out int got);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder name, ref int size);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern int GetFinalPathNameByHandle(Microsoft.Win32.SafeHandles.SafeFileHandle h, StringBuilder name, int size, uint flags);

  const int ELEVATION_TYPE = 18, ELEVATION_FULL = 2, ELEVATION_LIMITED = 3;
  const uint QUERY_LIMITED = 0x1000;
  // How long the program may refuse to start, may start with no process seen, and may live without saying it opened.
  static int openMs = 40 * 1000, answerMs = 90 * 1000, lifeMs = 15 * 60 * 1000, pollMs = 500, heldMs = 10 * 1000;
  static JavaScriptSerializer json = new JavaScriptSerializer();

  [STAThread]
  static int Main(string[] args) {
    try {
      if (args.Length == 1 && args[0] == "who") { Say(Who()); return 0; }
      if (args.Length == 3 && args[0] == "where") { Say(Where(args[1], args[2])); return 0; }
      if (args.Length == 2 && args[0] == "run") return Run(args[1]);
      return 64;
    } catch (Exception) { return 70; }
  }
  // The program that listens may be gone, and a line nobody reads costs only itself.
  static void Say(string line) {
    try { byte[] b = new UTF8Encoding(false).GetBytes(line + "\n"); Stream s = Console.OpenStandardOutput(); s.Write(b, 0, b.Length); s.Flush(); } catch (Exception) { }
  }

  static string Who() {
    using (WindowsIdentity me = WindowsIdentity.GetCurrent()) {
      int kind, got;
      if (!GetTokenInformation(me.Token, ELEVATION_TYPE, out kind, 4, out got)) return "";
      if (kind == ELEVATION_FULL) return "full";
      if (kind == ELEVATION_LIMITED) return "limited";
      return new WindowsPrincipal(me).IsInRole(WindowsBuiltInRole.Administrator) ? "plain-admin" : "none";
    }
  }
  static string Where(string key, string folder) {
    bool user = Held(RegistryHive.CurrentUser, key, folder), machine = Held(RegistryHive.LocalMachine, key, folder);
    return user && machine ? "both" : user ? "user" : machine ? "machine" : "none";
  }
  static bool Held(RegistryHive hive, string key, string folder) {
    try {
      using (RegistryKey root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64)) using (RegistryKey k = root.OpenSubKey(key)) {
        string at = k == null ? null : k.GetValue("InstallLocation") as string;
        return !string.IsNullOrEmpty(at) && Same(at.Trim('"'), folder);
      }
    } catch (Exception) { return false; }
  }
  static string Full(string p) { return Path.GetFullPath(p).TrimEnd('\\'); }
  static bool Same(string a, string b) { return string.Equals(Full(a), Full(b), StringComparison.OrdinalIgnoreCase); }

  static string Text(Dictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) ? v as string : null; }
  static string[] List(Dictionary<string, object> d, string k) {
    object v; List<string> r = new List<string>();
    if (d.TryGetValue(k, out v) && v is System.Collections.IEnumerable) foreach (object x in (System.Collections.IEnumerable)v) r.Add(Convert.ToString(x));
    return r.ToArray();
  }
  // One argument as Windows splits it back: backslashes before a quote are doubled.
  static string Quoted(string[] args) {
    StringBuilder s = new StringBuilder();
    foreach (string a in args) {
      if (s.Length > 0) s.Append(' ');
      if (a.Length > 0 && a.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) { s.Append(a); continue; }
      s.Append('"');
      int back = 0;
      foreach (char c in a) {
        if (c == '\\') { back++; continue; }
        s.Append('\\', c == '"' ? back * 2 + 1 : back).Append(c);
        back = 0;
      }
      s.Append('\\', back * 2).Append('"');
    }
    return s.ToString();
  }

  static int Run(string file) {
    Dictionary<string, object> plan = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
    string setup = Text(plan, "setup"), record = Text(plan, "record"), program = Text(plan, "program");
    object w;
    // A test's shorter waits, in milliseconds: [refusing to start, no process seen, at most, between looks, a setup held].
    if (plan.TryGetValue("waits", out w)) { string[] m = List(plan, "waits"); openMs = int.Parse(m[0]); answerMs = int.Parse(m[1]); lifeMs = int.Parse(m[2]); pollMs = int.Parse(m[3]); heldMs = int.Parse(m[4]); }
    long size = Convert.ToInt64(plan["size"]);
    int code;
    FileStream held = null;
    try {
      int refused;
      held = Hold(setup, heldMs, out refused);
      if (held == null) { Write(record, refused, "start"); return 2; }
      if (!Right(held, size, Text(plan, "sha256"))) { Write(record, 0, "check"); return 1; } // plant:helper-checks
      Say("checked");
      try {
        string itself = Final(held); // plant:helper-final
        ProcessStartInfo start = new ProcessStartInfo(itself, Quoted(List(plan, "args")));
        start.UseShellExecute = false;
        start.WorkingDirectory = Path.GetDirectoryName(itself);
        using (Process p = Process.Start(start)) { Say("started"); p.WaitForExit(); code = p.ExitCode; }
      } catch (Win32Exception e) { Write(record, e.NativeErrorCode, "start"); return 2; }
    } finally { if (held != null) held.Dispose(); }
    Write(record, code, "ended");
    Say("ended " + code);
    Dictionary<string, object> words = plan.ContainsKey("words") ? plan["words"] as Dictionary<string, object> : null;
    string box = Reopen(program, List(plan, "programArgs"), record);
    if (box == "silent" && code != 0) box = "back"; // plant:helper-back
    if (box != "") Box(words, box, setup, size, Text(plan, "sha256"));
    return 0;
  }
  // Others may read it from here on and nothing more: not write, rename or delete it, nor rename the folder it is in. One another program
  // holds is asked for again within `ms`, one that is gone is not; null then, and Windows' error.
  static FileStream Hold(string file, int ms, out int refused) {
    for (Stopwatch t = Stopwatch.StartNew(); ; Thread.Sleep(200)) {
      try { refused = 0; return new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read); } // plant:helper-holds
      catch (Exception e) {
        refused = Marshal.GetHRForException(e) & 0xFFFF;
        if (e is FileNotFoundException || e is DirectoryNotFoundException || t.ElapsedMilliseconds > ms) return null; // plant:helper-waits
      }
    }
  }
  // Where the held file is itself, past any link: the path it was opened by may lead elsewhere by the time it is started.
  static string Final(FileStream s) {
    StringBuilder at = new StringBuilder(32768);
    int n = GetFinalPathNameByHandle(s.SafeFileHandle, at, at.Capacity, 0);
    if (n <= 0 || n >= at.Capacity) throw new Win32Exception(Marshal.GetLastWin32Error());
    string p = at.ToString();
    return p.StartsWith(@"\\?\UNC\") ? @"\\" + p.Substring(8) : p.StartsWith(@"\\?\") ? p.Substring(4) : p;
  }
  static bool Right(FileStream s, long size, string sum) { return s.Length == size && Sum(s) == sum; }
  static string Sum(Stream s) {
    using (SHA256 h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
  }
  // Written whole beside it, then put in its place.
  static void Write(string record, int code, string stage) {
    Dictionary<string, object> d = new Dictionary<string, object>();
    d["at"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"); d["code"] = code; d["stage"] = stage;
    string tmp = record + ".new";
    try {
      File.WriteAllText(tmp, json.Serialize(d), new UTF8Encoding(false));
      if (File.Exists(record)) File.Delete(record);
      File.Move(tmp, record);
    } catch (Exception) { }
  }
  static bool Opened(string record) {
    try {
      using (FileStream s = new FileStream(record, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (StreamReader r = new StreamReader(s, Encoding.UTF8))
        return !string.IsNullOrEmpty(Text(json.Deserialize<Dictionary<string, object>>(r.ReadToEnd()), "opened"));
    } catch (Exception) { return false; }
  }

  // The program's process in this session, by its file, or 0.
  static int Running(string program) {
    int mine = Process.GetCurrentProcess().SessionId, found = 0;
    foreach (Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(program))) {
      using (p) {
        if (found != 0) continue;
        IntPtr h = IntPtr.Zero;
        try {
          if (p.SessionId != mine) continue;
          h = OpenProcess(QUERY_LIMITED, false, p.Id);
          StringBuilder at = new StringBuilder(32768); int n = at.Capacity;
          if (h != IntPtr.Zero && QueryFullProcessImageName(h, 0, at, ref n) && Same(at.ToString(), program)) found = p.Id;
        } catch (Exception) { }
        finally { if (h != IntPtr.Zero) CloseHandle(h); }
      }
    }
    return found;
  }
  // The box to show where the program did not open, or "".
  static string Reopen(string program, string[] args, string record) {
    if (!File.Exists(program)) return "missing";
    Stopwatch t = Stopwatch.StartNew();
    bool started = false, seen = false;
    // A slow first start is no fault: while a process lives it is waited for, and then left without a word. One seen before this one's own
    // start is the old copy still closing, or the person's; the program is started once that has gone.
    while (!Opened(record)) {
      if (t.ElapsedMilliseconds > lifeMs) return ""; // plant:helper-ends
      if (Running(program) != 0) { seen = true; Thread.Sleep(pollMs); continue; }
      Thread.Sleep(pollMs * 2);
      if (Opened(record)) return "";
      if (Running(program) != 0) continue;
      if (!started) {
        started = Start(program, args); seen = false;
        if (started) t.Restart();
        else if (t.ElapsedMilliseconds > openMs) return "silent";
      } else if (seen || t.ElapsedMilliseconds > answerMs) return "silent";
    }
    return "";
  }
  // Through the shell, so the program inherits no handle of this one's, and its working folder is not the one an update swaps.
  static bool Start(string program, string[] args) {
    try {
      ProcessStartInfo s = new ProcessStartInfo(program, Quoted(args));
      s.UseShellExecute = true; s.ErrorDialog = false; s.WorkingDirectory = Environment.SystemDirectory;
      using (Process p = Process.Start(s)) { }
      return true;
    } catch (Exception) { return false; }
  }

  // A box of Windows' own look, only where the program itself cannot say it. `words`: a title, a text and the buttons for "missing",
  // "silent" and, where the setup changed nothing and the version they had did not open, "back". Without words nothing is drawn, and the line alone is said.
  static void Box(Dictionary<string, object> words, string which, string setup, long size, string sum) {
    Say("box " + which);
    Dictionary<string, object> w = words != null && words.ContainsKey(which) ? words[which] as Dictionary<string, object> : null;
    if (w == null) return;
    Application.EnableVisualStyles();
    using (Form f = new Form()) using (Font font = SystemFonts.MessageBoxFont) {
      f.Text = Text(w, "caption") ?? ""; f.Font = font; f.AutoScaleMode = AutoScaleMode.Font; f.FormBorderStyle = FormBorderStyle.FixedDialog;
      f.MaximizeBox = f.MinimizeBox = false; f.StartPosition = FormStartPosition.CenterScreen; f.AutoSize = true; f.AutoSizeMode = AutoSizeMode.GrowAndShrink;
      f.BackColor = SystemColors.Window; f.ForeColor = SystemColors.WindowText;
      FlowLayoutPanel all = new FlowLayoutPanel(); all.FlowDirection = FlowDirection.TopDown; all.AutoSize = true; all.WrapContents = false; all.Padding = new Padding(16);
      Label head = new Label(); head.Text = Text(w, "title") ?? ""; head.AutoSize = true; head.MaximumSize = new Size(420, 0); head.Font = new Font(font.FontFamily, font.Size * 1.3f); head.Margin = new Padding(0, 0, 0, 10);
      Label body = new Label(); body.Text = Text(w, "text") ?? ""; body.AutoSize = true; body.MaximumSize = new Size(420, 0); body.Margin = new Padding(0, 0, 0, 16);
      FlowLayoutPanel row = new FlowLayoutPanel(); row.FlowDirection = FlowDirection.LeftToRight; row.AutoSize = true; row.Anchor = AnchorStyles.Right; row.Margin = new Padding(0);
      Button run = Text(w, "run") == null || !Whole(setup, size, sum) ? null : Press(row, Text(w, "run"), DialogResult.OK), close = Press(row, Text(w, "close") ?? "OK", DialogResult.Cancel);
      f.AcceptButton = run ?? close; f.CancelButton = close;
      all.Controls.Add(head); all.Controls.Add(body); all.Controls.Add(row); f.Controls.Add(all);
      if (f.ShowDialog() == DialogResult.OK) ByHand(setup, size, sum);
    }
  }
  static bool Whole(string setup, long size, string sum) {
    int refused;
    try { using (FileStream s = Hold(setup, 0, out refused)) return s != null && Right(s, size, sum); } catch (Exception) { return false; }
  }
  // As the person would run it, with its own pages and its own question for rights, and held as at the first run until it ends.
  static void ByHand(string setup, long size, string sum) {
    int refused;
    try {
      using (FileStream s = Hold(setup, heldMs, out refused)) {
        if (s == null || !Right(s, size, sum)) return; // plant:helper-hand-checks
        ProcessStartInfo i = new ProcessStartInfo(Final(s)); i.UseShellExecute = true;
        using (Process p = Process.Start(i)) if (p != null) p.WaitForExit(); // plant:helper-hand-holds
      }
    } catch (Exception) { }
  }
  static Button Press(Control row, string text, DialogResult r) {
    Button b = new Button(); b.Text = text; b.AutoSize = true; b.DialogResult = r; b.Padding = new Padding(8, 2, 8, 2); b.Margin = new Padding(8, 0, 0, 0); row.Controls.Add(b); return b;
  }
}
