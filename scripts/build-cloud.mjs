import { readFile, readdir, writeFile } from 'node:fs/promises';

const files = ['index.html', ...(await readdir(new URL('../dist/assets/', import.meta.url))).map((name) => `assets/${name}`)];
const assets = Object.fromEntries(await Promise.all(files.map(async (file) => [
  file === 'index.html' ? '/' : `/${file}`,
  await readFile(new URL(`../dist/${file}`, import.meta.url), 'utf8'),
])));
await writeFile(new URL('../cloud/assets.generated.js', import.meta.url), `export default ${JSON.stringify(assets)};\n`);
