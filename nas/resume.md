# Beholder and Pocket Mikan checkpoint · 2026-12-18

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Hindsight recall diagnostics

[PR #179](https://github.com/capnolithyl/AI-Desktop-Companion/pull/179) is on preview at `825691be`. Baseline was 0.9.86. Eight Brain Lab 2.0 tests on Qwen 4 via Strata produced eleven turns. Corrections, Dungeon lookup and character voice worked. Two note proposals were intercepted. No committed memory writes were reported. The lab uses the ordinary pipeline in a fresh temporary chat per scenario. Capture stops before insertion and draft writes roll back with ordinary tool feedback.

- Two of five Hindsight lookups timed out at about 10 s. Others took 8.1–8.8 s. GPU lookup returned seven unrelated anime records. Follow-up found an ambiguous older summary. The one-lookup rule led to an unsupported claim the detail had never been supplied.
- Private research returned previews and claimed freshness without verifying it. Simple chat took 10–13 s.
- Last sampled embedding took 64 ms and rerank took 8,709 ms. These were independent of the test turns. Reranking scores all candidates in batches of eight before slicing. Foundation recall uses the owner message up to 400 characters. Hindsight may append one previous eligible owner turn.

Dec 18 · 0.9.87-nas a7f8e92 verified by export. Hardware replay passed via Dungeon after 7 unhelpful owner results. First turn 53.046 s (45.855 s model, 7.029 s recall, 151 ms Dungeon). Follow-up 10.2 s, zero tools. Service delta +2 reranks/+64 items, latest 6789 ms. Only one chat recall. Isolate one direct lookup with immediate before/after counters and inspect rerank fan-out before adjusting candidate limits. Stored-text checks confirm both target facts exist. A derived observation conflicts with hardware evidence and another mixes unrelated summary content. Owner recall requests prefer_observations=true. Compare natural wording and expanded terms before editing. Dec 18 diagnostics confirm complete local banks on 0.9.88. All owner observation links resolve. Most derive from one source. Imported interests dominate source records. One conflict traces to an imported summary. Check capture eligibility and uncertain jobs separately because owner updates end Dec 2 UTC. Review corrections against original evidence. Keep sources intact. See `nas/hindsight.mjs` and `nas/turn.mjs`.

## Workshop backend

[PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) merged into preview at `5cc3e446`. On December 18, Beholder’s live UI showed v0.9.88-nas after the [preview publication](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50315407866) passed. Launcher 1.21.0 (121) is published. Owner confirmed live Workshop sync after configuring Beholder.

Idea Atlas #182 deployed on 0.9.89: scoped login, sync and note retrieval verified. #183 radial constellations live verified on 0.9.90 by owner screenshot. Filtering left unrelated project nodes visible. #184 targets 0.9.91 with hierarchical category/project/subproject selectors, scoped graph, larger labels, category hues, neighbor highlight and fullscreen. CI and live verification pending.
