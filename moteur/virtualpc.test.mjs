import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, stat, unlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createEngine } from './vbox.mjs';
import { createSession, serve } from './mcp.mjs';
import { runCli } from './virtualpc.mjs';

const id = randomUUID();
const other = randomUUID();
const info = ['showvminfo', id, '--machinereadable'];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

// Seule cette imitation reçoit des commandes VirtualBox.
async function fake(t, options = {}) {
  const folder = new URL('../work/moteur/', import.meta.url);
  await mkdir(folder, { recursive: true });
  const file = new URL(randomUUID() + '.json', folder);
  const protection = new URL(randomUUID() + '.json', folder);
  const calls = [];
  const vbox = { state: 'poweroff', id, file, protection, calls, clicks: [], name: 'Poste privé' };
  vbox.perform = createEngine({ file, protection, ...options, click: async (machineId, { x, y }) => {
    vbox.clicks.push({ machineId, x, y });
    return { clic: true, x, y, largeur: 800, hauteur: 600 };
  }, run: async args => {
    calls.push(args);
    if (args[0] === '--version') return '7.0.22r165102\r\n';
    if (args[0] === 'list') return '"Poste privé" {' + id + '}\r\n"Autre" {' + other + '}\r\n';
    if (args[0] === 'showvminfo') {
      if (args[1] !== id) throw new Error('Erreur contenant un chemin privé.');
      if (vbox.onInfo) await vbox.onInfo();
      return ['name="' + vbox.name + '"', 'UUID="' + vbox.id + '"', 'VMState="' + vbox.state + '"', vbox.session || '',
        'memory=4096', 'cpus=3', 'ostype="Système (64-bit)"', 'CfgFile="chemin privé"'].join('\r\n');
    }
    assert.equal(args[1], id);
    if (args[0] === 'startvm') { vbox.state = 'running'; return ''; }
    assert.equal(args[0], 'controlvm');
    if (args[2] === 'screenshotpng') {
      vbox.lastFile = args[3];
      await writeFile(args[3], vbox.image ?? png, { flag: 'wx' });
      if (vbox.captureError) throw new Error('Erreur test');
      return '';
    }
    if (args[2].startsWith('keyboard')) {
      if (args[2] === 'keyboardputscancode' && vbox.keyError) throw new Error('Erreur privée');
      return '';
    }
    vbox.state = ({ pause: 'paused', resume: 'running', savestate: 'saved' })[args[2]];
    return '';
  }});
  t.after(() => vbox.perform('dissocier'));
  t.after(() => unlink(protection).catch(error => { if (error.code !== 'ENOENT') throw error; }));
  return vbox;
}

function simulateCli(perform, launch = null) {
  const logs = [], errors = [];
  const output = { log: message => logs.push(message), error: message => errors.push(message) };
  return { logs, errors, run: (...args) => runCli(args, { perform, output, launch }) };
}

test('veille puis reprise immédiate, attendre la libération de la session sans renvoyer de commande', async t => {
  let waits = 0;
  const v = await fake(t, { sleep: async () => { if (++waits === 2) v.session = ''; } });
  await v.perform('associer', id);
  v.state = 'running';
  v.session = 'SessionName="GUI/Qt"';
  assert.equal((await v.perform('sauvegarder')).machine.etat, 'saved');
  assert.equal(waits, 2);
  assert.equal((await v.perform('demarrer')).machine.etat, 'running');
  assert.equal(v.calls.filter(a => a[0] === 'controlvm').length, 1);
  assert.equal(v.calls.filter(a => a[0] === 'startvm').length, 1);
});

test('une session encore occupée reste en transition et interdit le démarrage', async t => {
  const v = await fake(t, { sleep: async () => {} });
  await v.perform('associer', id);
  v.state = 'saved';
  v.session = 'SessionName="GUI/Qt"';
  assert.equal((await v.perform('statut')).machine.etat, 'saving');
  await assert.rejects(v.perform('ouvrir'), /indisponible/);
  assert.equal(v.calls.filter(a => a[0] === 'startvm').length, 0);
});

test('une lecture interrompue à la fermeture de Qt ne répète pas la sauvegarde', async t => {
  const v = await fake(t, { sleep: async () => {} });
  await v.perform('associer', id);
  v.state = 'running';
  let reads = 0;
  v.onInfo = () => {
    if (v.state !== 'saved') return;
    if (++reads === 1) v.session = 'SessionName="GUI/Qt"';
    if (reads === 2) throw new Error('Lecture temporairement indisponible');
    if (reads === 3) v.session = '';
  };
  assert.equal((await v.perform('sauvegarder')).machine.etat, 'saved');
  assert.equal(reads, 3);
  assert.equal(v.calls.filter(a => a[0] === 'controlvm').length, 1);
});

test('après démarrage en arrière-plan, relire l’état avant une sauvegarde immédiate', async t => {
  let waits = 0;
  const v = await fake(t, { sleep: async ms => { assert(ms > 0 && ms <= 3000); waits++; v.state = 'poweroff'; } });
  await v.perform('associer', id);
  v.state = 'running';
  v.session = 'SessionName="headless"\r\nVMStateChangeTime="' + new Date().toISOString().replace('Z','000000') + '"';
  await assert.rejects(v.perform('sauvegarder'), /indisponible/);
  assert.equal(waits, 1);
  assert.equal(v.calls.filter(a => a[0] === 'controlvm').length, 0);
});

