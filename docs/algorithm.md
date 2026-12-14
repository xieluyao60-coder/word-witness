# Which claims survive every tie break?

## Contract

`analyze({ reference, hypothesis })` takes arrays of at most 256 nonempty tokens per side. Each token contains at most 256 UTF-16 code units, is well-formed Unicode and has no whitespace. Identical strings match at cost zero. Substitution, deletion and insertion each cost one. Alignment is global. There is no transposition step. Tokenization stays with the caller.

Word error rate is minimum cost divided by the reference length. We retain that fraction even above one and use `null` for a zero denominator. A fixed minimum cost need not imply fixed substitution, deletion and insertion totals.

## Count without enumeration

Let a vertex (i,j) be the two consumed prefix lengths. Each edge consumes one token on one or both sides. Row-major order is topological. A forward pass records minimum prefix cost `F` and number of shortest prefixes `P`. A reverse pass computes the corresponding suffix quantities `R` and `Q`. At ties both counts are added, even if an equal-token diagonal is available.

Write `D` for the minimum cost and `T` for the total number of optimal paths. An edge from `a` to `b` of cost `c` is in at least one optimal path exactly when

```text
F[a] + c + R[b] = D
```

Every shortest prefix to `a` can be joined to every shortest suffix from `b` through this edge. There are exactly `P[a] * Q[b]` ways. The edges consuming a specific token partition the paths. Their counts must sum to `T`. An operation is forced if those edges all have the same label. A location is fixed only when there is a single edge. For a gap, report the number of opposite tokens already consumed.

All path counts use BigInt internally and decimal strings in JSON. They measure combinatorics. One counterexample among a trillion paths is enough to defeat a universal claim.

## Recover an example

`pathAt(rank)` walks from the origin, skipping each outgoing edge's entire subtree by subtracting the suffix count at its target. The traversal considers diagonals, deletions and insertions in that order. `witness(side, index, alternative)` picks one shortest prefix to the chosen edge and a shortest suffix after it. It reconstructs the zero-based rank by summing skipped subtrees. Neither procedure enumerates earlier paths.

## Attribute to a span

A vertex `v` is mandatory when `F[v] + R[v] = D` and `P[v] * Q[v] = T`. Every path visits the mandatory vertices in order. Between consecutive mandatory vertices `a` and `b`, the number of internal paths is `P[b] / P[a]` and the cost is always `F[b] - F[a]`.

The reverse pass also tracks the least and greatest attainable numbers of substitutions in each optimal suffix. All paths from `a` to the end pass through `b`. Any suffix at `b` can follow any optimal internal path. Subtracting the respective suffix minima gives the internal minimum. The same holds for maxima.

Let `d` be the reference span length minus the hypothesis span length. If the cost is `k` and there are `s` substitutions, deletion and insertion counts are `(k - s + d) / 2` and `(k - s - d) / 2`. Each reported range gives marginal endpoints. For example, swapping two distinct words costs two edits. There can be zero or two substitutions, never one.

## Resource bounds and validation

For lengths n and m, the algorithm stores O((n+1)(m+1)) vertices and edges. The two passes use that many arithmetic operations. Big-integer cost grows with the number of digits. Each witness uses O(n+m) steps. Exposing every possible token link can itself require quadratic space.

[The independent oracle](../test/align.test.mjs) visits all edit paths on tiny inputs, including nonoptimal ones. It checks each optimal path and its rank, every supported edge and witness, mandatory blocks, local path counts and extrema. A separate repeated-token case checks an exact count far above the largest safe JavaScript number.

Real speech evaluation may require different tokenization, edit weights, alternative transcripts, timestamps or audio. Those assumptions require a different scoring profile. This profile compares only supplied text.
