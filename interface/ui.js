'use strict';
const $ = (s) => document.querySelector(s);
const stage = $('#stage'),
  panel = $('#panel'),
  notice = $('#notice');
const icons = {
  play: '<path fill="currentColor" stroke="none" d="M5.75 4.5a1.75 1.75 0 0 1 2.65-1.48l12 7.5a1.75 1.75 0 0 1 0 2.96l-12 7.5a1.75 1.75 0 0 1-2.65-1.48z"/>',
  pause: '<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  reload: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
  adjust:
    '<path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  more: '<path stroke-width="3.6" d="M5 12h.01M12 12h.01M19 12h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  min: '<path d="M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  pc: '<rect x="2" y="3" width="20" height="15" rx="3"/><path d="M12 18v3m-5 0h10"/>',
  window: '<path d="M2 2h9v9H2zm11 0h9v9h-9zM2 13h9v9H2zm11 0h9v9h-9z" fill="#2581d4" stroke="none"/>',
  linux:
    '<circle cx="12" cy="12" r="10.5" fill="#d64b1b" stroke="none"/><g stroke="white"><circle cx="12" cy="12" r="5.6"/><g fill="white" stroke="#d64b1b"><circle cx="5.8" cy="12" r="2.2"/><circle cx="15.2" cy="6.6" r="2.2"/><circle cx="15.2" cy="17.4" r="2.2"/></g></g>',
  test: '<path d="M9 3h6m-5 0v6l-6 9a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M8 14h8"/>',
  save: '<path d="M4 4a2 2 0 0 1 2-2h10l5 5v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm4-2v7h8V2m1 19v-8H8v8"/>',
  power: '<path d="M12 2v9m-6-6a9 9 0 1 0 12 0"/>',
  layers: '<path d="m2 8 10-5 10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  open: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/>',
  dock: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M15 4v16"/>',
  expand: '<path d="M14 4h6v6M4 14v6h6M4 20l6-6m4-4 6-6"/>',
};
const icon = (k, size = 18) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  icons[k] +
  '</svg>';
const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const names = ['Solo', 'Galerie', 'Liste', 'Guide', 'Mini'];
const initial = () => [
  { name: 'Windows 11', os: 'Windows 11', image: 0, ram: 8, cpu: 4, mode: 'off' },
  { name: 'Ubuntu', os: 'Ubuntu', image: 1, ram: 4, cpu: 2, mode: 'save' },
  { name: 'PC de test', os: 'Windows 11', image: 2, ram: 4, cpu: 2, mode: 'off', test: true },
];
let pcs = initial(),
  active = 0,
  view = 1,
  small = false,
  query = '',
  cursor = 0,
  timer;
const art = (p, cls = 'cover') =>
  '<img draggable="false" alt="" class="' + cls + '" src="' + wallpapers[p.image] + '">';
const mode = (p) => ({ off: 'Éteint', run: 'En marche', save: 'En veille' })[p.mode];
const action = (p) => ({ off: 'Démarrer', run: 'Mettre en veille', save: 'Reprendre' })[p.mode];
const symbol = (p) => (p.mode === 'run' ? 'pause' : 'play');
const state = (p) => '<span class="state ' + p.mode + '">' + mode(p) + '</span>';
const data = (cmd, id = active) => 'data-do="' + cmd + '" data-id="' + id + '"';
const button = (cmd, k, t, cls = 'subtle', id = active) =>
  '<button class="' +
  cls +
  '" ' +
  data(cmd, id) +
  '>' +
  icon(k) +
  (cls === 'iconBtn' ? '' : safe(t)) +
  '</button>';
const ctrl = (cmd, k, label, id = active) =>
  '<button class="iconBtn" ' +
  data(cmd, id) +
  ' title="' +
  safe(label) +
  '" aria-label="' +
  safe(label) +
  '">' +
  icon(k, 20) +
  '</button>';
const toggle = (id = active, cls = 'primary') =>
  button('toggle', symbol(pcs[id]), action(pcs[id]), cls, id);
