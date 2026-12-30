# Beholder and Pocket Mikan checkpoint · 2026-12-29

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0 built natively and owner verified Qwen4 IQ4R inference, 32K allocation, cached multi-turn chat, buffered tools and low reasoning. MTP depth 2 did not improve the initial test. Proposed host-pinned engine profile preserves Strata default, local privacy lock and normal chat/Brain Lab; six new adapter tests and six existing lock/timeout tests passed locally with synthetic responses. CI and deployment approval pending. See [local inference guide](LOCAL-INFERENCE.md). Before switching, verify private HTTPS route, streaming and cancellation with synthetic requests; retain previous settings and replay ordinary Brain Lab packs. No Hindsight changes or auto fallback. Live Beholder version not independently verified.

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. Strata MTP off after AMDGPU reset; causality unconfirmed.

0.9.97–98 (#190–191) live: ordered complete chapter retrieval succeeded; inconsistent scene labels caused false completeness, then invalid ID/scope and serialized tool syntax caused failed prose recovery. No evidence of context exhaustion in latest failure.

0.9.99 (#192 merged into preview; live version unverified): turn-local document references, distinct validation errors, bounded continuation after repeated search or invalid read, and strict recovery of complete local read-only knowledge tool frames through the ordinary validation path. Forced prose cannot execute tools; one existing local prose-only retry remains. No cloud fallback, cache reset or manuscript content in GitHub. 256 synthetic tests passed; live replay pending. See `nas/companion-agent.mjs`, `nas/local-tool-protocol.mjs`, `nas/knowledge.mjs`, [tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 19 · Baseline approved Dungeon Markdown with Foundations, personality and current chat before tuning Hindsight. Preserve both banks. Research freshness unverified.

[PR #185](https://github.com/capnolithyl/AI-Desktop-Companion/pull/185) targets preview 0.9.92-nas. Local NAS build, 309 NAS and 212 brain tests passed. Simulated tools and persistence passed; Chromium verified Lab and engine switching. Live recall/latency unmeasured.

1. With local inference, Foundations, whole Markdown and Web research Off, enable **Memory engine & dreaming → Use Obsidian only**. Chat/Lab pause Hindsight, indexed fallback, SQLite recall and learning; switching off restores settings.
2. Brain Lab 2.0 → Run Obsidian baseline, private search unchecked. Ten fresh chats, twelve sequential turns. Keep the JSON report private. Separate Foundation context from retrieval. Check selection, interpretation, latency, calls and tokens; no auto-grading. See `src/web/brain-prompts.ts`, `nas/dungeon-files.mjs`, `nas/server.mjs`, [Lab](https://trello.com/c/YPCt3BuU) and [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 sync verified. Atlas #182–184 shipped; latest controls need live check.

