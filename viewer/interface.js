const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const draw = (parent, tag, attributes) => {
  const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) item.setAttribute(k, v);
  parent.append(item);
  return item;
};
const demos = [
  [
    'Repeated word',
    'Which “left” went missing?',
    'turn left left by the oak',
    'turn left by the elm',
    'reference',
    1,
  ],
  ['Fixed match', 'Which “go” is the match?', 'we go now', 'we go go now', 'reference', 1],
  [
    'Swapped words',
    'Two changes or two gaps?',
    'a blue kite flew',
    'a kite blue flew',
    'reference',
    1,
  ],
  [
    'Repeated in Chinese',
    'Which “听” matches?',
    '请 听 听 这 首 歌',
    '请 听 这 首 歌',
    'hypothesis',
    1,
  ],
  ['Empty reference', 'Can we report an error rate?', '', 'take a break', 'hypothesis', 1],
  ['Many paths', 'How big can a tie get?', 'go '.repeat(100), 'go '.repeat(50), 'reference', 25],
];
const labels = {
  equal: 'Match',
  substitute: 'Substitution',
  delete: 'Deletion',
  insert: 'Insertion',
};
const split = (line) => (line.trim() ? line.trim().split(/\s+/u) : []);
const sides = ['reference', 'hypothesis'];
const plural = (n, what) => String(n) + ' ' + what + (String(n) === '1' ? '' : 's');
const range = ([a, b]) => (a === b ? String(a) : a + '–' + b);
const interval = ([a, b]) => '[' + a + ', ' + b + ')';
const choice = $('examples');
let engine, summary, side, index, rank;
function load(title, ref, hyp, which, i) {
  engine = analyze({ reference: split(ref), hypothesis: split(hyp) });
  summary = engine.summary;
  rank = 0n;
  side = which ?? (summary.reference.length ? 'reference' : 'hypothesis');
  index = i ?? 0;
  $('question').textContent = title;
  $('ref').value = ref;
  $('hyp').value = hyp;
  const { distance, wer, paths } = summary;
  $('metrics').replaceChildren();
  for (const [label, value] of [
    ['Edits', distance],
    ['Word error rate', wer ? wer.numerator + ' / ' + wer.denominator : 'Undefined'],
    ['Optimal paths', paths],
  ]) {
    const metric = el('div', 'metric');
    metric.append(el('span', '', label), el('b', '', value));
    $('metrics').append(metric);
  }
  $('graph').scrollLeft = 0;
  refresh(true);
}

function diagram(path, center) {
  const graph = $('graph'),
    width = graph.clientWidth;
  const previous = graph.scrollLeft;
  const focus = graph.contains(document.activeElement) && document.activeElement !== graph;
  const compact = width < 680;
  const padding = compact ? 64 : 131;
  const n = Math.max(1, summary.reference.length, summary.hypothesis.length);
  const spacing = Math.max(compact ? 72 : 103, Math.min(158, (width - padding - 23) / n));
  const size = Math.max(width, Math.ceil(n * spacing + padding + 23));
  const middle = padding + (size - padding - 23) / 2;
  const x = (which, i) => middle + spacing * (i - (summary[which].length - 1) / 2);
  const board = el('div', 'diagram');
  board.style.width = size + 'px';
  const svg = draw(board, 'svg', { width: size, height: 224, 'aria-hidden': 'true' });
  const positions = { reference: [], hypothesis: [] };
  const active = summary[side][index];
  let ri = 0,
    hi = 0;
  const edges = path.map(({ op, ref, hyp }) => {
    const segment = { op, ref, hyp, ri, hi };
    if (ref !== null) positions.reference[ri++] = segment;
    if (hyp !== null) positions.hypothesis[hi++] = segment;
    return segment;
  });
  // Draw a gap at the actual boundary between adjacent token centres.
  function link({ op, ref, hyp, ri, hi }, muted = false) {
    const a = x('reference', ref ?? ri - 0.5),
      b = x('hypothesis', hyp ?? hi - 0.5);
    const y1 = ref === null ? 71 : 68,
      y2 = hyp === null ? 153 : 156;
    const klass = muted ? 'possible' : ['equal', 'substitute'].includes(op) ? op : 'gap';
    draw(svg, 'path', {
      d: 'M' + a + ' ' + y1 + ' C' + a + ' 113 ' + b + ' 111 ' + b + ' ' + y2,
      class: 'curve ' + klass,
    });
    if (ref === null || hyp === null) {
      draw(svg, 'circle', {
        cx: ref === null ? a : b,
        cy: ref === null ? y1 : y2,
        r: 5,
        class: 'gapmark',
      });
    }
  }
  const here = positions[side][index];
  const matches = (alt) =>
    here &&
    alt.op === here.op &&
    (side === 'reference' ? here.hi : here.ri) === (alt.other ?? alt.gap);
  for (const alt of active?.alternatives ?? []) {
    if (matches(alt)) continue;
    const isRef = side === 'reference',
      other = alt.other ?? alt.gap;
    link(
      {
        op: alt.op,
        ref: isRef ? index : alt.other,
        hyp: isRef ? alt.other : index,
        ri: isRef ? index : other,
        hi: isRef ? other : index,
      },
      true,
    );
  }
  for (const e of edges) link(e);
  let selected;
  for (const which of sides) {
    const top = which === 'reference' ? 27 : 153;
    const label = el('div', 'side', compact ? which.slice(0, 3) : which);
    label.style.top = top + 'px';
    board.append(label);
    if (!summary[which].length) {
      const empty = el('span', 'emptyrow', '∅');
      empty.style.top = top + 6 + 'px';
      empty.style.left = middle + 10 + 'px';
      board.append(empty);
    }
    for (const t of summary[which]) {
      const { op } = positions[which][t.index];
      const left = x(which, t.index) + 'px';
      const on = side === which && index === t.index;
      const button = el(
        'button',
        'word ' + (['insert', 'delete'].includes(op) ? 'gap' : op),
        t.token,
      );
      button.dir = 'auto';
      button.title = which + ' ' + t.index + ' · ' + t.token + ' · ' + labels[op];
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(on));
      Object.assign(button.style, {
        top: top + 'px',
        left,
        width: Math.min(117, spacing * 0.8) + 'px',
      });
      button.onclick = () => {
        index = t.index;
        side = which;
        refresh(false);
      };
      const number = el('span', 'wordIndex', t.index);
      number.setAttribute('aria-hidden', 'true');
      Object.assign(number.style, { top: (which === 'reference' ? 6 : 203) + 'px', left });
      board.append(button, number);
      if (on) selected = button;
    }
  }
  graph.replaceChildren(board);
  graph.scrollLeft = center && active ? x(side, index) - width / 2 : previous;
  if (focus) selected?.focus({ preventScroll: true });
  return matches;
}