const more = (i) => ctrl('options', 'more', 'Options de ' + pcs[i].name, i);
const titleSwitch = (p) =>
  '<button data-do="choose" title="Changer de PC">' + safe(p.name) + icon('down', 21) + '</button>';
function feedback(message) {
  clearTimeout(timer);
  notice.textContent = message;
  notice.hidden = false;
  timer = setTimeout(() => (notice.hidden = true), 2300);
}
$('#sim button').innerHTML = icon('reload', 17);
$('nav').innerHTML = names
  .map(
    (n, i) =>
      '<button data-view="' +
      (i + 1) +
      '" title="Interface ' +
      (i + 1) +
      ' · ' +
      n +
      '"><span>' +
      (i + 1) +
      '</span>' +
      n +
      '</button>',
  )
  .join('');
function solo(p) {
  return (
    '<article class="center solo"><div class="focus"><div class="monitor"><div class="bezel ' +
    (p.mode === 'run' ? 'ison' : '') +
    '">' +
    art(p) +
    '</div>' +
    '<svg class="stand" viewBox="0 0 500 57" aria-hidden="true"><path d="M201 0h98l5 34H196z" fill="#c6cbd1"/><path d="M201 0h98l1.5 10h-101z" fill="#aeb4bc"/><path d="M196 34h108l26 12q3 1 3 3H167q0-2 3-3z" fill="#d8dce1"/><path d="M167 49h166q0 5-6 5H173q-6 0-6-5" fill="#a1a9b5"/></svg></div>' +
    '<h1 class="soloName">' +
    titleSwitch(p) +
    '</h1>' +
    state(p) +
    toggle() +
    '<div class="links">' +
    button('create', 'plus', 'Nouveau PC') +
    button('options', 'adjust', 'Options') +
    '</div></div></article>'
  );
}
function gallery() {
  return (
    '<article class="center gallery"><div class="gallery-inner"><div class="row"><h1>Mes PC virtuels</h1>' +
    button('create', 'plus', 'Nouveau PC', 'secondary') +
    '</div><div class="shelf">' +
    pcs
      .map(
        (p, i) =>
          '<div class="tile"><button class="ticket" ' +
          data('toggle', i) +
          ' aria-label="' +
          action(p) +
          ' · ' +
          safe(p.name) +
          '">' +
          art(p) +
          '<span class="play">' +
          icon(symbol(p), 16) +
          action(p) +
          '</span></button><div class="tileLabel"><div class="caption"><strong class="tileName">' +
          safe(p.name) +
          '</strong>' +
          state(p) +
          '</div>' +
          more(i) +
          '</div></div>',
      )
      .join('') +
    '</div></div></article>'
  );
}
const normalize = (s) =>
  s
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const matches = () =>
  pcs
    .map((p, i) => i)
    .filter((i) => normalize(pcs[i].name + ' ' + pcs[i].os).includes(normalize(query.trim())));
