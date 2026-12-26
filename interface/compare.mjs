import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const previews = [
  ['Solo', 'Un PC au premier plan'],
  ['Galerie', 'Un paysage par machine'],
  ['Liste', 'Au clavier'],
  ['Guide', 'Par tâche'],
  ['Mini', 'Sur le côté'],
];
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 740 },
    reducedMotion: 'reduce',
  });
  const tiles = [];
  for (const [index, [title, detail]] of previews.entries()) {
    if (index === 2) await page.setViewportSize({ width: 900, height: 543 });
    await page.goto(new URL('../VirtualPC.html#' + (index + 1), import.meta.url).href);
    await page.locator('html[data-view="' + (index + 1) + '"] #stage h1').waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, (im) => im.decode()));
    });
    const pic = await page.locator('#stage').screenshot();
    tiles.push(
      '<section><h2><b>' +
        (index + 1) +
        '</b> ' +
        title +
        '<small>' +
        detail +
        '</small></h2><img alt="" src="data:image/png;base64,' +
        pic.toString('base64') +
        '"></section>',
    );
  }
  const font = readFileSync(
    new URL(
      './node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
      import.meta.url,
    ),
  ).toString('base64');
  const board = await browser.newPage({ viewport: { width: 1600, height: 820 }, deviceScaleFactor: 1 });
  await board.setContent(
    '<!doctype html><html lang="fr-CA"><meta charset="utf-8"><style>@font-face{font-family:G;font-weight:100 900;src:url(data:font/woff2;base64,' +
      font +
      ')}*{box-sizing:border-box}body{background:#fff;color:#18191c;font:20px G;margin:0;padding:28px 36px 36px;display:grid;grid-template-columns:repeat(6,1fr);gap:28px}section{grid-column:span 2;min-width:0}section:nth-child(-n+2){grid-column:span 3}h2{font-size:27px;font-weight:610;letter-spacing:-.04em;display:flex;gap:11px;line-height:1.25;align-items:center;margin:0 0 15px}b{font-weight:550;font-size:18px;width:32px;height:32px;display:grid;place-items:center;color:white;border-radius:21px;background:#18191c}small{margin-left:auto;color:#535b64;font-size:19px;font-weight:400;letter-spacing:-.015em}img{display:block;width:100%;border-radius:14px}</style><body>' +
      tiles.join('') +
      '</body></html>',
  );
  await board.evaluate(() => document.fonts.ready);
  await board.screenshot({
    path: fileURLToPath(new URL('../VirtualPC-Apercu.png', import.meta.url)),
    fullPage: true,
  });
} finally {
  await browser.close();
}
