# Mount the cards in a different host

The image is a small, general-purpose rulebook for agents reviewing transcript differences. The six objects are ordinary text chunks. A host can reuse them without the scorer or use the scorer to check the agent's claim. The pack contains no example transcripts.

## Try the reader

Run from the repository root after `npm ci --ignore-scripts --no-audit --no-fund`. Use a fresh local directory for this example. The resulting mount file contains local paths. Keep it out of commits.

```sh
mkdir -p .local/reader/audit
node node_modules/@knolo/cli/bin/knolo.mjs mount add \
  sha256:4e3b893103c1d9e11d0b4d7f7a88a80e81920d0004054ea2e48cf78b45cf12db \
  --path "$PWD/evidence/files.v5" --policy "$PWD/evidence/policy.json" \
  --config "$PWD/.local/reader/mount.json" --id word-witness \
  --agent local-scorer --audit-dir "$PWD/.local/reader/audit"
node node_modules/@knolo/mcp/bin/knolo-mcp.mjs --config "$PWD/.local/reader/mount.json"
```

The second command starts a stdio MCP server for a client to launch. It waits for the client's initialize message. To see a complete client exchange without setting up a host, run `npm run replay` instead. It builds in a temporary home, starts the server and closes it after all six searches.

Call `knolo_verify` with `{"imageId":"word-witness"}`. Check the returned state root against [the pin](../evidence/pin.json). When deciding if a reviewer can attribute a deletion to one repeated token, use these arguments for `knolo_search`.

```json
{
  "query": "unanimous operation attribution",
  "imageIds": ["word-witness"],
  "limit": 1
}
```

For `knolo_get`, pass `imageId`, `stateRoot` and `objectId` from the hit. Check the full card and its directive before relying on the rule. Take the receipt ID from that search's `receipts[0].receiptId`. The following example uses a fresh output name. Set `RECEIPT_ID` to that returned ID.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt export "$RECEIPT_ID" \
  --config "$PWD/.local/reader/mount.json" --redact --out .local/reader/fresh.json
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify .local/reader/fresh.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite .local/reader/fresh.json --pack evidence/files.v5
```

## Try the published evidence

No mount is required to verify a portable bundle. These commands reproduce the `attribution` entry in [verification.json](../evidence/verification.json).

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/attribution.receipt.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/attribution.receipt.json --pack evidence/files.v5
```

| Question | Search string | Card |
| --- | --- | --- |
| Which costs and denominator apply? | `exact token scoring` | [Profile](../cards/profile.md) |
| Is one operation forced? | `unanimous operation attribution` | [Attribution](../cards/attribution.md) |
| Must this be the partner or gap? | `counterpart location test` | [Location](../cards/location.md) |
| What can we say about the whole block? | `mandatory span boundaries` | [Span](../cards/block.md) |
| Are the path counts probabilities? | `exact path multiplicity` | [Support](../cards/support.md) |
| Can a reviewer diagnose the speaker? | `acoustic evidence boundary` | [Scope](../cards/scope.md) |

## Keep the layers separate

1. Pin the reviewed image in the host. The reference host checks the bytes, state root and expected six objects. A different edition requires explicit review.
2. Bind each verified receipt to the question, expected file, authorized object ID, returned byte range and text. Try the [same-image swap test](../test/evidence.test.mjs). Both individual bundles still pass Knolo verification. The host refuses to use the wrong card.
3. Compute the answer from the local token arrays. Each group of fields in the JSON report names the rule keys it relies on. The `references` map joins those keys to bundle hashes. A separate recomputation detects disagreement, including a different input with the same edit distance.

The pinned packages are `@knolo/box@0.1.2`, `@knolo/mcp@0.2.4`, `@knolo/cli@6.2.11`, `@knolo/core@6.2.4` and `@knolo/tools@0.2.2`. To rebuild the explorer from the local source, run `npm run viewer`.
