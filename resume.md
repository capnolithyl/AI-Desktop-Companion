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

- Notion writing was live on 0.9.93-nas ([#186](https://github.com/capnolithyl/AI-Desktop-Companion/pull/186)); local inference recovered. Expanded sharing hit the 30,000-block aggregate guard at 400 pages; 262 cached pages preserved. [#187](https://github.com/capnolithyl/AI-Desktop-Companion/pull/187) merged with retries/error display for 0.9.94. [#188](https://github.com/capnolithyl/AI-Desktop-Companion/pull/188) implements opt-in directed project sync for 0.9.95: active, paused cache-only, disabled, per-source transactions and scoped retrieval, retaining existing cached pages. 47 targeted synthetic tests passed; full CI pending. Owner approval required for merge/deploy. Refresh roots, select projects, sync active only, verify retained cache and local lookup. Live version after 0.9.93 not independently verified.
- Baseline Mikan with Obsidian first. Beholder 0.9.92-nas verified in the live UI. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
