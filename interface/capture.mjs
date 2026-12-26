import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync as read, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const samples = [
    [1440, 900],
    [768, 890],
    [390, 806],
    [1280, 740],
    [360, 760],
    [1024, 768],
  ];
  mkdirSync('../work/captures', { recursive: true });
  const problems = [];
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.on('pageerror', (error) => problems.push(String(error)));
  for (const [width, height] of samples) {
    await page.setViewportSize({ width, height });
    for (let i = 1; i <= 5; i++) {
      await page.goto(pathToFileURL(resolve('../VirtualPC.html')).href + '#' + i);
      await page.waitForSelector('html[data-view="' + i + '"] h1');
      const output = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((x) => x.decode()));
        return {
          vw: document.documentElement.scrollWidth,
          vh: document.documentElement.scrollHeight,
          title: document.querySelector('h1').textContent,
          issues: [...document.querySelectorAll('button,h1')]
            .filter(
              (n) =>
                n.scrollWidth > n.clientWidth + 2 || n.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((n) => n.textContent),
        };
      });
      console.log(i, width, output.vw, output.vh, output.title);
      if (output.issues.length || output.vw > width) problems.push({ i, width, output });
      if ([1440, 768, 390, 1280].includes(width))
        await page.screenshot({ path: '../work/captures/' + width + '-' + i + '.png', fullPage: true });
    }
  }
  console.log('Anomalies', problems);
  if (problems.length) process.exitCode = 1;
} finally {
  await browser.close();
}
