# Mikan master checkpoint · 2026-12-29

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

- Radiance 2.14.0: [#193](https://github.com/capnolithyl/AI-Desktop-Companion/pull/193) live in 0.9.99-nas. User service, stop/start, auth and live chat verified. Follow-up cache miss, suppressed incremental local agent output and deliberation in prose observed. Exact clock early in system prompt is a cache suspect; local preview deliberately disabled. Next: isolate raw reasoning fields, stabilize prompt prefix, validate safe streaming/cancellation, replay Brain Lab. Retain Strata rollback; IPv6 audit pending; no fallback or Hindsight migration.

- Bloodorange: independent experimental Blood companion rewrite. Shared web companion, separate settings, local-first replaceable inference, Markdown-first memory and model-driven recall. Preserve character/chat, manual model selection, approved fallback, device revocation, Beholder history, owner-approved memory writes and readable Brain Lab diagnostics. Voice deferred; SearXNG/GitHub App and Actions auto-install preferred. See private roadmap/checkpoint for detailed requirements and milestones; no existing runtime migration.

- Directed Notion sync #188 verified: 145 active pages, 262 paused retained. Strata MTP off after AMDGPU reset; cause unconfirmed. 0.9.98 (#191) live, full ordered chapter read succeeded; later turn hit invalid document ID/scope and serialized tool syntax, then failed prose recovery. [#192](https://github.com/capnolithyl/AI-Desktop-Companion/pull/192) merged into preview as 0.9.99: short turn-local document references, distinct errors, bounded corrective tool calls and strict local read-only protocol recovery. 256 local NAS/Notion/Dungeon tests passed. Live version/replay not independently verified. Preserve caches and privacy; no manuscript content in public GitHub.
- Baseline Mikan with Obsidian first. Beholder 0.9.92-nas verified in the live UI. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.23.1 on PR #117; owner confirmed unified All / Apps / Google search works, overlay edge spacing corrected. Build 125 CI passed; build 126 CI and corrected layout validation pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
