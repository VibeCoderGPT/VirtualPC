import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { createSolo } from './postes.mjs';

// FS et VBoxManage entièrement simulés, y compris les lectures.
const root = resolve('VirtualPC-fictif');
const home = join(root, 'poste');
const library = join(home, 'secondaires');
const id = '10000000-1111-2222-3333-444444444444';
const other = '20000000-1111-2222-3333-444444444444';
const snap = '30000000-1111-2222-3333-444444444444';
const child = '40000000-1111-2222-3333-444444444444';
const name = 'PC d’essai';
const iso = join(root, 'média local.ISO');
const folder = join(library, other);
const registry = join(folder, 'solo.json');
const create = { action: 'create', name, os: 'win', ram: 6, cpu: 4, iso };
const save = { action: 'save', id, ram: 8, cpu: 3 };
const restore = { action: 'restore', id, snapshot: child };
const flag = (args, key) => args[args.indexOf(key) + 1];

function fixture() {
  const record = uuid => JSON.stringify({ uuid });
  const state = {
    selected: record(id), protection: record(id),
    primary: { name: 'VirtualPC - Windows 11', UUID: id, ostype: 'Windows 11 (64-bit)',
      CfgFile: join(home, 'Solo', 'Solo.vbox'), VMState: 'poweroff', memory: 6144, cpus: 4 },
    secondary: { name, UUID: other, ostype: 'Ubuntu (64-bit)', CfgFile: join(folder, name, name + '.vbox'),
      VMState: 'poweroff', clipboard: 'disabled', draganddrop: 'disabled', vrde: 'off',
      ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['nic' + (i + 1), 'none'])) },
    snapshots: 'SnapshotName="Installation"\r\nSnapshotUUID="' + snap + '"\r\n' +
      'SnapshotName-1="Dans \\"Solo\\""\r\nSnapshotUUID-1="' + child + '"\r\nCurrentSnapshotUUID="' + snap + '"',
    names: '"VirtualPC - Windows 11" {' + id + '}',
    calls: [], dirs: [], record: undefined, isoSize: 65536
  };
  const missing = () => { throw Object.assign(new Error('fichier absent'), { code: 'ENOENT' }); };
  const files = {
    async realpath(path) { return path === state.redirect ? join(root, 'externe') : path; },
    async mkdir(path) { state.dirs.push(path); },
    async readdir(path) {
      assert.equal(path, library);
      return [other, id, 'fichier'].map(name => ({ name, isDirectory: () => true }));
    },
    async stat(path) { if (path !== iso) missing(); return { isFile: () => true, size: state.isoSize }; },
    async readFile(path) {
      const value = new Map([
        [join(root, 'moteur', 'machine.json'), state.selected],
        [join(root, 'moteur', 'protection.json'), state.protection],
        [registry, state.record]
      ]).get(path);
      if (value === undefined) missing();
      return value;
    },
    async writeFile(path, value, options) {
      assert.equal(path, registry);
      assert.equal(options.flag, 'wx');
      state.record = value;
    }
  };
  async function run(args) {
    state.calls.push(args);
    if (state.fail === args[0]) throw new Error('message privé du moteur');
    if (args[0] === 'list') return state.names;
    if (args[0] === 'showvminfo') {
      const data = args[1] === id ? state.primary : state.secondary;
      state.duringInfo?.();
      return Object.entries(data).map(([k, value]) => k + '=' + JSON.stringify(value)).join('\r\n');
    }
    if (args[0] === 'snapshot' && args[2] === 'list') {
      state.duringHistory?.();
      return state.snapshots;
    }
    if (state.ignore === args[0]) return '';
    if (args[0] === 'startvm') state.secondary.VMState = 'running';
    if (args[0] === 'modifyvm') {
      const data = args[1] === id ? state.primary : state.secondary;
      data.memory = Number(flag(args, '--memory'));
      data.cpus = Number(flag(args, '--cpus'));
    }
    return '';
  }
  state.send = createSolo({ run, files, root, newId: () => other });
  state.writes = () => state.calls.filter(args =>
    !['list', 'showvminfo'].includes(args[0]) && !(args[0] === 'snapshot' && args[2] === 'list'));
  state.register = () => { state.record = JSON.stringify({ id: other, name }); };
  return state;
}

