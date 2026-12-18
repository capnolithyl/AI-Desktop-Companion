# Beholder and Pocket Mikan checkpoint · 2026-12-18

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Hindsight recall diagnostics

Dec 18 · [Brain Lab 2.0](https://github.com/capnolithyl/AI-Desktop-Companion/pull/179) uses ordinary chat and intercepts writes. Original eight scenarios / eleven turns match `src/web/brain-prompts.ts`. On 0.9.86 two of five lookups timed out. Qwen 4 via Strata preserved voice and corrections. Hardware replay on 0.9.87 passed via Dungeon after Hindsight missed. Research freshness remains unverified.

- Verified 0.9.91-nas in the live UI. Ten sequential local semantic probes. The original hardware question returned seven unrelated catalogue rows twice (7.485 / 8.096 s). Qwen's exact proposed wording ranked a mixed hardware observation first and a conflicting summary second twice (8.129 / 8.992 s). Original food prompt timed out at 10.004 s, succeeded on retry. Nine successes took 7.485–9.714 s.
- `nas/turn.mjs` deliberately substitutes bounded owner text for generated search terms in private Foundation chat. Protect this privacy boundary. `nas/hindsight.mjs` prefers observations and has a ten-second deadline. No prompt, model, capture or ranking changes.
- General capture enabled, private Foundation owner capture disabled on host. Fourteen recent skips follow Foundation activity. Last confirmed retain Dec 3. Verify the extraction destination before considering private learning. A local chat provider alone is insufficient.
- New database snapshots passed checksums. SQLite integrity passed. First isolated PostgreSQL init failed. Retried with explicit libraries and revised initialization. Restored both banks (886 / 46) offline. Ten uncertain items span five batches. Two owner messages have exact fact links. Seven owner and one character item remain uncorroborated. Never replay blindly.
- Private review matched all 96 excerpts across 25 summaries. Original chat disproves a derived hardware claim. 59 observations cite summaries. Preserve evidence. Drafts split 240 bulk interests from five favorites and 19 other items. No live migration.
- Measured exact cosine ranks on the restored snapshot. Excluding 240 catalogue sources and 207 linked observations left all five targets unchanged. Also holding out summary evidence moved the clean hardware fact from fourth to first and the food observation from third to first. Similarity alone cannot explain final recall. Compare the original against an isolated copy holding out only 25 summaries and 59 linked observations (802 rows left). Trace candidates, reranking and final context before any migration. Replay the original Brain Lab scenarios. See [recall](https://trello.com/c/crqdt3YR) and [auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

[PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) merged into preview at `5cc3e446`. On December 18, Beholder’s live UI showed v0.9.88-nas after the [preview publication](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50315407866) passed. Launcher 1.21.0 (121) is published. Owner confirmed live Workshop sync after configuring Beholder.

Idea Atlas #182 deployed on 0.9.89: scoped login, sync and note retrieval verified. #183 radial constellations live verified on 0.9.90 by owner screenshot. Filtering left unrelated project nodes visible. #184 merged into preview for 0.9.91 with hierarchical category/project/subproject selectors, scoped graph, larger labels, category hues, neighbor highlight and fullscreen. [Smoke tests passed](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50360505308). The NAS UI reports 0.9.91. Atlas controls still need a separate live check.
