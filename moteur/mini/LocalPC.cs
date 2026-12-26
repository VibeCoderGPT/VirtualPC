using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal static partial class LocalPC {
    public sealed class Target { public string uuid { get; set; } public string etat { get; set; } }
    public sealed class Result { public Target machine { get; set; } public string erreur { get; set; } }

    static string ReadCLI(string folder, string command) {
        string node = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
        if (!File.Exists(node)) throw new InvalidOperationException("Node.js est introuvable dans Program Files.");
        var info = new ProcessStartInfo(node, "virtualpc.mjs " + command + " --json") {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        using (var p = Process.Start(info)) {
            var output = p.StandardOutput.ReadToEndAsync();
            var error = p.StandardError.ReadToEndAsync();
            if (!p.WaitForExit(command == "statut" ? 22000 : 165000)) {
                throw new InvalidOperationException("Délai dépassé. Actualise l’état avant un nouvel essai.");
            }
            var result = new JavaScriptSerializer().Deserialize<Result>((p.ExitCode == 0 ? output : error).Result);
            if (p.ExitCode != 0 || result == null)
                throw new InvalidOperationException(result != null && !String.IsNullOrEmpty(result.erreur)
                    ? result.erreur : "La commande n’a pas abouti. Actualise l’état du PC.");
            if (result.machine == null || !String.Equals(result.machine.uuid, Id, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Ce PC n’est pas le Windows 11 réservé à VirtualPC.");
            return result.machine.etat;
        }
    }

    public static string Run(string folder, string command) {
        if (!File.Exists(Path.Combine(folder, "virtualpc.mjs")))
            throw new InvalidOperationException("Garde VirtualPC à côté du dossier moteur.");
        if (command == "statut") return ReadCLI(folder, "statut");
        // Ce verrou de partage Windows interdit d'écrire ou de remplacer l'association
        // entre le contrôle de l'identité par la CLI et la commande. Aucun contenu lu ici.
        using (File.Open(Path.Combine(folder, "machine.json"), FileMode.Open, FileAccess.Read, FileShare.Read)) {
            string state = ReadCLI(folder, "statut");
            bool allowed = ((state == "saved" || state == "poweroff") && (command == "ouvrir" || command == "demarrer"))
                || (state == "running" && (command == "pause" || command == "sauvegarder"))
                || (state == "paused" && (command == "reprendre" || command == "sauvegarder"));
            if (!allowed) throw new InvalidOperationException("Le PC a changé d’état. Actualise les commandes.");
            return ReadCLI(folder, command);
        }
    }
}