function refresh(center = false) {
  const path = engine.pathAt(rank);
  const current = diagram(path, center);
  $('counter').textContent = 'Path ' + (rank + 1n) + ' of ' + summary.paths;
  $('prev').disabled = $('next').disabled = summary.paths === '1';
  const item = summary[side][index];
  const choices = $('alternatives'),
    ranges = $('ranges');
  const focused = choices.contains(document.activeElement);
  const scroll = choices.scrollTop;
  choices.replaceChildren();
  ranges.replaceChildren();
  if (!item) {
    $('tokenTitle').textContent = 'Empty pair';
    $('claim').textContent = 'No token to inspect';
    $('why').textContent = 'The empty alignment costs zero. WER has a zero denominator.';
    $('spanTitle').textContent = 'No spans';
    $('span').textContent = 'Edit either text to add a word.';
    return;
  }
  $('tokenTitle').textContent = side + ' [' + index + '] · “' + item.token + '”';
  const fixed = item.alignmentFixed;
  $('claim').textContent = !item.invariant
    ? 'The operation is uncertain'
    : !fixed
      ? labels[item.invariant] + ' is certain, location varies'
      : labels[item.invariant] + ' on every path';
  $('why').textContent = !item.invariant
    ? 'Equally good paths disagree about this word. Pick a link below to see a witness.'
    : !fixed
      ? 'Every path agrees on a ' +
        labels[item.invariant].toLowerCase() +
        '. Select a link to compare locations.'
      : 'All minimum-edit paths place this word at the same link.';
  for (const [i, alt] of item.alternatives.entries()) {
    const name =
      labels[alt.op] +
      ' · ' +
      (alt.other === null
        ? 'gap ' + alt.gap
        : (side === 'reference' ? 'hyp ' : 'ref ') + alt.other);
    const button = el('button', '', name + ' · ' + plural(alt.paths, 'path'));
    const on = current(alt);
    button.setAttribute('aria-pressed', String(on));
    button.title = plural(alt.paths, 'path') + ' use this link';
    button.setAttribute('aria-label', name + ' on ' + plural(alt.paths, 'path'));
    button.onclick = () => {
      rank = BigInt(engine.witness(side, index, i).rank);
      refresh(true);
    };
    choices.append(button);
    if (focused && on) button.focus({ preventScroll: true });
  }
  if (focused) choices.scrollTop = scroll;
  const block = summary.blocks.find((b) => b[side][0] <= index && index < b[side][1]);
  $('spanTitle').textContent = plural(block.cost, 'edit') + ' in this span';
  $('span').textContent =
    'Reference ' +
    interval(block.reference) +
    ' · Hypothesis ' +
    interval(block.hypothesis) +
    '. ' +
    plural(block.paths, 'local path') +
    '.';
  for (const op of ['delete', 'insert', 'substitute']) {
    const pill = el('span', '', labels[op] + 's ');
    pill.append(el('b', '', range(block[op])));
    ranges.append(pill);
  }
  if (block.substitute[0] !== block.substitute[1]) {
    ranges.append(
      el('p', '', 'Each range gives separate endpoints. Some combinations are impossible.'),
    );
  }
}

function editing(value) {
  $('edit').hidden = !value;
  $('editText').setAttribute('aria-expanded', String(value));
  $('error').textContent = '';
  if (value) $('ref').focus();
}
demos.forEach(([label], i) => choice.add(new Option(label, String(i))));
const custom = new Option('Custom text', 'custom');
choice.add(custom);
choice.onchange = () => {
  if (choice.value === 'custom') {
    editing(true);
    return;
  }
  editing(false);
  load(...demos[Number(choice.value)].slice(1));
};
$('editText').onclick = () => editing($('edit').hidden);
$('edit').onsubmit = (event) => {
  event.preventDefault();
  try {
    load('What can the text tell us?', $('ref').value, $('hyp').value);
    choice.value = 'custom';
    editing(false);
  } catch (e) {
    $('error').textContent = e.message;
  }
};
for (const [id, step] of [
  ['prev', -1n],
  ['next', 1n],
]) {
  $(id).onclick = () => {
    const limit = BigInt(summary.paths);
    rank = (rank + step + limit) % limit;
    refresh();
  };
}
for (const r of Object.values(evidence.references)) {
  const card = el('article');
  card.append(
    el('strong', '', r.title),
    el('p', '', r.text),
    el('code', '', r.bundle + '\n' + r.bundleSha256),
  );
  $('cards').append(card);
}
$('root').textContent = 'Pinned state root · ' + evidence.pin.stateRoot;
let resize;
window.addEventListener('resize', () => {
  clearTimeout(resize);
  resize = setTimeout(() => refresh(true), 80);
});
load(...demos[0].slice(1));
