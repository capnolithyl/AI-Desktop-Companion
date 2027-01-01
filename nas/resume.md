# Beholder and Pocket Mikan checkpoint · 2026-12-31

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Voice output / reference

[#214](https://github.com/capnolithyl/AI-Desktop-Companion/pull/214) 0.9.117 live; [#215](https://github.com/capnolithyl/AI-Desktop-Companion/pull/215) 0.9.118 installed per owner, private reference controls. 0.9.119 candidate adds selectable on-demand OmniVoice Vulkan (8–32 steps/default16), Pocket fallback, actual engine receipt. Owner prefers OmniVoice; RX9070 concurrent Radiance test succeeded (146.46→103.84 t/s; 20.08s WAV/4.03s). CosyVoice rejected. Live integration pending. [Setup/results](VOICE.md) · [Tracking](https://trello.com/c/stRjK4fW).

## Experimental local Radiance

Radiance 2.14.0; reseat restored Gen4 x16. Qwen ~95 tok/s (uncontrolled), 32K; authenticated 20 GiB host pool/2 GiB GPU headroom/4 GiB expert flex floor succeeds. Reboot pending. #203 0.9.107-nas live, 00d8158 matching hashes; actual Qwen Lab verified. Gemma previously verified on 0.9.106; switch round-trip pending. [#204](https://github.com/capnolithyl/AI-Desktop-Companion/pull/204) 0.9.108 adds read-only selected-model residency from authenticated `/admin/fleet`, sanitized status, 4s visible polling, no load/unload. Indicator live 089c6fd; CI 357 passed. No fallback/Hindsight migration.

## Operation Sentinel

[#205](https://github.com/capnolithyl/AI-Desktop-Companion/pull/205) live 0.9.108-nas 089c6fd matching hashes; CI green. Owner verified Fedora reboot timer, authenticated reporting, `read_pc_health` (6.84s), local healthy 32 GT/s ×16 at 100%. Receiver 5/5, fixture HTTP and exact-source Chromium 12/12 passed: fault/dedup/dismissal/idle/recovery/staleness, real 15s poll, no inference/production writes. [Test](https://github.com/capnolithyl/AI-Desktop-Companion/blob/test/operation-sentinel-browser/nas/test-sentinel-browser.mjs) · `nas/SENTINEL.md`.

## Coding Lab

[#207](https://github.com/capnolithyl/AI-Desktop-Companion/pull/207) verified budget/resume digest. Fibonacci tests incomplete. [#208](https://github.com/capnolithyl/AI-Desktop-Companion/pull/208) 0.9.111 published; language-neutral instructions; live replay pending. [#209](https://github.com/capnolithyl/AI-Desktop-Companion/pull/209) 0.9.112 live, matching hashes (8e43236); groups projects/checkpoints with resume lineage and legacy reassignment. 376 tests passed; no worker change. `nas/CODING.md` · [Trello](https://trello.com/c/9xoZX4LV).

## Creative writing / local agent

Directed sync #188 verified; all-workspace sync exceeded guard.

#190–192 ordered retrieval and bounded corrective tool recovery merged. 0.9.112 log: skipped one read; correction succeeded. [#210](https://github.com/capnolithyl/AI-Desktop-Companion/pull/210) 0.9.113 live (5190f0c matching hashes), per-reply source receipts; 380 tests/build/mobile fixture passed. Owner reports better reading reliability; banter/voice fade after retrieval. [#211](https://github.com/capnolithyl/AI-Desktop-Companion/pull/211) 0.9.114 published; post-tool conversation/voice reminder; 381 tests passed, live comparison pending. [Tracking](https://trello.com/c/N6GxkJoj).

0.9.116 candidate: opt-in local-only rolling checkpoints, default 24k character threshold/2k-token target, retain latest two exchanges; original transcript unchanged, receipts remain authoritative. Brain Lab prompt breakdown and owner chat export. 390 tests, build and mobile settings verified. Persona unchanged pending measurement. Long-chat live replay pending.

## Obsidian first

Dec 29 #198–200 benchmarked isolated/shared retrieval; shared missed reads/false capture claims. Preserve both modes, park model-specific tuning. #201–202 live 0.9.106: reasoning selector and native select. Qwen 0.9.107 Low isolated 12/12, 23 calls, 87.95s, 66.95% input cached, 141.4 weighted tok/s. Notion, correction, proposals and recall worked; one VRAM offload error. Public search disabled; no memory commits. [Lab](https://trello.com/c/YPCt3BuU), [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Pocket and Workshop

0.9.115 installed (858c06f matching hashes); mobile reconnect verified in Chromium/isolated NAS; physical phone test pending. [Tracking](https://trello.com/c/UJRhG2GD). #181 Workshop sync verified; Atlas #182–184 shipped.

