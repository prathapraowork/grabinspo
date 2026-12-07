import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = process.cwd();
const source = resolve(root, 'node_modules/gif.js/dist/gif.worker.js');
const destination = resolve(root, 'public/vendor/gif.worker.js');
mkdirSync(dirname(destination), { recursive: true });
copyFileSync(source, destination);
console.log('[GrabInspo] GIF worker copied to public/vendor/gif.worker.js');
