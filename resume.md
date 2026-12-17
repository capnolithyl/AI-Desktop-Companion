# Mikan checkpoint · 2026-12-17

**Resume with Hindsight recall diagnostics.** Read [AGENTS.md](AGENTS.md), then check the current preview branch and the Mikan master roadmap on Trello. The owner likes the current personality. Preserve it while debugging retrieval.

## Last verified state

[PR #179](https://github.com/capnolithyl/AI-Desktop-Companion/pull/179) merged into `preview` at `825691be`. Beholder 0.9.86 installed. The owner ran all eight Brain Lab 2.0 tests on local Qwen 4 via Strata and exported eleven turns. Multi-turn corrections, Dungeon lookup and character voice worked. Two note proposals were intercepted. No committed memory writes were reported.

Brain Lab sends ordinary chat requests with real retrieval, tools and approvals. Each test starts a temporary chat, with follow-ups in sequence. Capture stops before queue insertion. Drafts roll back with normal tool feedback. Keep automatic eligibility distinct from model-initiated writes. Use JSON prompt packs for new cases.

## What failed

- Two of five Hindsight calls timed out at about 10 seconds. The other three took 8.1–8.8 seconds. A GPU query returned seven unrelated anime records. A follow-up found an ambiguous older summary.
- The production prompt permits one lookup per scope per turn. A failed lookup led to an unsupported claim that the user had never supplied the information.
- Private search returned previews. The answer claimed a latest release without verifying freshness. Simple chat took roughly 10–13 seconds.

Private Foundation recall uses the current owner message (up to 400 characters), not the model's proposed query. Hindsight may append the previous eligible owner turn. This is a tested privacy boundary. The client stops at 10 seconds. Compare original and proposed wording directly before changing policy.

Live health snapshot: last embedding 64 ms, last rerank 8,709 ms (87% of the 10 s client deadline). Independent samples, not tied to a specific turn. Reranking scores all candidates in batches of eight before top_n slicing. Next measure request and item counter deltas around one isolated GPU lookup, then compare candidate counts and relevance.

## Next session

1. Verify the active bank, backend and whether the target facts exist. Replay the same queries directly against Hindsight. Compare cold and warm latency, ranking and any available embedding and reranking timings.
2. Compare those results with the chat tool payload. Inspect retrieval diagnostics inside tool messages. A successful timing stage can contain a timeout. Check `nas/hindsight.mjs`, `nas/companion-agent.mjs`, `nas/turn.mjs` and `nas/server.mjs` on `preview`.
3. Isolate the cause before changing timeouts, prompts or storage. Rerun the same pack after one change. Then evaluate bounded retries, Dungeon fallback, selective memory formation and research freshness.

The cause remains open. Keep backup and recovery work independent. See `nas/HINDSIGHT.md`, `nas/FOUNDATION.md` and the Trello project map for context.
