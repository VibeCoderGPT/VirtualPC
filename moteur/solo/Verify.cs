using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

// Rendus WPF hors écran. Ce test n'appelle jamais le moteur ou une machine virtuelle.
internal static class Verify {
    static void CheckFiles(string folder) {
        string dir = Path.Combine(folder,"verification-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string path = Path.Combine(dir, "fenetre.json");
        string machine = Path.Combine(dir, "machine.json"), rule = Path.Combine(dir, "protection.json");
        try {
            if (!Appearance.Read(path).Enabled || WindowBar.Associated(dir)) throw new Exception("Première ouverture incorrecte");
            foreach (string data in new [] { "{}", "null", "{", "{\"Enabled\":true}",
                "{\"Title\":\"PC\",\"Enabled\":\"true\",\"UseIcon\":false}" }) {
                File.WriteAllText(path,data);
                if (Appearance.Read(path).Enabled) throw new Exception("Préférences incomplètes acceptées");
            }
            var custom = new Appearance { Title = " Café · Écran ", UseIcon = false };
            custom.Write(path);
            var loaded = Appearance.Read(path);
            if (!loaded.Enabled || loaded.UseIcon || loaded.Title != "Café · Écran") throw new Exception("Préférence non conservée");
            loaded.Enabled = false;
            loaded.Write(path);
            if (Appearance.Read(path).Enabled) throw new Exception("Désactivation non conservée");
            File.WriteAllText(machine, "{\"uuid\":\"" + LocalPC.Id + "\"}");
            if (!WindowBar.Associated(dir)) throw new Exception("Association valide refusée");
            File.WriteAllText(rule, "{\"uuid\":\"" + Guid.NewGuid() + "\"}");
            if (WindowBar.Associated(dir)) throw new Exception("Désaccord entre les deux fichiers ignoré");
            File.WriteAllText(rule, "{");
            if (WindowBar.Associated(dir)) throw new Exception("Protection illisible ignorée");
        } finally {
            File.Delete(path); File.Delete(machine); File.Delete(rule); Directory.Delete(dir);
        }
        Console.WriteLine("OK fichiers locaux");
    }

    static void CheckResources(double ram, int cpu, bool running) {
        var dialog = Extras.SettingsDialog(null,new Extras.Response { ram=ram, cpu=cpu, state=running ? "running" : "poweroff" });
        var root = (DependencyObject)dialog.Content;
        var memory = (ComboBox)LogicalTreeHelper.FindLogicalNode(root,"MemoryChoice");
        var processors = (ComboBox)LogicalTreeHelper.FindLogicalNode(root,"CpuChoice");
        if (memory.IsEnabled == running || processors.IsEnabled == running ||
            (string)memory.SelectedItem != ram.ToString("0.##########") + " Go" || (string)processors.SelectedItem != cpu.ToString())
            throw new Exception("Mémoire ou processeurs incorrects");
        dialog.Close();
        Console.WriteLine("OK réglages " + ram + " Go, " + cpu + " processeurs");
    }

    static void CheckAppearance(string folder) {
        var defaults = new Appearance();
        if (!defaults.Enabled || !defaults.UseIcon || Appearance.Validate("  VirtualPC · Windows 11 ") != defaults.Title)
            throw new Exception("Préférence par défaut incorrecte");
        foreach (var invalid in new [] {null, " ", "\u200b", "a\nb", "x\u202Ey", new string('x',Appearance.MaxLength+1)}) {
            try {
                Appearance.Validate(invalid);
                throw new Exception("Titre invalide accepté");
            } catch (InvalidOperationException) { }
        }
        string title = "Mon PC [En fonction] - Oracle VM VirtualBox";
        if (!WindowBar.NativeTitle(title, "Mon PC") || WindowBar.NativeTitle(title, "Autre PC")
            || WindowBar.NativeTitle("Mon PC Bis [En fonction] - Oracle VM VirtualBox","Mon PC")
            || !WindowBar.NativeTitle("Mon PC (Avant essai) [En pause] - Oracle VM VirtualBox", "Mon PC")
            || WindowBar.NativeTitle("Mon PC - Paramètres", "Mon PC"))
            throw new Exception("Mauvaise identification de la console");
        var dialog = Extras.AppearanceDialog(null, defaults);
        var content = (ScrollViewer)dialog.Content;
        content.Background = Brushes.White;
        content.Measure(new Size(446, 610));
        var size = new Size(446, (int)Math.Ceiling(content.DesiredSize.Height));
        content.Arrange(new Rect(size));
        content.UpdateLayout();
        var bitmap = new RenderTargetBitmap(446,(int)size.Height,96,96,PixelFormats.Pbgra32);
        bitmap.Render(content);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using (var stream = File.Create(Path.Combine(folder,"personnaliser.png"))) encoder.Save(stream);
        var field = (TextBox)LogicalTreeHelper.FindLogicalNode(content,"AppearanceTitle");
        var apply = (Button)LogicalTreeHelper.FindLogicalNode(content,"ApplyAppearance");
        var preview = (TextBlock)LogicalTreeHelper.FindLogicalNode(content,"AppearancePreview");
        if (field.Text != defaults.Title || preview.Text != defaults.Title || !apply.IsEnabled)
            throw new Exception("Prévisualisation initiale incorrecte");
        field.Text = " ";
        if (apply.IsEnabled) throw new Exception("Titre vide accepté");
        field.Text = "a\u202Eb";
        if (apply.IsEnabled) throw new Exception("Titre invalide accepté");
        field.Text = "Mon PC";
        if (!apply.IsEnabled || preview.Text != field.Text || defaults.Title != Appearance.DefaultTitle)
            throw new Exception("Aperçu du titre incorrect");
        var useIcon = (CheckBox)LogicalTreeHelper.FindLogicalNode(content,"UseAppearanceIcon");
        var original = (CheckBox)LogicalTreeHelper.FindLogicalNode(content,"UseOriginalBar");
        var icon = (Image)LogicalTreeHelper.FindLogicalNode(content,"AppearanceIcon");
        var reset = (Button)LogicalTreeHelper.FindLogicalNode(content,"ResetAppearanceTitle");
        useIcon.IsChecked = false;
        useIcon.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        if (icon.Visibility == Visibility.Visible) throw new Exception("Icône encore visible");
        original.IsChecked = true;
        original.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        if (field.IsEnabled || useIcon.IsEnabled || !apply.IsEnabled) throw new Exception("Retour à la barre d’origine incorrect");
        reset.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        if (original.IsChecked == true || !field.IsEnabled || preview.Text != Appearance.DefaultTitle) throw new Exception("Retour au titre initial incorrect");
        dialog.Close();
        Console.WriteLine("OK personnalisation");
    }
    [STAThread]
    public static int Main(string[] args) {
        try {
            var app = new Application();
            CheckFiles(args[0]);
            CheckAppearance(args[0]);
            CheckResources(15.5,8,true);
            CheckResources(5,3,false);
            var solo = new Solo();
            Window window = solo.CreateWindow();
            var view = solo.Root;
            if (((Button)view.FindName("Secondary")).Visibility == Visibility.Visible ||
                ((Button)view.FindName("Save")).Visibility == Visibility.Visible) throw new Exception("Commande avant le premier état");
            solo.ShowState("inaccessible",null);
            if (((TextBlock)view.FindName("Status")).Text != "Indisponible" ||
                ((TextBlock)view.FindName("ActionText")).Text != "Actualiser") throw new Exception("PC inaccessible mal indiqué");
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
