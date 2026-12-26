import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, stat, unlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createEngine } from './vbox.mjs';
import { createSession } from './mcp.mjs';

const id = randomUUID();
const other = randomUUID();
const info = ['showvminfo', id, '--machinereadable'];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

// Seule cette imitation reçoit des commandes VirtualBox.
async function fake(t) {
  const folder = new URL('../work/moteur/', import.meta.url);
  await mkdir(folder, { recursive: true });
  const file = new URL(randomUUID() + '.json', folder);
  const protection = new URL(randomUUID() + '.json', folder);
  const calls = [];
  const vbox = { state: 'poweroff', id, file, protection, calls, clicks: [], name: 'Poste privé' };
  vbox.perform = createEngine({ file, protection, click: async (machineId, { x, y }) => {
    vbox.clicks.push({ machineId, x, y });
    return { clic: true, x, y, largeur: 800, hauteur: 600 };
  }, run: async args => {
    calls.push(args);
    if (args[0] === '--version') return '7.0.22r165102\r\n';
    if (args[0] === 'list') return '"Poste privé" {' + id + '}\r\n"Autre" {' + other + '}\r\n';
    if (args[0] === 'showvminfo') {
      if (args[1] !== id) throw new Error('Erreur contenant un chemin privé.');
      if (vbox.onInfo) await vbox.onInfo();
      return ['name="' + vbox.name + '"', 'UUID="' + vbox.id + '"', 'VMState="' + vbox.state + '"',
        'memory=4096', 'cpus=3', 'ostype="Système (64-bit)"', 'CfgFile="chemin privé"'].join('\r\n');
    }
    assert.equal(args[1], id);
    if (args[0] === 'startvm') { vbox.state = 'running'; return ''; }
    assert.equal(args[0], 'controlvm');
    if (args[2] === 'screenshotpng') {
      vbox.lastFile = args[3];
      await writeFile(args[3], png, { flag: 'wx' });
      if (vbox.captureError) throw new Error('Erreur test');
      return '';
    }
    if (args[2].startsWith('keyboard')) return '';
    vbox.state = ({ pause: 'paused', resume: 'running', savestate: 'saved' })[args[2]];
    return '';
  }});
  t.after(() => vbox.perform('dissocier'));
  t.after(() => unlink(protection).catch(error => { if (error.code !== 'ENOENT') throw error; }));
  return vbox;
}

test('lecture, inventaire partiel et filtrage des données privées', async t => {
  const { perform } = await fake(t);
  assert.deepEqual(await perform('diagnostic'), { virtualbox: '7.0.22r165102', uuidAssocie: null, console: false });
  const { machines } = await perform('liste');
  assert.deepEqual(machines, [
    { nom: 'Poste privé', uuid: id, etat: 'poweroff', memoireMio: 4096,
      processeurs: 3, systeme: 'Système (64-bit)', associee: false },
    { nom: 'Autre', uuid: other, etat: 'inaccessible', associee: false }
  ]);
});

test('sans association, aucune action sur une machine', async t => {
  const { perform, calls } = await fake(t);
  for (const command of ['statut', 'ouvrir', 'demarrer', 'pause', 'reprendre', 'sauvegarder', 'ecran', 'clavier', 'clic']) {
    await assert.rejects(perform(command), /Aucune machine/);
  }
  await assert.rejects(perform('associer', 'Poste privé'), /UUID/);
  await assert.rejects(perform('modifier'), /inconnue/);
  assert.equal(calls.length, 0);
});

test('association explicite et contrôle du même UUID avant chaque action', async t => {
  const { perform, calls } = await fake(t);
  await perform('associer', id.toUpperCase());
  await assert.rejects(perform('associer', id), /déjà associée/);
  assert.equal((await perform('liste')).machines[0].associee, true);
  for (const [command, args, etat] of [
    ['demarrer', ['startvm', id, '--type', 'headless'], 'running'],
    ['pause', ['controlvm', id, 'pause'], 'paused'],
    ['reprendre', ['controlvm', id, 'resume'], 'running'],
    ['sauvegarder', ['controlvm', id, 'savestate'], 'saved'],
    ['ouvrir', ['startvm', id, '--type', 'gui'], 'running']
  ]) {
    assert.equal((await perform(command)).machine.etat, etat);
    assert.deepEqual(calls.slice(-3), [info, args, info]);
  }
  await perform('dissocier');
  await assert.rejects(perform('statut'), /Aucune machine/);
});

