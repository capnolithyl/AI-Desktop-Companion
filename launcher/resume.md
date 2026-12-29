# Mikan Launcher checkpoint · 2026-12-29

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Unified search v1.23.0 (125)

[PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117): shared quick-search dialog adds All / Apps / Google modes. All lists ranked local apps and explicit Google search action; Apps remains offline; Google shows only the action. Enter opens first app or submits Google in Google mode / All with no matches. Existing globe opens Google filter. Browser handoff uses encoded HTTPS Google URL, no query sent by typing or switching filters. Actual result page is in default web handler, no inline result previews or search backend/key. Google Custom Search JSON API is being retired; no scraping. No additional permissions or migrations. APK CI and phone validation pending. Test modes, query encoding, empty state, keyboard, app launch, default browser and no network when typing.

## Entrance v1.22.2 (124)

[Build 124](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52524723578) CI/publish passed. Solid black entrance, clock/weather/next event/notification-app count, independent six-app picker, search/drawer and swipe-up with NO entry button/hint. Existing rooms, Drive and app launching retained. Home and unlock reset entrance when launcher foreground; Android may resume another app. Phone version/gesture, shortcut persistence, calendar/weather offline and permissions remain unverified. See [FEATURES.md](FEATURES.md), [Trello](https://trello.com/c/VEk6xVz6).

## Workshop Tasks and Ideas

Build 121 CI/publish and Beholder 0.9.88 live Dec 18 verified previously. Phone installation and Workshop Ideas sync unverified. Both tabs share scoped endpoint, cache and project folder. See [task card](https://trello.com/c/CkkuAZSP).
