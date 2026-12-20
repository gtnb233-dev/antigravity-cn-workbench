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
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = args[0];
            StringBuilder sb = new StringBuilder();
            for (int i = 1; i < args.Length; i++) { if (i > 1) sb.Append(' '); sb.Append(Quote(args[i])); }
            psi.Arguments = sb.ToString();
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
            return 0;
        } catch (Exception) { return 1; }
    }
}
