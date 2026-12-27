# VirtualPC

Une télécommande Windows en français pour garder un deuxième PC à portée de main. VirtualPC s’appuie sur une installation locale de VirtualBox. Ce dépôt contient le code de l’interface, de la ligne de commande et du serveur MCP.

La [version 1.0.1](docs/verification-1.0.1.md) est distribuée sous forme de sources. Les exécutables Solo et Mini se compilent localement après association du PC dédié. Ils intègrent son identifiant. Le contrôle des applications Windows peut empêcher l’exécution des versions non signées.

## Ouvrir Solo

L’application principale est **VirtualPC.exe**. Lance-la puis sélectionne **Démarrer** ou **Reprendre** pour afficher Windows 11. Dans **Options → Personnaliser la fenêtre**, tu peux modifier le titre et l’icône du PC principal. **Options** donne aussi accès au lancement en arrière-plan et aux réglages du PC. **Nouveau PC** prépare une machine à partir d’un fichier ISO. Consulte le [guide Solo](moteur/solo/README.md) pour les instantanés et la compilation.

![Interface de VirtualPC Solo, rendu hors écran de l’application Windows](illustrations/solo.png)

## Essayer les cinq maquettes

Ouvre **[VirtualPC.html](VirtualPC.html)** dans un navigateur. Le fichier contient ses polices et ses illustrations. Les touches **1 à 5** changent de vue. Les PC et toutes les commandes de cette page sont simulés. Rien n’est transmis à VirtualBox.

![Aperçu des cinq propositions](VirtualPC-Apercu.png)

| Vue | Usage |
| --- | --- |
| Solo | Retrouver son PC habituel et le démarrer en un clic. |
| Galerie | Reconnaître plusieurs PC grâce à leurs fonds d’écran. |
| Liste | Chercher un PC avec Ctrl K, le choisir avec les flèches et valider avec Entrée. |
| Guide | Partir d’une action, par exemple tester un logiciel. |
| Mini | Garder le PC secondaire dans un coin du bureau. |

Les maquettes partagent les mêmes exemples en mémoire. Le bouton de réinitialisation rétablit Windows 11, Ubuntu et le PC de test. La création, les réglages de mémoire et de processeurs, les instantanés et le mode de test temporaire restent des simulations.

## Utiliser le vrai PC secondaire

La [télécommande Mini](moteur/mini/README.md) affiche l’état de la machine associée. **Ouvrir** démarre ou reprend le PC dans une fenêtre. **Démarrer en arrière-plan** laisse le bureau principal disponible. **Sauvegarder** suspend la session sur disque. **Pause** garde la mémoire réservée.

La [CLI et le serveur MCP](moteur/README.md) partagent la même association locale. Seule la CLI peut la changer. Le serveur n’ouvre aucun port et ne démarre aucune VM à sa connexion. L’accès à la console est facultatif.

Sur un PC Windows x64 avec VirtualBox, Node.js et .NET Framework 4.8, commence par lire la liste des machines.

```powershell
node moteur/virtualpc.mjs diagnostic
node moteur/virtualpc.mjs liste
```

Choisis une machine dédiée, puis suis les [instructions d’association](moteur/README.md). Pour compiler Solo et la variante Mini, lance ensuite ces deux commandes depuis la racine du projet.

```powershell
.\moteur\solo\build.ps1
.\moteur\mini\build.ps1
```

Les ordinateurs virtuels et les supports d’installation restent sur l’ordinateur de leur propriétaire. Le dépôt ne contient aucune image Windows, aucune licence Windows, aucun exécutable VirtualBox et aucun Extension Pack.

## Vérifications

Les tests du moteur simulent les changements d’état. Ils n’agissent sur aucune machine. Les tests d’interface utilisent Chrome installé localement. Les captures de contrôle restent dans `work/captures`.

```powershell
node --test moteur/virtualpc.test.mjs moteur/solo/postes.test.mjs
Set-Location interface
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
node compare.mjs
```

Les illustrations de paysage sont générées par `illustrations/create.mjs`. Les polices Geist et DM Sans sont intégrées à la maquette sous licence SIL Open Font License. Les textes des licences sont inclus dans le HTML.
