// Point d’entrée privé de l’interface Solo. Il n’est pas exposé par MCP.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkMachineAllowed, VirtualPCError } from '../console.mjs';

const program = fileURLToPath(import.meta.url);
const project = resolve(dirname(program), '../..');
const binary = join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files',
  'Oracle', 'VirtualBox', 'VBoxManage.exe');
const execute = promisify(execFile);
const uuidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const noSnapshots = 'This machine does not have any snapshots';
const requireThat = (valid, message) => { if (!valid) throw new VirtualPCError(message); };
const errorText = e => e instanceof VirtualPCError ? e.message : 'Vérifiez les fichiers et les droits d’accès de VirtualPC.';

async function vbox(args, remaining = 180_000) {
  requireThat(remaining > 0, 'Délai dépassé. Vérifiez l’état du PC avant de réessayer.');
  const reading = ['showvminfo', 'list'].includes(args[0]) || args[2] === 'list';
  try {
    const { stdout } = await execute(binary, args, {
      shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
      timeout: Math.min(remaining, reading ? 15_000 : 180_000)
    });
    return stdout;
  } catch (e) {
    // VirtualBox 7.0 retourne le code 1 même quand la liste est simplement vide.
    if (args[0] === 'snapshot' && args[2] === 'list' && e.code === 1 &&
        !e.stderr?.trim() && e.stdout?.trim() === noSnapshots) return e.stdout;
    if (e.code === 'ENOENT') throw new VirtualPCError('VBoxManage est introuvable. Vérifiez l’installation de VirtualBox.');
    if (e.killed) throw new VirtualPCError('Délai dépassé. Vérifiez l’état du PC dans VirtualBox avant de réessayer.');
    throw new VirtualPCError('Échec de VBoxManage (' + args[0] + '). Vérifiez le PC dans VirtualBox.');
  }
}

function uuid(value) {
  requireThat(typeof value === 'string' && uuidPattern.test(value), 'Identifiant invalide.');
  return value.toLowerCase();
}

function pcName(name) {
  requireThat(typeof name === 'string' && name === name.trim() &&
    /^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._’'-]{0,47}$/u.test(name) &&
    !name.endsWith('.') && !uuidPattern.test(name) &&
    !/^(?:con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])(?:\.|$)/i.test(name),
  'Choisissez un nom de 1 à 48 caractères commençant par une lettre ou un chiffre.');
  checkMachineAllowed({ nom: name });
  return name;
}

function resources({ ram, cpu }, windows) {
  const minRam = windows ? 4 : 2;
  const minCpu = windows ? 2 : 1;
  requireThat(Number.isInteger(ram) && ram >= minRam && ram <= 12 &&
    Number.isInteger(cpu) && cpu >= minCpu && cpu <= 6,
  'Choisissez de ' + minRam + ' à 12 Go de mémoire et de ' + minCpu + ' à 6 processeurs.');
  return ['--memory', String(ram * 1024), '--cpus', String(cpu)];
}

function snapshotName() {
  const now = new Date();
  const two = n => String(n).padStart(2, '0');
  const date = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  return 'Solo ' + date + ' à ' + two(now.getHours()) + ' h ' +
    two(now.getMinutes()) + ' min ' + two(now.getSeconds()) + ' s';
}