test('réglages, noms échappés, instantanés imbriqués et liste vide de VirtualBox 7', async () => {
  const m = fixture();
  m.primary.VMState = 'running';
  assert.deepEqual(await m.send({ action: 'settings', id }),
    { ok: true, ram: 6, cpu: 4, state: 'running', snapshots: [
      { id: snap, name: 'Installation' }, { id: child, name: 'Dans "Solo"' }
    ] });
  m.snapshots = 'This machine does not have any snapshots\r\n';
  m.protection = undefined;
  assert.deepEqual((await m.send({ action: 'settings', id })).snapshots, []);
  assert.deepEqual(m.writes(), []);
});

test('refuse toute sélection divergente, ambiguë ou redirigée', async () => {
  for (const change of [
    m => { m.selected = undefined; },
    m => { m.protection = '{'; },
    m => { m.protection = JSON.stringify({ uuid: other }); },
    m => { m.primary.UUID = other; },
    m => { m.primary.name = 'windows'; },
    m => { m.primary.CfgFile = join(root, 'poste-bis', 'Solo.vbox'); },
    m => { m.primary.CfgFile = m.secondary.CfgFile; },
    m => { m.redirect = m.primary.CfgFile; },
    m => { m.duringInfo = () => { m.selected = JSON.stringify({ uuid: other }); }; }
  ]) {
    const m = fixture();
    change(m);
    assert.equal((await m.send(save)).ok, false);
    assert.deepEqual(m.writes(), []);
  }
});

test('seul le PC associé et complètement éteint accepte les modifications', async () => {
  for (const VMState of ['running', 'paused', 'saved', 'aborted', 'starting']) {
    const m = fixture();
    m.primary.VMState = VMState;
    for (const request of [save, restore, { action: 'snapshot', id }]) {
      assert.equal((await m.send(request)).ok, false);
    }
    assert.deepEqual(m.writes(), []);
  }
});

test('mémoire en Go et CPU entiers dans les limites du système', async () => {
  const m = fixture();
  for (const bad of [{ cpu: 1 }, { ram: 2 }, { ram: 13 }, { cpu: 7 }, { cpu: 2.5 }, { ram: '6' }]) {
    assert.equal((await m.send({ ...save, ...bad })).ok, false);
  }
  assert.deepEqual(m.writes(), []);
  assert.deepEqual(await m.send(save), { ok: true });
  assert.deepEqual(m.writes(), [['modifyvm', id, '--memory', '8192', '--cpus', '3']]);
  m.primary.ostype = 'Ubuntu (64-bit)';
  assert.deepEqual(await m.send({ ...save, ram: 2, cpu: 1 }), { ok: true });
});

test('instantané daté et restauration par UUID présent dans la liste du PC', async () => {
  const m = fixture();
  assert.equal((await m.send({ ...restore, snapshot: other })).ok, false);
  assert.deepEqual(m.writes(), []);
  assert.deepEqual(await m.send({ action: 'snapshot', id }), { ok: true });
  assert.deepEqual(m.writes()[0].slice(0, 3), ['snapshot', id, 'take']);
  assert.match(m.writes()[0][3], /^Solo \d{4}-\d{2}-\d{2}/);
  assert.deepEqual(await m.send(restore), { ok: true });
  assert.deepEqual(m.writes()[1], ['snapshot', id, 'restore', child]);
});

test('aucune restauration si l’état change pendant la lecture de la liste', async () => {
  const m = fixture();
  m.duringHistory = () => { m.primary.VMState = 'running'; };
  assert.equal((await m.send(restore)).ok, false);
  assert.deepEqual(m.writes(), []);
});

