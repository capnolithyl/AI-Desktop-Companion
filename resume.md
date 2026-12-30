# Mikan master checkpoint · 2026-12-30

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. Component checkpoints hold detailed verified state.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |
| Bloodorange (planning) | Private component checkpoint linked in Trello |

## Shared priorities and dependencies

- Radiance 2.14.0: GPU reseat restored Gen4 x16; Qwen direct ~50→94.95 tok/s. Fleet preload failed; bounded authenticated systemd post-start explicit load now verified after restart (83.8s, 32K, 2.46 GiB VRAM free); reboot pending. [#203](https://github.com/capnolithyl/AI-Desktop-Companion/pull/203) 0.9.107 live matching hashes, Qwen Lab 12/12 isolated Low. [#204](https://github.com/capnolithyl/AI-Desktop-Companion/pull/204) 0.9.108 model residency indicator owner-confirmed live; 22 focused tests and CI passed. Both-model switch round-trip pending. Retain Strata rollback, no fallback or Hindsight migration. See NAS checkpoint.

- Coding Lab: [#206](https://github.com/capnolithyl/AI-Desktop-Companion/pull/206) merged 0.9.109, owner-confirmed NAS update. Real rootless Blood sandbox self-test passed after local Fedora 45/Python, image ID and 128 MiB file-limit fixes. Worker and NAS route live; first Qwen coding run produced working CLI, 4/4 tests, zero lint in 95s, but 24-step limit removed workspace with no source checkpoint. Prioritize checkpoint retention, activity indicator, budget/resume and upstream setup fixes. [Tracking](https://trello.com/c/9xoZX4LV).

- Bloodorange: independent experimental Blood companion rewrite. Shared web companion, separate settings, local-first replaceable inference, Markdown-first memory and model-driven recall. Preserve character/chat, manual model selection, approved fallback, device revocation, Beholder history, owner-approved memory writes and readable Brain Lab diagnostics. Voice deferred; SearXNG/GitHub App and Actions auto-install preferred. See private roadmap/checkpoint for detailed requirements and milestones; no existing runtime migration.

- Directed Notion sync #188 verified. #192 adds bounded corrective tool calls and local protocol recovery; live replay unverified. Preserve caches and privacy.
- Obsidian-first baseline and directory replay complete. Keep Foundations, original approved Markdown, current conversation and paused long-term learning. Compare identical Brain Lab pack after changes; do not sacrifice recall coverage or add keyword routing. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.23.1 on PR #117; owner confirmed unified All / Apps / Google search works, overlay edge spacing corrected. Build 125 CI passed; build 126 CI and corrected layout validation pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Web Tile 0.1.0 reboot/login, 0.3.1 two profiles, 0.4.0 desktop assignment and 0.5.0 workspace update owner-confirmed. Draft PR #8 0.5.1 044747e new-tab fix owner-confirmed; DM startup displacement confirmed restore-only; desktop switching does not recover; no placement exception in journal. Temporary grid trace pending. Messenger pending; see private checkpoint.
- Operation Sentinel: [#9](https://github.com/capnolithyl/mikan-os-assets/pull/9) Fedora timer/reboot verified. [#205](https://github.com/capnolithyl/AI-Desktop-Companion/pull/205) live 0.9.108-nas 089c6fd matching hashes; authenticated reporting, `read_pc_health` (6.84s), local 32 GT/s ×16 at 100% owner-verified. Receiver 5/5, Chromium 12/12 passed (isolated, no inference). [Test](https://github.com/capnolithyl/AI-Desktop-Companion/blob/test/operation-sentinel-browser/nas/test-sentinel-browser.mjs) · [Trello](https://trello.com/c/MXBElHBe).
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
