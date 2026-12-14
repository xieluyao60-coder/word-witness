/**
 * Exact unit-cost token alignment. Zero-based indices, half-open spans.
 * No slicing into words here. The host owns tokenization and normalization.
 */
export const LIMIT = 256;
const names = ['equal', 'substitute', 'delete', 'insert'];

function checked(tokens, field) {
  if (!Array.isArray(tokens) || tokens.length > LIMIT) {
    throw new TypeError(field + ' must be an array of at most ' + LIMIT + ' tokens');
  }
  const copy = Array.from(tokens);
  for (const t of copy) {
    if (typeof t !== 'string' || !t || t.length > 256 || /\s/u.test(t) || !t.isWellFormed()) {
      throw new TypeError(
        field + ' requires nonempty Unicode tokens without whitespace, up to 256 UTF-16 units each',
      );
    }
  }
  return copy;
}

function integerRank(raw, total) {
  if (typeof raw === 'number' && !Number.isSafeInteger(raw)) throw new RangeError('unsafe rank');
  if (
    !['bigint', 'number', 'string'].includes(typeof raw) ||
    !/^(0|[1-9]\d{0,255})$/.test(String(raw))
  ) {
    throw new RangeError('use a zero-based integer rank');
  }
  const rank = BigInt(raw);
  if (rank >= total) throw new RangeError('rank is outside the optimal paths');
  return rank;
}

/**
 * A vertex (i,j) is a pair of consumed prefix lengths. Count optimal prefixes
 * in row-major order and optimal suffixes in reverse order. Only exact ties
 * contribute, including ties between equal-token matches and gaps.
 */
