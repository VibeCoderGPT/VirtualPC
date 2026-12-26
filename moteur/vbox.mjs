import { execFile } from 'node:child_process';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { capture, checkMachineAllowed, guestClick, validClick, keyboard, VirtualPCError } from './console.mjs';

const execute = promisify(execFile);
const binary = join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files',
  'Oracle', 'VirtualBox', 'VBoxManage.exe');
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const transitions = {
  demarrer:    { from: ['poweroff', 'saved'], to: 'running', mode: 'headless' },
  ouvrir:      { from: ['poweroff', 'saved'], to: 'running', mode: 'gui' },
  pause:       { from: ['running'], to: 'paused', control: 'pause' },
  reprendre:   { from: ['paused'], to: 'running', control: 'resume' },
  sauvegarder: { from: ['running', 'paused'], to: 'saved', control: 'savestate' }
};

// Ne jamais transmettre les sorties brutes de VBoxManage au client.
export { VirtualPCError };
export const safeMessage = error => error instanceof VirtualPCError
  ? error.message : 'Erreur locale. Vérifiez les fichiers et les droits de VirtualPC.';

async function vbox(args) {
  try {
    const reading = ['--version', 'list', 'showvminfo'].includes(args[0]);
    const { stdout } = await execute(binary, args, {
      shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
      timeout: reading ? 15_000 : 120_000
    });
    return stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new VirtualPCError('VBoxManage est introuvable dans le dossier Oracle de Program Files.');
    if (error.killed) throw new VirtualPCError('VirtualBox prend trop de temps. Vérifiez son état avant de réessayer.');
    throw new VirtualPCError('Échec de VBoxManage (' + args[0] + '). Vérifiez la machine dans VirtualBox.');
  }
}

function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new VirtualPCError('UUID de machine invalide.');
  return value.toLowerCase();
}