function rows() {
  const ids = matches();
  if (!ids.includes(cursor)) cursor = ids[0] ?? -1;
  $('#results').innerHTML =
    ids
      .map((i) => {
        const p = pcs[i];
        return (
          '<div class="entry ' +
          (cursor === i ? 'selected' : '') +
          '" data-entry="' +
          i +
          '"><button class="main" ' +
          data('options', i) +
          ' aria-label="Options de ' +
          safe(p.name) +
          '">' +
          icon(p.test ? 'test' : p.os === 'Ubuntu' ? 'linux' : 'window', 25) +
          '<span class="name">' +
          safe(p.name) +
          state(p) +
          '</span></button>' +
          toggle(i, 'subtle') +
          more(i) +
          '</div>'
        );
      })
      .join('') || '<p class="blank">Aucun PC trouvé.</p>';
}
function list() {
  return (
    '<article class="center"><div class="quick"><div class="quickHeader">' +
    icon('search', 24) +
    '<input id="q" autocomplete="off" placeholder="Rechercher un PC" aria-label="Rechercher un PC" value="' +
    safe(query) +
    '"><kbd class="key">Ctrl K</kbd></div><h1>Mes PC</h1><div id="results"></div><footer>' +
    button('create', 'plus', 'Nouveau PC') +
    '<div><kbd class="key">↑ ↓</kbd> Choisir <kbd class="key">Entrée</kbd> Confirmer</div></footer></div></article>'
  );
}
function mini(p) {
  const content = small
    ? '<h1 class="line"><button data-do="expand" title="Développer">' +
      icon('expand', 16) +
      safe(p.name) +
      '</button><button ' +
      data('toggle') +
      ' class="primary" aria-label="' +
      action(p) +
      '" title="' +
      action(p) +
      '">' +
      icon(symbol(p), 19) +
      '</button></h1>'
    : '<div class="widgetTop row"><span class="line">' +
      icon('dock') +
      'PC secondaire</span>' +
      ctrl('shrink', 'min', 'Réduire') +
      '</div>' +
      '<div class="screen">' +
      art(p) +
      '</div><h1 class="centerName line">' +
      titleSwitch(p) +
      '</h1>' +
      state(p) +
      '<div class="tools">' +
      toggle() +
      '<button title="Options" aria-label="Options" class="secondary" ' +
      data('options') +
      '>' +
      icon('adjust', 22) +
      '</button></div>';
  return (
    '<article class="desk">' +
    art({ image: 2 }, 'wall') +
    '<div class="widget ' +
    (small ? 'small' : '') +
    '">' +
    content +
    '</div></article>'
  );
}
function render() {
  document.documentElement.dataset.view = view;
  document.title = 'VirtualPC · ' + names[view - 1] + ' · Simulation';
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.view === view));
  const current = pcs[active];
  stage.innerHTML = [solo, gallery, list, () => $('#guided').innerHTML, mini][view - 1](current);
  if (view === 3) {
    rows();
    $('#q').addEventListener('input', (e) => {
      query = e.target.value;
      cursor = -1;
      rows();
    });
  }
}
function openView(v) {
  view = Number.isInteger(v) && v > 0 && v < 6 ? v : 1;
  cursor = active;
  query = '';
  notice.hidden = true;
  if (panel.open) panel.close();
  render();
  window.scrollTo(0, 0);
}
function modal(title, content) {
  notice.hidden = true;
  panel.innerHTML =
    '<div class="row"><h2 id="dialogTitle">' +
    safe(title) +
    '</h2>' +
    ctrl('close', 'close', 'Fermer') +
    '</div>' +
    content;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  panel.querySelector('[autofocus],button.item,button.primary')?.focus({ preventScroll: true });
}
function item(cmd, k, title, desc = '', id = active) {
  return (
    '<button class="item" ' +
    data(cmd, id) +
    '>' +
    icon(k, 20) +
    '<span><strong>' +
    safe(title) +
    '</strong>' +
    (desc ? '<small>' + safe(desc) + '</small>' : '') +
    '</span>' +
    icon('right', 16) +
    '</button>'
  );
}
function choose() {
  const guide = view === 4;
  modal(
    guide ? 'Utiliser un PC' : 'Changer de PC',
    '<div class="stack">' +
      pcs
        .map(
          (p, i) =>
            '<button class="item" ' +
            data(guide ? 'options' : 'select', i) +
            (guide ? '' : ' aria-pressed="' + (active === i) + '"') +
            '>' +
            art(p) +
            '<span><strong>' +
            safe(p.name) +
            '</strong><small>' +
            mode(p) +
            '</small></span>' +
            icon(guide || active !== i ? 'right' : 'check') +
            '</button>',
        )
        .join('') +
      '<div class="separate"></div>' +
      item('create', 'plus', 'Créer un PC') +
      '</div>',
  );
}
function options(i) {
  const p = pcs[i];
  modal(
    p.name,
    '<div class="row">' +
      state(p) +
      '<span class="muted">' +
      p.ram +
      ' Go · ' +
      p.cpu +
      ' ' +
      (p.cpu > 1 ? 'cœurs' : 'cœur') +
      '</span></div>' +
      toggle(i) +
      '<div class="separate"></div>' +
      item('edit', 'adjust', 'Réglages', 'Nom, mémoire et processeur', i) +
      item('snapshot', 'save', 'Sauvegarder l’état', 'Garder un point de retour', i) +
      (p.snapshot ? item('restore', 'reload', 'Restaurer l’état', p.snapshot.time, i) : '') +
      (p.mode !== 'off' ? item('stop', 'power', 'Éteindre le PC', '', i) : '') +
      (p.test
        ? '<p class="smallprint">Simulation du mode test. Aucun logiciel ne peut être exécuté ici.</p>'
        : item('test', 'test', 'Tester un logiciel', 'Sur un PC temporaire', i)),
  );
}
function config(i, create) {
  const p = create ? { name: '', os: 'Windows 11', ram: 8, cpu: 4 } : pcs[i];
  const select = (field, values, v, unit = '') =>
    '<select id="' +
    field +
    '">' +
    values
      .map(
        (t) =>
          '<option value="' +
          safe(t) +
          '" ' +
          (v === t ? 'selected' : '') +
          '>' +
          safe(t) +
          unit +
          '</option>',
      )
      .join('') +
    '</select>';
  const hardware =
    '<div class="halves"><label>Mémoire' +
    select('ram', [2, 4, 8, 16], p.ram, ' Go') +
    '</label><label>Processeurs' +
    select('cpu', [1, 2, 4, 6, 8], p.cpu) +
    '</label></div>';
  modal(
    create ? 'Créer un PC' : 'Réglages',
    '<form id="config"><label for="n">Nom du PC</label><input autofocus id="n" required maxlength="30" value="' +
      safe(p.name) +
      '" placeholder="Mon PC">' +
      (create
        ? '<label for="os">Système</label>' +
          select('os', ['Windows 11', 'Ubuntu'], p.os) +
          '<details><summary>Réglages avancés</summary>' +
          hardware +
          '</details>'
        : hardware) +
      '<button type="submit" class="primary">' +
      (create ? 'Créer le PC' : 'Enregistrer') +
      '</button></form>',
  );
  const name = $('#n');
  name.focus();
  name.oninput = () => name.setCustomValidity('');
  if (create)
    $('#os').onchange = (e) => {
      $('#ram').value = e.target.value === 'Ubuntu' ? 4 : 8;
      $('#cpu').value = e.target.value === 'Ubuntu' ? 2 : 4;
    };
  $('#config').onsubmit = (e) => {
    e.preventDefault();
    const value = name.value.trim();
    if (!value || pcs.some((vm, j) => (create || i !== j) && normalize(vm.name) === normalize(value))) {
      name.setCustomValidity(!value ? 'Entre un nom.' : 'Un PC porte déjà ce nom.');
      name.reportValidity();
      return;
    }
    const settings = { name: value, cpu: +$('#cpu').value, ram: +$('#ram').value };
    if (create) {
      const os = $('#os').value;
      pcs.push({ ...settings, os, image: os === 'Ubuntu' ? 1 : 0, mode: 'off' });
      i = pcs.length - 1;
    } else Object.assign(pcs[i], settings);
    active = cursor = i;
    query = '';
    panel.close();
    render();
    if (view === 4) options(i);
    else feedback(create ? 'PC créé dans la simulation.' : 'Réglages enregistrés.');
    if (view === 2) document.querySelectorAll('.tile')[i].scrollIntoView({ block: 'nearest' });
  };
}
function perform(cmd, i) {
  const p = pcs[i];
  if (cmd === 'close') {
    panel.close();
    return;
  }
  if (cmd === 'choose') return choose();
  if (cmd === 'options') return options(i);
  if (cmd === 'edit' || cmd === 'create') return config(i, cmd === 'create');
  if (cmd === 'test') {
    modal(
      'Tester un logiciel',
      '<p>Le PC de test est temporaire. Il démarre sans réseau ni dossier partagé.</p><p class="smallprint">Ici, tout est simulé. Aucun fichier ne sera ouvert.</p>' +
        button('trial', 'play', 'Simuler le test', 'primary'),
    );
    return;
  }
  if (cmd === 'trial')
    return modal(
      'PC de test en marche',
      '<p>Simulation en cours. Fermer cette fenêtre termine la session temporaire.</p>' +
        button('close', 'power', 'Terminer le test', 'primary'),
    );
  if (cmd === 'restore')
    return modal(
      'Restaurer cet état ?',
      '<p>' +
        safe(p.name) +
        ' retrouvera son état du ' +
        safe(p.snapshot.time) +
        '. Les changements simulés depuis seront annulés.</p>' +
        button('confirm', 'reload', 'Restaurer', 'primary', i),
    );
  if (cmd === 'snapshot' && p.snapshot)
    return modal(
      'Remplacer la sauvegarde ?',
      '<p>La sauvegarde précédente de ' +
        safe(p.name) +
        ' sera remplacée.</p>' +
        button('capture', 'save', 'Remplacer', 'primary', i),
    );
  panel.close();
  let message = '';
  if (cmd === 'reset') {
    pcs = initial();
    active = cursor = 0;
    query = '';
    small = false;
    message = 'Exemples réinitialisés.';
  }
  if (cmd === 'select') active = cursor = i;
  if (cmd === 'toggle' || cmd === 'stop') {
    p.mode = cmd === 'stop' ? 'off' : p.mode === 'run' ? 'save' : 'run';
    active = cursor = i;
    message = p.name + ' · ' + mode(p);
  }
  if (cmd === 'shrink' || cmd === 'expand') small = cmd === 'shrink';
  if (cmd === 'snapshot' || cmd === 'capture') {
    p.snapshot = {
      mode: p.mode,
      ram: p.ram,
      cpu: p.cpu,
      time: new Date().toLocaleString('fr-CA', { dateStyle: 'long', timeStyle: 'short' }),
    };
    message = 'État sauvegardé pour ' + p.name + '.';
  }
  if (cmd === 'confirm') {
    const { ram, cpu, mode } = p.snapshot;
    Object.assign(p, { ram, cpu, mode });
    message = 'État restauré pour ' + p.name + '.';
  }
  render();
  if (view === 4 && ['toggle', 'snapshot', 'capture', 'stop', 'confirm'].includes(cmd)) {
    options(i);
    if (!['toggle', 'stop'].includes(cmd)) $('#dialogTitle').textContent = message;
  } else if (message) feedback(message);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.view) {
    location.hash = b.dataset.view;
    return;
  }
  if (b.dataset.do) perform(b.dataset.do, +(b.dataset.id ?? active));
});
panel.addEventListener('click', (e) => {
  const box = panel.getBoundingClientRect();
  if (
    e.target === panel &&
    (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
  )
    panel.close();
});
document.addEventListener('keydown', (e) => {
  if (panel.open) return;
  if (view === 3 && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#q').focus();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.tagName !== 'INPUT' && /^[1-5]$/.test(e.key)) {
    location.hash = e.key;
    return;
  }
  if (view !== 3) return;
  if (e.key === 'Escape') {
    query = '';
    $('#q').value = '';
    rows();
    return;
  }
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    const ids = matches();
    if (!ids.length) return;
    e.preventDefault();
    cursor = ids[(ids.indexOf(cursor) + (e.key === 'ArrowUp' ? -1 : 1) + ids.length) % ids.length];
    rows();
    $('#q').focus({ preventScroll: true });
    $('.entry.selected').scrollIntoView({ block: 'nearest' });
    return;
  }
  if (e.key === 'Enter' && cursor >= 0 && (e.target === $('#q') || e.target === document.body)) {
    e.preventDefault();
    perform('toggle', cursor);
    $('#q').focus();
  }
});
addEventListener('hashchange', () => openView(+location.hash.slice(1)));
openView(+location.hash.slice(1));
