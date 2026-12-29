# Mikan Launcher checkpoint · 2026-12-29

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Entrance v1.22.1 (123)

Owner asked to remove swipe-to-enter. Entrance now uses an explicit Enter rooms button; normal scrolling and room gestures are unchanged. Removed the obsolete entrance-only swipe logic and test cases; ordinary room tests remain. [Build and publish for 122](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52522504347) passed; build 123 and phone installation/validation pending. Verify that an upward swipe on Entrance does not enter rooms, the button opens Home, and existing room swipes still work.

## Entrance v1.22.0 (122) — historical

Implementation added on [PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117): solid black entrance before existing rooms; device clock/date, cached weather, next calendar event, optional notification-app count, independent six-app picker, search and drawer. Home intents and screen-off/resume reset to entrance; unlock can still resume another app. Swipe up or tap hint to enter first room; Back from first room returns. Existing room dock, navigation, permissions and Drive precedence retained. No new artwork, animation or NAS dependency. Local environment lacks Android SDK and javac. Gesture regression checks, APK build and publication passed in CI; installed-device verification pending. Test cold launch, Home, unlock from launcher/another app, room motion, search/drawer return, shortcut persistence, weather offline, calendar privacy/permission, notification access and Drive. See [FEATURES.md](FEATURES.md) and [Trello](https://trello.com/c/VEk6xVz6).

## Workshop Tasks and Ideas

Previous signed build 121 (v1.21.0) published; APK CI and NAS smoke CI passed. Beholder 0.9.88 was live December 18. Phone installation and Workshop Ideas sync remain unverified. Both tabs share scoped endpoint, cache and project folder; verify credentials, switching, promotion and offline recovery. See [task card](https://trello.com/c/CkkuAZSP).
