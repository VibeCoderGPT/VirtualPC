using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
// Contrôle hors écran. Seule la commande de lecture « statut » est utilisée.
internal static class Verify {
    [STAThread]
    public static int Main(string[] args) {
        try {
            var app = new Application();
            var mini = new Mini();
            var view = mini.Card;
            string root = args[0];
            string folder = Path.Combine(root,"moteur");
            using (File.Open(Path.Combine(folder,"machine.json"),FileMode.Open,FileAccess.Read,FileShare.Read)) {
                Console.WriteLine("statut en lecture seule : " + LocalPC.Run(folder,"statut"));
            }
            var states = new []{ "poweroff","running","paused","saved",null };
            var primary = new []{ "Ouvrir","Pause","Reprendre","Ouvrir","Actualiser" };
            var secondary = new []{ "Démarrer en arrière-plan","Sauvegarder","Sauvegarder","Reprendre en arrière-plan",null };
            for (int i=0; i<states.Length; i++) {
                string state = states[i];
                mini.ShowState(state,state==null ? "Vérifie le PC dans VirtualBox." : null);
                var text = (TextBlock)view.FindName("MainText");
                var extra = (Button)view.FindName("OtherAction");
                if (text.Text != primary[i] || (secondary[i]==null ? extra.Visibility!=Visibility.Collapsed : (string)extra.Content!=secondary[i])) throw new Exception("Action incorrecte");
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
