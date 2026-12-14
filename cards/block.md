# Mandatory span boundaries

For an uncertain token, find the consecutive alignment vertices on either side that occur on every shortest path. Each vertex records the number of tokens already consumed on each side. Quote both half-open spans. The difference in cumulative minimum cost is the exact error count for that whole block.

Give the smallest and largest attainable counts for each operation in the block. These are marginal bounds. Intermediate values and arbitrary combinations of separately reported extrema may be impossible. A block can have a deletion without a uniquely deletable token.

Rule `span = consecutive-mandatory`.
