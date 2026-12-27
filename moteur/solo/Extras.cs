using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Markup;
using Microsoft.Win32;
using Button = System.Windows.Controls.Button;
using Path = System.IO.Path;

// Tous les échanges avec le gestionnaire de PC restent locaux, sur l'entrée et la sortie standard.
internal static class Extras {
    public class Entry {
        public string id { get; set; }
        public string name { get; set; }
        public string state { get; set; }
    }
    public class Response {
        public bool ok { get; set; }
        public string error { get; set; }
        public string id { get; set; }
        public double ram { get; set; }
        public int cpu { get; set; }
        public string state { get; set; }
        public Entry[] pcs { get; set; }
        public Entry[] snapshots { get; set; }
    }
    static Response Request(object payload) {
        var serializer = new JavaScriptSerializer();
        string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "moteur", "solo");
        var info = new ProcessStartInfo(
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
            "postes.mjs") {
            WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        using (var p = Process.Start(info)) {
            var output = p.StandardOutput.ReadToEndAsync();
            var error = p.StandardError.ReadToEndAsync();
            byte[] json = Encoding.UTF8.GetBytes(serializer.Serialize(payload));
            p.StandardInput.BaseStream.Write(json,0,json.Length);
            p.StandardInput.Close();
            if (!p.WaitForExit(245000)) throw new InvalidOperationException("Le PC ne répond pas. Vérifie son état dans VirtualBox.");
            Task.WaitAll(output,error);
            var result = serializer.Deserialize<Response>(output.Result);
            if (result == null || !result.ok || p.ExitCode != 0)
                throw new InvalidOperationException(result != null && !String.IsNullOrWhiteSpace(result.error)
                    ? result.error : "Impossible de terminer cette opération. Vérifie le PC dans VirtualBox.");
            return result;
        }
    }
    static SolidColorBrush Ink(string color) { return (SolidColorBrush)new BrushConverter().ConvertFromString(color); }
    static TextBlock Text(string s, int size, bool muted = false) {
        return new TextBlock { Text = s, FontSize = size, Foreground = Ink(muted ? "#535D6B" : "#17181A"),
            TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,6,0,6) };
    }
    static Button ActionButton(string text, bool primary = false) {
        var button = new Button {
            Content = text, Height = 43, Margin = new Thickness(0,9,0,0),
            Padding = new Thickness(12,0,12,0), FontWeight = FontWeights.SemiBold, FontSize = 14,
            Background = Ink(primary ? "#191A1C" : "#EAEFF4"), Foreground = Ink(primary ? "#FFFFFF" : "#20262F"),
            Cursor = System.Windows.Input.Cursors.Hand
        };
        button.Template = (ControlTemplate)XamlReader.Parse(
          @"<ControlTemplate xmlns=""http://schemas.microsoft.com/winfx/2006/xaml/presentation"" xmlns:x=""http://schemas.microsoft.com/winfx/2006/xaml"" TargetType=""Button"">
              <Border x:Name=""ButtonFace"" Background=""{TemplateBinding Background}"" CornerRadius=""12"" BorderThickness=""2"" BorderBrush=""Transparent"">
               <ContentPresenter Margin=""{TemplateBinding Padding}"" HorizontalAlignment=""Center"" VerticalAlignment=""Center""/>
              </Border>
              <ControlTemplate.Triggers>
               <Trigger Property=""IsMouseOver"" Value=""True""><Setter Property=""Opacity"" Value=""0.84""/></Trigger>
               <Trigger Property=""IsPressed"" Value=""True""><Setter Property=""Opacity"" Value=""0.70""/></Trigger>
               <Trigger Property=""IsKeyboardFocused"" Value=""True""><Setter TargetName=""ButtonFace"" Property=""BorderBrush"" Value=""#2781D4""/></Trigger>
               <Trigger Property=""IsEnabled"" Value=""False""><Setter Property=""Opacity"" Value=""0.52""/></Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>");
        return button;
    }
    static ComboBox Choice(string[] options, int selected) {
        return new ComboBox { ItemsSource = options, SelectedIndex = selected, FontSize = 14, Height = 36,
            VerticalContentAlignment = VerticalAlignment.Center, Padding = new Thickness(8,4,8,4) };
    }
    static readonly string[] ramOptions = { "2 Go", "4 Go", "6 Go", "8 Go", "10 Go", "12 Go" };
    static readonly string[] cpuOptions = { "1", "2", "3", "4", "5", "6" };
    // Le moteur fournit les valeurs réelles, qui peuvent différer des préréglages de création.
    // Une valeur hors plage reste visible sans être convertie en un autre nombre à l'enregistrement.
    static ComboBox CurrentResource(double value, int min, int max, string unit) {
        string label = value.ToString("0.##########") + unit;
        var options = new System.Collections.Generic.List<string>();
        for (int n = min; n <= max; n++) options.Add(n.ToString() + unit);
        if (!options.Contains(label)) options.Add(label);
        return Choice(options.ToArray(),options.IndexOf(label));
    }

    class Sheet {
        public readonly Window Dialog;
        public readonly StackPanel Content;
        readonly TextBlock status;
        bool busy;
        public Sheet(Window owner, string title) {
            Content = new StackPanel();
            status = Text("",13,true);
            status.Visibility = Visibility.Collapsed;
            var stack = new StackPanel { Margin = new Thickness(26,16,26,22) };
            var h = Text(title,22);
            h.FontWeight = FontWeights.SemiBold;
            stack.Children.Add(h);
            stack.Children.Add(Content);
            stack.Children.Add(status);
            Dialog = new Window {
                Title = "VirtualPC   ·   " + title, Owner = owner, Background = Brushes.White,
                FontFamily = new FontFamily("Segoe UI"), FontSize = 14, ShowInTaskbar = false,
                WindowStartupLocation = WindowStartupLocation.CenterOwner, ResizeMode = ResizeMode.NoResize,
                SizeToContent = SizeToContent.Height, Width = Math.Min(446,SystemParameters.WorkArea.Width-16),
                MaxHeight = SystemParameters.WorkArea.Height - 48,
                Content = new ScrollViewer { Content = stack, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled }
            };
            Dialog.Closing += delegate(object sender, System.ComponentModel.CancelEventArgs e) { e.Cancel = busy; };
            Dialog.PreviewKeyDown += delegate(object sender, System.Windows.Input.KeyEventArgs e) {
                if (e.Key == System.Windows.Input.Key.Escape && !busy) Dialog.Close();
            };
        }
        public void Add(UIElement element) { Content.Children.Add(element); }
        public void Note(string message, bool problem = false) {
            status.Text = message;
            status.Foreground = Ink(problem ? "#A12B32" : "#485567");
            status.Visibility = String.IsNullOrEmpty(message) ? Visibility.Collapsed : Visibility.Visible;
        }
        public async void SaveAppearance(Appearance choice) {
            if (busy) return;
            busy = true;
            Content.IsEnabled = false;
            Note("Enregistrement…");
            bool done = false;
            try {
                await Task.Run(() => choice.Save());
                done = true;
            } catch (InvalidOperationException ex) {
                Note(ex.Message,true);
            } catch (Exception) {
                Note("Impossible d’enregistrer la personnalisation de la fenêtre.",true);
            } finally {
                busy = false;
                Content.IsEnabled = true;
            }
            if (done) Dialog.Close();
            else status.BringIntoView();
        }
        public void Resources(ComboBox ram, ComboBox cpu) {
            var row = new Grid { Margin = new Thickness(0,8,0,7) };
            row.ColumnDefinitions.Add(new ColumnDefinition());
            row.ColumnDefinitions.Add(new ColumnDefinition());
            var left = new StackPanel { Margin = new Thickness(0,0,6,0) };
            var right = new StackPanel { Margin = new Thickness(6,0,0,0) };
            ram.Name = "MemoryChoice";
            cpu.Name = "CpuChoice";
            System.Windows.Automation.AutomationProperties.SetName(ram,"Mémoire");
            System.Windows.Automation.AutomationProperties.SetName(cpu,"Processeurs");
            left.Children.Add(Text("Mémoire",14));
            left.Children.Add(ram);
            right.Children.Add(Text("Processeurs",14));
            right.Children.Add(cpu);
            Grid.SetColumn(right,1);
            row.Children.Add(left);
            row.Children.Add(right);
            Add(row);
        }
        public async void Send(object request, string pending, Action<Response> finish, bool changesMainPC = false) {
            if (busy) return;
            busy = true;
            Content.IsEnabled = false;
            Note(pending);
            Response reply = null;
            try {
                reply = await Task.Run(() => changesMainPC ? LocalPC.Exclusive(() => Request(request)) : Request(request));
            } catch (InvalidOperationException ex) {
                Note(ex.Message,true);
            } catch (Exception) {
                Note("Vérifie l’installation de VirtualBox, de Node.js et le dossier moteur.",true);
            } finally {
                Content.IsEnabled = true;
                busy = false;
            }
            if (reply != null) {
                Note("");
                finish(reply);
            } else status.BringIntoView();
        }
    }
    static void Launch(Sheet s, string id) {
        s.Send(new { action = "launch", id }, "Ouverture du PC…", r => s.Dialog.Close());
    }
    static ImageSource PreviewIcon() {
        using (var stream = typeof(Extras).Assembly.GetManifestResourceStream("virtualpc.ico")) {
            if (stream != null) {
                var decoder = new IconBitmapDecoder(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
                foreach (var frame in decoder.Frames) if (frame.PixelWidth == 32) return frame;
                if (decoder.Frames.Count > 0) return decoder.Frames[0];
            }
        }
        var logo = Geometry.Parse("F0 M0,5 Q0,0 5,0 H25 Q30,0 30,5 V17 Q30,22 25,22 H5 Q0,22 0,17 Z M12,6 L20,11 12,16 Z M9,25 H21 V28 H9 Z");
        return new DrawingImage(new GeometryDrawing(Ink("#19191B"),null,logo));
    }
    public static void Customize(Window owner) {
        AppearanceDialog(owner, Appearance.Load()).ShowDialog();
    }
    internal static Window AppearanceDialog(Window owner, Appearance choice) {
        string saved = String.IsNullOrWhiteSpace(choice.Title) ? Appearance.DefaultTitle : choice.Title;
        var s = new Sheet(owner,"Personnaliser la fenêtre");
        var bar = new DockPanel();
        var icon = new Image { Name = "AppearanceIcon", Source = PreviewIcon(), Width = 19, Height = 19, Margin = new Thickness(0,0,9,0) };
        RenderOptions.SetBitmapScalingMode(icon, BitmapScalingMode.HighQuality);
        bar.Children.Add(icon);
        var controls = Text("−     □     ×",14,true);
        controls.Margin = new Thickness(12,0,0,0);
        controls.VerticalAlignment = VerticalAlignment.Center;
        DockPanel.SetDock(controls,Dock.Right);
        bar.Children.Add(controls);
        var preview = new TextBlock { Name = "AppearancePreview", FontSize = 14, FontWeight = FontWeights.Medium, Foreground = Ink("#17181A"),
            VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
        bar.Children.Add(preview);
        s.Add(new Border { Child = bar, Padding = new Thickness(14,0,14,0), Height = 49,
            Background = Ink("#F4F6F9"), BorderBrush = Ink("#DFE4EA"), BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(11), Margin = new Thickness(0,12,0,16) });

        var heading = new DockPanel { Margin = new Thickness(0,0,0,6) };
        var reset = ActionButton("Titre par défaut");
        reset.Name = "ResetAppearanceTitle";
        reset.Margin = new Thickness(6,0,0,0);
        reset.Height = 32;
        reset.FontSize = 13;
        DockPanel.SetDock(reset,Dock.Right);
        heading.Children.Add(reset);
        var label = Text("Titre de la fenêtre",14);
        label.VerticalAlignment = VerticalAlignment.Center;
        heading.Children.Add(label);
        s.Add(heading);
        var title = new TextBox { Name = "AppearanceTitle", Text = saved, MaxLength = Appearance.MaxLength, FontSize = 15,
            Height = 40, Padding = new Thickness(10,0,10,0), VerticalContentAlignment = VerticalAlignment.Center,
            BorderBrush = Ink("#ABB5C0"), BorderThickness = new Thickness(1) };
        System.Windows.Automation.AutomationProperties.SetLabeledBy(title,label);
        s.Add(title);
        var useIcon = new CheckBox { Name = "UseAppearanceIcon", Content = "Afficher l’icône VirtualPC", IsChecked = choice.UseIcon, Height = 37,
            Margin = new Thickness(0,7,0,0), VerticalContentAlignment = VerticalAlignment.Center };
        s.Add(useIcon);
        var original = new CheckBox { Name = "UseOriginalBar", Content = "Utiliser la barre d’origine de VirtualBox", IsChecked = !choice.Enabled,
            Height = 37, Margin = new Thickness(0,0,0,6), VerticalContentAlignment = VerticalAlignment.Center };
        s.Add(original);
        var apply = ActionButton("Appliquer",true);
        apply.Name = "ApplyAppearance";
        apply.IsDefault = true;
        s.Add(apply);

        Action update = delegate {
            bool enabled = original.IsChecked != true;
            string text = "", problem = "";
            if (enabled) {
                try { text = Appearance.Validate(title.Text); }
                catch (InvalidOperationException e) { problem = e.Message; }
            }
            title.IsEnabled = useIcon.IsEnabled = enabled;
            reset.IsEnabled = !enabled || title.Text != Appearance.DefaultTitle;
            icon.Visibility = enabled && useIcon.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
            preview.Text = enabled ? text : "Barre d’origine de VirtualBox";
            preview.ToolTip = preview.Text;
            apply.IsEnabled = problem.Length == 0;
            s.Note(problem,problem.Length != 0);
        };
        title.TextChanged += delegate { update(); };
        useIcon.Checked += delegate { update(); };
        useIcon.Unchecked += delegate { update(); };
        original.Checked += delegate { update(); };
        original.Unchecked += delegate { update(); };
        reset.Click += delegate {
            original.IsChecked = false;
            title.Text = Appearance.DefaultTitle;
            update();
            title.Focus();
            title.SelectAll();
        };
        apply.Click += delegate {
            choice.Enabled = original.IsChecked != true;
            choice.Title = choice.Enabled ? title.Text.Trim() : saved;
            choice.UseIcon = useIcon.IsChecked == true;
            s.SaveAppearance(choice);
        };
        update();
        s.Dialog.Loaded += delegate {
            if (title.IsEnabled) { title.Focus(); title.SelectAll(); }
            else original.Focus();
        };
        return s.Dialog;
    }
    public static void Create(Window owner) {
        var s = new Sheet(owner,"Nouveau PC");
        s.Add(Text("Le nouveau PC aura son propre disque et démarrera sans réseau ni partage de fichiers.",14,true));
        s.Add(Text("Nom",14));
        var name = new TextBox { Text = "Mon PC", MaxLength=36, Padding=new Thickness(9,6,9,6), FontSize=15 };
        s.Add(name);
        s.Add(Text("Système",14));
        var os = Choice(new[] { "Windows 11", "Ubuntu 64 bits" },0);
        s.Add(os);
        var ram = Choice(ramOptions,2);
        var cpu = Choice(cpuOptions,3);
        os.SelectionChanged += delegate {
            ram.SelectedIndex = os.SelectedIndex == 0 ? 2 : 1;
            cpu.SelectedIndex = os.SelectedIndex == 0 ? 3 : 1;
        };
        s.Resources(ram,cpu);
        string iso = null;
        var browse = ActionButton("Choisir le fichier ISO");
        browse.Click += delegate {
            var file = new OpenFileDialog { Filter = "Image d’installation (*.iso)|*.iso", CheckFileExists = true, Multiselect = false };
            if (file.ShowDialog(s.Dialog) == true) {
                iso = file.FileName;
                browse.Content = new TextBlock { Text = file.SafeFileName, TextTrimming = TextTrimming.CharacterEllipsis, MaxWidth = 288 };
                browse.ToolTip = iso;
            }
        };
        s.Add(browse);
        s.Add(Text("Disque extensible jusqu’à 80 Go. L’installation du système se fera dans la fenêtre du nouveau PC.",13,true));
        var create = ActionButton("Créer le PC",true);
        create.Click += delegate {
            if (String.IsNullOrWhiteSpace(name.Text)) { s.Note("Choisis un nom pour ce PC.",true); return; }
            if (iso == null) { s.Note("Choisis une image ISO pour installer le système.",true); return; }
            if (os.SelectedIndex < 0 || ram.SelectedIndex < 0 || cpu.SelectedIndex < 0) { s.Note("Choisis le système, la mémoire et les processeurs.",true); return; }
            if (os.SelectedIndex == 0 && (ram.SelectedIndex < 1 || cpu.SelectedIndex < 1)) { s.Note("Windows 11 demande au moins 4 Go et 2 processeurs.",true); return; }
            s.Send(new { action = "create", name = name.Text.Trim(), os = os.SelectedIndex == 0 ? "win" : "ubuntu",
                       iso, ram = 2*(ram.SelectedIndex+1), cpu = cpu.SelectedIndex+1 },
                   "Création du PC…", r => {
                s.Content.Children.Clear();
                s.Add(Text(name.Text.Trim() + " est prêt. Tu pourras le retrouver en cliquant sur le nom du PC dans Solo.",14,true));
                var open = ActionButton("Ouvrir le PC",true);
                open.Click += delegate { Launch(s,r.id); };
                s.Add(open);
                var done = ActionButton("Terminer");
                done.Click += delegate { s.Dialog.Close(); };
                s.Add(done);
            });
        };
        s.Add(create);
        s.Dialog.Loaded += delegate { name.Focus(); name.SelectAll(); };
        s.Dialog.ShowDialog();
    }
    public static void Library(Window owner) {
        var s = new Sheet(owner,"Mes PC");
        var home = ActionButton("Windows 11   ·   Revenir à Solo",true);
        home.Click += delegate { s.Dialog.Close(); };
        s.Add(home);
        s.Dialog.Loaded += delegate {
            s.Send(new {action="library"}, "Recherche des autres PC…", r => {
                if (r.pcs == null || r.pcs.Length == 0) s.Add(Text("Aucun autre PC créé dans Solo.",14,true));
                else foreach (var item in r.pcs) {
                    Entry pc = item;
                    bool start = pc.state == "poweroff" || pc.state == "saved";
                    var button = ActionButton(pc.name + "   ·   " + (start ? "Ouvrir" : pc.state=="running" ? "En marche" : pc.state=="paused" ? "En pause" : "Indisponible"));
                    button.Click += delegate { Launch(s,pc.id); };
                    button.IsEnabled = start;
                    s.Add(button);
                }
                var add = ActionButton("+   Nouveau PC");
                add.Click += delegate { s.Dialog.Close(); Create(owner); };
                s.Add(add);
            });
        };
        s.Dialog.ShowDialog();
    }
    static void RenderSettings(Sheet s, Response r) {
        s.Content.Children.Clear();
        bool canEdit = r.state == "poweroff";
        s.Add(Text(canEdit ? "Windows 11 est éteint." :
            "Pour modifier ces réglages ou gérer les instantanés, arrête Windows depuis son menu Démarrer.",14,true));
        var ram = CurrentResource(r.ram,4,12," Go");
        var cpu = CurrentResource(r.cpu,2,6,"");
        ram.IsEnabled = cpu.IsEnabled = canEdit;
        s.Resources(ram,cpu);
        if (canEdit) {
            var apply = ActionButton("Enregistrer les réglages",true);
            apply.Click += delegate {
                int memory, processors;
                if (!Int32.TryParse((ram.SelectedItem as string ?? "").Replace(" Go",""),out memory) ||
                    !Int32.TryParse(cpu.SelectedItem as string,out processors) ||
                    memory < 4 || memory > 12 || processors < 2 || processors > 6) {
                    s.Note("Choisis de 4 à 12 Go entiers et de 2 à 6 processeurs.",true);
                    return;
                }
                s.Send(new { action = "save", id = LocalPC.Id, ram = memory, cpu = processors },
                       "Enregistrement…", result => s.Note("Réglages enregistrés."),true);
            };
            s.Add(apply);
        }
        var title = Text("Instantanés",17);
        title.FontWeight = FontWeights.SemiBold;
        title.Margin = new Thickness(0,22,0,3);
        s.Add(title);
        s.Add(Text("Un instantané garde une copie de l’état du PC à laquelle tu peux revenir après un essai.",13,true));
        var capture = ActionButton("Créer un instantané");
        capture.IsEnabled = canEdit;
        capture.Click += delegate {
            s.Send(new { action = "snapshot", id = LocalPC.Id }, "Création de l’instantané…", result => Load(s),true);
        };
        s.Add(capture);
        if (r.snapshots != null && r.snapshots.Length > 0) {
            var select = new ComboBox { ItemsSource = r.snapshots, DisplayMemberPath = "name", SelectedIndex = 0, Height = 36,
                VerticalContentAlignment = VerticalAlignment.Center, Margin = new Thickness(0,14,0,0) };
            s.Add(select);
            var restore = ActionButton("Restaurer cet instantané");
            restore.IsEnabled = canEdit;
            restore.Click += delegate {
                var point = (Entry)select.SelectedItem;
                if (point == null) return;
                if (MessageBox.Show(s.Dialog,"Revenir à « " + point.name + " » sur le PC Windows 11 ? Les changements faits depuis sur le disque virtuel seront perdus.",
                    "Confirmer la restauration",MessageBoxButton.YesNo,MessageBoxImage.Warning,MessageBoxResult.No) != MessageBoxResult.Yes) return;
                s.Send(new { action = "restore", id = LocalPC.Id, snapshot = point.id }, "Restauration…", result => Load(s),true);
            };
            s.Add(restore);
        } else s.Add(Text("Aucun instantané enregistré.",13,true));
    }
    static void Load(Sheet s) {
        s.Send(new { action = "settings", id = LocalPC.Id }, "Lecture des réglages…", r => RenderSettings(s,r));
    }
    public static void Settings(Window owner) {
        SettingsDialog(owner,null).ShowDialog();
    }
    internal static Window SettingsDialog(Window owner, Response initial) {
        var s = new Sheet(owner,"Réglages du PC");
        if (initial == null) s.Dialog.Loaded += delegate { Load(s); };
        else RenderSettings(s,initial);
        return s.Dialog;
    }
}
