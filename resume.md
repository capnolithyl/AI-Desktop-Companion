# Mikan master checkpoint · 2026-12-30

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. This index tracks shared priorities and dependencies. Each component keeps its own verified state, failures and next steps.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |
| Bloodorange (planning) | Private component checkpoint linked in Trello |

## Shared priorities and dependencies

- Radiance 2.14.0: #193–200 live; auth/cache/cancellation verified. 0.9.104-nas 588b785 matching hashes. #199 directory improved recall and Notion. [#200](https://github.com/capnolithyl/AI-Desktop-Companion/pull/200) shared-chat Lab live: isolated 254s/23 calls vs shared 162s/16 calls, but missed reference reads and hallucination; cache ~68% both. Comparable nine turns 111s vs 123s. Public search availability differed. Keep directory and both Lab modes. Owner decision: park retrieval/model-specific tuning unless reproducible defects block daily use; preserve full-note coverage. [#201](https://github.com/capnolithyl/AI-Desktop-Companion/pull/201) proposes 0.9.105 Lab per-run model-supported reasoning selection, unchanged normal chat default; 19/19 synthetic tests; merged, owner sees selector but native menu unreadable (hash not verified). [#202](https://github.com/capnolithyl/AI-Desktop-Companion/pull/202) 0.9.106 centralizes native select/option styling; CI and visual replay pending. Compare Off vs Low on identical prompts and permissions, then prioritize useful features. Strata rollback retained; IPv6 audit pending; no fallback/Hindsight migration.

- Bloodorange: independent experimental Blood companion rewrite. Shared web companion, separate settings, local-first replaceable inference, Markdown-first memory and model-driven recall. Preserve character/chat, manual model selection, approved fallback, device revocation, Beholder history, owner-approved memory writes and readable Brain Lab diagnostics. Voice deferred; SearXNG/GitHub App and Actions auto-install preferred. See private roadmap/checkpoint for detailed requirements and milestones; no existing runtime migration.

- Directed Notion sync #188 verified. #192 adds bounded corrective tool calls and local protocol recovery; live replay unverified. Preserve caches and privacy.
- Obsidian-first baseline and directory replay complete. Keep Foundations, original approved Markdown, current conversation and paused long-term learning. Compare identical Brain Lab pack after changes; do not sacrifice recall coverage or add keyword routing. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.23.1 on PR #117; owner confirmed unified All / Apps / Google search works, overlay edge spacing corrected. Build 125 CI passed; build 126 CI and corrected layout validation pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Web Tile 0.1.0 reboot/login, 0.3.1 two profiles, 0.4.0 desktop assignment and 0.5.0 workspace update owner-confirmed. Draft PR #8 0.5.1 044747e new-tab fix owner-confirmed; DM startup displacement confirmed restore-only; desktop switching does not recover; no placement exception in journal. Temporary grid trace pending. Messenger pending; see private checkpoint.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
