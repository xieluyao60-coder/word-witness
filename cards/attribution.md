# Unanimous operation attribution

First find every distinct operation supported at the queried token by any globally optimal alignment. Name one operation as forced only when the set has size one. Otherwise withhold the specific operation and show at least two minimum-cost alignments that disagree on it.

A reference token can match, be substituted or be deleted. A hypothesis token can match, be substituted or be inserted. Two copies of the same word have different indices. If either copy can be the missing one, do not mark either copy as definitely missing.

Rule `operation = unanimous`.
