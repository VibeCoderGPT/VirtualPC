# VirtualPC Solo

**VirtualPC.exe** ouvre la fenêtre principale. Son illustration reste fixe. Le nom, l’état du PC et les commandes décrivent la machine associée. Pour afficher le bureau invité, sélectionne **Démarrer** ou **Reprendre**.

## Commandes

| État du PC | Bouton principal | Options |
| --- | --- | --- |
| Éteint | Démarrer dans une fenêtre | Démarrer en arrière-plan |
| En marche | Mettre en veille sur disque | Pause en mémoire ou sauvegarde de la session |
| En pause | Reprendre | Reprise ou sauvegarde de la session |
| En veille | Reprendre dans une fenêtre | Reprendre en arrière-plan |

Si la machine est déjà en marche sans fenêtre, choisis **Mettre en veille**, puis **Reprendre**. Fermer Solo laisse la machine dans son état actuel. Le lancement de l’application ne démarre pas Windows automatiquement.

**Options → Réglages du PC** affiche la mémoire, le nombre de processeurs et les instantanés. Pour modifier ces paramètres, arrête Windows depuis son menu Démarrer. Une veille conserve la session en cours. Un instantané permet de conserver plusieurs points de retour. La restauration demande confirmation et abandonne les changements ultérieurs sur le disque virtuel.

## Créer un autre PC

**Nouveau PC** prépare un PC Windows 11 ou Ubuntu depuis un ISO local. Choisis son nom, ses ressources et son support d’installation. Le PC dispose d’un disque dynamique de 80 Go maximum. Le système s’installe ensuite dans la fenêtre VirtualBox. Conserve l’ISO à son emplacement tant que le lecteur virtuel en dépend.

Clique sur le nom **Windows 11** pour retrouver les autres PC créés dans Solo et les démarrer. Ils ont chacun un dossier dans `poste/secondaires`. Leurs paramètres de départ désactivent le réseau, les partages de dossiers, le presse-papiers partagé, le glisser-déposer et le bureau distant VirtualBox. VirtualPC ne garantit pas l’innocuité des logiciels que tu exécutes.

Le serveur MCP reste associé au PC principal. Il n’expose aucune des commandes de création, de configuration ou de restauration de Solo.

## Recompiler

Le PC principal doit être un Windows 11 dédié, enregistré dans VirtualBox sous le répertoire `poste` de ce projet. Le dossier `poste/secondaires` est réservé aux PC créés depuis l’application. La [CLI](../README.md) doit déjà avoir associé la machine principale. La compilation utilise le compilateur .NET Framework de Windows x64 et intègre l’identifiant de cette machine dans l’exécutable local. Les données de l’utilisateur restent exclues du dépôt.

```powershell
.\moteur\solo\build.ps1
node --test moteur/solo/postes.test.mjs
```

L’option `-Verify` génère également un utilitaire de vérification des états visuels dans `work/solo`. Les exécutables ne sont pas signés. La politique de contrôle des applications de certains PC peut en bloquer l’exécution.
