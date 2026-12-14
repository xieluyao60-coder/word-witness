import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { root, json, save } from '../src/knolo.mjs';
import { loadEvidence, PIN } from '../src/evidence.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ww-fixture-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  for (const folder of ['cards', 'evidence']) {
    await cp(join(root, folder), join(dir, folder), { recursive: true });
  }
  return { dir, file: (name) => join(dir, 'evidence', name) };
}

test('the shipped edition yields six different cited objects', async () => {
  const { pin, references } = await loadEvidence();
  assert.deepEqual(pin, PIN);
  const list = Object.values(references);
  assert.equal(new Set(list.map((r) => r.objectId)).size, 6);
  assert.equal(new Set(list.map((r) => r.bundleSha256)).size, 6);
});

test('two individually valid bundles and their matching logs cannot trade places', async (t) => {
  const { dir, file } = await fixture(t);
  const a = file('attribution.receipt.json'),
    b = file('location.receipt.json');
  const image = await readFile(file('files.v5'));
  const left = await readFile(a),
    right = await readFile(b);
  await writeFile(a, right);
  await writeFile(b, left);
  const out = file('verification.json');
  const logs = await json(out);
  [logs.attribution, logs.location] = [logs.location, logs.attribution];
  await save(out, logs);
  for (const path of [a, b]) {
    assert.equal(verifyKnoloReceiptBundleV1(await json(path), image).ok, true);
  }
  await assert.rejects(loadEvidence(dir), /wrong query for attribution/);
});

test('a changed rule outside the image invalidates the local claim', async (t) => {
  const { dir } = await fixture(t);
  await writeFile(join(dir, 'cards', 'scope.md'), 'Pretend the text proves speech.');
  await assert.rejects(loadEvidence(dir), /wrong text for scope/);
});

test('changed image, declared pin, policy, or citation cannot pass', async (t) => {
  const { dir, file } = await fixture(t);
  for (const [name, edit, reason] of [
    ['files.v5', (b) => Buffer.concat([b, Buffer.of(0)]), /unexpected image bytes/],
    ['pin.json', () => '{}', /unexpected pin/],
    ['policy.json', () => '{}', /policy differs/],
    ['block.receipt.json', (b) => b + ' ', /record mismatch for block/],
  ]) {
    const path = file(name),
      original = await readFile(path);
    await writeFile(path, edit(original));
    await assert.rejects(loadEvidence(dir), reason);
    await writeFile(path, original);
  }
});
