#!/usr/bin/env node
import { createEngine, safeMessage, VirtualPCError } from './vbox.mjs';
import { serve } from './mcp.mjs';
import { keyboardSchema } from './console.mjs';
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const help = [
  'VirtualPC — poste secondaire',
  '  virtualpc diagnostic       Vérifier VirtualBox et l’association',
  '  virtualpc liste            Voir les machines et leurs UUID',
  '  virtualpc associer UUID    Choisir la machine réservée à VirtualPC',
  '  virtualpc associer UUID --console    Autoriser aussi écran, clavier et souris',
  '  virtualpc dissocier        Retirer l’association, sans arrêter la machine',
  '  virtualpc statut           Voir la machine associée',
  '  virtualpc demarrer         Démarrer sans fenêtre ou restaurer la session',
  '  virtualpc ouvrir           Démarrer avec une fenêtre (CLI seulement)',
  '  virtualpc pause            Suspendre en mémoire',
  '  virtualpc reprendre        Reprendre après une pause',
  '  virtualpc sauvegarder      Suspendre sur disque pour libérer la mémoire',
  '  virtualpc ecran            Enregistrer une capture PNG dans work/moteur',
  '  virtualpc clavier [--texte "Bonjour"] [--touche entree]',
  '  Touches disponibles        ' + keyboardSchema.properties.touche.enum.join(', '),
  '  virtualpc clic X Y         Clic gauche en pixels à partir de (0,0)',
  '  virtualpc mcp              Démarrer le serveur MCP stdio',
  '  Ajouter --json pour obtenir la réponse de la CLI en JSON.'
].join('\n');

const labels = new Map([
  ['poweroff', 'Éteinte'], ['running', 'En marche'], ['paused', 'En pause'],
  ['saved', 'Session sauvegardée'], ['inaccessible', 'Inaccessible'], ['aborted', 'Arrêt anormal']
]);

// Solo, Mini et la CLI ouvrent la même console. L'habillage est facultatif
// et ne doit ni bloquer le lanceur ni rendre un démarrage réussi ambigu.
function habillerFenetre(launch) {
  try {
    const app = fileURLToPath(new URL('../VirtualPC.exe', import.meta.url));
    const child = launch(app, ['--fenetre'], {
      windowsHide: true, detached: true, stdio: 'ignore', shell: false
    });
    child.once('error', () => {}); // Lanceur absent ou indisponible.
    child.unref();
  } catch {
    // spawn peut aussi échouer avant de retourner un processus. La VM tourne déjà.
  }
}

function describe(machine) {
  const parts = [machine.nom, labels.get(machine.etat) || machine.etat];
  if (machine.systeme) parts.push(machine.systeme);
  if (machine.memoireMio) parts.push(machine.memoireMio + ' Mio');
  if (machine.processeurs) parts.push(machine.processeurs + ' CPU');
  if (machine.associee) parts.push('Associée');
  return parts.join(' · ') + '\n  ' + machine.uuid;
}

function format(data) {
  if (data.machines) return data.machines.map(describe).join('\n') || 'Aucune machine enregistrée.';
  const rights = data.console ? 'Écran, clavier et souris autorisés.' : 'Écran, clavier et souris désactivés.';
  if (data.virtualbox) return 'VirtualBox ' + data.virtualbox + '\n' +
    (data.uuidAssocie ? 'UUID associé : ' + data.uuidAssocie + '\n' + rights : 'Aucune machine associée.');
  if (data.capture) return data.capture;
  if (data.clic) return 'Clic envoyé à la machine associée en (' + data.x + ', ' + data.y + ').';
  if (data.caracteresEnvoyes !== undefined) return 'Frappe envoyée à la machine associée.';
  return [data.message, data.machine && describe(data.machine), 'console' in data && rights].filter(Boolean).join('\n');
}

export async function runCli(argv, {
  perform = createEngine(), launch = process.platform === 'win32' ? spawn : null, output = console
} = {}) {
  // Après --texte, la valeur littérale peut elle-même être "--json" ou "--texte".
  const literal = argv[0] === 'clavier' && argv.length % 2 === 1 && argv.at(-2) === '--texte';
  const json = argv.at(-1) === '--json' && !literal;
  const [command, ...args] = json ? argv.slice(0, -1) : argv;
  try {
    if (!command || ['-h', '--help', 'aide'].includes(command)) {
      output.log(json ? JSON.stringify({ aide: help }) : help);
      return 0;
    }
    if (command === 'mcp') {
      if (args.length || json) throw new VirtualPCError('Utilisez mcp sans argument.');
      await serve(perform);
      return 0;
    }
    let data;
    if (command === 'clic') {
      if (args.length !== 2 || args.some(value => !/^\d{1,5}$/.test(value))) {
        throw new VirtualPCError('Utilisez clic X Y avec les coordonnées en pixels de la capture.');
      }
      data = await perform(command, { x: Number(args[0]), y: Number(args[1]) });
    } else if (command === 'clavier') {
      const keys = {};
      for (let i = 0; i < args.length; i += 2) {
        const flag = args[i];
        if (!['--texte', '--touche'].includes(flag) || flag.slice(2) in keys || i + 1 >= args.length) {
          throw new VirtualPCError('Utilisez clavier --texte "Bonjour" ou clavier --touche entree.');
        }
        keys[flag.slice(2)] = args[i + 1];
      }
      data = await perform(command, keys);
    } else {
      const allowConsole = command === 'associer' && args.length === 2 && args[1] === '--console';
      if (!allowConsole && args.length !== (command === 'associer' ? 1 : 0)) {
        throw new VirtualPCError('Arguments invalides. Consultez virtualpc aide.');
      }
      data = await perform(command, args[0], { console: allowConsole });
      if (command === 'ouvrir' && launch) habillerFenetre(launch);
      if (command === 'ecran') {
        const capture = fileURLToPath(new URL('../work/moteur/capture-' + randomUUID() + '.png', import.meta.url));
        await writeFile(capture, data.image, { flag: 'wx', mode: 0o600 });
        data = { capture };
      }
    }
    output.log(json ? JSON.stringify(data) : format(data));
    return 0;
  } catch (error) {
    const message = safeMessage(error);
    output.error(json ? JSON.stringify({ erreur: message }) : message);
    return 1;
  }
}

// La comparaison de chemins couvre les versions de Node sans import.meta.main.
if (import.meta.main ?? (process.argv[1]?.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase())) {
  process.exitCode = await runCli(process.argv.slice(2));
}
