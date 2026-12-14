import assert from 'node:assert/strict';
import { join } from 'node:path';
import { isolated, json, pack } from '../src/knolo.mjs';
import { loadEvidence } from '../src/evidence.mjs';

const { pin, references } = await loadEvidence();
const expected = await json(join(pack, 'verification.json'));
await isolated(async ({ call }) => {
  const image = join(pack, 'files.v5');
  call('cli', 'verify', image);
  for (const name of Object.keys(references)) {
    const path = join(pack, name + '.receipt.json');
    for (const command of ['verify', 'cite']) {
      const output = JSON.parse(call('cli', 'receipt', command, path, '--pack', image));
      assert.deepEqual(output, expected[name][command]);
      console.log(name, command, JSON.stringify(output));
    }
  }
  console.log('Verified all six receipts against', pin.stateRoot);
});
