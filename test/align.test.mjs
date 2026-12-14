import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/align.mjs';

// Independent brute-force oracle. Enumerates even nonminimum paths and has
// neither a distance table nor memoization. Small pairs only.
function oracle(a, b) {
  let best = Infinity,
    paths = [];
  const visit = (i, j, cost, path) => {
    if (i === a.length && j === b.length) {
      if (cost < best) {
        best = cost;
        paths = [];
      }
      if (cost === best) paths.push(path);
      return;
    }
    if (i < a.length) visit(i + 1, j, cost + 1, [...path, { op: 'delete', i, j }]);
    if (j < b.length) visit(i, j + 1, cost + 1, [...path, { op: 'insert', i, j }]);
    if (i < a.length && j < b.length)
      visit(i + 1, j + 1, cost + (a[i] === b[j] ? 0 : 1), [
        ...path,
        { op: a[i] === b[j] ? 'equal' : 'substitute', i, j },
      ]);
  };
  visit(0, 0, 0, []);
  return { best, paths };
}

function pairs(max) {
  const out = [[]];
  for (let n = 1; n <= max; n++)
    for (let i = 0; i < 2 ** n; i++)
      out.push(Array.from({ length: n }, (_, j) => ((i >> j) & 1 ? 'owl' : 'bee')));
  return out;
}
const simplified = (p) =>
  p.map(({ op, i, j }) => ({
    op,
    ref: op === 'insert' ? null : i,
    hyp: op === 'delete' ? null : j,
  }));
const key = (steps) => steps.map((e) => e.op).join(' ');
function verifyPair(reference, hypothesis) {
  const a = analyze({ reference, hypothesis }),
    s = a.summary,
    { best, paths } = oracle(reference, hypothesis);
  assert.equal(s.distance, best);
  assert.equal(s.paths, String(paths.length));
  const all = new Set(paths.map(key));
  for (let i = 0; i < paths.length; i++) assert.ok(all.delete(key(a.pathAt(i))));
  assert.equal(all.size, 0);
  for (const side of ['reference', 'hypothesis']) {
    const dim = side === 'reference' ? 'i' : 'j',
      other = dim === 'i' ? 'j' : 'i';
    const skip = dim === 'i' ? 'insert' : 'delete';
    for (const { index, alternatives, invariant, alignmentFixed, supported } of s[side]) {
      const relevant = paths.map((p) => p.find((h) => h[dim] === index && h.op !== skip));
      const unique = [...new Set(relevant.map((t) => t.op))];
      assert.equal(invariant, unique.length === 1 ? unique[0] : null);
      assert.equal(supported.length, unique.length);
      for (const { op, paths: k } of supported)
        assert.equal(String(relevant.filter((h) => h.op === op).length), k);
      assert.equal(alignmentFixed, new Set(relevant.map((t) => t.op + ' ' + t[other])).size === 1);
      for (const [idx, alt] of alternatives.entries()) {
        const inSet = (e) => e.op === alt.op && e[other] === (alt.other ?? alt.gap);
        assert.equal(String(relevant.filter(inSet).length), alt.paths);
        const { rank, path } = a.witness(side, index, idx);
        assert.deepEqual(a.pathAt(rank), path);
        assert.ok(paths.some((p, i) => inSet(relevant[i]) && key(p) === key(path)));
        assert.deepEqual(simplified(paths.find((p) => key(p) === key(path))), path);
      }
    }
  }
  const ends = [reference.length, hypothesis.length];
  const mandatory = paths[0].filter((e) =>
    paths.every((p) => p.some((h) => e.i === h.i && e.j === h.j)),
  );
  assert.equal(s.blocks.length, mandatory.length);
  for (const [k, z] of s.blocks.entries()) {
    const from = mandatory[k],
      to = mandatory[k + 1] || { i: ends[0], j: ends[1] };
    assert.deepEqual(z.reference, [from.i, to.i]);
    assert.deepEqual(z.hypothesis, [from.j, to.j]);
    const parts = paths.map((path) =>
      path.filter((e) => e.i + e.j >= from.i + from.j && e.i + e.j < to.i + to.j),
    );
    assert.equal(z.paths, String(new Set(parts.map(key)).size));
    for (const op of ['substitute', 'delete', 'insert']) {
      const counts = parts.map((q) => q.filter((e) => e.op === op).length);
      assert.deepEqual(z[op], [Math.min(...counts), Math.max(...counts)]);
    }
    for (const q of parts) assert.equal(q.filter((e) => e.op !== 'equal').length, z.cost);
  }
}

test('all 961 binary pairs through length 4 agree with exhaustive alignments, witnesses and ranges', () => {
  const all = pairs(4);
  for (const ref of all) for (const hyp of all) verifyPair(ref, hyp);
});
test('exact operation may be fixed with an ambiguous partner', () => {
  const { summary: s } = analyze({ reference: ['go'], hypothesis: ['go', 'go'] });
  assert.equal(s.reference[0].invariant, 'equal');
  assert.equal(s.reference[0].alignmentFixed, false);
  assert.equal(s.hypothesis[0].invariant, null);
  assert.deepEqual(s.blocks[0].insert, [1, 1]);
});
test('same cost can have different operation counts', () => {
  const { summary: s } = analyze({ reference: ['oak', 'bay'], hypothesis: ['bay', 'oak'] });
  assert.equal(s.paths, '3');
  assert.deepEqual(s.blocks[0].substitute, [0, 2]);
  assert.deepEqual(s.blocks[0].delete, [0, 1]);
  assert.deepEqual(s.blocks[0].insert, [0, 1]);
});
test('exact counts and random access beyond Number.MAX_SAFE_INTEGER', () => {
  const a = analyze({ reference: Array(100).fill('la'), hypothesis: Array(50).fill('la') });
  assert.equal(a.summary.paths, '100891344545564193334812497256');
  assert.equal(a.summary.reference[23].invariant, null);
  assert.equal(a.pathAt(BigInt(a.summary.paths) - 1n)[0].op, 'delete');
  assert.throws(() => a.pathAt(1e20), /unsafe/);
  assert.throws(() => a.pathAt(a.summary.paths), /outside/);
  assert.throws(() => a.pathAt('1x'), /rank/);
});
test('no hidden tokenization, normalization or WER clamping', () => {
  const a = analyze({ reference: ['é', '猫'], hypothesis: ['e\u0301', '猫'] });
  assert.equal(a.summary.distance, 1);
  assert.deepEqual(analyze({ reference: ['a'], hypothesis: ['q', 'r', 's'] }).summary.wer, {
    numerator: 3,
    denominator: 1,
  });
  const s = analyze({ reference: [], hypothesis: ['a'] }).summary;
  assert.equal(s.wer, null);
  assert.equal(s.distance, 1);
  assert.equal(s.hypothesis[0].invariant, 'insert');
  assert.deepEqual(analyze({ reference: [], hypothesis: [] }).pathAt(), []);
});
test('malformed input never silently changes the score', () => {
  for (const reference of [
    null,
    'words',
    [''],
    ['a b'],
    ['\ud835'],
    [1],
    Array(257).fill('a'),
    new Array(2),
  ])
    assert.throws(() => analyze({ reference, hypothesis: [] }), TypeError);
  assert.throws(
    () => analyze({ reference: [], hypothesis: [] }).witness('reference', 0),
    RangeError,
  );
});
