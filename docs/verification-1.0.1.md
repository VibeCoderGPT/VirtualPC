# VirtualPC 1.0.1

## Résultats de l’audit

| Problème observé | Correction et contrôle |
| --- | --- |
| La sauvegarde pouvait être signalée comme terminée alors que la fenêtre détenait encore la session. | Le moteur attend la libération et supporte une interruption temporaire de lecture. Il ne répète aucune action sur le PC. |
| Une sauvegarde lancée environ 100 ms après une reprise en arrière-plan a provoqué une erreur de VBoxHeadless. | Une sauvegarde très rapprochée attend trois secondes depuis le changement d’état du PC, puis vérifie à nouveau cet état. Les deux cycles d’essai suivants ont réussi. Ce délai ne garantit pas la stabilité de VirtualBox sur tous les hôtes. |
| Un échec de personnalisation pouvait faire croire que le PC n’avait pas démarré. | La commande d’ouverture rapporte le résultat du démarrage indépendamment de l’habillage. Le titre et les icônes sont réservés à la session graphique associée. |
| Un fichier de préférences incomplet activait l’habillage et un titre invisible était accepté. | Solo vérifie les types et la présence des trois champs, refuse les titres invisibles et conserve la barre d’origine en cas de lecture invalide. |
| Après une erreur, la lecture de l’état pouvait rester bloquée. Solo et Mini pouvaient agir simultanément. | Les deux lanceurs partagent un verrou pour les modifications et relisent l’état après un refus. Les options ne proposent plus une action avant la première lecture. |
| Des ressources hors des choix prédéfinis laissaient un champ vide. Des instantanés homonymes étaient indiscernables. | La fenêtre affiche les réglages réels, y compris les valeurs non modifiables. Les instantanés homonymes affichent leur identifiant. Le point actuel apparaît en premier si VirtualBox l’indique. |
| Un PC connu pouvait disparaître de la liste après une erreur de lecture. | La bibliothèque le présente comme indisponible. La création vérifie le support non vide, la mémoire, les processeurs et les paramètres de partage avant d’inscrire un PC. |
| Une requête annulée pendant l’attente pouvait encore s’exécuter. | Le serveur MCP traite les annulations et les demandes de disponibilité pendant une commande longue. Une action déjà transmise à VirtualBox peut encore aboutir. |
| Une capture tronquée ou une saisie partielle pouvait induire en erreur. | Le moteur vérifie la structure du PNG et précise si le texte est déjà parti quand la touche finale n’est pas confirmée. |

## Vérifications

L’essai a été réalisé sous Windows x64 avec VirtualBox 7.0.22 et Node.js 24.21.0. Les opérations modifiant un PC ont visé uniquement des machines vierges temporaires. L’inventaire des VM a été contrôlé après leur retrait.

- Les 43 tests Node couvrent la CLI, le protocole MCP, les commandes simulées et la gestion des PC.
- Les cinq maquettes ont passé 14 scénarios d’interaction et 30 contrôles de dimensions dans Chrome. Elles simulent les commandes.
- Les rendus WPF hors écran couvrent les états de Solo et de Mini, le formulaire de personnalisation et les valeurs de mémoire et de processeurs. Les tests isolés de concurrence et de récupération après erreur ont réussi.
- Sur une VM vierge, la restauration d’un instantané a rétabli les valeurs d’origine de 6 Go et trois processeurs après un changement à 8 Go et quatre processeurs.
- Sur une autre VM vierge, le titre personnalisé et le retour à la barre d’origine ont fonctionné. Deux cycles finaux ont enchaîné ouverture graphique, pause, reprise, capture PNG par MCP, sauvegarde, reprise en arrière-plan et nouvelle sauvegarde.

## Distribution et limites

Les deux applications 1.0.1 ont compilé. La stratégie de contrôle des applications Windows de la machine de validation a refusé le démarrage des deux exécutables finaux non signés et de certains utilitaires de test. Les exécutables locaux 1.0.0 ont été rétablis et leur ouverture et fermeture vérifiées. Le moteur mis à jour est utilisable avec ces lanceurs. Les changements propres aux formulaires WPF nécessitent un exécutable 1.0.1 accepté par Windows.

La publication contient les sources et les maquettes. Les identifiants des machines, les exécutables liés à une machine, les fichiers d’accès, les disques, les supports d’installation et les captures de VM sont exclus. Voir le [guide principal](../README.md) pour compiler et tester. Cette vérification ne valide ni le traitement de logiciels malveillants ni une isolation absolue.
