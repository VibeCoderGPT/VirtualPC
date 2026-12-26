import { readFileSync as read, writeFileSync as write } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const str = (p) => read(p, 'utf8');
const fontRoot = './node_modules/@fontsource-variable/';
const encode = (p, type) => 'data:' + type + ';base64,' + read(p).toString('base64');
const font = (f, name) =>
  '@font-face{font-family:"' +
  name +
  '";font-weight:100 900;font-style:normal;font-display:swap;src:url("' +
  encode(fontRoot + f + '/files/' + f + '-latin-wght-normal.woff2', 'font/woff2') +
  '") format("woff2")}\n/*' +
  str(fontRoot + f + '/LICENSE').replace(/[ \t]+$/gm, '') +
  '*/\n';
const files = ['alpine', 'dune', 'forest'];
const html = str('base.html')
  .replace('/*fonts*/', () => font('geist', 'Geist') + font('dm-sans', 'DM Sans'))
  .replace('/*styles*/', () => str('screen.css'))
  .replace('<!--guide-->', () => str('assistant.html'))
  .replace(
    '/*artwork*/',
    () =>
      'const wallpapers=' +
      JSON.stringify(files.map((p) => encode('../illustrations/' + p + '.svg', 'image/svg+xml'))) +
      ';',
  )
  .replace('/*client*/', () => str('ui.js'));
write('../VirtualPC.html', html);
