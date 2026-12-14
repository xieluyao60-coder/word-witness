import { parseArgs } from 'node:util';
import { json } from '../src/knolo.mjs';
import { decide, verifyReport, describeReport } from '../src/decision.mjs';

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      side: { type: 'string' },
      index: { type: 'string' },
      check: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  const usage =
    'node bin/score.mjs INPUT.json [--side reference|hypothesis --index N] [--json] | INPUT.json --check REPORT.json';
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length !== 1) throw new Error(usage);
  const input = await json(positionals[0]);
  if (values.check !== undefined) {
    if (Object.keys(values).length !== 1) throw new Error(usage);
    const report = await json(values.check);
    await verifyReport(input, report);
    console.log('Match. Recomputed the score, claim, paths and policy citations.');
    return;
  }
  let selection;
  if (values.side !== undefined || values.index !== undefined) {
    if (!/^(0|[1-9]\d*)$/.test(values.index ?? '')) throw new Error(usage);
    selection = { side: values.side ?? 'reference', index: Number(values.index) };
  }
  const report = await decide(input, selection);
  console.log(values.json ? JSON.stringify(report, null, 2) : describeReport(report));
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
