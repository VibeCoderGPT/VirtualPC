using System;
using System.Collections.Generic;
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
            !Regex.IsMatch(text, @"[^\s\p{Cf}\p{Mn}\p{Me}]") ||
            Regex.IsMatch(text, @"[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]"))
            throw new InvalidOperationException("Choisis un titre de 1 à 72 caractères sur une seule ligne.");
        return text.Trim();
    }

    public static Appearance Load() { return Read(FileName); }

    internal static Appearance Read(string path) {
        try {
            // Le désérialiseur typé remplirait les champs manquants avec les
            // valeurs du constructeur, ce qui réactiverait la personnalisation.
            var json = new JavaScriptSerializer { MaxJsonLength = 8192 };
            var data = json.DeserializeObject(File.ReadAllText(path, new UTF8Encoding(false, true)))
                as Dictionary<string, object>;
            object title, enabled, icon;
            if (data != null && data.TryGetValue("Enabled", out enabled) && enabled is bool &&
                data.TryGetValue("UseIcon", out icon) && icon is bool && data.TryGetValue("Title", out title))
                return new Appearance { Title = Validate(title as string), Enabled = (bool)enabled, UseIcon = (bool)icon };
        } catch (FileNotFoundException) {
            return new Appearance();
        } catch (Exception) {
            // Une préférence illisible laisse la barre VirtualBox intacte.
        }
        return new Appearance { Enabled = false };
    }

    public void Save() {
        Write(FileName);
        try { Notify(); }
        catch (Exception) {
            throw new InvalidOperationException("Réglage enregistré. Rouvre Solo pour actualiser la fenêtre.");
        }
    }

    internal void Write(string path) {
        Title = Validate(Title);
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllText(temp, new JavaScriptSerializer().Serialize(this), new UTF8Encoding(false));
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        } finally {
            if (File.Exists(temp)) File.Delete(temp);
        }
    }

    internal static void Notify() {
        if (WindowBar.Wake() || !Load().Enabled) return;
        using (Process.Start(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "--fenetre") {
            UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
        })) { }
    }
}
