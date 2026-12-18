# Beholder and Pocket Mikan checkpoint · 2026-12-18

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Hindsight recall diagnostics

[PR #179](https://github.com/capnolithyl/AI-Desktop-Companion/pull/179) is on preview at `825691be`. Baseline was 0.9.86. Eight Brain Lab 2.0 tests on Qwen 4 via Strata produced eleven turns. Corrections, Dungeon lookup and character voice worked. Two note proposals were intercepted. No committed memory writes were reported. The lab uses the ordinary pipeline in a fresh temporary chat per scenario. Capture stops before insertion and draft writes roll back with ordinary tool feedback.

- Two of five Hindsight lookups timed out at about 10 s. Others took 8.1–8.8 s. GPU lookup returned seven unrelated anime records. Follow-up found an ambiguous older summary. The one-lookup rule led to an unsupported claim the detail had never been supplied.
- Private research returned previews and claimed freshness without verifying it. Simple chat took 10–13 s.
- Last sampled embedding took 64 ms and rerank took 8,709 ms. These were independent of the test turns. Reranking scores all candidates in batches of eight before slicing. Foundation recall uses the owner message up to 400 characters. Hindsight may append one previous eligible owner turn.

Dec 18 · 0.9.87-nas a7f8e92 verified by export. Hardware replay passed via Dungeon after 7 unhelpful owner results. First turn 53.046 s (45.855 s model, 7.029 s recall, 151 ms Dungeon). Follow-up 10.2 s, zero tools. Service delta +2 reranks/+64 items, latest 6789 ms. Only one chat recall. Isolate one direct lookup with immediate before/after counters and inspect rerank fan-out before adjusting candidate limits. Compare original and proposed queries and verify source coverage in the active bank. See `nas/hindsight.mjs` and `nas/turn.mjs`.

## Workshop backend

Launcher v1.21.0 (121) adds Tasks and Ideas tabs on [PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117) at `abe6605`. Beholder 0.9.88 is in [PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) at `a382a11`, targeting preview. Five focused Workshop tests passed locally. [APK CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207884360) and [NAS smoke CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207913895) passed. [Signed build 121](https://github.com/capnolithyl/AI-Desktop-Companion/releases/tag/launcher-build-121) is published. Backend PR is open and live device sync is unverified. Previous backend PR #180 merged. The replay confirms 0.9.87 only.

Both tabs keep the current Inbox/project folder, refresh through the same scoped endpoint each minute while visible, and cache the last good snapshot. Tasks are explicit `*.task.md` files. Ideas are ordinary project or Inbox Markdown notes. Both navigate to GitHub. Older snapshots still serve Tasks. To enable Ideas, deploy the NAS preview update, confirm the repo/token in Beholder's private environment, and install Launcher build 121. Verify same-folder tab switching, promoting an idea, and offline recovery on the phone. See `nas/workshop-tasks.mjs`, `nas/README.md`, and the [task card](https://trello.com/c/CkkuAZSP).