export function analyze(input) {
  const ref = checked(input?.reference, 'reference');
  const hyp = checked(input?.hypothesis, 'hypothesis');
  const n = ref.length,
    m = hyp.length,
    stride = m + 1,
    end = (n + 1) * stride - 1;
  const cells = end + 1;
  const fwd = new Uint16Array(cells).fill(0xffff);
  const rev = new Uint16Array(cells).fill(0xffff);
  const prefixes = Array(cells).fill(0n),
    suffixes = Array(cells).fill(0n);
  const next = Array.from({ length: cells }, () => []);
  const iOf = (v) => Math.floor(v / stride);
  const jOf = (v) => v % stride;
  function edge(v, w, op) {
    const price = op === 'equal' ? 0 : 1;
    next[v].push({ from: v, to: w, op, price });
    const d = fwd[v] + price;
    if (d < fwd[w]) {
      fwd[w] = d;
      prefixes[w] = 0n;
    }
    if (d === fwd[w]) prefixes[w] += prefixes[v];
  }
  fwd[0] = 0;
  prefixes[0] = 1n;
  for (let v = 0; v < end; v++) {
    const i = iOf(v),
      j = jOf(v);
    if (i < n && j < m) edge(v, v + stride + 1, ref[i] === hyp[j] ? 'equal' : 'substitute');
    if (i < n) edge(v, v + stride, 'delete');
    if (j < m) edge(v, v + 1, 'insert');
  }

  const distance = fwd[end],
    count = prefixes[end];
  const minSubs = new Uint16Array(cells).fill(0xffff),
    maxSubs = new Uint16Array(cells);
  const predecessor = new Int32Array(cells).fill(-1);
  minSubs[end] = 0;
  rev[end] = 0;
  suffixes[end] = 1n;
  for (let v = end - 1; v >= 0; v--) {
    for (const { to, price } of next[v]) {
      const d = price + rev[to];
      if (d < rev[v]) {
        rev[v] = d;
        suffixes[v] = 0n;
      }
      if (d === rev[v]) suffixes[v] += suffixes[to];
    }
    next[v] = next[v].filter((e) => fwd[v] + e.price + rev[e.to] === distance);
    for (const { to, op } of next[v]) {
      const s = Number(op === 'substitute');
      minSubs[v] = Math.min(minSubs[v], s + minSubs[to]);
      maxSubs[v] = Math.max(maxSubs[v], s + maxSubs[to]);
      predecessor[to] = v;
    }
  }
  if (suffixes[0] !== count || rev[0] !== distance) throw new Error('alignment count mismatch');

  // For each edge, concatenate any shortest prefix, this edge, and any
  // shortest suffix. Every alignment consumes each token exactly once.
  const byRef = ref.map(() => []),
    byHyp = hyp.map(() => []);
  const anchors = [];
  for (let v = 0; v <= end; v++) {
    if (fwd[v] + rev[v] === distance && prefixes[v] * suffixes[v] === count) anchors.push(v);
    for (const e of next[v]) {
      if (e.op !== 'insert') byRef[iOf(v)].push(e);
      if (e.op !== 'delete') byHyp[jOf(v)].push(e);
    }
  }
  function explain(edges, side, k) {
    const ops = new Map();
    const alternatives = edges.map(({ from, to, op }) => {
      const ways = prefixes[from] * suffixes[to];
      ops.set(op, (ops.get(op) ?? 0n) + ways);
      const gap = op === 'delete' || op === 'insert';
      const at = side === 'reference' ? jOf(from) : iOf(from);
      return { op, other: gap ? null : at, gap: gap ? at : null, paths: String(ways) };
    });
    if ([...ops.values()].reduce((a, b) => a + b, 0n) !== count)
      throw new Error('support mismatch');
    const invariant = ops.size === 1 ? [...ops.keys()][0] : null;
    const supported = names
      .filter((op) => ops.has(op))
      .map((op) => ({ op, paths: String(ops.get(op)) }));
    return {
      index: k,
      token: side === 'reference' ? ref[k] : hyp[k],
      invariant,
      alignmentFixed: alternatives.length === 1,
      supported,
      alternatives,
    };
  }

  // Between consecutive mandatory vertices, total error cost is fixed.
  // Solve S+D+I=cost and D-I=delta using the attainable extrema of S.
  const blocks = [];
  for (let z = 1; z < anchors.length; z++) {
    const a = anchors[z - 1],
      b = anchors[z];
    const lo = minSubs[a] - minSubs[b],
      hi = maxSubs[a] - maxSubs[b];
    const cost = fwd[b] - fwd[a],
      delta = iOf(b) - iOf(a) - (jOf(b) - jOf(a));
    blocks.push({
      reference: [iOf(a), iOf(b)],
      hypothesis: [jOf(a), jOf(b)],
      paths: String(prefixes[b] / prefixes[a]),
      cost,
      substitute: [lo, hi],
      delete: [(cost - hi + delta) / 2, (cost - lo + delta) / 2],
      insert: [(cost - hi - delta) / 2, (cost - lo - delta) / 2],
    });
  }
  const summary = {
    profile: 'tokens-exact-unit-v1',
    distance,
    words: n,
    wer: n ? { numerator: distance, denominator: n } : null,
    paths: String(count),
    reference: byRef.map((e, i) => explain(e, 'reference', i)),
    hypothesis: byHyp.map((e, j) => explain(e, 'hypothesis', j)),
    blocks,
  };
  function describe({ op, from }) {
    return { op, ref: op === 'insert' ? null : iOf(from), hyp: op === 'delete' ? null : jOf(from) };
  }
  // The order only affects the display, never the verdict.
  function pathAt(raw = 0n) {
    let rank = integerRank(raw, count),
      v = 0;
    const path = [];
    while (v !== end) {
      for (const e of next[v]) {
        if (rank < suffixes[e.to]) {
          path.push(describe(e));
          v = e.to;
          break;
        }
        rank -= suffixes[e.to];
      }
    }
    return path;
  }
  // Pick an entire path constrained to pass through one support edge.
  function witness(side, index, alternative = 0) {
    if (
      !['reference', 'hypothesis'].includes(side) ||
      !Number.isInteger(index) ||
      !Number.isInteger(alternative)
    ) {
      throw new RangeError('expected a side and two zero-based indices');
    }
    const e = (side === 'reference' ? byRef : byHyp)[index]?.[alternative];
    if (!e) throw new RangeError('no such witness');
    let v = e.from;
    const route = [e];
    while (v !== 0) {
      const u = predecessor[v];
      route.push(next[u].find((h) => h.to === v));
      v = u;
    }
    route.reverse();
    v = e.to;
    while (v !== end) {
      const h = next[v][0];
      route.push(h);
      v = h.to;
    }
    let rank = 0n;
    for (const h of route) {
      for (const a of next[h.from]) {
        if (a === h) break;
        rank += suffixes[a.to];
      }
    }
    return { rank: String(rank), path: route.map(describe) };
  }
  return { summary, pathAt, witness };
}
