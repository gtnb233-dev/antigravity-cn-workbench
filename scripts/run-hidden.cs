// Antigravity CN Workbench - GUI-subsystem launcher for silent scheduled tasks.
using System;
using System.Diagnostics;
using System.Text;
class Program {
    static string Quote(string a) {
        if (a == null || a.Length == 0) return "\"\"";
        return "\"" + a.Replace("\"", "\\\"") + "\"";
    }
    static int Main(string[] args) {
        if (args.Length < 1) return 2;
        try {
            bool wait = false; int start = 0;
            if (args[0] == "--wait") { wait = true; start = 1; }
            if (args.Length <= start) return 2;
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = args[start];
            StringBuilder sb = new StringBuilder();
            for (int i = start + 1; i < args.Length; i++) { if (i > start + 1) sb.Append(' '); sb.Append(Quote(args[i])); }
            psi.Arguments = sb.ToString();
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process p = Process.Start(psi);
            if (wait && p != null) { p.WaitForExit(); return p.ExitCode; }
            return 0;
        } catch (Exception) { return 1; }
    }
}
