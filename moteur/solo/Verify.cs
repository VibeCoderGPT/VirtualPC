using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

// Rendus WPF hors écran. Ce test n'appelle jamais le moteur ou une machine virtuelle.
internal static class Verify {
    [STAThread]
    public static int Main(string[] args) {
        try {
            var app = new Application();
            var solo = new Solo();
            Window window = solo.CreateWindow();
            var view = solo.Root;
            var states = new []{ "poweroff","running","paused","saved",null };
            var primary = new []{ "Démarrer","Mettre en veille","Reprendre","Reprendre","Actualiser" };
            var secondary = new []{ "Démarrer en arrière-plan","Mettre en pause","Reprendre la session","Reprendre en arrière-plan",null };
            for (int i=0; i<states.Length; i++) {
                string state = states[i];
                solo.ShowState(state,state==null ? "Vérifie le PC dans VirtualBox." : null);
                var text = (TextBlock)view.FindName("ActionText");
                var extra = (Button)view.FindName("Secondary");
                if (text.Text != primary[i] || (secondary[i]==null ? extra.Visibility!=Visibility.Collapsed : ((TextBlock)view.FindName("SecondaryText")).Text!=secondary[i])) throw new Exception("Action incorrecte");
                int width = new []{ 1440,990,750,570,440 }[i];
                int height = new []{ 900,810,640,560,490 }[i];
                for (int j=0; j<2; j++) {
                    solo.Sheet(j==1);
                    for(int k=0;k<3;k++){
                        view.Measure(new Size(width,height));
                        view.Arrange(new Rect(0,0,width,height));
                        view.UpdateLayout();
                    }
                    var bitmap = new RenderTargetBitmap(width,height,96,96,PixelFormats.Pbgra32);
                    bitmap.Render(view);
                    var encoder = new PngBitmapEncoder();
                    encoder.Frames.Add(BitmapFrame.Create(bitmap));
                    using (var stream=File.Create(Path.Combine(args[0],(state??"error")+(j==1?"-options":"")+".png"))) encoder.Save(stream);
                    var body = (Grid)view.FindName("Body");
                    var controls = (StackPanel)view.FindName("Controls");
                    if (controls.ActualWidth>body.ActualWidth || controls.ActualHeight>body.ActualHeight)
                        throw new Exception("Contrôles coupés pour "+width+"×"+height);
                }
                Console.WriteLine("OK " + (state??"error"));
            }
            return 0;
        } catch(Exception e) { Console.Error.WriteLine(e.ToString()); return 1; }
    }
}
