using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

// Ce mode de VirtualPC.exe ne crée aucune fenêtre. Il garde les icônes en vie
// tant que la console identifiée par VirtualBox les utilise.
internal static class WindowBar {
    const uint WM_SETTEXT = 0x000C, WM_GETICON = 0x007F, WM_SETICON = 0x0080;
    const uint SMTO_ABORTIFHUNG = 2;
    static readonly string Signal = @"Local\VirtualPC.Fenetre." + LocalPC.Id;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int limit);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wp, string lp,
        uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wp, IntPtr lp,
        uint flags, uint timeout, out IntPtr result);

    internal static bool Wake() {
        EventWaitHandle signal;
        if (!EventWaitHandle.TryOpenExisting(Signal, out signal)) return false;
        using (signal) return signal.Set();
    }

    [STAThread]
    public static int Main(string[] args) {
        if (args.Length == 0) {
            try {
                // Si la machine est déjà ouverte, retrouver sa console au lancement de Solo.
                foreach (var p in Process.GetProcessesByName("VirtualBoxVM"))
                    using (p) if (p.MainWindowHandle != IntPtr.Zero) { Appearance.Notify(); break; }
            } catch (Exception) { /* La présentation reste facultative. */ }
            Solo.Main();
            return 0;
        }
        if (args.Length != 1 || args[0] != "--fenetre") return 2;
        try {
            bool first;
            using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, Signal, out first)) {
                if (!first) { signal.Set(); return 0; }
                return Watch(signal);
            }
        } catch (Exception) { return 1; }
    }

    sealed class Association { public string uuid { get; set; } }
    internal static bool Associated(string folder) {
        try {
            var json = new JavaScriptSerializer { MaxJsonLength = 8192 };
            foreach (var file in new [] { "machine.json", "protection.json" }) {
                string path = Path.Combine(folder, file);
                string raw;
                try { raw = File.ReadAllText(path); }
                catch (FileNotFoundException) { return file == "protection.json"; }
                var data = json.Deserialize<Association>(raw);
                if (data == null || !String.Equals(data.uuid, LocalPC.Id, StringComparison.OrdinalIgnoreCase)) return false;
            }
            return true;
        } catch (Exception) { return false; }
    }

    // L’API COM fournit le PID de la session graphique. Ne jamais choisir une
    // fenêtre par son titre seul, ni se connecter au système invité.
    static int FindSession(out string name) {
        name = null;
        if (!Associated(Appearance.Folder)) return 0;
        dynamic manager = Activator.CreateInstance(Type.GetTypeFromProgID("VirtualBox.VirtualBox", true));
        try {
            dynamic vm = manager.FindMachine(LocalPC.Id);
            try {
                name = (string)vm.Name;
                if (!String.Equals((string)vm.Id, LocalPC.Id, StringComparison.OrdinalIgnoreCase)
                    || String.IsNullOrWhiteSpace(name) || name.Trim().Equals("windows", StringComparison.OrdinalIgnoreCase)
                    || (string)vm.SessionName != "GUI/Qt") return 0;
                return checked((int)vm.SessionPID);
            } finally { Marshal.ReleaseComObject(vm); }
        } finally { Marshal.ReleaseComObject(manager); }
    }

    internal static bool NativeTitle(string text, string name) {
        return !String.IsNullOrWhiteSpace(name) && text != null && text.StartsWith(name + " ", StringComparison.Ordinal)
            && Regex.IsMatch(text.Substring(name.Length), @"^ (?:\(.+\) )?\[[^\[\]]+\] - Oracle VM VirtualBox$");
    }

    static bool Owned(IntPtr handle, int pid) {
        uint owner;
        return handle != IntPtr.Zero && GetWindowThreadProcessId(handle, out owner) != 0 && owner == pid;
    }
    static string Caption(IntPtr handle) {
        var text = new StringBuilder(1024);
        GetWindowText(handle, text, text.Capacity);
        return text.ToString();
    }

    internal sealed class Bar {
        readonly IntPtr window;
        readonly int pid;
        string original, applied;
        readonly IntPtr[] previous = new IntPtr[2];
        public Bar(IntPtr handle, int id) { window = handle; pid = id; }
        public bool Active { get { return Owned(window, pid); } }
        public bool Apply(Appearance choice, string name, Icon small, Icon large) {
            if (!Active) return true;
            string title = Caption(window);
            if (title != applied) {
                if (NativeTitle(title, name)) original = title;
                else if (choice.Enabled) return false;
            }
            // Ne pas écraser un nouveau titre que l’application n’a pas posé.
            string target = choice.Enabled ? choice.Title : title == applied ? original : title;
            IntPtr result;
            bool ok = true;
            if (target != title && Active) {
                if (SendMessageTimeout(window, WM_SETTEXT, IntPtr.Zero, target,
                    SMTO_ABORTIFHUNG, 350, out result) != IntPtr.Zero && result != IntPtr.Zero)
                    applied = target;
                else ok = false;
            }
            for (int i = 0; i < 2 && Active; ++i) {
                var which = new IntPtr(i);
                var icon = (i == 0 ? small : large).Handle;
                if (SendMessageTimeout(window, WM_GETICON, which, IntPtr.Zero,
                    SMTO_ABORTIFHUNG, 350, out result) == IntPtr.Zero) { ok = false; continue; }
                bool custom = choice.Enabled && choice.UseIcon;
                if ((result == icon) == custom) continue;
                if (!Active || SendMessageTimeout(window, WM_SETICON, which, custom ? icon : previous[i],
                    SMTO_ABORTIFHUNG, 350, out result) == IntPtr.Zero) ok = false;
                else if (custom) previous[i] = result;
            }
            return ok;
        }
    }

    static int Watch(EventWaitHandle signal) {
        var choice = Appearance.Load();
        if (!choice.Enabled) return 0;
        string name;
        int pid = FindSession(out name);
        if (pid <= 0) return 0;
        using (var proc = Process.GetProcessById(pid))
        using (var stream = typeof(WindowBar).Assembly.GetManifestResourceStream("virtualpc.ico"))
        using (var small = new Icon(stream, 16, 16))
        using (var second = typeof(WindowBar).Assembly.GetManifestResourceStream("virtualpc.ico"))
        using (var large = new Icon(second, 32, 32)) {
            string binary = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                "Oracle", "VirtualBox", "VirtualBoxVM.exe");
            if (!String.Equals(proc.MainModule.FileName, binary, StringComparison.OrdinalIgnoreCase)) return 1;
            Bar bar = null;
            while (!proc.HasExited) {
                // La dissociation et le remplacement du fichier sont possibles
                // depuis la CLI, qui ne signale pas les changements à Solo.
                if (!Associated(Appearance.Folder)) choice.Enabled = false;
                if (!choice.Enabled && bar == null) break;
                if (bar == null || !bar.Active) {
                    proc.Refresh();
                    var hwnd = proc.MainWindowHandle;
                    if (choice.Enabled && Owned(hwnd, pid) && NativeTitle(Caption(hwnd), name))
                        bar = new Bar(hwnd, pid);
                }
                // Tant qu’une icône est utilisée par Qt, son handle doit rester valide.
                if (bar != null && bar.Apply(choice, name, small, large) && !choice.Enabled) break;
                // Qt recrée le titre lorsqu’une session change d’état.
                if (signal.WaitOne(1200)) choice = Appearance.Load();
            }
        }
        return 0;
    }
}