test('CLI ouvrir reste un succès si le lanceur facultatif échoue immédiatement ou en différé', async t => {
  for (const mode of ['synchrone', 'asynchrone', 'disponible']) {
    const v = await fake(t);
    await v.perform('associer', id);
    const child = new EventEmitter();
    const starts = [];
    let detached = false;
    child.unref = () => { detached = true; };
    const cli = simulateCli(v.perform, (exe, args, options) => {
      starts.push({ exe, args, options, state: v.state });
      if (mode === 'synchrone') throw new Error('Lanceur indisponible');
      return child;
    });
    assert.equal(await cli.run('ouvrir', '--json'), 0);
    if (mode === 'asynchrone') child.emit('error', new Error('Lanceur absent'));
    assert.equal(starts.length, 1);
    assert.match(starts[0].exe, /[\\/]VirtualPC\.exe$/);
    assert.equal(starts[0].state, 'running');
    assert.deepEqual(starts[0].args, ['--fenetre']);
    assert.deepEqual(starts[0].options, { shell: false, windowsHide: true, detached: true, stdio: 'ignore' });
    assert.equal(detached, mode !== 'synchrone');
    assert.equal(JSON.parse(cli.logs[0]).machine.etat, 'running');
    assert.deepEqual(cli.errors, []);
    assert.equal(await cli.run('ouvrir', '--json'), 1);
    assert.match(JSON.parse(cli.errors[0]).erreur, /indisponible/);
    assert.equal(starts.length, 1);
    assert.equal(v.calls.filter(args => args[0] === 'startvm').length, 1);
  }
});

test('CLI en arrière-plan sans habillage, aide JSON et texte ressemblant à une option', async t => {
  const v = await fake(t);
  await v.perform('associer', id, { console: true });
  let launches = 0;
  const cli = simulateCli(v.perform, () => { launches++; });
  assert.equal(await cli.run('aide', '--json'), 0);
  assert.match(JSON.parse(cli.logs[0]).aide, /VirtualPC/);
  assert.equal(await cli.run('demarrer', '--json'), 0);
  for (const literal of ['--texte', '--json']) {
    assert.equal(await cli.run('clavier', '--texte', literal, '--json'), 0);
    assert.equal(JSON.parse(cli.logs.at(-1)).caracteresEnvoyes, literal.length);
    assert.deepEqual(v.calls.at(-1), ['controlvm', id, 'keyboardputstring', literal]);
  }
  assert.equal(await cli.run('clavier', '--texte', '--json'), 0);
  assert.equal(v.calls.at(-1).at(-1), '--json');
  assert.equal(launches, 0);
});

test('les JSON UTF-8 produits par Windows avec marqueur sont lisibles', async t => {
  const v = await fake(t);
  await writeFile(v.protection, '\uFEFF' + JSON.stringify({ uuid: id }));
  await writeFile(v.file, '\uFEFF' + JSON.stringify({ uuid: id, console: true }));
  assert.equal((await v.perform('statut')).console, true);
});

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

test('MCP répond au ping et annule une commande en attente pendant une opération longue',
  { timeout: 5000 }, async () => {
    const input = new PassThrough(), output = new PassThrough();
    const calls = [], messages = [];
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const session = serve(async name => {
      calls.push(name);
      await pending;
      return { termine: true };
    }, input, output);
    output.on('data', line => messages.push(JSON.parse(line)));
    const write = line => input.write(line + '\n');
    write(rpc('initialize', initialize));
    write(initialized);
    write(rpc('tools/call', { name: 'virtualpc_liste' }, 2));
    write(rpc('tools/call', { name: 'virtualpc_pause' }, 3));
    write('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":3}}');
    write(rpc('ping', {}, 4));
    while (!messages.some(msg => msg.id === 4)) await once(output, 'data');
    assert.deepEqual(messages.map(msg => msg.id), [1, 4]);
    assert.deepEqual(calls, ['liste']);
    input.end();
    release();
    await session;
    assert.deepEqual(messages.map(msg => msg.id), [1, 4, 2]);
    assert.deepEqual(calls, ['liste']);
  });

test('MCP annule pendant le contrôle préalable sans envoyer de commande à la VM', async t => {
  const v = await fake(t);
  await v.perform('associer', id);
  const request = createSession(v.perform);
  await request(rpc('initialize', initialize));
  await request(initialized);
  v.onInfo = () => request('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":1}}');
  assert.equal(await request(invoke('demarrer')), undefined);
  assert.ok(v.calls.every(args => args[0] === 'showvminfo'));
});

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
  v.captureError = false;
  v.image = png.subarray(0, png.length - 1);
  const truncated = await request(invoke('ecran', {}));
  assert.equal(truncated.result.isError, true);
  assert.match(truncated.result.content[0].text, /PNG incomplète/);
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
  v.keyError = true;
  const partial = await request(invoke('clavier', { texte: 'Ne pas recopier', touche: 'entree' }));
  assert.equal(partial.result.isError, true);
  assert.match(partial.result.content[0].text, /Texte déjà envoyé/);
  assert.doesNotMatch(partial.result.content[0].text, /Erreur privée|Ne pas recopier/);
});
