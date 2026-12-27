using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// Préférence d'affichage locale. Ni le nom ni le fichier de la VM ne changent.
internal sealed class Appearance {
    public const string DefaultTitle = "VirtualPC · Windows 11";
    public const int MaxLength = 72;
    public string Title { get; set; }
    public bool Enabled { get; set; }
    public bool UseIcon { get; set; }
    internal static readonly string Folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "moteur");
    static readonly string FileName = Path.Combine(Folder, "fenetre.json");

    public Appearance() { Title = DefaultTitle; Enabled = UseIcon = true; }

    internal static string Validate(string text) {
        if (String.IsNullOrWhiteSpace(text) || text.Trim().Length > MaxLength ||
            Regex.IsMatch(text, @"[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]"))
            throw new InvalidOperationException("Choisis un titre de 1 à 72 caractères sur une seule ligne.");
        return text.Trim();
    }

    public static Appearance Load() {
        if (!File.Exists(FileName)) return new Appearance();
        try {
            var choice = new JavaScriptSerializer().Deserialize<Appearance>(File.ReadAllText(FileName));
            choice.Title = Validate(choice.Title);
            return choice;
        } catch (Exception) {
            // Une préférence illisible laisse la barre VirtualBox intacte.
            return new Appearance { Enabled = false };
        }
    }

    public void Save() {
        Title = Validate(Title);
        string temp = FileName + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllText(temp, new JavaScriptSerializer().Serialize(this), new UTF8Encoding(false));
            if (File.Exists(FileName)) File.Replace(temp, FileName, null);
            else File.Move(temp, FileName);
        } finally {
            if (File.Exists(temp)) File.Delete(temp);
        }
        Notify();
    }

    internal static void Notify() {
        if (WindowBar.Wake() || !Load().Enabled) return;
        using (Process.Start(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "--fenetre") {
            UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
        })) { }
    }
}
