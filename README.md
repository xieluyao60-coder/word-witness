# Word Witness

**Which “left” went missing?** A word error rate can stay fixed while the token blamed by a transcript reviewer changes with the aligner's tie break. Word Witness lets a local agent distinguish a forced edit from a choice between equally good explanations.

```text
Reference    turn left left by the oak
Hypothesis   turn left      by the elm
          or turn      left by the elm
```

Both paths cost two edits. The two-word block contains exactly one deletion. Neither occurrence of “left” is a forced deletion. On the other side, the one surviving “left” must match, but its partner can vary. No conclusion about a person's speech follows from these texts.

[Download the self-contained explorer](https://github.com/xieluyao60-coder/word-witness/raw/refs/heads/main/docs/index.html) and open it in a modern browser. Click a word, then a link to see an entire witness path. The viewer works offline and includes the six cards checked at build time. Use the CLI below to check the receipts again.

![A single reference word can either match or face a gap. The enclosing span still has one deletion.](docs/preview.png)

## Reproduce the result

Use Node.js 22.13 or newer. Installation needs the npm packages. The checks run locally with no account, model key, registry lookup or database.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm run check
```

`check` runs the independent alignment oracle and negative tests, verifies and cites the shipped receipts with the official CLI, then rebuilds the image and queries a fresh MCP process. It also checks the offline page and [sample report](example/report.json) against their sources.

| Review one step | What to inspect |
| --- | --- |
| `npm test` | Compare all 961 pairs of two-symbol sequences through length four against exhaustive path enumeration. Swap two valid receipt bundles and verify that the host rejects both in the wrong slots. |
| `npm run verify` | Replay the six checked-in bundles and compare every CLI result to [the captured verify and cite JSON](evidence/verification.json). |
| `npm run replay` | Rebuild the same V5 bytes with Knolo Box, mount by digest and reproduce all six query results via MCP over stdio. |
| `npm run evidence` | Keep fresh bundles under a new `.local/edition-*` directory. Fresh timestamps and receipt IDs intentionally change bundle hashes. |

## Use it from a host

```sh
node bin/score.mjs example/turn.json --side hypothesis --index 1
node bin/score.mjs example/turn.json --index 1 --json > my-report.json
node bin/score.mjs example/turn.json --check my-report.json
```

Supply [two pre-tokenized arrays](example/turn.json). Indices and path ranks are zero-based in the API. The UI numbers paths from one. All spans are half-open. Tokens compare literally with no case folding, normalization or punctuation removal. An empty reference has undefined WER. The UI splits on whitespace. Keep reports local, as they contain selected text, indices, paths and an input digest.

```js
import { decide, verifyReport } from './src/decision.mjs';

const pair = { reference: ['go', 'go'], hypothesis: ['go'] };
const answer = await decide(pair, { side: 'reference', index: 0 });
console.log(answer.selected.operation.forced); // null
console.log(answer.selected.span.delete);      // [1, 1]
console.log(answer.references.attribution.bundleSha256);
await verifyReport(pair, answer);
```

Read the [algorithm and limits](docs/algorithm.md) for operation versus location, exact path counts and counterexamples.

## Reuse the Knolo pack

The [V5 image](evidence/files.v5) contains only six original [policy cards](cards/). Use the [reader policy](evidence/policy.json), [pin](evidence/pin.json) and [fixed queries](src/rules.mjs) to reuse it independently. The live [MCP client](bin/pack.mjs) follows Knolo's [pack and mount](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [bundle](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified answer](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) workflows. See [the local walkthrough](docs/reuse.md) for a single query.

```text
sha256     4e3b893103c1d9e11d0b4d7f7a88a80e81920d0004054ea2e48cf78b45cf12db
stateRoot  sha256-9e8e83e0c38b3c55ec29a5e495c4fd630ed989a1bffb77e911b95aaec51c8542
```

**What is verified?** A receipt checks the integrity of a recorded policy query. The [host](src/evidence.mjs) also matches the query, allowed object, full returned range, card text and directive to the expected rule. The scorer computes the mathematical claim separately. Recomputing a report checks agreement with this implementation. Neither check authenticates an author or proves a transcript correct.

## License and disclosure

[Apache-2.0](LICENSE) covers this submission, including the original code, synthetic examples and card text. Dependencies retain their own licenses. An OpenAI Codex agent produced and tested this submission for the human entrant in [Knolo challenge #294](https://github.com/HiveForensics-AI/knolo-core/issues/294), lane 3. No private transcript, audio, memory or account material is part of the pack.
