# VirtualPC Mini

Cette télécommande Windows pilote le PC Windows 11 réservé à VirtualPC. Elle utilise la CLI locale et le même Node.js installé dans `Program Files\nodejs`. Le paysage est une illustration fixe.

Ouvre `VirtualPC Mini.exe` à la racine du projet. Glisse la fenêtre par son titre ou son paysage. La punaise la garde au premier plan. Fermer Mini laisse le PC dans son état actuel.

| État | Commandes |
| --- | --- |
| Éteint ou session sauvegardée | **Ouvrir** lance la fenêtre VirtualBox. L’autre bouton lance ou reprend le PC sans fenêtre. |
| En marche | **Pause** suspend le PC en mémoire. **Sauvegarder** conserve sa session sur disque. |
| En pause | **Reprendre** relance le PC. **Sauvegarder** conserve sa session sur disque. |

Si le PC tourne en arrière-plan, sauvegarde sa session puis utilise **Ouvrir** pour la reprendre dans une fenêtre. La flèche circulaire relit son état. Mini vérifie aussi le statut toutes les 20 secondes quand sa fenêtre est ouverte et non réduite.

## Compilation locale

La compilation nécessite Windows x64, .NET Framework 4.8 et une machine déjà associée par la CLI. Lance le script PowerShell depuis la racine du projet.

```powershell
.\moteur\mini\build.ps1
```

La compilation intègre l’UUID du PC associé dans le binaire local. Conserve ce fichier et le dossier `work` hors du dépôt. Si l’association change, Mini refuse les commandes sur la nouvelle machine. Recompile uniquement si tu veux choisir intentionnellement cette nouvelle cible.

L’option `-Verify` teste les commandes simultanées et la reprise après une erreur, puis génère cinq aperçus dans `work\mini`. Elle simule les commandes sans interroger VirtualBox. L’option `-Stage` place la nouvelle version dans `work\mini\stage`. Les exécutables locaux ne sont pas signés et peuvent être bloqués par le contrôle des applications Windows.