test('noms invalides, collisions, ISO absent et système inconnu bloqués avant création', async () => {
  const m = fixture();
  for (const bad of [{ name: 'windows' }, { name: 'VirtualPC - Windows 11' }, { name: '..' },
    { name: 'C:abc' }, { name: '--help' }, { name: 'CON.txt' }, { name: 'a/b' }, { name: 'a.' },
    { name: 'a\n' }, { name: '' }, { iso: 'image.iso' }, { iso: join(root, 'absent.iso') },
    { iso: join(root, 'photo.jpg') }, { cpu: 1 }, { ram: 2 }, { os: 'autre' }]) {
    assert.equal((await m.send({ ...create, ...bad })).ok, false, JSON.stringify(bad));
  }
  assert.deepEqual(m.writes(), []);
  assert.deepEqual(m.dirs, []);
});

for (const os of ['win', 'ubuntu']) {
  test('création isolée, VDI dynamique, ISO et registre privé pour ' + os, async () => {
    const m = fixture();
    assert.deepEqual(await m.send({ ...create, os }), { ok: true, id: other });
    assert.deepEqual(m.dirs, [home, library, folder]);
    const [vm, settings, controller, disk, hdd, dvd] = m.writes();
    assert.equal(flag(vm, '--basefolder'), folder);
    assert.equal(flag(vm, '--uuid'), other);
    assert.equal(flag(vm, '--name'), name);
    assert.equal(flag(vm, '--ostype'), os === 'win' ? 'Windows11_64' : 'Ubuntu_64');
    assert.equal(flag(settings, '--firmware'), 'efi');
    if (os === 'win') assert.equal(flag(settings, '--tpm-type'), '2.0');
    for (let i = 1; i <= 8; i++) assert.equal(flag(settings, '--nic' + i), 'none');
    assert.equal(flag(settings, '--drag-and-drop'), 'disabled');
    assert.equal(flag(settings, '--clipboard-mode'), 'disabled');
    assert.equal(flag(settings, '--vrde'), 'off');
    assert.equal(flag(controller, '--add'), 'sata');
    assert.equal(flag(disk, '--size'), '81920');
    assert.equal(flag(disk, '--variant'), 'Standard');
    assert.equal(flag(hdd, '--medium'), join(folder, name, 'Disque.vdi'));
    assert.equal(flag(dvd, '--medium'), iso);
    assert.deepEqual(JSON.parse(m.record), { id: other, name });
    assert.deepEqual(await m.send({ action: 'library' }), {
      ok: true, pcs: [{ id: other, name, state: 'poweroff' }]
    });
  });
}

test('un échec ne publie aucun PC, ne supprime rien et ne divulgue pas de diagnostic brut', async () => {
  const m = fixture();
  m.fail = 'storageattach';
  const response = await m.send(create);
  assert.equal(response.ok, false);
  assert.doesNotMatch(response.error, /message privé/);
  assert.deepEqual(m.writes().map(a => a[0]), ['createvm', 'modifyvm', 'storagectl', 'createmedium', 'storageattach']);
  assert.equal(m.record, undefined);
  assert.deepEqual(await m.send({ action: 'library' }), { ok: true, pcs: [] });
});

test('lancement en fenêtre réservé au PC secondaire éteint ou sauvegardé', async () => {
  for (const VMState of ['saved', 'poweroff']) {
    const m = fixture();
    m.register();
    m.secondary.VMState = VMState;
    assert.deepEqual(await m.send({ action: 'launch', id: other }), { ok: true });
    assert.deepEqual(m.writes(), [['startvm', other, '--type', 'gui']]);
  }
});