test('état incompatible, UUID inattendu et association corrompue', async t => {
  const v = await fake(t);
  await v.perform('associer', id);
  await assert.rejects(v.perform('pause'), /indisponible/);
  v.id = other;
  await assert.rejects(v.perform('demarrer'), /Identité/);
  await writeFile(v.file, '{}');
  await assert.rejects(v.perform('demarrer'), /illisible/);
  assert.ok(v.calls.every(c => c[0] === 'showvminfo'));
});

test('association retirée entre la lecture et le démarrage', async t => {
  const v = await fake(t);
  await v.perform('associer', id);
  v.onInfo = () => v.perform('dissocier');
  await assert.rejects(v.perform('demarrer'), /modifiée/);
  assert.ok(v.calls.every(c => c[0] === 'showvminfo'));
});

const initialize = { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } };
const rpc = (method, params, id = 1) => JSON.stringify({ jsonrpc: '2.0', id, method, params });
const initialized = '{"jsonrpc":"2.0","method":"notifications/initialized"}';
const invoke = (name, args) => rpc('tools/call', { name: 'virtualpc_' + name, arguments: args });

test('MCP refuse toute sélection de machine et tout argument non déclaré', async t => {
  const v = await fake(t);
  const request = createSession(v.perform);
  assert.equal((await request('{')).error.code, -32700);
  assert.equal((await request(invoke('liste'))).error.code, -32002);
  assert.equal((await request(rpc('initialize', initialize))).result.protocolVersion, '2025-11-25');
  assert.equal((await request(invoke('demarrer'))).error.code, -32002);
  assert.equal(await request(initialized), undefined);
  assert.equal((await request(rpc('tools/list'))).result.tools.length, 10);
  for (const cmd of ['associer', 'dissocier', 'ouvrir', 'autre']) {
    assert.equal((await request(invoke(cmd))).error.code, -32602);
  }
  assert.equal((await request(invoke('demarrer', { uuid: id }))).error.code, -32602);
  assert.equal((await request(invoke('ecran', { fichier: 'image.png' }))).error.code, -32602);
  assert.equal((await request(invoke('clavier', { texte: 'abc', uuid: id }))).error.code, -32602);
  assert.equal((await request(invoke('demarrer', {}))).result.isError, true);
  assert.equal(v.calls.length, 0);
  await v.perform('associer', id);
  const start = await request(invoke('demarrer', {}));
  assert.equal(JSON.parse(start.result.content[0].text).machine.etat, 'running');
  assert.equal((await request(invoke('demarrer', {}))).result.isError, true);
  assert.equal(v.calls.filter(c => c[0] === 'startvm').length, 1);
});

test('MCP stdio parle JSON par ligne et termine à la fermeture du flux', () => {
  const input = [rpc('initialize', initialize), initialized, rpc('ping', {}, 2), rpc('tools/list', {}, 3)].join('\n') + '\n';
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./virtualpc.mjs', import.meta.url)), 'mcp'],
    { input, windowsHide: true, encoding: 'utf8', timeout: 10_000 });
  assert.equal(child.status, 0, child.stderr);
  const messages = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(messages.map(msg => msg.id), [1, 2, 3]);
  assert.equal(messages[2].result.tools.length, 10);
});

test('console refusée par défaut, sur windows et sur une VM arrêtée', async t => {
  const v = await fake(t);
  v.state = 'running';
  await v.perform('associer', id);
  await assert.rejects(v.perform('clavier', { texte: 'abc' }), /désactivés/);
  await assert.rejects(v.perform('ecran'), /désactivés/);
  await assert.rejects(v.perform('clic', { x: 0, y: 0 }), /désactivés/);
  await v.perform('dissocier');
  v.name = 'Windows';
  await assert.rejects(v.perform('associer', id), /interdite/);
  await assert.rejects(v.perform('associer', id, { console: true }), /interdite/);
  v.name = 'PC virtuel';
  await v.perform('associer', id, { console: true });
  v.name = 'windows';
  await assert.rejects(v.perform('pause'), /interdite/);
  await assert.rejects(v.perform('clic', { x: 0, y: 0 }), /interdite/);
  await assert.rejects(v.perform('ecran'), /interdite/);
  v.name = 'PC virtuel';
  v.state = 'poweroff';
  await assert.rejects(v.perform('clavier', { touche: 'haut' }), /en marche/);
  assert.ok(v.calls.every(args => args[0] === 'showvminfo'));
});

