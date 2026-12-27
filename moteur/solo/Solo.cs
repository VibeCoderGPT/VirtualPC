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
using System.Windows.Shell;
using System.Windows.Threading;
using Shape = System.Windows.Shapes;

[assembly: AssemblyTitle("VirtualPC")]
[assembly: AssemblyProduct("VirtualPC")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

internal sealed class Solo {
    public readonly Grid Root;
    readonly Button primary, secondary, options;
    readonly Grid shade;
    readonly TextBlock status, note;
    readonly DispatcherTimer poll = new DispatcherTimer { Interval = TimeSpan.FromSeconds(12) };
    Window owner;
    string next, alternate;
    bool reading, changing, panelOpen;
    int revision;

    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    T Ui<T>(string name) where T : class { return (T)Root.FindName(name); }
    static Brush Ink(string hex) { return (Brush)new BrushConverter().ConvertFromString(hex); }

    public Solo() {
        using (Stream stream = Resource("Solo.xaml")) Root = (Grid)XamlReader.Load(stream);
        using (Stream stream = Resource("alpine.png")) {
            var bitmap = BitmapFrame.Create(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
            Ui<Shape.Rectangle>("Screen").Fill = new ImageBrush(bitmap) { Stretch = Stretch.UniformToFill };
        }
        primary = Ui<Button>("Primary");
        secondary = Ui<Button>("Secondary");
        options = Ui<Button>("Options");
        shade = Ui<Grid>("Shade");
        status = Ui<TextBlock>("Status");
        note = Ui<TextBlock>("Note");
        primary.Click += delegate { Run(next); };
        options.Click += delegate { Sheet(true); };
        Ui<Button>("Library").Click += delegate { OpenExtra(Extras.Library); };
        Ui<Button>("New").Click += delegate { OpenExtra(Extras.Create); };
        Ui<Button>("Settings").Click += delegate { Sheet(false); OpenExtra(Extras.Settings); };
        Ui<Button>("Customize").Click += delegate { Sheet(false); OpenExtra(Extras.Customize,false); };
        Ui<Button>("Refresh").Click += delegate { Sheet(false); Run("statut"); };
        Ui<Button>("Save").Click += delegate { Sheet(false); Run("sauvegarder"); };
        secondary.Click += delegate { Sheet(false); Run(alternate); };
        Ui<Button>("Back").Click += delegate { Sheet(false); };
        shade.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e) {
            if (e.OriginalSource == shade) Sheet(false);
        };
        Root.PreviewKeyDown += delegate(object sender, KeyEventArgs e) {
            if (e.Key == Key.Escape && shade.IsVisible) { e.Handled = true; Sheet(false); }
        };
        Root.SizeChanged += delegate { Resize(); };
        Resize();
    }

    void Resize() {
        double w = Root.ActualWidth, h = Root.ActualHeight;
        if (w <= 0 || h <= 0) return;
        bool compact = h < 630;
        Root.RowDefinitions[0].Height = new GridLength(compact ? 52 : h >= 845 ? 72 : 62);
        Ui<Button>("Library").Margin = new Thickness(0,compact ? 12 : Math.Floor(h * .035),0,0);
        Ui<Button>("Library").FontSize = compact ? 26 : 30;
        primary.Margin = new Thickness(0,compact ? 14 : 26,0,0);
        primary.Height = compact ? 48 : 54;
        note.MaxWidth = Math.Max(240,Math.Min(390,w-60));
        double contentHeight = h - Root.RowDefinitions[0].Height.Value - (compact ? 226 : 287);
        if (note.Visibility == Visibility.Visible) contentHeight -= 74;
        double width = Math.Min(650,Math.Min(w * .77,Math.Min(h * .66,contentHeight / .688)));
        Ui<Viewbox>("Monitor").Width = Math.Max(148,Math.Round(width));
    }

    public void ShowState(string state, string warning) {
        bool start = state == "poweroff" || state == "saved";
        bool run = state == "running", paused = state == "paused";
        bool available = start || run || paused;
        next = start ? "ouvrir" : run ? "sauvegarder" : paused ? "reprendre" : "statut";
        alternate = start ? "demarrer" : run ? "pause" : "reprendre";
        status.Text = start ? (state == "saved" ? "En veille" : "Éteint")
            : run ? "En marche" : paused ? "En pause" : state == null ? "Indisponible"
            : state == "aborted" ? "Arrêt anormal" : "Changement d’état…";
        Ui<Shape.Ellipse>("Dot").Fill = Ink(run ? "#22AF65" : paused ? "#D88A13" : state == "saved" ? "#3886BB" : "#93979C");
        status.Foreground = Ink(run ? "#16754B" : paused ? "#8A5408" : state == "saved" ? "#215F89" : "#596068");
        Ui<Shape.Rectangle>("Light").Fill = Ink(run ? "#23DD86" : "#9DA4AF");
        note.Text = warning ?? (available ? "" : "Vérifie le PC dans VirtualBox ou actualise son état.");
        note.Visibility = String.IsNullOrEmpty(note.Text) ? Visibility.Collapsed : Visibility.Visible;
        string label = run ? "Mettre en veille" : paused || state == "saved" ? "Reprendre" : start ? "Démarrer" : "Actualiser";
        Ui<TextBlock>("ActionText").Text = label;
        AutomationProperties.SetName(primary,label);
        Ui<Shape.Path>("ActionIcon").Data = Geometry.Parse(run
            ? "M0,0 H3.4 V14 H0 Z M8,0 H11.4 V14 H8 Z"
            : "M0,2 Q0,-.5 2,.5 L11,6 Q13,7 11,8 L2,13.5 Q0,14.5 0,12 Z");
        Ui<Shape.Path>("ActionIcon").Visibility = available ? Visibility.Visible : Visibility.Collapsed;
        primary.ToolTip = run ? "Sauvegarder la session sur disque et libérer la mémoire"
            : start ? "Ouvrir le PC dans une fenêtre VirtualBox" : label;
        string other = start ? (state == "saved" ? "Reprendre en arrière-plan" : "Démarrer en arrière-plan")
            : run ? "Mettre en pause" : "Reprendre la session";
        Ui<TextBlock>("SecondaryText").Text = other;
        AutomationProperties.SetName(secondary,other);
        Ui<TextBlock>("SecondaryHint").Text = start ? "Sans ouvrir de fenêtre VirtualBox."
            : run ? "Le PC reste en mémoire." : "Continuer après une pause.";
        Ui<Shape.Path>("SecondaryIcon").Data = Geometry.Parse(run
            ? "M3,1 H7 V17 H3 Z M11,1 H15 V17 H11 Z" : "M3,1 V17 L16,9 Z");
        secondary.Visibility = available ? Visibility.Visible : Visibility.Collapsed;
        Ui<Button>("Save").Visibility = run || paused ? Visibility.Visible : Visibility.Collapsed;
        primary.IsEnabled = true;
        Resize();
    }

    public void Sheet(bool open) {
        if (changing) return;
        panelOpen = open;
        shade.Visibility = open ? Visibility.Visible : Visibility.Collapsed;
        Ui<Grid>("Body").IsEnabled = !open;
        if (open) Ui<Button>("Back").Focus(); else options.Focus();
    }

    void OpenExtra(Action<Window> action, bool refresh = true) {
        if (changing) return;
        panelOpen = true;
        try { action(owner); }
        catch (Exception e) { MessageBox.Show(owner,e.Message,"VirtualPC",MessageBoxButton.OK,MessageBoxImage.Warning); }
        finally { panelOpen = false; if (refresh) Run("statut"); }
    }

    async void Run(string command) {
        if (changing || String.IsNullOrEmpty(command) || (reading && command == "statut")) return;
        int turn = ++revision;
        changing = command != "statut";
        reading = !changing;
        if (changing) {
            Ui<StackPanel>("Controls").IsEnabled = false;
            status.Text = command == "sauvegarder" ? "Sauvegarde en cours…" :
                command == "pause" ? "Mise en pause…" : command == "reprendre" ? "Reprise…" : "Démarrage…";
        }
        try {
            string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"moteur");
            string state = await Task.Run(() => LocalPC.Run(folder,command));
            if (turn == revision) ShowState(state,null);
        } catch (InvalidOperationException error) {
            if (turn == revision) ShowState(null,error.Message);
        } catch (Exception) {
            if (turn == revision) ShowState(null,"Impossible de joindre le PC. Vérifie son association et actualise.");
        } finally {
            if (turn == revision) {
                changing = reading = false;
                Ui<StackPanel>("Controls").IsEnabled = true;
            }
        }
    }

    public Window CreateWindow() {
        var area = SystemParameters.WorkArea;
        owner = new Window {
            Title = "VirtualPC", Content = Root, WindowStyle = WindowStyle.None,
            Background = Brushes.White, ResizeMode = ResizeMode.CanResize,
            Width = Math.Min(990,area.Width*.87), Height = Math.Min(810,area.Height*.91),
            MinWidth = 440, MinHeight = 490, WindowStartupLocation = WindowStartupLocation.CenterScreen
        };
        WindowsChrome(owner);
        poll.Tick += delegate {
            if (!panelOpen && owner.WindowState != WindowState.Minimized && note.Visibility != Visibility.Visible)
                Run("statut");
        };
        owner.Loaded += delegate { Run("statut"); poll.Start(); };
        owner.Closing += delegate(object sender, System.ComponentModel.CancelEventArgs args) {
            if (!changing) return;
            args.Cancel = true;
            note.Text = "Attends la fin de la commande avant de fermer VirtualPC.";
            note.Visibility = Visibility.Visible;
            Resize();
        };
        owner.Closed += delegate { poll.Stop(); };
        return owner;
    }

    void WindowsChrome(Window win) {
        WindowChrome.SetWindowChrome(win,new WindowChrome {
            CaptionHeight = 46, ResizeBorderThickness = new Thickness(6), GlassFrameThickness = new Thickness(0),
            CornerRadius = new CornerRadius(0), UseAeroCaptionButtons = false
        });
        WindowChrome.SetIsHitTestVisibleInChrome(Ui<StackPanel>("WindowButtons"),true);
        WindowChrome.SetIsHitTestVisibleInChrome(shade,true);
        var max = Ui<Button>("Maximize");
        Ui<Button>("Reduce").Click += delegate { SystemCommands.MinimizeWindow(win); };
        Ui<Button>("Quit").Click += delegate { SystemCommands.CloseWindow(win); };
        max.Click += delegate {
            if (win.WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(win);
            else SystemCommands.MaximizeWindow(win);
        };
        win.StateChanged += delegate {
            bool large = win.WindowState == WindowState.Maximized;
            Root.Margin = large ? new Thickness(7) : new Thickness(0);
            max.ToolTip = large ? "Restaurer" : "Agrandir";
            AutomationProperties.SetName(max,(string)max.ToolTip);
            Ui<Shape.Path>("SizeIcon").Data = Geometry.Parse(large
                ? "M1,4 H10 V13 H1 Z M4,4 V1 H13 V10 H10" : "M1,1 H12 V12 H1 Z");
            if (!panelOpen && win.IsLoaded && win.WindowState != WindowState.Minimized) Run("statut");
        };
    }

    [STAThread]
    public static void Main() {
        var app = new Application();
        var solo = new Solo();
        app.Run(solo.CreateWindow());
    }
}
