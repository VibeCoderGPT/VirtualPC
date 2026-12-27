using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static partial class LocalPC {
    public sealed class Target { public string uuid { get; set; } public string etat { get; set; } }
    public sealed class Result { public Target machine { get; set; } public string erreur { get; set; } }
    internal sealed class Outcome { public string State, Warning; }

    internal static string Label(string state) {
        switch (state) {
            case "poweroff": return "Éteint";
            case "saved": return "En veille";
            case "running": return "En marche";
            case "paused": return "En pause";
            case "aborted": return "Arrêt anormal";
            case "starting": return "Démarrage…";
            case "stopping": return "Arrêt en cours…";
            case "saving": return "Sauvegarde en cours…";
            case "restoring": return "Restauration en cours…";
            default: return "Indisponible";
        }
    }

    // Solo et Mini peuvent rester ouverts ensemble. Le partage en lecture du fichier
    // d'association ne suffit pas à empêcher deux commandes d'écriture simultanées.
    internal static T Exclusive<T>(Func<T> operation) {
        using (var gate = new Mutex(false, @"Local\VirtualPC.Command." + Id)) {
            bool acquired;
            try { acquired = gate.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            if (!acquired) throw new InvalidOperationException("Une commande est déjà en cours sur ce PC. Attends qu’elle se termine.");
            try { return operation(); }
            finally { gate.ReleaseMutex(); }
        }
    }

    internal static Outcome Execute(string command, Func<string,string> invoke) {
        var result = new Outcome();
        try {
            result.State = command == "statut" ? invoke(command) : Exclusive(() => invoke(command));
        } catch (Exception error) {
            result.Warning = error is InvalidOperationException ? error.Message
                : "Impossible de joindre le PC. Vérifie son association et actualise.";
            // Une commande refusée n'implique pas que le PC est indisponible.
            // Lire son état actuel une seule fois, sans répéter la commande.
            if (command != "statut") {
                try { result.State = invoke("statut"); }
                catch (Exception) { result.State = null; }
            }
        }
        return result;
    }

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
            if (String.IsNullOrWhiteSpace(result.machine.etat))
                throw new InvalidOperationException("Le PC n’a pas renvoyé son état. Actualise pour réessayer.");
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
