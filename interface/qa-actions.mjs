import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const url = new URL('../VirtualPC.html', import.meta.url).href;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const failures = [];
const report = (topic, e) => {
  failures.push(topic);
  console.error(topic, e.message);
};
async function run(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'reduce',
    locale: 'fr-CA',
  });
  page.setDefaultTimeout(2300);
  page.on('pageerror', (e) => report('JS', e));
  page.on('console', (msg) => {
    if (msg.type() === 'error') report('console', Error(msg.text()));
  });
  const loc = (s) => page.locator(s);
  const click = (s) => loc(s).click();
  const d = (cmd, id) => '[data-do="' + cmd + '"]' + (id == null ? '' : '[data-id="' + id + '"]');
  const action = (cmd, id) => click('#stage ' + d(cmd, id));
  const modal = (cmd, id) => click('#panel ' + d(cmd, id));
  const key = (k) => page.keyboard.press(k);
  const state = async (s, text) => assert.equal((await loc(s).innerText()).trim(), text);
  const view = async (n, byKey = false) => {
    if (byKey) await key(String(n));
    else await click('nav [data-view="' + n + '"]');
    await loc('html[data-view="' + n + '"] nav [aria-pressed=true][data-view="' + n + '"]').waitFor();
    assert.equal(await loc('#stage h1').count(), 1);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      'débordement vue ' + n,
    );
  };
  const test = async (title, steps) => {
    try {
      await page.goto(url + '#1');
      await page.reload();
      await steps();
      console.log('OK', width, title);
    } catch (e) {
      report(width + ' ' + title, e);
    }
  };
  await test('Navigation et partage de la session', async () => {
    await view(1);
    await state('.solo .state', 'Éteint');
    await action('toggle');
    await state('.solo .state', 'En marche');
    await view(2);
    await state('.tile:first-child .state', 'En marche');
    await action('toggle', 0);
    await state('.tile:first-child .state', 'En veille');
    await view(3, true);
    await state('.entry:first-child .state', 'En veille');
    await view(4, true);
    await view(5);
    await state('.widget .state', 'En veille');
    await click('#sim button');
    await state('.widget .state', 'Éteint');
    await page.goBack();
    await loc('.guide').waitFor();
  });
  await test('Création et validation des noms', async () => {
    await action('create');
    for (const bad of ['  ', '  wIndows 11  ']) {
      await loc('#n').fill(bad);
      await click('#config .primary');
      assert(await loc('#n').evaluate((el) => !el.validity.valid));
    }
    await loc('#n').fill('Bureau QA');
    await loc('#os').selectOption('Ubuntu');
    await click('summary');
    assert.equal(await loc('#ram').inputValue(), '4');
    await loc('#ram').selectOption('16');
    await loc('#cpu').selectOption('6');
    await click('#config .primary');
    await state('.soloName', 'Bureau QA');
    await action('options');
    await state('#panel .muted', '16 Go · 6 cœurs');
    await key('Escape');
    await view(2);
    assert.equal(await loc('.tile').count(), 4);
    await action('options', 3);
    await state('#dialogTitle', 'Bureau QA');
    await modal('close');
    await click('#sim button');
    assert.equal(await loc('.tile').count(), 3);
  });
  await test('Recherche et commandes au clavier', async () => {
    await view(3);
    await key('Control+k');
    assert(await loc('#q').evaluate((q) => q === document.activeElement));
    await loc('#q').fill('inexistant');
    await state('#results', 'Aucun PC trouvé.');
    await key('Enter');
    await key('Escape');
    await loc('#q').fill('uBunTu');
    assert.equal(await loc('.entry').count(), 1);
    await key('Enter');
    await state('.entry .state', 'En marche');
    await key('Escape');
    await key('ArrowDown');
    await state('.entry.selected .state', 'Éteint');
    await key('Enter');
    await state('.entry:last-child .state', 'En marche');
    await key('ArrowUp');
    await key('Enter');
    await state('.entry:nth-child(2) .state', 'En veille');
  });
  await test('Sauvegarde, édition, annulation, restauration, remplacement', async () => {
    await action('toggle');
    await action('options');
    await modal('snapshot');
    await action('options');
    await modal('edit');
    await loc('#ram').selectOption('4');
    await loc('#cpu').selectOption('1');
    await click('#config .primary');
    await action('options');
    await modal('stop');
    await state('.solo .state', 'Éteint');
    await action('options');
    await state('#panel .muted', '4 Go · 1 cœur');
    await modal('restore');
    await key('Escape');
    await state('.solo .state', 'Éteint');
    await action('options');
    await modal('restore');
    await modal('confirm');
    await state('.solo .state', 'En marche');
    await action('options');
    await state('#panel .muted', '8 Go · 4 cœurs');
    await modal('snapshot');
    await modal('capture');
    await loc('#panel').waitFor({ state: 'hidden' });
  });
  await test('Guide, test temporaire et sélection', async () => {
    await view(4);
    await action('test');
    await modal('trial');
    await state('#dialogTitle', 'PC de test en marche');
    await click('#panel .primary[data-do="close"]');
    await action('choose');
    await modal('options', 1);
    await modal('toggle');
    await state('#panel .state', 'En marche');
    await modal('snapshot');
    await modal('stop');
    await modal('restore');
    await modal('confirm');
    await state('#panel .state', 'En marche');
    await modal('close');
    await action('create');
    await loc('#n').fill('PC étudiant');
    await key('Enter');
    await state('#dialogTitle', 'PC étudiant');
    await modal('close');
    await view(5);
    await state('.widget h1', 'PC étudiant');
  });
  await test('Réduction, démarrage, retour et réinitialisation', async () => {
    await view(5);
    await action('choose');
    await modal('select', 1);
    await state('.widget h1', 'Ubuntu');
    await action('shrink');
    await loc('.widget.small').waitFor();
    await action('toggle');
    await action('expand');
    await state('.widget .state', 'En marche');
    await action('shrink');
    await click('#sim button');
    await state('.widget .state', 'Éteint');
    await state('.widget h1', 'Windows 11');
  });
  await test('Nom long et largeur des cinq vues', async () => {
    await action('create');
    await loc('#n').fill('W'.repeat(30));
    await click('#config .primary');
    for (let n = 1; n <= 5; n++) await view(n);
    await action('shrink');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      'débordement réduit',
    );
  });
  await page.close();
}
try {
  await Promise.all([run(1366, 768), run(390, 844)]);
} finally {
  await browser.close();
}
if (failures.length) {
  console.error('Échecs', failures);
  process.exitCode = 1;
}