function parseMachine(raw, id) {
  const fields = Object.create(null);
  for (const line of raw.split(/\r?\n/)) {
    const match = /^(name|UUID|ostype|memory|cpus|VMState)=(?:"(.*)"|([0-9]+))$/.exec(line);
    if (!match) continue;
    if (match[1] in fields) throw new VirtualPCError('Informations VirtualBox ambiguës.');
    fields[match[1]] = (match[2] ?? match[3]).replace(/\\(["\\])/g, '$1').replace(/[\x00-\x1F\x7F]/g, ' ');
  }
  if (uuid(fields.UUID) !== id || !fields.name || !fields.VMState) {
    throw new VirtualPCError('Identité ou état de la machine non confirmé.');
  }
  return {
    uuid: id, nom: fields.name, etat: fields.VMState, systeme: fields.ostype || null,
    memoireMio: Number(fields.memory) || null, processeurs: Number(fields.cpus) || null
  };
}

export function createEngine({
  run = vbox, file = new URL('./machine.json', import.meta.url),
  protection = new URL('./protection.json', import.meta.url), click = guestClick
} = {}) {
  async function verifyTarget(id) {
    let allowed;
    try {
      const data = JSON.parse((await readFile(protection, 'utf8')).replace(/^\uFEFF/, ''));
      allowed = uuid(data.uuid);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw new VirtualPCError('Protection locale illisible. Toute action est bloquée.');
    }
    if (id !== allowed) throw new VirtualPCError('La protection locale réserve les actions à une autre machine.');
  }

  async function target() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      return { id: uuid(data.uuid), console: data.console === true };
    } catch (error) {
      if (error.code === 'ENOENT') return { id: null, console: false };
      throw new VirtualPCError('Association illisible. Utilisez dissocier, puis associer avec la CLI.');
    }
  }

  async function info(id) {
    return parseMachine(await run(['showvminfo', id, '--machinereadable']), id);
  }

  async function list() {
    const { id: selected } = await target();
    const raw = await run(['list', 'vms']);
    const machines = [];
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const match = /^"(.*)"\s+\{([^}]+)\}\s*$/.exec(line);
      if (!match) throw new VirtualPCError('Inventaire VirtualBox incomplet.');
      const id = uuid(match[2]);
      let machine;
      try {
        machine = await info(id);
      } catch {
        machine = { uuid: id, nom: match[1].replace(/[\x00-\x1F\x7F]/g, ' '), etat: 'inaccessible' };
      }
      machines.push({ ...machine, associee: selected === id });
    }
    return { machines };
  }

  async function associate(input, allowConsole) {
    const id = uuid(input);
    await verifyTarget(id);
    const machine = await info(id);
    checkMachineAllowed(machine);
    await verifyTarget(id);
    try {
      await writeFile(file, JSON.stringify({ uuid: id, console: allowConsole }) + '\n', { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code === 'EEXIST') throw new VirtualPCError('Une machine est déjà associée. Utilisez dissocier avant de changer de machine.');
      throw error;
    }
    return { machine, console: allowConsole, message: 'Machine associée à VirtualPC.' };
  }

  async function dissociate() {
    try {
      await unlink(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return { message: 'Aucune machine associée. Les machines restent intactes.' };
  }

  async function perform(command, arg, options = {}) {
    if (command === 'liste') return list();
    if (command === 'diagnostic') {
      const selected = await target();
      return { virtualbox: (await run(['--version'])).trim(), uuidAssocie: selected.id, console: selected.console };
    }
    if (command === 'associer') return associate(arg, options.console === true);
    if (command === 'dissocier') return dissociate();
    const isConsole = command === 'ecran' || command === 'clavier' || command === 'clic';
    if (command !== 'statut' && !isConsole && !Object.hasOwn(transitions, command)) throw new VirtualPCError('Commande inconnue.');

    const { id, console: enabled } = await target();
    if (!id) throw new VirtualPCError('Aucune machine associée. Utilisez la commande locale « associer UUID ».');
    await verifyTarget(id);
    if (isConsole) {
      if (!enabled) throw new VirtualPCError('Écran, clavier et souris désactivés. Une association locale avec --console est requise.');
      const verifyConsole = async () => {
        const current = await info(id);
        checkMachineAllowed(current);
        if (current.etat !== 'running') throw new VirtualPCError('La machine doit être en marche pour utiliser la console.');
        const selected = await target();
        if (selected.id !== id || !selected.console) throw new VirtualPCError('Accès à la console révoqué.');
        await verifyTarget(id);
      };
      if (command === 'clic') {
        if (!validClick(arg)) throw new VirtualPCError('Deux coordonnées entières positives ou nulles sont requises.');
        await verifyConsole();
        return click(id, arg);
      }
      const send = async (...args) => {
        await verifyConsole();
        await run(['controlvm', id, ...args]);
      };
      return command === 'ecran' ? capture(send) : keyboard(send, arg);
    }
    const machine = await info(id);
    if (command === 'statut') return { machine, console: enabled };
    checkMachineAllowed(machine);
    const action = transitions[command];
    if (!action.from.includes(machine.etat)) {
      throw new VirtualPCError('Commande « ' + command + ' » indisponible dans cet état (' + machine.etat + ').');
    }
    // Ne pas agir si la sélection a changé pendant l’interrogation de VirtualBox.
    if ((await target()).id !== id) throw new VirtualPCError('Association modifiée. Vérifiez le statut.');
    await verifyTarget(id);
    const args = action.mode ? ['startvm', id, '--type', action.mode] : ['controlvm', id, action.control];
    await run(args);
    let after;
    try {
      after = await info(id);
    } catch {
      throw new VirtualPCError('Commande transmise, état final inconnu. Vérifiez la machine avant de réessayer.');
    }
    if (after.etat !== action.to) {
      throw new VirtualPCError('Commande transmise, état observé « ' + after.etat + ' ». Vérifiez la machine avant de réessayer.');
    }
    return { machine: after };
  }
  return perform;
}
