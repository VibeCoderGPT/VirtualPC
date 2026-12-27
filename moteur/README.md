# VirtualPC · poste secondaire

La CLI et le serveur MCP pilotent une seule machine VirtualBox choisie localement. La première utilisation se fait en lecture seule. Aucune machine ne démarre quand on ouvre le serveur.

## Choisir une machine

Depuis le dossier VirtualPC dans PowerShell, avec Node.js et VirtualBox installés sous Windows, lancez ces commandes. Aucun paquet npm à installer.

```powershell
.\moteur\virtualpc.cmd diagnostic
.\moteur\virtualpc.cmd liste
```

Si vous voulez réserver à Codex une VM distincte de votre VM personnelle, utilisez uniquement l’UUID de cette autre VM. Le nom seul ne suffit pas. Remplacez `UUID_DE_LA_VM` par la valeur affichée dans la liste.

```powershell
.\moteur\virtualpc.cmd associer UUID_DE_LA_VM
.\moteur\virtualpc.cmd statut
```

L’association conserve l’UUID et le droit d’utiliser la console dans `moteur/machine.json`. Ce fichier peut être synchronisé avec le dossier du projet. La commande `dissocier` retire ce lien sans arrêter ni effacer la VM. Pour changer de VM ou de droits, dissociez l’ancienne, puis associez la nouvelle.

Si le fichier local `moteur/protection.json` existe, seul l’UUID qu’il contient peut être associé ou piloté. Utilisez la forme `{"uuid":"UUID_DE_LA_VM"}`. Un fichier illisible ou invalide bloque les actions. La CLI et le serveur ne modifient jamais ce fichier. Les deux fichiers JSON locaux sont exclus de Git. Le nom `windows` reste interdit pour l’association et les actions. La commande `liste` permet de consulter l’inventaire des VM, même sous protection.

## Utilisation

| Commande locale | Outil MCP | Effet |
| --- | --- | --- |
| `diagnostic` | `virtualpc_diagnostic` | Afficher la version de VirtualBox et l’UUID associé. |
| `liste` | `virtualpc_liste` | Lire les noms, UUID, états, systèmes, mémoires et processeurs des VM enregistrées. |
| `statut` | `virtualpc_statut` | Consulter la VM associée. |
| `demarrer` | `virtualpc_demarrer` | Démarrer en arrière-plan, ou restaurer une session sauvegardée. |
| `ouvrir` | — | Démarrer avec une fenêtre depuis un arrêt ou une session sauvegardée. |
| `pause` | `virtualpc_pause` | Interrompre le travail en conservant la mémoire. |
| `reprendre` | `virtualpc_reprendre` | Reprendre après une pause. |
| `sauvegarder` | `virtualpc_sauvegarder` | Suspendre sur disque et libérer la mémoire de la VM. |
| `ecran` | `virtualpc_ecran` | Prendre une capture PNG de l’écran principal, si la console est activée. |
| `clavier` | `virtualpc_clavier` | Envoyer du texte ou une touche au programme actif, si la console est activée. |
| `clic X Y` | `virtualpc_clic` | Effectuer un clic gauche dans la VM, si la console est activée. |

Exemple de démarrage en arrière-plan, suivi de la consultation de l’état.

```powershell
.\moteur\virtualpc.cmd demarrer
.\moteur\virtualpc.cmd statut --json
```

L’option `--json` convient aux scripts. La CLI renvoie les erreurs sur le flux d’erreur avec le code de sortie 1. En cas de délai dépassé, vérifiez le statut avant toute nouvelle demande.

Après un démarrage en fenêtre confirmé, la CLI demande à `VirtualPC.exe` d’appliquer le titre et l’icône choisis dans Solo. Si ce lanceur manque ou échoue, le PC reste ouvert dans VirtualBox et la commande conserve son résultat de démarrage. La commande `demarrer` n’ouvre aucun habillage.

## Écran, clavier et souris en option

La console est désactivée par défaut. Pour l’autoriser sur une VM secondaire, ajoutez `--console` lors de son association.

```powershell
node moteur/virtualpc.mjs associer UUID_DE_LA_VM --console
node moteur/virtualpc.mjs demarrer
node moteur/virtualpc.mjs ecran
```

Vérifiez que la fenêtre active est la bonne avant toute saisie. Par exemple, dans un éditeur de texte ouvert dans la VM, utilisez l’une de ces commandes.

```powershell
node moteur/virtualpc.mjs clavier --texte "Bonjour"
node moteur/virtualpc.mjs clavier --touche entree
```

L’outil MCP `virtualpc_clavier` prend un champ `texte`, un champ `touche` ou les deux. Par exemple, `{"texte":"Bonjour","touche":"entree"}` envoie le texte puis la touche.

