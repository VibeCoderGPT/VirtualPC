using System;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Ellipse = System.Windows.Shapes.Ellipse;
using System.Windows.Threading;
using Path = System.IO.Path;

[assembly: AssemblyTitle("VirtualPC Mini")]
[assembly: AssemblyProduct("VirtualPC")]
[assembly: AssemblyVersion("1.0.0.0")]

internal sealed class Mini {
    readonly Border card;
    readonly Button main, other, refresh;
    readonly TextBlock status, note;
    readonly StackPanel actions;
    string primary, secondary;
    bool changing, reading;
    int revision;

    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    T Ui<T>(string name) where T : class { return (T)card.FindName(name); }
    static Brush Ink(string hex) { return (Brush)new BrushConverter().ConvertFromString(hex); }
    public Border Card { get { return card; } }

    public Mini() {
        using (Stream stream = Resource("Mini.xaml")) card = (Border)XamlReader.Load(stream);
        using (Stream stream = Resource("alpine.png")) {
            var bitmap = BitmapFrame.Create(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
            Ui<Border>("Scenery").Background = new ImageBrush(bitmap) { Stretch = Stretch.UniformToFill };
        }
        main = Ui<Button>("MainAction");
        other = Ui<Button>("OtherAction");
        refresh = Ui<Button>("Refresh");
        status = Ui<TextBlock>("Status");
        note = Ui<TextBlock>("Note");
        actions = Ui<StackPanel>("Actions");
        main.Click += delegate { Run(primary); };
        other.Click += delegate { Run(secondary); };
        refresh.Click += delegate { Run("statut"); };
        actions.IsEnabled = false;
    }

    public void ShowState(string state, string warning) {
        bool start = state == "poweroff" || state == "saved";
        bool run = state == "running", paused = state == "paused";
        bool available = start || run || paused;
        status.Text = start ? (state == "saved" ? "Session sauvegardée" : "Éteint")
            : run ? "En marche" : paused ? "En pause" : state == null ? "Indisponible"
            : state == "aborted" ? "Arrêt anormal" : "Changement d’état…";
        Ui<Ellipse>("Dot").Fill = Ink(run ? "#138454" : paused ? "#CD8D16" : state == "saved" ? "#2581BB" : "#929A96");
        note.Text = warning ?? (available ? "" : "Actualise l’état ou vérifie le PC dans VirtualBox.");
        note.Visibility = String.IsNullOrEmpty(note.Text) ? Visibility.Collapsed : Visibility.Visible;
        primary = start ? "ouvrir" : run ? "pause" : paused ? "reprendre" : "statut";
        secondary = start ? "demarrer" : "sauvegarder";
        string label = start ? "Ouvrir" : run ? "Pause" : paused ? "Reprendre" : "Actualiser";
        Ui<TextBlock>("MainText").Text = label;
        AutomationProperties.SetName(main, label);
        Ui<System.Windows.Shapes.Path>("MainIcon").Data = Geometry.Parse(run
            ? "M0,0 H4 V14 H0 Z M8,0 H12 V14 H8 Z" : "M0,0 L12,7 0,14 Z");
        Ui<System.Windows.Shapes.Path>("MainIcon").Visibility = available ? Visibility.Visible : Visibility.Collapsed;
        other.Content = start ? (state == "saved" ? "Reprendre en arrière-plan" : "Démarrer en arrière-plan") : "Sauvegarder";
        other.Visibility = available ? Visibility.Visible : Visibility.Collapsed;
        main.ToolTip = start ? "Lancer le PC dans une fenêtre VirtualBox" : label;
        other.ToolTip = start ? "Lancer le PC sans fenêtre" : "Enregistrer la session sur disque et libérer la mémoire";
        actions.IsEnabled = true;
    }

    async void Run(string command) {
        if (changing || String.IsNullOrEmpty(command) || (reading && command == "statut")) return;
        // Un clic explicite prime sur une actualisation en lecture seule déjà en cours.
        int turn = ++revision;
        changing = command != "statut";
        reading = !changing;
        refresh.IsEnabled = false;
        if (changing) {
            actions.IsEnabled = false;
            status.Text = command == "sauvegarder" ? "Sauvegarde en cours…" : "Commande en cours…";
        }
        try {
            string dir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "moteur");
            string state = await Task.Run(() => LocalPC.Run(dir, command));
            if (turn == revision) ShowState(state, null);
        } catch (InvalidOperationException error) {
            if (turn == revision) ShowState(null, error.Message);
        } catch (Exception) {
            if (turn == revision) ShowState(null, "Impossible de joindre la machine réservée. Vérifie son association et actualise.");
        } finally {
            if (turn == revision) {
                changing = reading = false;
                refresh.IsEnabled = true;
            }
        }
    }

    Window WindowForCard() {
        var win = new Window {
            Title = "VirtualPC Mini", Content = card, WindowStyle = WindowStyle.None,
            AllowsTransparency = true, Background = Brushes.Transparent, ResizeMode = ResizeMode.NoResize,
            SizeToContent = SizeToContent.WidthAndHeight, WindowStartupLocation = WindowStartupLocation.Manual
        };
        var area = SystemParameters.WorkArea;
        win.Left = Math.Max(area.Left, area.Right - card.Width - 24);
        win.Top = Math.Max(area.Top, area.Top + (area.Height - 410) / 2);
        var pin = Ui<Button>("Pin");
        pin.Click += delegate {
            win.Topmost = !win.Topmost;
            pin.Background = win.Topmost ? Ink("#CDE6D7") : Brushes.Transparent;
            pin.ToolTip = win.Topmost ? "Détacher la fenêtre" : "Garder au premier plan";
            AutomationProperties.SetName(pin, (string)pin.ToolTip);
        };
        Ui<Button>("Reduce").Click += delegate { win.WindowState = WindowState.Minimized; };
        Ui<Button>("Quit").Click += delegate { win.Close(); };
        win.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e) {
            if (e.LeftButton == MouseButtonState.Pressed) win.DragMove();
        };
        var tick = new DispatcherTimer { Interval = TimeSpan.FromSeconds(20) };
        tick.Tick += delegate { if (win.WindowState != WindowState.Minimized && note.Visibility != Visibility.Visible) Run("statut"); };
        win.Loaded += delegate { Run("statut"); tick.Start(); };
        win.StateChanged += delegate { if (win.WindowState == WindowState.Normal) Run("statut"); };
        win.Closing += delegate(object sender, System.ComponentModel.CancelEventArgs args) {
            if (!changing) return;
            args.Cancel = true;
            note.Text = "Attends la fin de la commande avant de fermer Mini.";
            note.Visibility = Visibility.Visible;
        };
        win.Closed += delegate { tick.Stop(); };
        return win;
    }

    [STAThread]
    public static void Main() {
        var app = new Application();
        var view = new Mini();
        app.Run(view.WindowForCard());
    }
}
