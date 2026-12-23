# Mikan master checkpoint · 2026-12-23

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. This index tracks shared priorities and dependencies. Each component keeps its own verified state, failures and next steps.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |

## Shared priorities and dependencies

- [#188](https://github.com/capnolithyl/AI-Desktop-Companion/pull/188) live 0.9.95-nas: directed Notion sync completed 145 active pages, retained 262 paused (407 total). Local inference then hit AMDGPU reset; after reboot with MTP off, four model calls completed without reset but final prose rejected as tool syntax. Cause of GPU reset unconfirmed. [#189](https://github.com/capnolithyl/AI-Desktop-Companion/pull/189) targets 0.9.96: accurate local errors, one corrective answer retry, safe read diagnostics, private Brain Lab response capture, stable system prefix and cached-token telemetry, scoped project paths and dark selects. 238 NAS/shared tests passed; CI and live replay pending. Owner approval before merge/deploy; keep MTP off, re-run original request and check engine reuse. No private manuscript data in GitHub.
- Baseline Mikan with Obsidian first. Beholder 0.9.92-nas verified in the live UI. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