| Usage | Valeurs du champ `touche` |
| --- | --- |
| Navigation | `entree`, `echap`, `tab`, `retour` (effacement arrière), `haut`, `bas`, `gauche`, `droite`, `windows`, `fin`, `debut`, `espace`, `suppr` |
| Raccourcis | `alt+tab`, `alt+f4`, `ctrl+a`, `ctrl+c`, `ctrl+v`, `ctrl+s`, `ctrl+z`, `shift+tab` |

Pour cliquer, consultez d’abord `virtualpc_ecran`. Utilisez les pixels de la capture à sa taille originale. Le coin supérieur gauche est `(0,0)`. Par exemple, `virtualpc_clic` avec `{"x":120,"y":80}` équivaut à `node moteur/virtualpc.mjs clic 120 80`.

Le clic utilise l’API COM de VirtualBox 7.0 sous Windows, via Windows PowerShell. Il nécessite un seul écran actif, une origine à zéro et une souris virtuelle prenant en charge les positions absolues. Le moteur vérifie la résolution au moment de l’appel. Il refuse les coordonnées hors limites, demande uniquement une session partagée et la libère après chaque action. Il n’utilise pas la souris de l’hôte.

- Le texte est limité à 200 caractères ASCII imprimables par appel. La disposition du clavier invité peut modifier les caractères obtenus. Évitez les mots de passe et les données sensibles, car le texte peut apparaître dans les journaux et la ligne de commande locale.
- Si le texte est déjà envoyé mais que la touche suivante n’est pas confirmée, vérifiez l’écran avant tout nouvel essai pour éviter une double saisie.
- La CLI `ecran` exporte une image dans `work/moteur`. Le serveur MCP renvoie l’image directement au client et supprime la capture temporaire. Le dossier de travail peut être synchronisé et le client peut conserver les images reçues.
- Les frappes et les clics peuvent valider des actions. Utilisez une VM secondaire sans données personnelles. Les raccourcis de copie et de collage agissent dans la VM. Gardez le presse-papiers partagé désactivé pour éviter le transfert avec l’hôte. La console ne fournit aucun accès direct aux fichiers ni aucune commande de terminal intégrée.

## Connexion MCP

Le client lance `node` avec deux arguments, le chemin absolu de `virtualpc.mjs` et `mcp`. Si le serveur n’est pas déjà inscrit, adaptez les chemins de cet exemple TOML.

```toml
[mcp_servers.virtualpc]
command = 'C:\Program Files\nodejs\node.exe'
args = ['C:\chemin\vers\VirtualPC\moteur\virtualpc.mjs', 'mcp']
tool_timeout_sec = 180
```

Essayez « Vérifie le statut de mon poste secondaire » dans une session qui a chargé les outils. Une fois la VM associée, « Démarre mon poste secondaire en arrière-plan » puis « Sauvegarde sa session » permettent de libérer les ressources entre deux utilisations.

## Limites

- Le serveur échange uniquement sur l’entrée et la sortie standard. Il n’ouvre aucun port et n’installe aucun service permanent.
- Le serveur traite une commande à la fois. Pendant ce temps, il répond au [ping MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/ping) et accepte les [annulations](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation). Une annulation peut empêcher une action encore en attente. Une commande déjà transmise à VirtualBox peut se terminer malgré l’annulation.
- Seule la CLI locale peut associer ou dissocier une machine. Aucun outil MCP ne permet de choisir sa cible.
- Le démarrage reprend les réglages VirtualBox existants, y compris le réseau et les partages éventuels. Le module ne configure aucun mode d’isolation.
- La suspension sur disque consomme de l’espace et rétablit une seule session au prochain démarrage. Elle ne crée aucun instantané indépendant.
- Pendant que VirtualBox libère la fenêtre, le moteur maintient l’état de transition et relit le statut pendant six secondes au maximum entre les appels. Il ne relance jamais automatiquement une commande de modification. Si l’état reste incertain, utilise `statut` avant de réessayer.
- Une demande de sauvegarde dans les trois premières secondes qui suivent une reprise en arrière-plan attend la fin de ce délai. Le moteur vérifie ensuite que la VM est toujours dans un état compatible.

## Vérification

```powershell
node --test moteur/virtualpc.test.mjs
```

Les tests utilisent un moteur simulé et des fichiers temporaires dans `work/moteur`. Le test de transport lance le serveur réel et interroge son protocole sans envoyer d’action à VirtualBox. Les tests simulent aussi le lancement de l’habillage, les interruptions de saisie, les captures incomplètes, les annulations et les objets COM de la souris sous Windows.

Les commandes suivent le [manuel VBoxManage 7.0 d’Oracle](https://docs.oracle.com/en/virtualization/virtualbox/7.0/user/vboxmanage.html), sa [référence des codes clavier](https://aeb.win.tue.nl/linux/kbd/scancodes-1.html) et la [documentation de la souris virtuelle](https://download.virtualbox.org/virtualbox/7.0.22/SDKRef.pdf#page=311). Le serveur met en œuvre le [cycle d’initialisation MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) et les [outils MCP](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
