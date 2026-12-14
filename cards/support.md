# Exact path multiplicity

Count shortest edit paths as sequences of grid edges. A path traverses a supported edge when an optimal prefix reaches its start and an optimal suffix leaves its end. Multiply the two counts to obtain the edge support. Sum only mutually exclusive alternatives, such as different consuming edges for the same token.

Use exact integers and return counts as decimal strings. Counts describe combinatorics. Do not turn them into probabilities, calibrated confidence or a majority vote. Even one valid dissenting path defeats a universal claim.

Rule `support = integer-count`.
