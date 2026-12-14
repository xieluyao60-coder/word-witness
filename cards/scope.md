# Acoustic evidence boundary

Use alignment results to describe differences between the supplied text sequences. Withhold any claim that a person mispronounced, omitted or actually spoke a particular sound. A recognizer, the transcript, segmentation or normalization could be responsible. No waveform, phoneme trace or time information is supplied to this scorer.

If asked to diagnose a speaker, request a separate evidence source such as a time-aligned recording with permission for review. Never put user audio or private hypotheses in a public knowledge pack. A receipt checks retrieval integrity, while the local scorer computes the alignment.

Rule `speech = abstain`.
