import { isDeepStrictEqual } from 'node:util';
import { analyze } from './align.mjs';
import { loadEvidence } from './evidence.mjs';
import { digest } from './knolo.mjs';

const reportVersion = 'word-witness-v1';
const sides = ['reference', 'hypothesis'];

// Keep the data outside the public pack. A report contains a selected
// token, ranks, indices, and a digest, so treat it as private by default.
export async function decide(input, selection, dir) {
  const { pin, references } = await loadEvidence(dir);
  const { summary, witness } = analyze(input);
  const { reference, hypothesis, words, profile, wer, paths, distance, blocks } = summary;
  const inputSha256 = digest(
    JSON.stringify([reference.map((x) => x.token), hypothesis.map((x) => x.token)]),
  );
  const report = {
    version: reportVersion,
    inputSha256,
    score: { profile, distance, words, wer, paths, rules: ['profile', 'support'] },
    selected: null,
    speech: { decision: 'abstain', reason: 'Only text was compared.', rules: ['scope'] },
    pin,
    references,
  };
  if (!selection && !reference.length && !hypothesis.length) return report;
  const { side, index } = selection ?? {
    side: reference.length ? 'reference' : 'hypothesis',
    index: 0,
  };
  if (!sides.includes(side) || !Number.isInteger(index) || !summary[side][index]) {
    throw new RangeError('select a reference or hypothesis token by zero-based index');
  }
  const item = summary[side][index];
  const block = blocks.find((b) => b[side][0] <= index && index < b[side][1]);
  const examples = [witness(side, index, 0)];
  // If the label varies, the counterexample must disagree on the label.
  // Otherwise show why an invariant operation may still lack a fixed link.
  if (!item.alignmentFixed) {
    const other = item.invariant
      ? 1
      : item.alternatives.findIndex((a) => a.op !== item.alternatives[0].op);
    examples.push(witness(side, index, other));
  }
  report.selected = {
    side,
    index,
    token: item.token,
    operation: {
      forced: item.invariant,
      support: item.supported,
      rules: ['attribution', 'support'],
    },
    location: {
      forced: item.alignmentFixed ? item.alternatives[0] : null,
      options: item.alternatives,
      rules: ['location', 'support'],
    },
    span: { ...block, rules: ['block'] },
    witnesses: examples,
  };
  return report;
}

export async function verifyReport(input, report, dir) {
  if (report?.version !== reportVersion) throw new TypeError('unsupported report');
  const fresh = await decide(input, report.selected, dir);
  if (!isDeepStrictEqual(fresh, report)) throw new Error('report differs from recomputation');
  return true;
}

export function describeReport(report) {
  const { score, selected: r, speech } = report;
  const { wer, paths, distance } = score;
  const lines = [
    'Minimum edits  ' +
      distance +
      '    WER  ' +
      (wer ? wer.numerator + '/' + wer.denominator : 'undefined') +
      '    Optimal paths  ' +
      paths,
  ];
  if (r) {
    const { token, side, index, operation, location, span, witnesses } = r;
    lines.push(side + '[' + index + ']  ' + JSON.stringify(token));
    lines.push(
      'Operation  ' +
        (operation.forced ?? 'withheld') +
        '    Link  ' +
        (location.forced ? 'fixed' : 'withheld'),
    );
    for (const opt of location.options) {
      lines.push(
        '  ' +
          opt.op +
          ' at ' +
          (opt.gap === null ? 'partner ' + opt.other : 'gap ' + opt.gap) +
          ' on ' +
          opt.paths +
          ' of ' +
          paths +
          ' paths',
      );
    }
    lines.push(
      'Fixed block cost  ' +
        span.cost +
        '    ref [' +
        span.reference +
        ')    hyp [' +
        span.hypothesis +
        ')',
    );
    for (const { rank, path } of witnesses) {
      const ops = path.map(
        (e) => ({ equal: '=', substitute: 'S', delete: 'D', insert: 'I' })[e.op],
      );
      lines.push('  Path ' + rank + '    ' + ops.join(' '));
    }
  }
  lines.push('Speaker diagnosis  ' + speech.decision + '. ' + speech.reason);
  lines.push('Policy  ' + report.pin.stateRoot);
  return lines.join('\n');
}
