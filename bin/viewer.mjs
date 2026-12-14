import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from '../src/knolo.mjs';
import { loadEvidence } from '../src/evidence.mjs';

const read = (file) => readFile(join(root, file), 'utf8');
const evidence = await loadEvidence();
for (const r of Object.values(evidence.references)) {
  const [title, ...text] = (await read(r.source)).trim().split(/\n\n+/);
  r.title = title.slice(2);
  r.text = text.slice(0, -1).join('\n\n');
}
const data = JSON.stringify(evidence).replaceAll('<', '\\u003c');
const parts = {
  STYLES: await read('viewer/style.css'),
  ENGINE: (await read('src/align.mjs')).replace(/^export /gm, ''),
  REFERENCES: 'const evidence = ' + data + ';',
  INTERFACE: await read('viewer/interface.js'),
};
const page = (await read('viewer/layout.html')).replace(
  /\/\*([A-Z]+)\*\//g,
  (_, key) => parts[key],
);
const dest = join(root, 'docs', 'index.html');
if (process.argv.includes('--check')) {
  if (page !== (await read('docs/index.html')))
    throw new Error('Rebuild docs/index.html with npm run viewer');
} else await writeFile(dest, page);