test('aucun démarrage sur le principal, une machine externe ou modifiée', async () => {
  for (const patch of [
    { VMState: 'running' }, { CfgFile: join(root, 'externe.vbox') }, { UUID: id },
    { name: 'windows' }, { nic3: 'nat' }, { clipboard: 'bidirectional' },
    { SharedFolderNameMachineMapping1: 'dossier' }, { vrde: 'on' }
  ]) {
    const m = fixture();
    m.register();
    Object.assign(m.secondary, patch);
    assert.equal((await m.send({ action: 'launch', id })).ok, false);
    assert.equal((await m.send({ action: 'launch', id: other })).ok, false);
    assert.deepEqual(m.writes(), []);
  }
});

test('un ISO vide échoue avant toute création de fichier ou de PC', async () => {
  const m = fixture();
  m.isoSize = 0;
  const response = await m.send(create);
  assert.equal(response.ok, false);
  assert.match(response.error, /ISO/);
  assert.deepEqual(m.calls, []);
  assert.deepEqual(m.dirs, []);
});

test('une création sans les ressources demandées ne publie aucun PC', async () => {
  const m = fixture();
  m.ignore = 'modifyvm';
  m.secondary.memory = 1024;
  m.secondary.cpus = 1;
  const response = await m.send(create);
  assert.equal(response.ok, false);
  assert.equal(m.record, undefined);
  assert.deepEqual(m.writes().map(a => a[0]), ['createvm', 'modifyvm']);
});

test('la bibliothèque différencie un PC enregistré indisponible d’un dossier sans PC', async () => {
  const m = fixture();
  m.register();
  m.fail = 'showvminfo';
  assert.deepEqual(await m.send({ action: 'library' }), {
    ok: true, pcs: [{ id: other, name, state: 'inaccessible' }]
  });
  m.record = undefined;
  assert.deepEqual(await m.send({ action: 'library' }), { ok: true, pcs: [] });
  assert.deepEqual(m.writes(), []);
});

test('ne propose pas d’ouvrir un PC dont les partages ont changé', async () => {
  const m = fixture();
  m.register();
  m.secondary.clipboard = 'bidirectional';
  assert.deepEqual(await m.send({ action: 'library' }), {
    ok: true, pcs: [{ id: other, name, state: 'inaccessible' }]
  });
  assert.deepEqual(m.writes(), []);
});

test('le lancement ne renvoie pas un succès si le PC reste éteint', async () => {
  const m = fixture();
  m.register();
  m.ignore = 'startvm';
  assert.equal((await m.send({ action: 'launch', id: other })).ok, false);
  assert.deepEqual(m.writes(), [['startvm', other, '--type', 'gui']]);
});

test('les réglages ne sont plus présentés après un changement de PC pendant la lecture', async () => {
  const m = fixture();
  m.duringHistory = () => { m.selected = JSON.stringify({ uuid: other }); };
  assert.equal((await m.send({ action: 'settings', id })).ok, false);
  assert.deepEqual(m.writes(), []);
});

test('l’instantané courant est présélectionné et les homonymes sont distinguables', async () => {
  const m = fixture();
  m.snapshots = 'SnapshotName="Essai"\nSnapshotUUID="' + snap + '"\n' +
    'SnapshotName-1="Essai"\nSnapshotUUID-1="' + child + '"\nCurrentSnapshotUUID="' + child + '"';
  const response = await m.send({ action: 'settings', id });
  assert.equal(response.ok, true);
  assert.deepEqual(response.snapshots.map(x => x.id), [child, snap]);
  assert.notEqual(response.snapshots[0].name, response.snapshots[1].name);
  assert.ok(response.snapshots.every(x => x.name.startsWith('Essai')));
  assert.deepEqual(m.writes(), []);
});

test('une liste aux UUID répétés ne permet aucune restauration ambiguë', async () => {
  const m = fixture();
  m.snapshots = m.snapshots.replaceAll(snap, child);
  assert.equal((await m.send(restore)).ok, false);
  assert.deepEqual(m.writes(), []);
});
