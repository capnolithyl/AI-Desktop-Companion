# Beholder and Pocket Mikan checkpoint · 2026-12-29

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0 RDNA4 self-test passed; full GPU suite incomplete. Direct Qwen4 IQ4R 32K, cache, buffered tools/low reasoning verified; MTP2 no initial gain. Unprivileged systemd user service with per-user manager memlock override verified after reboot; shutdown freed RAM, restart/auth 401/200 passed. [#193](https://github.com/capnolithyl/AI-Desktop-Companion/pull/193) live 0.9.99-nas, build hashes match, healthy. Obsidian-only, Foundations used. Two live turns: 4K inputs, zero cache, ~17s engine TTFT, 24/85 t/s decode, first visible text near completion; Off follow-up contained deliberation as prose. Direct short buffered test: clean prose, 1.37/0.52s. Proposed cache/diagnostic branch: move fresh clock to end of trusted system message for Radiance native agent, correct runtime engine label, matched synthetic buffered/SSE tests (14 focused tests passed), operator-only probe using synthetic context and tools. Local preview guard retained; true cache gain, reasoning leak and live cancellation unresolved. Next: CI, approved merge, replay original turns and probe, then safe streaming/Brain Lab. Retain Strata rollback; no fallback/Hindsight migration; IPv6 audit pending. [Guide](LOCAL-INFERENCE.md).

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

