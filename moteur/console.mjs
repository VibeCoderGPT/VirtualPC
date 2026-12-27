import { mkdir, readFile, unlink, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export class VirtualPCError extends Error {}

const folder = fileURLToPath(new URL('../work/moteur/', import.meta.url));
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const scan = {
  entree: ['1c', '9c'], echap: ['01', '81'], tab: ['0f', '8f'], retour: ['0e', '8e'],
  haut: ['e0', '48', 'e0', 'c8'], bas: ['e0', '50', 'e0', 'd0'],
  gauche: ['e0', '4b', 'e0', 'cb'], droite: ['e0', '4d', 'e0', 'cd'],
  windows: ['e0', '5b', 'e0', 'db'], fin: ['e0', '4f', 'e0', 'cf'],
  debut: ['e0', '47', 'e0', 'c7'], espace: ['39', 'b9'], suppr: ['e0', '53', 'e0', 'd3'],
  'alt+tab': ['38', '0f', '8f', 'b8'], 'alt+f4': ['38', '3e', 'be', 'b8'],
  'ctrl+a': ['1d', '1e', '9e', '9d'], 'ctrl+c': ['1d', '2e', 'ae', '9d'],
  'ctrl+v': ['1d', '2f', 'af', '9d'], 'ctrl+s': ['1d', '1f', '9f', '9d'],
  'ctrl+z': ['1d', '2c', 'ac', '9d'], 'shift+tab': ['2a', '0f', '8f', 'aa']
};
export const keyboardSchema = {
  type: 'object', minProperties: 1, additionalProperties: false,
  properties: {
    texte: { type: 'string', minLength: 1, maxLength: 200, pattern: '^[ -~]+$',
      description: 'Texte ASCII imprimable. Aucun secret ni caractère de contrôle.' },
    touche: { type: 'string', enum: Object.keys(scan), description: 'Une touche, envoyée après le texte éventuel.' }
  }
};

export function validKeyboard(args) {
  return args !== null && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).length > 0 && Object.keys(args).every(key => key === 'texte' || key === 'touche') &&
    (!('texte' in args) || (typeof args.texte === 'string' && /^[ -~]{1,200}$/.test(args.texte))) &&
    (!('touche' in args) || (typeof args.touche === 'string' && Object.hasOwn(scan, args.touche)));
}

export function checkMachineAllowed(machine) {
  if (machine.nom.trim().toLowerCase() === 'windows') {
    throw new VirtualPCError('Toute action est interdite sur la machine personnelle windows.');
  }
}

const pixel = { type: 'integer', minimum: 0, maximum: 65535 };
export const clickSchema = {
  type: 'object', required: ['x', 'y'], additionalProperties: false,
  properties: { x: { ...pixel, description: 'Colonne du pixel depuis zéro.' },
    y: { ...pixel, description: 'Ligne du pixel depuis zéro.' } }
};

export function validClick(args) {
  return args !== null && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).length === 2 && ['x', 'y'].every(key => Object.hasOwn(args, key) &&
      Number.isInteger(args[key]) && args[key] >= pixel.minimum && args[key] <= pixel.maximum);
}

export async function guestClick(id, { x, y }) {
  const binary = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = fileURLToPath(new URL('./clic.ps1', import.meta.url));
  const errors = new Map([
    ['target', 'La machine sélectionnée ou les droits ont changé.'],
    ['state', 'La machine doit être en marche dans une session partagée.'],
    ['position', 'La souris virtuelle ne prend pas en charge les coordonnées absolues.'],
    ['display', 'Le clic nécessite un seul écran actif avec origine en haut à gauche.'],
    ['bounds', 'Les coordonnées dépassent les dimensions actuelles de l’écran invité.']
  ]);
  try {
    const { stdout } = await promisify(execFile)(binary, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-File', script,
      '-VmId', id, '-X', String(x), '-Y', String(y)
    ], { shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 4096 });
    const result = JSON.parse(stdout);
    if (errors.has(result.error)) throw new VirtualPCError(errors.get(result.error));
    if (result.clic !== true || result.x !== x || result.y !== y) throw new Error();
    return result;
  } catch (error) {
    if (error instanceof VirtualPCError) throw error;
    throw new VirtualPCError('Clic non confirmé par VirtualBox. Vérifiez l’écran avant de réessayer.');
  }
}

export async function keyboard(send, args) {
  if (!validKeyboard(args)) throw new VirtualPCError('Utilisez 1 à 200 caractères ASCII imprimables ou une touche autorisée.');
  if (args.texte) await send('keyboardputstring', args.texte);
  if (args.touche) {
    try {
      await send('keyboardputscancode', ...scan[args.touche]);
    } catch (error) {
      if (!args.texte) throw error;
      throw new VirtualPCError('Texte déjà envoyé. Touche non confirmée. Vérifiez l’écran avant de réessayer.');
    }
  }
  return { caracteresEnvoyes: args.texte?.length || 0, touche: args.touche ?? null };
}

// Vérifier la structure des blocs avant d’annoncer une capture au client MCP.
function completePng(image) {
  if (!image.subarray(0, pngHeader.length).equals(pngHeader)) return false;
  let data = false;
  for (let start = pngHeader.length; start + 12 <= image.length;) {
    const size = image.readUInt32BE(start);
    const kind = image.toString('latin1', start + 4, start + 8);
    const end = start + 12 + size;
    if (end > image.length) return false;
    if (start === pngHeader.length && (kind !== 'IHDR' || size !== 13)) return false;
    if (kind === 'IDAT' && size > 0) data = true;
    if (kind === 'IEND') return data && size === 0 && end === image.length;
    start = end;
  }
  return false;
}

export async function capture(send) {
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'temp-' + randomUUID() + '.png');
  try {
    await send('screenshotpng', file, '0');
    const details = await stat(file);
    if (!details.isFile() || details.size > 12 * 1024 * 1024) throw new VirtualPCError('Taille de capture hors limite.');
    const image = await readFile(file);
    if (!completePng(image)) throw new VirtualPCError('Capture PNG incomplète ou invalide.');
    return { image };
  } finally {
    try {
      await unlink(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw new VirtualPCError('Échec du nettoyage de la capture dans work/moteur.');
    }
  }
}
