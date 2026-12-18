# Mikan Launcher checkpoint · 2026-12-18

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Workshop Tasks and Ideas

Launcher v1.21.0 (121) adds Tasks and Ideas tabs on [PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117) at `abe6605`. Beholder 0.9.88 is in [PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) and merged into preview at `5cc3e446`. Five focused Workshop tests passed locally. [APK CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207884360) and [NAS smoke CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207913895) passed. [Signed build 121](https://github.com/capnolithyl/AI-Desktop-Companion/releases/tag/launcher-build-121) is published. The Beholder Software Updates screen showed 0.9.87-nas on the preview channel. The [0.9.88 preview publication](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50314012805) was queued at setup. Live phone sync is unverified.

Both tabs keep the current Inbox/project folder, refresh through the same scoped endpoint each minute while visible, and cache the last good snapshot. Tasks are explicit `*.task.md` files. Ideas are ordinary project or Inbox Markdown notes. Both navigate to GitHub. Older snapshots still serve Tasks. To enable Ideas, deploy the NAS preview update, confirm the repo/token in Beholder's private environment, and install Launcher build 121. Verify same-folder tab switching, promoting an idea, and offline recovery on the phone. See `nas/workshop-tasks.mjs`, `nas/README.md`, and the [task card](https://trello.com/c/CkkuAZSP).

See [FEATURES.md](FEATURES.md) for earlier launcher work.
