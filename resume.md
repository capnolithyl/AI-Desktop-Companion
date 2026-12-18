# Mikan checkpoint · 2026-12-17

## Workshop task sync

Launcher v1.20.1 source is on [PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117) at `e3a8f6d`. Beholder 0.9.87 source is in [PR #180](https://github.com/capnolithyl/AI-Desktop-Companion/pull/180) at `5d93b7b`, targeting preview. All 306 NAS tests passed locally. [APK CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50202678829) and [NAS smoke CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50202688341) passed. [Launcher build 120](https://github.com/capnolithyl/AI-Desktop-Companion/releases/tag/launcher-build-120) is published. Deployment, phone installation and live private sync are unverified.

Workshop reads explicit `*.task.md` files via Beholder every minute while visible, groups by the closest project README, and caches the last good snapshot. After preview is built and deployed, configure the repository and its fine-grained Contents read token in Beholder's private environment using `nas/README.md`. Connect in Launcher Settings > Widgets > Tasks & reminders > Idea Dump connection. Verify add, move, complete, timestamp and offline cache on the phone. See `nas/workshop-tasks.mjs` and the [task card](https://trello.com/c/CkkuAZSP). Local tasks and Chronomancer are independent.

## Hindsight recall diagnostics

[PR #179](https://github.com/capnolithyl/AI-Desktop-Companion/pull/179) is on preview at `825691be`. Beholder 0.9.86 is the last owner-verified install. Eight Brain Lab 2.0 tests on Qwen 4 via Strata produced eleven turns. Corrections, Dungeon lookup and character voice worked. Two note proposals were intercepted. No committed memory writes were reported. The lab uses the ordinary pipeline in a fresh temporary chat per scenario. Capture stops before insertion and draft writes roll back with ordinary tool feedback.

- Two of five Hindsight lookups timed out at about 10 s. Others took 8.1–8.8 s. GPU lookup returned seven unrelated anime records. Follow-up found an ambiguous older summary. The one-lookup rule led to an unsupported claim the detail had never been supplied.
- Private research returned previews and claimed freshness without verifying it. Simple chat took 10–13 s.
- Last sampled embedding took 64 ms and rerank took 8,709 ms. These were independent of the test turns. Reranking scores all candidates in batches of eight before slicing. Foundation recall uses the owner message up to 400 characters. Hindsight may append one previous eligible owner turn.

Next, verify the active bank and target facts. Replay the original queries directly, compare cold and warm relevance and timings, and measure counter deltas around one isolated lookup. Compare actual chat tool payloads with direct results in `nas/hindsight.mjs`, `nas/companion-agent.mjs`, `nas/turn.mjs` and `nas/server.mjs`. Isolate the cause before tuning deadlines or prompts, then replay the same Brain Lab pack. Keep the current personality and backup work independent.
