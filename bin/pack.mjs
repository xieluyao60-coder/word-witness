import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isolated, withServer, root, pack, json, save, digest } from '../src/knolo.mjs';
import { RULES } from '../src/rules.mjs';

const replay = process.argv.slice(2).includes('--check');
const imageId = 'word-witness';
await isolated(async (session) => {
  const { home, call } = session;
  const here = (...s) => join(home, ...s);
  const staging = here('public'),
    config = here('box.json');
  for (const key of ['empty', 'managed', 'cards', 'public']) await mkdir(here(key));
  for (const name of Object.keys(RULES)) {
    const file = name + '.md';
    await copyFile(join(root, 'cards', file), here('cards', file));
  }
  call(
    'box',
    'init',
    '--config',
    config,
    '--agent',
    'word-witness',
    '--files',
    here('cards'),
    '--skills',
    here('empty'),
    '--managed-skills',
    here('managed'),
  );
  const { scopes, output } = await json(config);
  assert.deepEqual(scopes.memory.roots, []);
  assert.deepEqual(scopes.transcripts.roots, []);
  call('box', 'build', '--config', config);
  const pins = await json(join(output, 'pins.json'));
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  const { sha256, stateRoot } = pins.scopes.files;
  call(
    'box',
    'export',
    '--config',
    config,
    '--out',
    staging,
    '--license',
    'Apache-2.0',
    '--scope',
    'files',
  );
  const image = join(staging, 'files.v5');
  const bytes = await readFile(image);
  assert.equal(digest(bytes), sha256);
  await copyFile(join(output, 'policy.json'), join(staging, 'policy.json'));
  await save(join(staging, 'pin.json'), { sha256, stateRoot });
  call('cli', 'verify', image);
  const mount = here('mount.json');
  call(
    'cli',
    'mount',
    'add',
    'sha256:' + sha256,
    '--path',
    image,
    '--policy',
    join(staging, 'policy.json'),
    '--config',
    mount,
    '--id',
    imageId,
    '--agent',
    'local-scorer',
    '--audit-dir',
    here('audit'),
  );

  const records = {};
  await withServer(session, async (tool) => {
    const status = await tool('knolo_verify', { imageId });
    assert.equal(status.results[0].valid, true);
    assert.equal(status.results[0].stateRoot, stateRoot);
    for (const [name, { query, directive }] of Object.entries(RULES)) {
      const result = await tool('knolo_search', { query, imageIds: [imageId], limit: 1 });
      const hit = result.hits[0];
      assert.equal(hit?.stateRoot, stateRoot, 'missing search hit for ' + name);
      const { objectId } = hit;
      const { content } = await tool('knolo_get', { objectId, imageId, stateRoot });
      const card = (await readFile(here('cards', name + '.md'), 'utf8')).trim();
      assert.ok(content.includes(card) && content.includes(directive), 'wrong card for ' + name);
      const { receiptId } = result.receipts[0];
      const out = join(staging, name + '.receipt.json');
      call('cli', 'receipt', 'export', receiptId, '--config', mount, '--redact', '--out', out);
      const verify = JSON.parse(call('cli', 'receipt', 'verify', out, '--pack', image));
      const cite = JSON.parse(call('cli', 'receipt', 'cite', out, '--pack', image));
      assert.equal(verify.ok, true);
      assert.equal(verify.redactedCaller, true);
      assert.equal(verify.integrity, 'record-and-replay');
      assert.equal(cite.bundleSha256, 'sha256-' + digest(await readFile(out)));
      records[name] = { query, objectId, verify, cite };
      console.log(name, verify.integrity, cite.bundleSha256);
    }
  });
  await save(join(staging, 'verification.json'), records);
  // Copy a closed list. Box publisher/receiver configs and MCP logs stay local.
  const files = [
    'files.v5',
    'policy.json',
    'pin.json',
    'verification.json',
    ...Object.keys(RULES).map((k) => k + '.receipt.json'),
  ];
  for (const f of files) {
    const data = await readFile(join(staging, f));
    if (data.includes(home) || data.includes(root)) throw new Error('machine path in ' + f);
  }
  if (replay) {
    const original = await json(join(pack, 'verification.json'));
    assert.deepEqual(await json(join(pack, 'pin.json')), { sha256, stateRoot });
    assert.deepEqual(await readFile(join(pack, 'files.v5')), bytes);
    assert.deepEqual(
      await json(join(pack, 'policy.json')),
      await json(join(staging, 'policy.json')),
    );
    for (const name of Object.keys(RULES)) {
      const a = original[name],
        b = records[name];
      assert.equal(a.objectId, b.objectId);
      assert.equal(a.query, b.query);
      assert.deepEqual(a.cite.pack, b.cite.pack);
      const read = async (dir) =>
        (await json(join(dir, name + '.receipt.json'))).receipt.queryResult;
      assert.deepEqual(await read(staging), await read(pack));
    }
    console.log('Rebuilt the same image and reproduced all six query results.');
  } else {
    await mkdir(join(root, '.local'), { recursive: true });
    const fresh = await mkdtemp(join(root, '.local', 'edition-'));
    for (const file of files) await copyFile(join(staging, file), join(fresh, file));
    console.log('Wrote a new edition to', fresh);
  }
  console.log({ sha256, stateRoot });
});
