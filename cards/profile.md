# Exact token scoring

The scorer accepts two token arrays. Compare strings exactly in their supplied order. Apply no implicit word splitting, punctuation removal, case folding or Unicode normalization. A token match costs zero. A substitution, deletion or insertion costs one. Use global alignment with no free ends. Swapping adjacent tokens is not a single operation. Name this profile tokens-exact-unit-v1.

If the reference has n tokens and n is positive, report minimum cost divided by n. Keep the exact numerator and denominator. The ratio can exceed one. If n is zero, report the edit distance and leave WER undefined, even if both sides are empty.

Rule `profile = tokens-exact-unit-v1`.
