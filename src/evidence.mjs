import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { root, json, digest } from './knolo.mjs';
import { RULES } from './rules.mjs';

// The versioned host pins a specific edition of the six cards. Updating a
// rule deliberately requires a host review as well as rebuilding the image.
export const PIN = Object.freeze({
  sha256: '4e3b893103c1d9e11d0b4d7f7a88a80e81920d0004054ea2e48cf78b45cf12db',
  stateRoot: 'sha256-9e8e83e0c38b3c55ec29a5e495c4fd630ed989a1bffb77e911b95aaec51c8542',
});

export async function loadEvidence(dir = root) {
  const file = (name) => join(dir, 'evidence', name);
  const image = await readFile(file('files.v5'));
  assert.deepEqual(await json(file('pin.json')), PIN, 'unexpected pin');
  assert.equal(digest(image), PIN.sha256, 'unexpected image bytes');
  const policy = await json(file('policy.json'));
  const records = await json(file('verification.json'));
  const { objects } = mountKnowledgeImageV5(image);
  assert.equal(objects.length, Object.keys(RULES).length);
  assert.deepEqual(Object.keys(records).sort(), Object.keys(RULES).sort());
  const references = {};
  for (const [name, { query, directive }] of Object.entries(RULES)) {
    const source = 'cards/' + name + '.md';
    const bundle = name + '.receipt.json';
    const bytes = await readFile(file(bundle));
    const data = JSON.parse(bytes);
    const verified = verifyKnoloReceiptBundleV1(data, image);
    const { receipt } = data;
    assert.equal(verified.ok, true);
    assert.equal(verified.decision, 'allow');
    assert.equal(verified.integrity, 'record-and-replay');
    assert.equal(verified.principal, 'box:reader');
    assert.equal(verified.redactedCaller, true);
    assert.equal(verified.byteSha256, PIN.sha256);
    assert.equal(verified.stateRoot, PIN.stateRoot);
    assert.deepEqual(data.policy, policy, 'policy differs from receipt');
    // A valid bundle from another question about this very same pack
    // is still the wrong citation. Bind the query, the result and the text.
    assert.equal(receipt.imageId, 'word-witness');
    assert.equal(receipt.query, query, 'wrong query for ' + name);
    assert.equal(receipt.hitCount, 1);
    const { plan, hits } = receipt.queryResult;
    assert.equal(plan.limit, 1);
    assert.equal(plan.kind, 'chunk');
    assert.deepEqual(plan.textQuery, {
      mode: 'all',
      rank: 'relevance',
      terms: query.split(' ').map((text) => ({ text, phrase: false })),
    });
    const object = objects.find((o) => o.meta?.path === source);
    assert.equal(object?.meta.scope, 'files', 'missing card ' + name);
    const objectId = object.id;
    assert.deepEqual(hits, [{ objectId, kind: 'chunk' }]);
    assert.deepEqual(receipt.authorization.allowedHits, hits);
    assert.deepEqual(receipt.returned, [{ objectId, start: 0, end: object.bytes.length }]);
    const card = (await readFile(join(dir, source), 'utf8')).trim();
    const header = 'source: ' + source + '\nlocator: ' + object.meta.locator + '\n\n';
    assert.equal(
      new TextDecoder('utf-8', { fatal: true }).decode(object.bytes),
      header + card,
      'wrong text for ' + name,
    );
    assert.ok(card.endsWith('Rule `' + directive + '`.'), 'unsupported rule ' + name);
    const bundleSha256 = 'sha256-' + digest(bytes);
    const cite = { version: 'knolo-verified-answer-v1', bundleSha256, pack: data.pack };
    assert.deepEqual(
      records[name],
      { query, objectId, verify: verified, cite },
      'record mismatch for ' + name,
    );
    references[name] = {
      source,
      query,
      directive,
      objectId,
      bundle: 'evidence/' + bundle,
      bundleSha256,
    };
  }
  return { pin: PIN, references };
}
