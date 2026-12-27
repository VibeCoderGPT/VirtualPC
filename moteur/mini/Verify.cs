using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
// Contrôles hors écran. Les commandes ci-dessous sont des simulations en mémoire.
internal static class Verify {
    static void CheckCommands() {
        int attempts = 0, reads = 0;
        var denied = LocalPC.Execute("pause", cmd => {
            if (cmd == "statut") { reads++; return "running"; }
            attempts++;
            throw new InvalidOperationException("Refus simulé");
        });
        if (attempts != 1 || reads != 1 || denied.State != "running" || denied.Warning != "Refus simulé")
            throw new Exception("État incorrect après un refus.");
        reads = 0;
        var unknown = LocalPC.Execute("statut", cmd => {
            reads++;
            throw new IOException();
        });
        if (reads != 1 || unknown.State != null || String.IsNullOrEmpty(unknown.Warning))
            throw new Exception("Erreur de lecture masquée ou répétée.");
        var refreshed = LocalPC.Execute("statut", cmd => "saved");
        if (refreshed.Warning != null || refreshed.State != "saved")
            throw new Exception("Reprise de la lecture impossible.");
        int commands = 0;
        var first = LocalPC.Execute("ouvrir", delegate(string command) {
            if (command == "statut") return "poweroff";
            commands++;
            var other = Task.Run(() => LocalPC.Execute("demarrer", cmd => {
                if (cmd != "statut") commands++;
                return "poweroff";
            }));
            if (!other.Wait(3000) || other.Result.Warning == null || other.Result.State != "poweroff")
                throw new Exception("Commande concurrente acceptée.");
            return "running";
        });
        if (commands != 1 || first.State != "running" || first.Warning != null)
            throw new Exception("Échec du verrou entre les lanceurs.");
        Console.WriteLine("OK commandes simulées, refus, reprise et concurrence");
    }
    [STAThread]
    public static int Main(string[] args) {
        try {
            var app = new Application();
            var mini = new Mini();
            var view = mini.Card;
            string root = args[0];
            CheckCommands();
            mini.ShowState("inaccessible",null);
            if (((TextBlock)view.FindName("Status")).Text != "Indisponible")
                throw new Exception("État inaccessible mal affiché.");
            mini.ShowState("running","Refus simulé");
            if (((TextBlock)view.FindName("Status")).Text != "En marche" ||
                ((TextBlock)view.FindName("Note")).Text != "Refus simulé")
                throw new Exception("État réel ou avertissement perdu.");
            var states = new []{ "poweroff","running","paused","saved",null };
            var primary = new []{ "Ouvrir","Pause","Reprendre","Ouvrir","Actualiser" };
            var secondary = new []{ "Démarrer en arrière-plan","Sauvegarder","Sauvegarder","Reprendre en arrière-plan",null };
            for (int i=0; i<states.Length; i++) {
                string state = states[i];
                mini.ShowState(state,state==null ? "Vérifie le PC dans VirtualBox." : null);
                var text = (TextBlock)view.FindName("MainText");
                var extra = (Button)view.FindName("OtherAction");
                if (text.Text != primary[i] || (secondary[i]==null ? extra.Visibility!=Visibility.Collapsed : (string)extra.Content!=secondary[i])) throw new Exception("Action incorrecte");
                if (state!=null && ((TextBlock)view.FindName("Note")).Visibility!=Visibility.Collapsed)
                    throw new Exception("Avertissement conservé après une actualisation réussie.");
                view.Measure(new Size(338,Double.PositiveInfinity));
                view.Arrange(new Rect(new Point(0,0),view.DesiredSize));
                view.UpdateLayout();
                var bitmap = new RenderTargetBitmap((int)view.ActualWidth,(int)Math.Ceiling(view.ActualHeight),96,96,PixelFormats.Pbgra32);
                bitmap.Render(view);
                var encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(bitmap));
                using (var stream=File.Create(Path.Combine(root,"work","mini",(state??"error")+".png"))) encoder.Save(stream);
                Console.WriteLine("OK " + (state??"error"));
            }
            return 0;
        } catch(Exception e){ Console.Error.WriteLine(e.ToString()); return 1; }
    }
}