test('protection locale sur fichier isolé, même si la sélection ou la règle est modifiée', async t => {
  const v = await fake(t);
  await writeFile(v.protection, JSON.stringify({ uuid: other }));
  await assert.rejects(v.perform('associer', id), /protection locale/);
  await writeFile(v.protection, JSON.stringify({ uuid: id }));
  await v.perform('associer', id, { console: true });
  v.onInfo = () => writeFile(v.protection, JSON.stringify({ uuid: other }));
  await assert.rejects(v.perform('demarrer'), /protection locale/);
  for (const command of ['ouvrir', 'pause', 'reprendre', 'sauvegarder', 'ecran', 'clic', 'clavier']) {
    await assert.rejects(v.perform(command), /protection locale/);
  }
  await writeFile(v.protection, '...');
  await assert.rejects(v.perform('demarrer'), /Protection locale illisible/);
  assert.ok(v.calls.every(args => args[0] === 'showvminfo'));
  assert.deepEqual(v.clicks, []);
});

test('MCP clic autorise seulement deux coordonnées entières et la cible dédiée', async t => {
  const v = await fake(t);
  const request = createSession(v.perform);
  await request(rpc('initialize', initialize));
  await request(initialized);
  await v.perform('associer', id, { console: true });
  v.state = 'running';
  for (const args of [{}, { x: 0 }, { x: -1, y: 0 }, { x: 0, y: 4.5 }, { x: 0, y: '8' },
    { x: 0, y: 1, uuid: id }, { x: 0, y: 1, bouton: 2 }, { x: 99999, y: 1 }]) {
    assert.equal((await request(invoke('clic', args))).error.code, -32602);
  }
  const valid = await request(invoke('clic', { x: 0, y: 599 }));
  assert.equal(JSON.parse(valid.result.content[0].text).clic, true);
  assert.deepEqual(v.clicks, [{ machineId: id, x: 0, y: 599 }]);
});

test('souris COM simulée, origine des pixels, limites, déverrouillage et relâchement sur erreur',
  { skip: process.platform !== 'win32' }, () => {
    const child = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-File',
      fileURLToPath(new URL('./clic.test.ps1', import.meta.url))],
      { windowsHide: true, encoding: 'utf8', timeout: 15_000 });
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.trim(), 'OK');
  });

test('les raccourcis autorisés envoient les codes de pression et de relâchement', async t => {
  const v = await fake(t);
  await v.perform('associer', id, { console: true });
  v.state = 'running';
  for (const touche of ['windows', 'fin', 'debut', 'espace', 'suppr', 'alt+tab', 'alt+f4',
    'ctrl+a', 'ctrl+c', 'ctrl+v', 'ctrl+s', 'ctrl+z', 'shift+tab']) {
    await v.perform('clavier', { touche });
    const sent = v.calls.at(-1);
    assert.deepEqual(sent.slice(0, 3), ['controlvm', id, 'keyboardputscancode']);
    const codes = sent.slice(3).filter(code => code !== 'e0').map(code => parseInt(code, 16));
    assert.deepEqual(codes.slice(codes.length / 2), codes.slice(0, codes.length / 2).reverse().map(code => code + 128));
  }
});

test('MCP transmet un PNG en mémoire et nettoie chaque capture même en erreur', async t => {
  const v = await fake(t);
  await v.perform('associer', id, { console: true });
  v.state = 'running';
  const request = createSession(v.perform);
  await request(rpc('initialize', initialize));
  await request(initialized);
  const image = (await request(invoke('ecran', {}))).result.content[0];
  assert.deepEqual(image, { type: 'image', mimeType: 'image/png', data: png.toString('base64') });
  const first = v.lastFile;
  await assert.rejects(stat(first), { code: 'ENOENT' });
  v.captureError = true;
  const issue = await request(invoke('ecran', {}));
  assert.equal(issue.result.isError, true);
  assert.notEqual(first, v.lastFile);
  await assert.rejects(stat(v.lastFile), { code: 'ENOENT' });
});

test('MCP accepte uniquement texte ASCII imprimable limité et touches nommées', async t => {
  const v = await fake(t);
  await v.perform('associer', id, { console: true });
  v.state = 'running';
  const request = createSession(v.perform);
  await request(rpc('initialize', initialize));
  await request(initialized);
  for (const args of [undefined, {}, { texte: 'Salut\n' }, { texte: '' }, { texte: 'É' },
    { texte: 'a'.repeat(201) }, { texte: '\x7f' }, { touche: 'ctrl' }, { touche: ['tab'] }, { touche: 'toString' }]) {
    assert.equal((await request(invoke('clavier', args))).error.code, -32602);
  }
  assert.ok(v.calls.every(args => args[0] === 'showvminfo'));
  const valid = await request(invoke('clavier', { texte: 'Salut toi', touche: 'gauche' }));
  assert.equal(valid.result.isError, undefined);
  assert.deepEqual(v.calls.slice(-4), [
    info, ['controlvm', id, 'keyboardputstring', 'Salut toi'],
    info, ['controlvm', id, 'keyboardputscancode', 'e0', '4b', 'e0', 'cb']
  ]);
});