function fields(raw, pattern) {
  const data = Object.create(null);
  for (const line of raw.split(/\r?\n/)) {
    const match = /^([\w-]+)=(?:"(.*)"|(\d+))$/.exec(line);
    if (!match || !pattern.test(match[1])) continue;
    requireThat(!Object.hasOwn(data, match[1]), 'Informations VirtualBox ambiguës.');
    data[match[1]] = (match[2] ?? match[3]).replace(/\\(["\\])/g, '$1');
  }
  return data;
}

function snapshots(raw) {
  if (raw.trim() === noSnapshots) return [];
  const data = fields(raw, /^Snapshot(?:Name|UUID)(?:-\d+)*$/);
  const keys = Object.keys(data).filter(k => k.startsWith('SnapshotUUID'));
  requireThat(keys.length && keys.length * 2 === Object.keys(data).length, 'Liste des instantanés illisible.');
  return keys.map(k => {
    const name = data[k.replace('UUID', 'Name')];
    requireThat(name, 'Instantané sans nom.');
    return { id: uuid(data[k]), name };
  });
}

const beneath = (parent, path) => {
  const rel = relative(parent, path);
  return rel !== '' && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
};

function checkIsolation(data) {
  const cards = Object.keys(data).filter(k => /^nic\d+$/.test(k));
  requireThat(cards.length >= 8 && cards.every(k => data[k] === 'none') &&
    data.clipboard === 'disabled' && data.draganddrop === 'disabled' && data.vrde === 'off' &&
    !Object.keys(data).some(k => k.startsWith('SharedFolder')),
  'Vérifiez dans VirtualBox que le réseau, les partages et les accès distants sont désactivés.');
}

export function createSolo({ run = vbox, files = fs, root = project, newId = randomUUID } = {}) {
  const primary = join(root, 'poste');
  const library = join(primary, 'secondaires');
  const directory = id => join(library, id);
  const registry = id => join(directory(id), 'solo.json');
  const config = (id, name) => join(directory(id), name, name + '.vbox');

  async function readJson(file, optional = false) {
    try { return JSON.parse((await files.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); }
    catch (e) {
      if (optional && e.code === 'ENOENT') return undefined;
      throw new VirtualPCError('Configuration locale absente ou illisible.');
    }
  }

  // Refuse aussi les jonctions ou liens redirigeant les fichiers hors du projet.
  async function local(path) {
    const canonical = await files.realpath(path);
    requireThat(relative(path, canonical) === '', 'Emplacement du PC non confirmé.');
  }

  async function association(id) {
    const selected = await readJson(join(root, 'moteur', 'machine.json'));
    const protectedPc = await readJson(join(root, 'moteur', 'protection.json'), true);
    requireThat(uuid(selected?.uuid) === id && (protectedPc === undefined || uuid(protectedPc?.uuid) === id),
      'Ce PC ne correspond pas à la machine associée.');
  }

  async function inspect(id) {
    const data = fields(await run(['showvminfo', id, '--machinereadable']),
      /^(?:UUID|name|CfgFile|VMState|ostype|memory|cpus|clipboard|draganddrop|vrde|nic\d+|SharedFolder.*)$/);
    requireThat(uuid(data.UUID) === id && data.name?.trim() && data.VMState && data.ostype &&
      data.CfgFile && isAbsolute(data.CfgFile) && extname(data.CfgFile).toLowerCase() === '.vbox',
    'Identité ou état du PC non confirmé.');
    checkMachineAllowed({ nom: data.name });
    return data;
  }

  async function mainInfo(id, stopped = false) {
    await association(id);
    const data = await inspect(id);
    requireThat(beneath(primary, data.CfgFile) && !beneath(library, data.CfgFile), 'PC hors du dossier principal de VirtualPC.');
    await local(data.CfgFile);
    if (stopped) requireThat(data.VMState === 'poweroff', 'Éteignez complètement le PC avant cette opération.');
    await association(id);
    return data;
  }

  async function secondaryInfo(id, creatingName) {
    if (!creatingName) await local(registry(id));
    const record = creatingName ? { id, name: creatingName } : await readJson(registry(id));
    requireThat(uuid(record?.id) === id, 'Ce PC ne figure pas dans la bibliothèque.');
    const name = pcName(record.name);
    const data = await inspect(id);
    requireThat(data.name === name && relative(config(id, name), data.CfgFile) === '',
      'La configuration ne correspond pas au PC secondaire.');
    await local(data.CfgFile);
    if (creatingName) requireThat(data.VMState === 'poweroff', 'Création interrompue. Le PC a changé d’état.');
    return data;
  }

  async function list() {
    let entries;
    try {
      await local(library);
      entries = await files.readdir(library, { withFileTypes: true });
    } catch (e) {
      if (e.code === 'ENOENT') return { pcs: [] };
      throw e;
    }
    const pcs = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !uuidPattern.test(entry.name)) continue;
      const id = uuid(entry.name);
      try {
        const data = await secondaryInfo(id);
        pcs.push({ id, name: data.name, state: data.VMState });
      } catch {
        // Une création incomplète ou un PC déplacé ne devient jamais une cible.
      }
    }
    return { pcs: pcs.sort((a, b) => a.name.localeCompare(b.name, 'fr-CA')) };
  }

  async function create(request) {
    const { os, iso } = request;
    const name = pcName(request.name);
    requireThat(os === 'win' || os === 'ubuntu', 'Sélectionnez Windows 11 ou Ubuntu.');
    const windows = os === 'win';
    const limits = resources(request, windows);
    requireThat(typeof iso === 'string' && isAbsolute(iso) && !/[\x00-\x1f]/.test(iso) &&
      (process.platform !== 'win32' || /^[a-z]:[\\/][^:]*$/i.test(iso)) &&
      extname(iso).toLowerCase() === '.iso' && (await files.stat(iso).catch(() => null))?.isFile(),
    'Choisissez un fichier ISO local existant.');
    const machines = await run(['list', 'vms']);
    for (const line of machines.split(/\r?\n/)) {
      const existing = /^"(.*)"\s+\{[^}]+\}/.exec(line);
      requireThat(!existing || existing[1].toLowerCase() !== name.toLowerCase(), 'Un PC utilise déjà ce nom.');
    }
    for (const path of [primary, library]) {
      try { await files.mkdir(path); } catch (e) { if (e.code !== 'EEXIST') throw e; }
      await local(path);
    }
    const id = uuid(newId());
    await files.mkdir(directory(id)); // Exclusif, sans réutiliser de répertoire existant.
    await local(directory(id));
    const disk = join(directory(id), name, 'Disque.vdi');
    try {
      await run(['createvm', '--name', name, '--ostype', windows ? 'Windows11_64' : 'Ubuntu_64',
        '--uuid', id, '--basefolder', directory(id), '--register']);
      const configure = async args => {
        await secondaryInfo(id, name);
        await run(args);
      };
      await configure(['modifyvm', id, ...limits, '--vram', '128', '--acpi', 'on', '--ioapic', 'on',
        '--long-mode', 'on', '--firmware', 'efi', ...(windows ? ['--tpm-type', '2.0'] : []),
        '--graphicscontroller', windows ? 'vboxsvga' : 'vmsvga', '--accelerate-3d', 'off',
        '--mouse', 'usbtablet', '--usb-xhci', 'on', '--audio-enabled', 'off',
        '--boot1', 'disk', '--boot2', 'dvd', '--boot3', 'none', '--boot4', 'none',
        ...Array.from({ length: 8 }, (_, i) => ['--nic' + (i + 1), 'none']).flat(),
        '--clipboard-mode', 'disabled', '--drag-and-drop', 'disabled', '--vrde', 'off']);
      await configure(['storagectl', id, '--name', 'SATA', '--add', 'sata',
        '--controller', 'IntelAhci', '--portcount', '2', '--bootable', 'on']);
      await configure(['createmedium', 'disk', '--filename', disk, '--size', '81920',
        '--format', 'VDI', '--variant', 'Standard']);
      await local(disk);
      for (const [port, type, medium] of [['0', 'hdd', disk], ['1', 'dvddrive', iso]]) {
        await configure(['storageattach', id, '--storagectl', 'SATA', '--port', port,
          '--device', '0', '--type', type, '--medium', medium]);
      }
      checkIsolation(await secondaryInfo(id, name));
      await files.writeFile(registry(id), JSON.stringify({ id, name }) + '\n', { flag: 'wx', mode: 0o600 });
      return { id };
    } catch (e) {
      throw new VirtualPCError('Création incomplète. Aucun fichier supprimé. ' + errorText(e));
    }
  }

  const history = async id => snapshots(await run(['snapshot', id, 'list', '--machinereadable']));
  async function perform(request) {
    requireThat(request && typeof request === 'object' && !Array.isArray(request), 'Requête invalide.');
    const { action } = request;
    if (action === 'library') return list();
    if (action === 'create') return create(request);
    const id = uuid(request.id);
    switch (action) {
      case 'launch': {
        const data = await secondaryInfo(id);
        checkIsolation(data);
        requireThat(['poweroff', 'saved'].includes(data.VMState), 'Le PC est déjà actif ou indisponible.');
        await run(['startvm', id, '--type', 'gui']);
        return {};
      }
      case 'settings': {
        const data = await mainInfo(id);
        const ram = Number(data.memory) / 1024;
        const cpu = Number(data.cpus);
        requireThat(ram > 0 && cpu > 0, 'Ressources indisponibles.');
        return { ram, cpu, state: data.VMState, snapshots: await history(id) };
      }
      case 'save': {
        const data = await mainInfo(id, true);
        await run(['modifyvm', id, ...resources(request, /windows/i.test(data.ostype))]);
        const after = await mainInfo(id);
        requireThat(Number(after.memory) === request.ram * 1024 && Number(after.cpus) === request.cpu,
          'Modification non confirmée. Vérifiez les réglages dans VirtualBox.');
        return {};
      }
      case 'snapshot':
        await mainInfo(id, true);
        await run(['snapshot', id, 'take', snapshotName()]);
        return {};
      case 'restore': {
        const snapshot = uuid(request.snapshot);
        await mainInfo(id, true);
        requireThat((await history(id)).some(s => s.id === snapshot), 'Instantané introuvable pour ce PC.');
        await mainInfo(id, true);
        await run(['snapshot', id, 'restore', snapshot]);
        return {};
      }
      default: throw new VirtualPCError('Action inconnue.');
    }
  }

  return async request => {
    try { return { ok: true, ...await perform(request) }; }
    catch (e) { return { ok: false, error: errorText(e) }; }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === program) {
  let response;
  try {
    let text = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      text += chunk;
      requireThat(text.length <= 65_536, 'Requête trop longue.');
    }
    // Le délai cumulé doit rester inférieur aux 245 s du dialogue WPF.
    const deadline = Date.now() + 225_000;
    const send = createSolo({ run: args => vbox(args, deadline - Date.now()) });
    response = await send(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    response = { ok: false, error: 'Requête JSON invalide.' };
  }
  process.stdout.write(JSON.stringify(response) + '\n');
}
