import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { decide, verifyReport } from '../src/decision.mjs';
import { root, json, save } from '../src/knolo.mjs';

const example = join(root, 'example', 'turn.json');
const input = await json(example);
const reportPath = join(root, 'example', 'report.json');
const report = await json(reportPath);
const cli = (...args) =>
  execFileSync(process.execPath, [join(root, 'bin', 'score.mjs'), example, ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
  });

test('exact report, reproducible witnesses and per-claim Knolo references', async () => {
  const actual = await decide(input, { side: 'reference', index: 1 });
  assert.deepEqual(actual, report);
  assert.equal(await verifyReport(input, actual), true);
  const { selected: s, score, speech, references } = actual;
  assert.equal(s.operation.forced, null);
  assert.equal(s.location.forced, null);
  assert.deepEqual(
    s.witnesses.map((w) => w.path.find((step) => step.ref === 1).op),
    ['equal', 'delete'],
  );
  assert.deepEqual(s.span.delete, [1, 1]);
  assert.equal(s.span.cost, 1);
  assert.equal(speech.decision, 'abstain');
  const rules = new Set(
    [score, speech, s.operation, s.location, s.span].flatMap((claim) => claim.rules),
  );
  assert.deepEqual(rules, new Set(Object.keys(references)));
});

test('one fixed label with uncertain partner, and one fixed substitution', async () => {
  const { selected: a } = await decide(input, { side: 'hypothesis', index: 1 });
  assert.equal(a.operation.forced, 'equal');
  assert.equal(a.location.forced, null);
  assert.deepEqual(
    a.witnesses.map((w) => w.path.find((step) => step.hyp === 1).ref),
    [1, 2],
  );
  const { selected: b } = await decide(input, { side: 'reference', index: 5 });
  assert.equal(b.operation.forced, 'substitute');
  assert.equal(b.location.forced.other, 4);
  assert.equal(b.witnesses.length, 1);
});

test('a changed claim, citation, witness, or input cannot verify', async () => {
  for (const edit of [
    (r) => (r.selected.operation.forced = 'delete'),
    (r) => (r.references.block = r.references.scope),
    (r) => r.selected.witnesses.reverse(),
    (r) => (r.score.distance = 0),
    (r) => (r.speech.decision = 'confirmed'),
  ]) {
    const changed = structuredClone(report);
    edit(changed);
    await assert.rejects(verifyReport(input, changed), /differs/);
  }
  // Same score and same selected word, different other tokens.
  const other = structuredClone(input);
  other.reference[0] = other.hypothesis[0] = 'skip';
  await assert.rejects(verifyReport(other, report), /differs/);
});

test('total and partial empty inputs keep an undefined rate', async () => {
  const { selected, score } = await decide({ reference: [], hypothesis: [] });
  assert.equal(selected, null);
  assert.equal(score.wer, null);
  const { selected: a, score: b } = await decide({ reference: [], hypothesis: ['one'] });
  assert.equal(a.side, 'hypothesis');
  assert.equal(a.operation.forced, 'insert');
  assert.equal(b.wer, null);
  await assert.rejects(decide(input, { side: 'reference', index: 99 }), /zero-based/);
});

test('CLI emits only the requested JSON and fails on changed reports', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ww-report-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  assert.deepEqual(JSON.parse(cli('--index', '1', '--json')), report);
  assert.match(cli('--check', reportPath), /Match/);
  const file = join(dir, 'wrong.json');
  await save(file, { ...report, inputSha256: 'wrong' });
  assert.throws(() => cli('--check', file), /differs/);
  for (const bad of ['1.0', '-1', '0x1', ' ']) {
    assert.throws(
      () => cli('--index', bad),
      (e) => e.status === 1,
    );
  }
});
