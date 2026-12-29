# Mikan Launcher

## v1.23.1 — Quick search edge spacing

Owner confirmed unified search works on phone and supplied a screenshot of the panel pressed against the display and keyboard edges. Add a transparent outer container with 12 dp side, 6 dp top and 8 dp bottom spacing around the rounded search panel. Retain keyboard resize, weighted scrollable results, input, all filters and search behavior. Tapping the transparent inset dismisses the overlay. No new settings, permissions or dependencies. [Build 125](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52529427050) CI passed; owner observed unified search and filter row. Build 126 CI and corrected device layout pending; verify keyboard shown/hidden, multiple results, narrow/landscape and outside dismissal.

## v1.23.0 — Unified app and Google search

The existing quick search on Entrance and rooms has All, Apps and Google filters above results. All retains ranked local app matches/recent apps and offers a Google search row for a nonblank query; Apps mode is local only; Google mode shows only the browser search action. Press Enter to open the first matching app, or run Google when in Google mode or no app matches in All. The existing globe opens Google mode directly; voice confirmation uses the same browser handoff. Google loads the actual results in Android's default web handler (normally the default browser). No inline web-result retrieval, keystroke uploads, API key, scraping, dependency, NAS request or new permission. Queries are URL-encoded and sent only on explicit submission. v1.22.2 CI and publication passed ([CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52524723578)); v1.23.0 APK CI passed; owner confirmed unified search works and supplied the UI screenshot. Individual offline/keyboard/default browser regressions not independently verified.

## v1.22.2 — Hidden entrance gesture

Owner clarified that only the visible entrance instruction was to be removed. Restore the v1.22.0 swipe-up recognizer and gesture tests; remove the visible entrance hint/button entirely. The black Entrance opens the first room with an upward swipe, while Search and All apps remain available as before. Normal room navigation, shortcut settings, calendar/weather, notification count and Drive priority are unchanged. v1.22.1 APK CI and publication passed ([CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52523302426)); v1.22.2 APK build and publication passed; phone verification pending. No new permissions, settings or migrations.

## v1.22.1 — Tap to enter rooms (superseded)

The black Entrance no longer interprets swipes as room navigation. A labeled **Enter rooms** button opens the first room instead. Ordinary scrolling, search, app drawer, quick apps, room gestures and Drive behavior are unchanged. Removed the retired entrance-specific swipe recognizer and its tests; existing room gesture tests remain. v1.22.0 APK build and publication passed ([CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/52522504347)); v1.22.1 APK build and publication passed; phone validation pending. No new permissions, settings or data migrations.

## v1.22.0 — Entrance (historical)

A separate, solid-black launcher entrance is the default on cold launch and Home intents, and resets after screen-off when the launcher next resumes or receives unlock while foregrounded. Android can still resume another active app after unlock. Swipe upward (or tap the entry hint) to open the first existing room; explicit Search and All apps buttons reuse the existing local search and drawer. Up to six independently stored app shortcuts, initially copied from installed pinned apps; tap to launch, hold to replace/remove, use Add for empty capacity. Existing room layout/dock and Drive mode priority are retained. Back from the first room returns to Entrance. Clock uses the device format; existing weather cache/location and calendar permission/title preference are reused. Optional count of apps with active notifications (no notification text), hidden without listener access or when empty; toggle in Home, dock & drawer. No artwork, animation, new permissions, dependencies or NAS requirement. Entrance shortcut and notification preferences are local-only, not included in the existing layout backup. APK CI and physical-device verification pending.


## v1.21.0 — Workshop Ideas tab

Switch between Tasks and Ideas inside the same Workshop widget. Tasks show explicit `*.task.md` files and their status. Ideas show ordinary Markdown notes with their heading or filename as the title. Both tabs use the same Inbox and project folders, and switching tabs keeps the current folder. Tap a row to open its source on GitHub.

Both tabs use the existing minute refresh, credential, and offline cache. The Ideas tab needs Beholder 0.9.88. Tasks remain available with the earlier Workshop snapshot. No new permissions or settings. Verify the tab layout on the phone in both Workshop renderers.

## v1.20.1 — Workshop tasks from Idea Dump

Workshop reads explicit `*.task.md` files from Idea Dump through Beholder. Browse categories, projects, and subprojects, or open Inbox. Project names come from their README headings. Task rows show Open, In progress, or Done and an optional due date. Tap a task to open its source in GitHub. The illustrated Workshop and the classic Workshop room support the same sync.

Connect once in Settings > Widgets > Tasks & reminders > Idea Dump connection. Beholder needs a read-only GitHub token scoped to the selected repository. The launcher stores a separate encrypted Beholder credential and keeps the last good task snapshot in app-private storage. Workshop checks on entry or resume when due and every minute while visible. The menu offers Sync now and opens the local task manager. Chronomancer still handles timed reminders.

No new Android permission or dependency. APK CI and on-device sync, scrolling, and offline recovery are pending.

## v1.19.0 — Cloud briefing remarks

Optional scoped cloud note in the existing Briefing footer. Connect in Widgets > Daily briefing > Cloud Mikan remark using the private NAS URL and access key once; a distinct encrypted scoped credential is stored, never the owner key. Only time-of-day, task urgency and remaining-calendar categories leave the phone. Local factual rows and deterministic fallback remain; tap note for full text and source/timestamp. Visible foreground polling at most once per minute, NAS admits at most one provider batch every four hours, retains last good note for 24h. Requires NAS 0.9.85. No new dependencies or permissions. CI and device/provider validation pending.

## v1.18.1 — DSM volume descriptions

Storage cards use the optional DSM volume description as their heading and retain the mount path beneath it. Old NAS versions, empty descriptions and unavailable metadata retain the original path. Requires NAS 0.9.84 and updated collector for names; no new configuration, credentials or permissions. Device and CI validation pending.

## v1.18.0 — Illustrated Beholder room

Artwork-aligned server room uses the existing local 9:20 room import and shared dock; board anchors are calibrated to the approved blank 832 x 1849 image (48,211 to 784,984). The existing Beholder data, scoped credentials, tab controls, scrollable rows, service links and freshness rules remain unchanged. Transparent board with gold-accented controls, serif headings, two-column overview metrics and small native outline hardware symbols; storage warnings appear in overview. Artwork alignment is enabled by default when eligible, with a switch in Rooms & wallpaper > advanced and Classic fallback. Import the blank artwork on the existing Beholder page, not the UI mockup. No artwork binary bundled, NAS update, new dependencies or new permissions. CI and on-device fit/scroll validation pending.

## v1.17.0 — Beholder health phase 2

Compact non-stretched dashboard rows; active Docker containers expanded, other/stopped collapsed; network per physical interface, legacy SMART disk values and sector warnings, independent SMART freshness and estimated RAM label. Service shortcuts for DSM, Portainer and DumbMonitor are optional local user-entered HTTP(S) URLs, no credentials or query/fragment, open externally; no guessed endpoints. Add Beholder room also available in Rooms & wallpaper. Existing scoped auth unchanged, older NAS data gracefully unavailable. Requires 0.9.82 preview PR #175 and refreshed host collector for new metrics. CI/device validation pending; custom scene artwork remains separate.

## v1.16.0 — Beholder health room (phase 1)

Settings > Widgets / Integrations > Beholder stats can append a dedicated room when the widget is unassigned; existing placement is retained. Existing scoped HTTPS credential and schema are unchanged. Overview uses a fresh host snapshot when present, otherwise labels the previous kernel/data filesystem metrics; Storage shows mounted volumes and Linux RAID, Services adds optional Docker state. Stale or absent host readings are not displayed as current. SMART and temperatures remain explicitly unavailable. No new permissions or dependencies. Preview backend PR #172, host collector installation, APK CI and device validation pending. Custom illustrated room artwork is not included; existing scene import/standard room layout is supported.

## v1.15.1 — Settings welcome banner sizing

Owner screenshot confirms v1.15.0 illustrated settings hub, category cards, icons and ribbons render on device; corrected build 112 CI passed. The welcome artwork appeared as a shallow strip above its title/subtitle. Replace the wrap-content FrameLayout with a content-measured horizontal layout using the existing image as its full-size background. Weighted text/illustration columns (61/39) reserve the sleeping cat area; minimum 116 dp height and vertical padding allow the banner to grow for larger fonts. No deferred layout listener, asset changes, preference changes or changes to other settings screens. Corrected APK CI and device verification pending, including large text and narrow screens.

## v1.15.0 — Modular illustrated settings

Shared SettingsHub uses bundled offline artwork: dedicated quiet library background, sleeping-cat banner, scalable walnut panel/button/ribbon surfaces and gold icon atlas crops. Settings home has three grouped sections with nine categories; Rooms & wallpaper lists actual pages and room-type thumbnails, links to artwork editing, page map, home editor, separate wallpaper picker and advanced layout compatibility. Lock screen and Dream Mode are grouped; Integrations links to the existing service configuration pages. Existing widget configuration, Android permission actions, import flows and all saved preference keys retained. Legacy artwork renderer and scenic switches moved to Layout compatibility, not removed or automatically changed: their values still govern Classic and illustrated layouts. Back follows navigation history (canonical parent fallback after process recreation); same-section rebuild retains scroll position. Native controls remain dynamic, no baked-in text or switches. No new permissions, dependencies, credential changes, or home/dock artwork changes. 43 optimized WebP assets (~255 KiB) bundled; not every optional icon is used yet. Separate DreamSettingsActivity and platform dialogs retain their existing layouts. Owner screenshot confirms prior parchment email preview; new settings CI and device visual/navigation/accessibility validation pending.

Build correction (2026-12-13): both initial v1.15.0 APK jobs failed Java compilation in SettingsHub.render because the banner layout-listener parameter `b` conflicted with the local back-button variable. Renamed the back-button variable; no changes to layout, assets or settings. Initial publication job was skipped, so versionCode 112 is retained. Corrected CI succeeded (run 49195092872); owner screenshot confirms the hub renders on-device, with a welcome banner alignment issue addressed in v1.15.1.

## v1.14.3 — Runagaldr parchment correspondence

Email preview uses a native transparent-window dialog over the dimmed room, with the generated decorative parchment bundled as a compact alpha WebP (150×200, 2542 bytes). Nine-slice drawing preserves edge and corner proportions across window sizes; a cream fallback is used if decoding fails. Sepia subject/sender/date and selectable dark body text scroll together, with Close and Webmail actions fixed at the bottom. The dialog is bounded to 80% of the current screen height (maximum 760 dp), with width capped at 520 dp. No change to mail retrieval, security, sessions, other rooms, or permissions. Owner screenshot confirms v1.14.2 actual message body preview works; new parchment appearance, long text scroll, selection and dismissal pending CI/device validation. No new artwork import required.

## v1.14.2 — Runagaldr readership line chart and message overlay

Replaces the seven-day page-view bars with an ink-brown line and point markers, preserving gaps for missing snapshots, with a compact single-line heading and unchanged visits/views totals. Tap an inbox row for a themed scrollable native overlay with sender, subject, date and on-demand read-only message text. Fetch by IMAP UID plus UIDVALIDITY, verified TLS, READ_ONLY and PEEK; cap raw MIME at 512 KiB and displayed text at 60,000 characters. Plain text preferred; HTML converted to unlinked text locally, no WebView, images, remote resources, attachments, reply, or flag changes. Large/deleted/unreadable messages have explicit fallback to webmail. Preview is transient, not stored or sent to AI; separate single worker, one in-flight preview and no stale result shown after dismissal or connection change. Existing mailbox/session and room artwork retained, no new permissions or dependencies. Owner screenshot confirms v1.14.0 mailbox envelopes and readership aggregates displayed; owner screenshot now confirms a real message body opens in the overlay. Line chart, unread preservation and cancellation not independently verified.

## v1.14.1 — App management shortcuts and warm menus

Long-press a drawer app, Home shortcut or dock app for App info and, on non-system apps, Uninstall. The App options submenu also exposes both actions. App info opens the Android package settings; Uninstall invokes the standard package-delete intent, with Android confirmation/policy checks and App info fallback if the intent cannot launch. Adds normal manifest permission REQUEST_DELETE_PACKAGES; no silent uninstall or privileged deletion. System apps have App info only, folders retain their existing controls, launcher itself is excluded. Existing package-change receiver refreshes the catalog; no optimistic removal or changes to retained shortcut positions. Drawer app menus, app options, category and hide dialogs use the warm amber/brown Mikan theme, and Home/dock popup uses matching themed context. Device confirmation, cancel, system-app handling, catalog refresh and visual checks pending.

## v1.14.0 — Runagaldr editorial archive

Optional Runagaldr widget and room (Settings > Widgets > Runagaldr > Add Runagaldr room, then Appearance > Room artwork). Three independent measured anchors on the approved blank 9:20 artwork: correspondence, readership, and four verified editorial shortcuts. Shared dock, gestures and other room placement preserved. Mail connects to contact@runagaldr.com using direct Hostinger IMAPS with certificate/hostname validation, read-only folder, unread/recent tabs, bounded newest 40 envelopes per view and header preview; full body/reply/attachments are webmail-only. Password encrypted with Android Keystore and excluded from portable backup; headers and analytics only in memory, foreground refresh at two-minute intervals or explicit refresh, errors displayed. Readership requests authenticated aggregate JSON from Runagaldr using an app-local WebView dashboard session, seven completed days with missing-day coverage, visits (not unique visitors), page views and a compact trend chart. Browser shortcut login is independent. No new Android permissions. Image remains manually imported like other rooms; not bundled. Owner screenshot confirms artwork-aligned room on device; Runagaldr endpoint production deployment succeeded. Owner confirmed both connections, with mailbox envelopes and readership totals visible on device.

## v1.13.0 — illustrated Oracle room

Optional Artwork-aligned Oracle uses the approved blank 9:20 fortune-teller art on the ChatGPT-only non-Home page, with Immersive rooms, Scenic composition and Shared illustrated dock enabled. Normalized 832×1849 anchor fits the celestial board between its crest and the character overlap. Existing ChatGPT heading, unread status, Open/+ Chat, Projects/Chats/Alerts and Manage retained. Compact plum-and-gold controls, selected gold tab, dynamically drawn parchment rows with double ornamental borders and decorative celestial emblems, dark serif titles and existing subtitles. All rows scroll inside the board; counts/import timestamp and Manage stay anchored. Existing click/hold-to-pin, snapshot import, notification history, consent and preview controls, link validation and local data unchanged. No live ChatGPT sync, new permissions, new network calls, bundled art or changes to Classic. Shared footer and cube reused; character opens companion. Toggle backed up, artwork manually imported; existing page label left unchanged (can rename through page manager). Five previous rooms visually approved; Oracle is sixth room implemented, CI and device fit/action validation pending. Decorative card motifs are generated geometric/glyph designs, not exact reproductions of individual mockup illustrations.

## v1.12.0 — illustrated Cinema room

Optional Artwork-aligned Cinema uses the approved blank 9:20 theater art imported on the Cinema-only non-Home page, with Immersive rooms, Scenic composition and Shared illustrated dock enabled. A direct 832×1849 coordinate anchor fits the left marquee below launcher chrome and above its decorative corners. Warm serif/amber tabs, library filter, Surprise me and inline refresh; no persistent heading/sync subtitle or empty placeholder rows. Loading, errors, stale, disconnected and empty states remain visible as text; refresh state also accessible through tooltip/description. Actual posters, titles, episode metadata and continue progress use existing Jellyfin data with compact rows and bounded scrolling; pagination retained for more than three results, Open Jellyfin fixed below. Character opens companion; shared dock and cube layer reused. Existing account, HTTPS, encrypted session, cache, refresh cadence, detail links, optional remarks and privacy unchanged. No watchlist, native playback, bundled art or new permissions; Classic and other rooms unchanged. Setting backed up; manual image import required. Narrow board may require scrolling and truncate long titles at two lines; layout, touch targets, filters, navigation and links need device verification. CI run 48656654916 passed; owner screenshot approves the Cinema layout with two real poster rows, no placeholders and shared dock.

## v1.11.2 — Workshop calendar reading order

Owner feedback: v1.11.1 ruled spacing is improved, but the lighter date above each bold event makes grouping ambiguous. Workshop-only event title now appears first in bold serif, with italic date/time underneath. Existing nine ruled baselines, four-entry capacity, fitting/ellipsis, and title privacy remain; final date line reserves the castle safe area instead of the title. Accessibility description follows visual reading order. Classic calendar and all other rooms are unchanged. No new art, settings, permissions or data access. CI run 48648967600 passed; owner screenshot confirms title-first grouping and approves Workshop readability.

## v1.11.1 — ruled Workshop calendar

Workshop-only calendar uses nine measured artwork rules, with a heading and two lines per event (date/time together, title below). Up to four complete upcoming entries, single-line text fitted down to compact sizes, ellipsis for exceptionally long names, full titles retained in accessibility text; final title has a narrower safe area to avoid the castle. The existing calendar tap/long-press, title privacy, data and permissions are unchanged. No new artwork/settings; Classic and other rooms unchanged. CI run 48647837192 passed; owner screenshot confirms four events aligned to parchment ruling. Owner requested clearer event grouping.

## v1.11.0 — illustrated Workshop room

Build correction: initial CI run 48643612894 passed all rule tests but failed Java compilation at TaskPanel.java:199 (missing closing parenthesis in the compact task-link button). Corrected the syntax; version stays 1.11.0 (103) because the failed run produced no APK. Replacement CI run 48644314338 passed; owner screenshots confirm the Workshop task folders, open tasks, agenda and shared dock render on device. Calendar baselines did not match the parchment ruling.

Import the approved blank 9:20 Workshop image on the Tasks page under Appearance > Room artwork. Enable Artwork-aligned Workshop with Immersive rooms, Scenic composition and Shared illustrated dock; Tasks and Upcoming must occupy the same non-Home page. Compact wooden project board and parchment agenda reuse existing task and calendar data/actions, with Mikan on the right. Classic and other rooms unchanged. v1.10.2 CI passed and owner approved Kitchen appearance; new build and device fit/actions pending.

## v1.10.2 — streamlined Kitchen menu

Wide Kitchen drops duplicate Week tab and normal Heroes' Feast heading/sync subtitle, with three tabs and inline refresh. Coffee is the fallback if Week was selected. Parchment heading now has week arrows; tap to return to current week or open the plan, hold to open the plan. Loading/error/stale messaging remains. More space for scrollable lists, no art changes or new settings. Classic and original side-by-side Kitchen unchanged. v1.10.1 CI passed and owner confirmed readable full-week planner; new build/device checks pending.

## v1.10.1 — full-width Kitchen artwork

Replace the Meal Planner room image with the new stacked blank 9:20 kitchen artwork, then enable Appearance > Full-width kitchen artwork (keep Artwork-aligned Kitchen enabled). Larger menu and seven-row parchment, full labels, centered serif heading and shared existing Feast data/actions. Kitchen-only artwork mapping compresses the blank board if needed to keep the intact parchment above the fixed shared dock. Old side-by-side profile retained when the toggle is off. v1.10.0 CI passed and owner observed working tabs/overview but cramped space. New build/device validation pending.

## v1.10.0 — illustrated Kitchen room

Import the approved blank 9:20 kitchen illustration on the Heroes' Feast page under Appearance > Room artwork, and enable Artwork-aligned Kitchen with Immersive rooms, Scenic composition and Shared illustrated dock. The same FeastPanel snapshot drives compact live menu tabs and a separate seven-day parchment overview of the selected week. Existing grocery actions, coffee picks, baby filters and recipe links remain; tap a meal to open it or hold for its full name. No new backend, login or assets. Smaller controls and scrolling are necessary on the narrow board; device fit and interaction verification pending. v1.9.4 CI passed; cube device behavior not explicitly confirmed.

## v1.9.4 — illustrated room cube transitions

Restores the existing cube/slide effect for illustrated rooms using a dedicated full-window motion layer; header and shared dock stay fixed between illustrated rooms. Not-yet-illustrated pages in immersive mode rotate as full-window legacy faces so transitions use matching dimensions. Classic-only mode keeps its original content-only motion. Existing cube preference, reduced-motion behavior, swipe and map navigation retained. v1.9.3 CI passed and Briefing appearance approved; new build/device checks pending.

## v1.9.3 — compact Briefing and expression portrait

Smaller journal greeting and higher summaries; flexible blank space keeps the encouragement near the bottom without imposing a scroll range. Artwork-only scroll bodies intercept gestures only for actual overflow. Restores the existing dynamic expression portrait on the work clipboard. Home, shared footer, Classic and work actions unchanged. v1.9.2 CI passed; new build/device checks pending.

## v1.9.2 — ruled Briefing typography

Refines the illustrated clipboard and journal against the mockup: measured content bands rather than equal-weight rows, painted serif board lettering, amber action buttons, centered paw/title and italic date, parchment-aligned summaries and centered encouragement. Reuses all native actions and existing overflow scroll; large text may depart from the ruling to stay readable. Home, shared dock and Classic unchanged. v1.9.1 CI passed and owner confirmed stable footer across both rooms; new build/device checks pending.

## v1.9.1 — shared illustrated footer

Replace Home and Briefing room artwork with the matching 9:20 versions that have no page plaque, dock or search housing, then enable Appearance > Shared illustrated dock. A single launcher-owned footer is positioned near the safe bottom edge on both artwork-aligned rooms, with matching cocoa/gold surfaces and live native controls. Original image-aligned footers remain available when the toggle is off. No changes to room anchors, Classic, pinned apps or data. Build and device appearance/interaction pending; briefing typography polish remains separate.

## v1.9.0 — illustrated Briefing room

Import the blank 9:20 clipboard/journal illustration through Appearance > Room artwork on the page containing Work reminders and Daily briefing. Enable Artwork-aligned Briefing alongside Immersive rooms and Scenic composition. Existing live work actions render on wood and daily summaries on parchment; overflow scrolls, dock/search/page selector align to illustrated sockets, character/header open companion. Requires both widgets on the same non-Home page with no other widgets/shortcuts. Appearance reports fallback reason. Classic and Home retained. Build/device fit and action checks pending.

## v1.8.8 — illustrated speech and companion access

On artwork Home, tap Mikan OS or its cat icon to open Pocket Mikan (web fallback if unavailable), or hold the illustrated character. Tap the character to show/hide a compact warm speech bubble near her face, with an explicit companion link and separate actionable remark. Bubble wraps to content within its scene bounds; preview is limited to two lines. v1.8.7 CI and full-height visual approval recorded; new device launch/appearance checks pending. Classic remains unchanged.

## v1.8.7 — full-height Home artwork

Import the approved 9:20 extension (841×1870) through Appearance > Room artwork > Home after updating. Artwork-aligned Home automatically selects the extended coordinate profile for approximately 9:20 images, draws the scene across the window behind the header/system bars where supported, and maps existing live controls into their illustrated surfaces. The older 9:16 image still uses the original profile. Appearance shows the profile. No asset bundle or manual layout migration. Mapping is calibrated to these specific images; device fit and system bars remain to verify. Geometry test added to CI.

## v1.8.6 — concept-matched clock plaque

Replaces the artwork Home clock's stacked labels with a dedicated live inscription renderer: larger serif numerals, baseline-aligned AM/PM, fine golden rule, lower date, restrained tilt and warm shading. Scales with the artwork, fits long strings, respects system time format and locale, retains tap-to-clock and accessibility description. Classic and other controls unchanged. v1.8.5 CI passed and device appearance observed; new build/device verification pending.

## v1.8.5 — painted clock and room chrome

Artwork Home's clock inscription follows the wooden plaque with a subtle 3° clockwise tilt, warm ink and stronger shadow. The top margin extends a small blurred sample of the actual room artwork beneath a warm gradient, fading into the scene. No live blur or layout changes; Classic remains unaffected. v1.8.4 CI and owner visual confirmation recorded; new device and build checks pending.

## v1.8.4 — illustrated Home polish

Artwork-aligned Home gets smaller amber lantern-style notification lights, serif display typography, warm ivory/honey text, subtler shelf labels and media metadata, a smaller seek thumb and warm margins. Uses built-in system fonts and static drawing; no additional assets or permissions. Existing room coordinates, controls, settings and Classic appearance are retained. v1.8.3 CI passed and owner confirmed alignment visually; new build/device validation pending.

## v1.8.3 — activation fix

Appearance now reports readiness or the precise reason Artwork-aligned Home cannot activate, plus image dimensions, shortcut count, width dp and font scale. Removed redundant font-scale and strict 9:16 eligibility checks; contain scaling uses the actual portrait artwork aspect. Compatible first-page scene, portrait >=320dp, eight or fewer shortcuts and 3–5 dock slots required. Existing artwork and switches retained. Large text may not fit illustrated slots; previous modes remain available. Build/device confirmation pending.

## v1.8.2 — artwork-aligned Home

Import the approved blank wooden-clock/shelves Home artwork in Settings > Appearance > Room artwork, then enable Immersive rooms, Scenic composition and Artwork-aligned Home. Exact image-relative anchors and uniform fit scaling align live transparent controls with the artwork; no crop or duplicated panels. Tap Mikan for a remark; hold to open companion. First page only, maximum eight shortcuts, compatible portrait display and normal font scale; otherwise falls back. Dark margins may remain on taller screens; compact controls need device verification. Disable the new toggle to return to the previous scenic arrangement. No bundled new art or grid changes.

## v1.8.1 — scene composition

On compatible portrait immersive Home pages, Scenic composition (Settings > Appearance) renders an independent asymmetric layout rather than Classic's mixed grid: wooden clock, right-side weather, Mikan speech, shortcut shelf and compact music. The Classic grid/editor and existing assignments remain unchanged. Disable Scenic composition for previous placement. Unsupported page content, native widgets, landscape and large fonts retain the previous renderer. Room artwork and phone testing still required; arbitrary drag placement is future work.

## v1.8.0 — Mikan’s House preview

Optional immersive rooms in Settings > Appearance: import one portrait scene per page, then enable Immersive rooms. Classic remains default; pages without artwork keep Classic. The room image already includes Mikan; live Mikan remarks, app icons, clock, weather and controls are rendered separately. Shared translucent surfaces and unified footer are first-pass styling, not a fixed illustrated layout. No asset bundle is shipped yet; save the Home artwork to your phone and import it. Layouts stay unchanged, image files remain local and are not included in settings backup. CI and device validation pending; remaining room art and material-specific widgets are future work.

**Living reference:** [Feature inventory and verification status](FEATURES.md). Read [launcher maintenance rules](AGENTS.md) before making changes. Update the feature inventory in the same change as every launcher feature, fix or release; distinguish implementation from tested behavior.

Offline-first native Android home app, same package ID and signing key. Optional web shortcut and updater remain independent of core home functions.

## Home pages & folders
In v1.6.1, hold an occupied tile in the 2D page map to rename it, or choose Rename page in the Home editor. Names are local, included in layout backups and shown in the map and spatial footer; blank restores the page number.
Favorites retain their old order; first N valid entries remain dock items, remaining entries flow into 1–4 configurable rows per page. Swipe left/right or tap arrows. Settings > Minimum home pages adds empty pages. Settings > Create app folder picks installed apps, preserving existing shortcuts; folders are additional shortcuts and can be edited, renamed, moved or deleted. Manage favorites and drag onto a visible pinned tile to reorder; cross-page movement via menu. No free-position grid or drag-to-create-folder yet.

## Built-in widgets
Clock, Mikan and music can be assigned to a page or hidden in Settings > Pages & widgets. Third-party Android AppWidget hosting first added in v0.15.1 (managed full-width section; see below); arbitrary pixel placement not supported. Music uses Android MediaSession metadata/album art and supported previous/play/pause/next controls. Enable notification access explicitly under launcher settings. Optional notification dots show active non-ongoing, non-summary notifications (not unread message counts), including folder member notifications. Only app identifiers are retained temporarily in memory; no notification content is stored or transmitted. Android may restrict notification access for sideloaded apps; leave disabled if desired.

## Existing features
Wallpaper, icons, grid/dock sizes, persistent favorites, custom portrait and HTTPS Mikan Web link, signed GitHub release updater. No NAS requirement for core home; configured visible weather may refresh on foreground entry. Other network actions are user initiated. Existing portrait, web address and favorites remain intact on upgrade. Reset portrait returns to default.

## Verification
Test update from v0.9; app launches, page changes, folder CRUD and restart persistence, widget page/visibility, music controls in Spotify or another player, notification dots after grant and revoke, airplane-mode cold boot with NAS offline, stock launcher fallback. Device validation is required.

## v0.5 polish
Compact home layout, visible scroll affordance, auto-height two-line labels, normalized adaptive monochrome icons, softer amber panel gradients/shadows, page navigation hidden for one page. Music has painted amber controls and a time/progress scrubber when media sessions report duration; seeking is enabled only with ACTION_SEEK_TO. Horizontal page gestures are suppressed when a touch starts on the scrubber. Verify short/tall displays, large font scaling, paused/playing state, unknown duration, unsupported seeking and switching tracks. Small screens can scroll rather than shrink text or hide apps.

## v0.6 mockup-inspired home
Larger full-bleed portrait with gradient blending, illustrated Mikan card with chat bubble, cat/paw vector marks, short date, optional favorites heading and music below the favorites. Separate transparent character artwork import (Settings > Mikan) preserves the old portrait as fallback; optional asset portraits/character.webp. Import is local, supports alpha, no server required. Manual HTTPS HEAD connection check in settings only, result is last web response, not proof of NAS or model health. No automatic polling. Weather/calendar and half-width widget dashboard were subsequently implemented in v0.7. Verify portrait fallback, alpha, large fonts, web shortcut, manual check and offline home.

## v0.7 dashboard
Weather next to clock, music next to agenda when both share a page and screen/font size permits. Stacked mode selectable; each widget can be hidden or moved independently. Weather uses Open-Meteo (free non-commercial, model-based) and GeoNames geocoding; select city explicitly, no GPS, forecasts fetched only while foregrounded and visible (or explicit refresh); 30-minute cache and stale/offline label. Fahrenheit default, Celsius available. Calendar uses Android CalendarContract.Instances (read-only runtime permission, next seven days, up to two upcoming/ongoing visible instances, no data sent or stored). Calendar titles can be hidden; tap calendar card for calendar app or permission. Verify city selection/units/cache/offline, permission denial/revocation, recurring/all-day events, page pairing and large-font fallback. No Google account credentials required. Existing favorites, art, updater and settings preserved.

## v0.8 design system
Shared warm panel/tile gradients, two-tone themed glyphs and custom common-app artwork, floating or framed dock, page dots, compact settings glyph, lighter clock typography, matching lower widget heights, circular amber play/pause, agenda decoration and a search bar with local app search, explicit browser web search and opt-in Android speech recognition (review query before search). No new app permissions. Existing custom portrait remains; no bundled cutout, shuffle/repeat or lockscreen implementation. See FEATURES.md for device evidence and remaining tests.

## v0.9 settings overhaul
Seven dedicated categories: Appearance, Home screen, Widgets, Weather & calendar, Mikan, Permissions & privacy, System & updates. Themed menu cards, local wallpaper previews, art preview, native switches, segmented choices, permission status and installed version. Existing dialogs/actions and preference keys preserved. Submenu back returns to hub; hub back returns home. No new permissions. See FEATURES.md for coverage and pending device verification.

## v0.10 customization and reliability
Custom local home wallpaper and individual icon overrides, rows and icon size, section order presets, independent widget pairs, folder icon grid and drop-onto-folder actions. System settings export/restore validated local JSON (layout/preferences/folders only, not image binaries, private server/location or permission grants). Lockscreen section imports/previews and explicitly sets Android lock-only wallpaper; does not replace secure keyguard. See FEATURES.md for test checklist; physical offline reboot still required.

## v0.11 lockscreen crop fix
Before applying a lockscreen wallpaper, preview the portrait display aspect ratio and adjust horizontal/vertical position and zoom. The same crop is rendered to a screen-ratio bitmap (long edge capped at 2560 px), supplied with explicit full-bitmap crop hint and FLAG_LOCK. Reset restores centered fill; cancel leaves wallpaper unchanged. Android may still zoom slightly. No new permissions. Existing image remains available for reframing. Device verification pending.

## v0.11.1 performance
Warm Home retains the existing view; package changes trigger debounced asynchronous catalog refresh, and app icons load on demand. Cold initial app labels still queried synchronously. Bounded icon and artwork caches, deferred initial media refresh, foreground timers only. Settings > System & updates > Performance diagnostics shows in-memory timing samples (Activity callback to pre-draw, not actual system touch-to-display latency), home build, catalog and media/badge refresh, with Copy/Reset. No telemetry or new permissions. Real-device performance and package/permission regression tests pending.

## v0.11.2 widget shortcuts
Tap the music card outside its interactive controls to open Spotify by default, a configured weather card to open installed Weather, and the clock/date to open Clock. Settings > Widgets > Tap shortcuts selects another installed app or automatic default. Missing targets offer a local app picker. Weather long-press retains forecast options and unconfigured tap retains city setup. No network or new permissions; selected targets local, not included in current backup. Owner reports perceived improvement in v0.11.1; objective benchmarks and v0.11.2 device validation pending.

## v0.11.3 Pocket Mikan shortcut
The Mikan character card now opens installed Pocket Mikan (`dev.capnolithyl.mikan.pocket`) through its standard Android launch intent. The card label reflects app availability. If unavailable, the existing saved web URL is a fallback; Settings > Mikan also retains an explicit browser action. Pocket Mikan manages its own NAS address, login and WebView session. No new permissions, connection checks on tap, or changes to Pocket itself. Device validation pending.

## v0.11.4 drawer performance
Replaces the eager all-app ScrollView with native adapter-backed GridView in a constrained viewport. Only needed cells are created/recycled; filtered results update the existing adapter, existing icons and click/long-press actions are preserved, visible badges are rebound and refreshed separately, imported icons refresh in the drawer. No new permissions or dependencies. Performance diagnostics include first/repeat drawer open to pre-draw, setup, filter/submit and individual cell binds. Measurements are app-side only, no claimed speedup until device testing. A–Z index and sorting remain planned for v0.12.1.

## v0.11.5 calendar correction
Use Android's documented visible-occurrence query and exclude only explicitly canceled statuses (SQL != previously excluded NULL). Refresh after resume and allow widget long-press refresh/diagnostics. Calendar diagnostics in Weather & calendar settings reports only local/visible calendar counts, occurrence/filter counts and error class; no account names, event titles, or network. Differentiate no local calendars, no visible calendars and no upcoming events. Owner confirmed events now appear after enabling Google Calendar > Settings > General > Share Google Calendar data with other apps and refreshing/synchronizing the calendar. If permission is granted but diagnostics report zero local calendars or occurrences, check that setting and local sync. Additional calendar regression tests remain pending.

## v0.11.6 header system stats
Small two-line RAM and internal data storage used/total indicators in the home header beside Mikan OS, with tap-to-view details and available values. Enabled by default; Settings > Home screen > Header system stats toggles them. Display setting is included in JSON backup. Reads Android MemoryInfo and StatFs asynchronously using existing local worker, throttled to at most one sample per 30 seconds while Home is foregrounded. No new permissions or background service. RAM is total minus Android's available-memory estimate; storage measures the internal data filesystem rather than advertised capacity. Device layout and performance regression pending.

## v0.11.7 dynamic Mikan remarks
The character bubble keeps its time-based greeting and rotates local messages approximately every 45 seconds, changing sooner when context changes. Supported active WhatsApp/SMS/chat/email app notification presence (not unread counts), fresh existing weather cache, imminent timed event from current agenda snapshot, and playful fallback lines. No sender names, notification bodies or event titles; no AI, extra network requests or new permissions. Settings > Mikan offers master and individual source switches, enabled by default subject to existing Android permissions; preference backup supported. Removed visible Pocket Mikan status and shortcut lines; whole card still opens Pocket Mikan or web fallback. Device verification pending.

## v0.11.8 actionable remarks
Tap the character artwork to open Pocket Mikan (existing web fallback); tap the separate speech bubble to open its indicated target. Typed remarks carry exact supported active notification package, configured weather shortcut, or calendar action; no interpretation of text. Subtle target label/arrow, idle tap-to-cycle, disabled remarks have no bubble action. Permission/context rechecked on tap; stale/missing app is handled locally without launching a substitute. Rotation uses stable action identity and current text, so minute countdown updates do not constantly restart it. No additional permissions/network/AI or delivery-event inference. Device validation pending.

## v0.12.0 quick app search
Home search opens a separate bottom dialog above the keyboard while retaining the existing Home hierarchy/page. Swipe up near bottom still opens the full drawer; explicit web/voice controls are unchanged. Search cached installed apps locally, ranking exact/prefix/word/substring/multiple-term/package matches; render up to five themed rows. Tap a result or Go/Enter to launch, close/Back/outside to dismiss. Empty query offers recent and pinned apps; local list stores at most 12 successful launcher-observed app launches, excluded from backup. No usage permission, new network requests or inference. Catalog refresh updates open results; pending Home refresh follows dismissal. Timing diagnostics include quick search open-to-pre-draw and rank/render; pure Java ranking cases in launcher CI. Physical keyboard/IME, layout and performance validation pending. Home editor remains the next phase of v0.12.

## v0.12.1 home editor (first phase)
Long-press empty space or the Mikan OS label, or use Settings > Home screen > Edit home screen. Dedicated editor lets you drag or select a shortcut then tap a slot (including across pages), swap/create a folder when dropping on another app, add unpinned apps, add/remove empty pages, reorder pages and move widgets between pages. Saves on each change; existing packed layout stays until a slot/page edit, dock retains its ordered favorites prefix, including unavailable shortcuts to prevent shifting after uninstall. Editor allows up to 20 pages. A not-yet-full dock must be filled or reduced before adding a new app directly to a Home slot. Grid-size changes reinterpret linear slot positions. Existing widget sections and sizes are unchanged. Free widget positioning/resizing is a later phase. Reset app positions in Home settings returns to packed layout; legacy explicit favorite reordering also resets slot order. Validated sparse slot data included in backup. No new permission/dependency. CI slot tests and device checks pending.

Build correction: initial v0.12.1 CI passed the quick-search and home-slot model tests but failed Java compilation due to a variable name conflict in LauncherBackup.checked. Renamed the loop variable; retained versionCode 21 because the failed run did not publish an APK. Rebuild pending.

## v0.12.2 live mixed grid
Enable from Home settings or the page manager to opt into the scrollable mixed app/widget grid. Long-press Home to edit in place; hold tiles to move, hold the corner handle to resize, or tap a widget to choose an available size. Grid rejects overlaps/out-of-bounds moves, uses content-aware row heights and enforces minimum widths. Page manager remains for cross-page changes and folders. In live edit tap dock slots to swap or replace shortcuts; dock still uses favorites prefix, not independent empty slots. Existing section layout remains available by turning off mixed grid. Layout backup includes mode and positions. Pure Java model tests added; CI and physical layout/performance pending.

## v0.12.3 drawer overhaul
Full app drawer gains an independent #/A–Z scrubber with active-letter overlay and haptic feedback, A–Z/Z–A/recent/frequent sorting, user-created app categories, hidden-app management and independent 3–5 column density. Use drawer toolbar and overflow menu; long-press an app for its options/category/hide. Index is hidden while searching or in recent/frequent sort. Hidden apps remain available in Home and quick app search. Launch history only records successful launches observed by Mikan, can be cleared, and is excluded from backup. Sort/density/index/category/hidden settings are included in backup. No new permissions, AI, or system-wide tracking. CI helper tests and device checks pending.

## v0.12.4 alphabet section polish
Alphabetical drawer modes show full-width letter headers only for populated sections, with apps in separate 3–5 column rows. The index jumps to the header, including nearest populated letter fallback. A continuous magnification wave follows the finger: active letter extends farthest left, nearby letters progressively less, and the wave settles on release. The previous centered popup is replaced by the wave. System animation disablement is respected for transitions. The rightmost strip alone accepts new touches; app cells behind the wave remain normally tappable outside it. Search and recent/frequent sorts remain flat rows. Native ListView recycles headers and rows of cells, preserving app tap/long-press, icons and badges. CI section/wave tests added; device validation pending.

## v0.12.5 direct shortcut removal
Long-press a pinned app or folder on normal Home or the dock to open the shortcut menu; Remove from Home/dock unpins it, Move/edit layout opens the editor. Both editor modes show a minus control on shortcuts, separate from the drag surface. Live dock picker also offers Remove from dock. Removal does not uninstall or hide the app, delete folders or remove folder membership. Sparse positions are retained and the removed mixed-grid placement is cleared. Packed legacy layout and ordered dock prefix still reflow as before. CI and device validation pending.

Build correction: initial v0.12.5 CI passed all five model test suites but failed Java compilation because the MixedHomeGrid.Callbacks interface was missing its closing brace. Restored the brace; versionCode 25 retained because the failed build published no APK. Rebuild and device validation pending.

## v0.12.6 searchable shortcut picker
Tap an empty app slot in the page editor or a dock slot in live edit mode to open a themed picker with searchable, recycled icon rows. Browse alphabetically, tap search for keyboard, match app names/packages using existing local QuickAppRank, select via tap or Go/Enter without launching. Home offers unpinned apps only; dock includes folders and already pinned entries with a separate removal action. Close/cancel leaves layout unchanged. Existing dock-prefix constraints remain. No new permission, dependency or network. Ranking tests reused; build and device validation pending.

## v0.12.7 movable widgets and compact grid
Long-press Home or Mikan OS to enter editing; if still using sections, choose Move apps & widgets to enable mixed layout. Tap a widget's ✥ handle or a tile and then a destination; long-press and drag with the tile centered under the finger, including full-width widgets. Resize with the corner arrow. Smaller row minima grow to measured content, reducing reserved vertical space. Close vertical gaps explicitly shifts tiles upward while retaining spans/horizontal positions and rejecting collisions; existing saved positions otherwise remain. Page manager still handles cross-page operations. Model tests cover compaction; device validation pending.

## v0.12.8 direct tile dragging
In live edit mode touch and drag any app or widget body; no separate move handle and no long-press needed. The gesture begins after Android touch slop, with the shadow anchored at the actual grip point. An isolated content layer keeps elevated widget cards below the editing surface, and opaque resize/remove controls remain on top. Tap a tile then empty space is still an alternative; touching another tile always permits dragging. Scroll from empty grid space. Outside edit mode widget actions are unchanged. Existing placements and collision rules unchanged. CI/device testing pending.

## Planned v0.14 expression assets
Theme engine deferred at owner request. Upload `default.webp`, `pouty.webp`, `sleepy.webp`, `surprised.webp`, `excited.webp`, `concerned.webp`, `smug.webp`, and `freezing.webp` into `app/src/main/assets/portraits/expressions/`. Standard Android assets are packaged alongside the generated assets; leave existing portrait fallback untouched. No runtime changes yet.

## v0.14.0 dynamic expressions
The eight bundled portraits are selected by explicit expression tags on existing local remarks. Notifications use Surprised, upcoming events/thunderstorms Concerned, rain Pouty, snow/cold Freezing, late/early idle Sleepy, playful idle Smug and celebratory idle Excited; normal idle/default uses Default. No delivery inference. Crossfade 220ms on expression change only; respects disabled system animations, bounded lazy 8 MiB cache, fallback to default then saved portrait. Enabled by default; Settings > Mikan > Dynamic expressions off restores existing custom portrait/cutout without deleting it. No new permissions, AI or network. Toggle included in settings backup. CI rules/asset header checks and physical device validation pending.

## v0.14.1 richer personality
Time-aware idle lines, battery reactions, selected local holiday greetings and safe delivery-app notification hints. Battery uses the Android sticky broadcast (15-second foreground sampling), not a background service. Delivery hints use actual active notification package presence and open that app, not delivery status or message contents. Supported apps: UPS, FedEx, AfterShip, Route, Shop. Optional Web reachability remarks (off by default) reuse a configured HTTPS endpoint with HEAD, no redirects/auth, bounded timeouts, 5-minute foreground interval and 10-minute snapshot TTL; not an authenticated NAS or inference health check. Separate source toggles, settings backup, no new permissions. Rotation keeps current remark on unrelated removals and prioritizes newly available context. Prior v0.14.0 launcher CI passed and owner liked expressions; v0.14.1 CI/device checks pending.

## v0.14.2 NAS health remarks
The existing Web reachability setting is renamed NAS health remarks; its preference key is unchanged. GET `/api/health` at the configured HTTPS origin (drops path, query and fragment) instead of HEAD on the UI. The NAS already exposes a minimal read-only `ok`, `service`, `maintenance`, `idle` response before app auth. The launcher validates its identity and Boolean fields and reports idle/busy/maintenance, access protected, missing/unverified endpoint, error or unreachable. Busy may include chat, learning, Brain Lab, knowledge work or writes; not necessarily inference. No provider probing or credentials, no redirects, bounded 4 KiB response, 5s connect/read timeouts, same optional foreground interval/TTL. Manual check under Companion Connection. Keep Beholder loopback port and private Tailscale Serve; do not enable Funnel. No NAS deployment or Pocket login changes necessary. CI/device tests pending.

## v0.14.3 holiday greetings and portraits
Selected local dates (18): New Year's Day/Eve, Valentine's, St Patrick's, Good Friday, Easter Sunday, US Mother's/Father's Day, Memorial Day, Independence Day, Labor Day, German Unity Day, Halloween, Veterans Day, Thanksgiving, Nikolaus, Christmas Eve/Day. Gregorian Easter calculation and weekday-based holidays; no observed substitute dates. The eight supplied PNG portraits are mapped by holiday identity; shared New Year and Christmas outfits (Christmas also used for Nikolaus), standard expression where no dedicated art exists. Holiday greeting is first on initial rotation unless critical battery; ordinary idle/default expressions can also use festive art, while weather/messages/other moods retain their expression. Settings > Mikan > Holiday greetings & outfits and Dynamic expressions control the artwork; no new permissions or network. Shared 8 MiB cache downsamples large assets. CI checks date cases and PNG signatures/dimensions. Device validation pending.

## v0.15.0 device information widget

Settings > Widgets > Device information: select a page or Hidden (default, preserving existing layout). Shows battery percentage/status and charge bar, RAM and internal storage, with tap for details. Supports both section and mixed layouts, placement backup, page management and existing foreground-only asynchronous 30-second stats refresh independently of the header setting. No new permissions, network or background service. Launcher CI 45694485813 passed; owner confirmed widget works. Detailed regression pending. Native widget hosting follows in v0.15.1; tasks/reminders, contacts and briefing remain planned.

## v0.15.1 native Android widgets

Settings > Widgets > Add Android widget: choose an existing page and installed home-screen widget from the current Android profile. Approve Android binding and complete provider configuration if required. Up to 12 full-width widgets below either home layout; manage page, height (96–600 dp) and removal in Widgets settings or page manager. AppWidgetHost listens while the Activity is visible. No new manifest permissions or launcher network requests; each widget retains its provider appearance, actions and independent network behavior. Bindings are device-local and excluded from portable backup. Free-form mixed-grid placement/width, work-profile widgets and system pin requests are not supported in this first phase. CI/device validation pending.

## v0.15.2 visual widget picker

Themed searchable picker groups widgets under installed app names and icons. Tap an app to expand its widgets; search by app or widget to see matching entries directly. Provider-reported default grid dimensions or dp sizes and numbered duplicate variants help distinguish choices. Static provider preview images load on demand in recycled rows, with a bounded thumbnail cache and explicit icon fallback. No live preview layouts or dynamic preview support yet; no widget IDs are allocated until selection. Binding, configuration, page/height and existing placements are unchanged. Owner screenshot confirmed v0.15.1 picker opened, but the flat package-name list was rejected; new picker CI/device verification pending.

## v0.15.3 native widgets in the mixed grid

Enable Home screen > Mixed app & widget grid, then long-press empty Home space or Mikan OS. Native widgets can now be dragged with apps and built-in widgets, resized using the existing handle or size menu, and removed with the minus button and confirmation. Provider minimum sizes and resize axes constrain spans; oversized or unplaceable widgets remain below the grid. Native grid coordinates are device-local and survive restart, but are not exported with portable settings. Section mode still uses full-width widgets with the separate height setting. The previous picker passed launcher CI and owner approved appearance; v0.15.3 CI and actual widget rendering/gesture tests pending.

## v0.15.4 local tasks & reminders

Settings > Widgets > Tasks & reminders selects a Home page or Hidden (default). Manage local tasks from settings even when hidden. The card shows up to three open tasks by due date, highlights overdue/due today, supports adding and checking off tasks; tap a title to edit, or Manage tasks to reopen/delete completed items. Optional date only, no alarm notifications, sync, network or background service. Up to 100 tasks, 200 characters each; contents remain in local preferences and are excluded from portable settings backups, which retain placement. Both Home layouts supported. v0.15.3 launcher CI passed; v0.15.4 model tests added to CI and physical validation pending.

Build correction: initial launcher CI 45708944249 passed all model tests, including LocalTasksTest, but Java compilation failed on LinearLayout.setMinHeight. Corrected to setMinimumHeight; retained unpublished versionCode 37. Rebuild and device verification pending.

## v0.15.5 ChatGPT notification hints

The official ChatGPT Android app (com.openai.chatgpt) is now a supported source for Mikan's existing notification-aware remarks. When an eligible notification is active, Mikan can show a generic ChatGPT hint with her surprised expression and a tappable app target. Tap the bubble to open ChatGPT itself, not a specific conversation; the artwork still opens Pocket Mikan. Existing Settings > Mikan > Notification hints and Android notification access apply. No notification contents, counts, new permissions, network requests or API integration. Corrected v0.15.4 launcher CI 45733639508 passed; v0.15.5 CI/device pending.

## v0.15.6 Mikan daily briefing

Enable Settings > Widgets > Mikan daily briefing on a page (hidden by default). Cozy time-aware greeting, local date, weather with high/low when fresh or cached conditions when stale, remaining calendar events today and next timed event, open/due/overdue local task counts, and number of apps with active eligible notifications (including ChatGPT presence). Rows open relevant apps/managers or setup. Reuses dashboard worker and cached weather even if separate widgets hidden, existing calendar and notification permissions, foreground refresh and no new background worker. Independently disable notification overview under Widgets. Missing, stale or ungranted data is labeled rather than assumed empty. No task/calendar titles or notification content in briefing; no NAS or AI requests. Optional AI briefing deferred. Placement and notification preference backed up, personal data not exported. v0.15.5 launcher CI passed; v0.15.6 tests added, build/device pending.

## v0.15.7 quick contacts

Settings > Widgets > Quick contacts selects a page or Hidden (default). Add up to eight favorite names and phone numbers from Android's phone-number picker or manually. Uses only the selected row's temporary access; a small thumbnail is saved if separately readable, otherwise initials appear. Tap a person for the dialer, SMS composer, or installed WhatsApp/Business (requires an international + number); no call or message is sent automatically. Manage contacts to edit, reorder or remove snapshots; no changes to Android contacts. No broad contacts/call/SMS permission, background work or NAS request. Contact names/numbers/photos stay on device and are excluded from portable settings backup. Both Home layouts supported. v0.15.6 CI passed; v0.15.7 tests and device verification pending. Optional NAS AI briefing deferred until PC access; see FEATURES.md.

## v0.16.0 Mikan Dream Mode

Combined original v0.16.0/0.16.1. Select Mikan Dream in Android Settings > Display & touch > Screen saver, with While charging enabled. Customize from Android's screen saver entry or launcher Settings > Dream Mode. Clock/date follow system format; optional battery status, cozy/minimal/deep display styles, clock size, auto time bands 06–11 morning, 11–17 day, 17–22 evening and 22–06 night, fixed sleepy/day, deterministic random per period and daytime holiday override. Local previews can select any period. Uses existing portraits until dedicated assets are supplied in portraits/dream; black background, dimming at night/deep style and bounded pixel shifts. Updates on minute boundaries only while dream active; touch exits normally, Android owns activation, keyguard and low-light behavior. No new user permissions, NAS or network. Settings backed up, system dream selection is not. v0.15.7 launcher CI passed; v0.16.0 rules tests added; build/device validation pending. Dedicated art, animation, alarm and cached weather remain follow-ups.

## v0.16.1 Dream previews and artwork packs

Settings > Dream Mode > Customize: choose portrait or landscape preview, or fullscreen preview (tap to exit, simulated orientation letterboxed when necessary). Preview shares DreamView and real phone aspect; Android system brightness/low-light behavior may differ. Larger artwork and three size choices. Download one ZIP containing exactly morning.webp, day.webp, evening.webp and night.webp at root, each at most 2 MiB and 2048px per dimension, total archive at most 9 MiB. Tap Import Dream artwork ZIP and select it in Android's file picker. Validates all four before atomic replacement; no extracted files or broad storage permissions. Remove imported pack to revert. Imported art excluded from backup; holiday override can take precedence. v0.16.0 CI passed and owner observed settings preview (actual dream untested); v0.16.1 build/device checks pending.

## v0.16.2 Dream background polish

Under Dream Mode > Customize > Background, choose Pure black, Warm gradient, Blurred artwork or Blurred artwork + warm tint (default for Cozy Mikan). Subtle/Medium/Strong adjusts portrait edge feathering and the tinted backdrop mix. The active imported, holiday or fallback art supplies a cached 96px blurred thumbnail; a bounded 1280px portrait layer feathers into the amber/mocha/cocoa gradient. Dark scrims preserve clock/footer contrast; night palette is darker and Minimal clock/Deep sleep stay black. Pure black retains original portrait treatment. Larger integrated artwork and matching previews; no per-frame blur, animations, network or new permissions. Preferences are backed up; existing imported pack retained. Colored backgrounds illuminate more OLED pixels than pure black, and pixel shifting cannot eliminate burn-in. v0.16.1 launcher CI passed and owner confirmed imported art/fullscreen preview by screenshot; v0.16.2 CI/device checks pending.

## v0.16.3 Dream ambient effects

Dream Mode > Customize > Ambient animation > Animation intensity: Off, Subtle (default), Full. Morning dust, daytime motes/sparkles, evening fireflies and dim nighttime stars, plus gently rising Zs for sleepy artwork. Overlays are art-relative and work with existing imported or holiday portraits; no new art pack or actual character deformation. Fullscreen preview and active screensaver animate, inline preview stays static. Redraw capped to approximately 8/12fps daytime, 4/6fps night; no per-frame blur/decode. Stops on dream end or preview pause/dismiss/detach; Android disabled animations, Minimal and Deep sleep stay still. No new permissions/network; preference included in backup. v0.16.2 CI passed and owner approved all time-of-day/holiday previews; v0.16.3 CI/device and long charging battery/thermal verification pending.

## v0.16.4 Ambient visibility fix

Owner reported Full daytime effects looked static on v0.16.3 despite successful launcher CI. Larger brighter particles, contrasting glints, faster and longer travel, 16 Full daytime particles and seven Full nighttime particles, stronger drifting Zs and effects in blended margins. Night remains dim; same fps caps and lifecycle/reduced-motion guards. Dream settings now report whether Android animations are enabled; if disabled, effects intentionally stay still. Aggregated visibility changes reschedule redraws. No new art or setting required. CI and physical confirmation pending; exact reason for invisible effects on owner's phone not confirmed.

## v0.16.5 Dream weather and next alarm

Dream Mode > Customize > Display information: Weather information (off by default) and Next alarm (on by default), independently adjustable. Weather reads the existing Home city/cache and Fahrenheit/Celsius setting, labels observations cached after 30 minutes and unavailable after six hours; refresh via Home weather widget or briefing, not the dream. Next alarm reads Android's reported next alarm clock using device time format and actual day/date, or shows no upcoming alarm. No alarms created or changed, no network, location or new user permissions. Footer layout makes room for enabled details; simulated-period previews still display real data. Actual dream refreshes on the existing minute tick. Settings backed up, no new personal data exported; details may be visible on locked display. v0.16.4 launcher CI passed and owner confirmed visible motion. v0.16.5 tests expanded, build and device validation pending.

## v1.0.0 Personal daily-driver release

Owner approved promoting the v0.16.5 feature set with no runtime feature changes. Build 47 retains the installed package, signing, updater tag convention and local settings. CI publishes a regular launcher release without marking it repository-wide latest; branch and PR #117 remain separate, no merge requested. Previous release v0.16.5 CI passed and signed APK published. New build/publication and upgrade/device regression checks pending; outstanding verification remains in FEATURES.md. Future v1.1: optional DumbMonitor-backed infrastructure dashboard and Mikan uptime/recovery remarks, subject to API/authentication inspection. Minimalism and offline-first behavior remain priorities. AI briefing, theme engine and advanced Dream artwork/animation deferred.

## v1.0.1 Home page transitions

Centered page dots replace arrows (single page stays hidden; above eight pages the counter opens a page picker). Horizontal swipe locks after touch slop, moves content with the finger and slides between pages over 240ms; short or edge gestures return gently. Header, wallpaper, dock and search remain stationary. Bounded transient outgoing content snapshot avoids keeping duplicate widget trees, with incoming-only fallback if capture fails. Dot taps animate; edit navigation remains immediate. Respects Android disabled animations, protects native widget and music seek touches, and stops/cleans up on navigation and pause. No dependencies, new permissions or saved layout changes. v1.0.0 CI passed; v1.0.1 compilation/device checks pending.

## v1.0.2 Widget sizing fixes

Built-in widgets fill their mixed-grid rectangles instead of leaving transparent space below a wrap-content card. Intrinsic content is measured before exact grid allocation, then the whole card fills its selected span. Rows above the default widget span add extra visible height even for naturally tall cards; smaller spans retain the intrinsic minimum so content is not clipped. Briefing rows expand; Mikan artwork grows vertically; clock/weather/device content centers; task/contact actions sit below flexible spacing. Music retains the timeline footprint and disabled controls when no session or seek duration is available; flexible spacing fills taller cells. Native widget behavior, app tiles and saved layouts unchanged. v1.0.1 launcher CI passed; screenshots confirm arrow-free dots. v1.0.2 build and physical resize/music regression checks pending.

## v1.0.3 Dream charge progress

Battery information now includes a slim rounded charge bar beneath its existing percentage/status, using the actual validated battery snapshot, time-aware ink and night dimming. The existing battery toggle controls both; unknown battery data omits the bar. Shared preview and Dream renderer reserve footer space for weather/alarm and artwork. Updates with the existing minute tick, follows pixel shift, no added permissions, settings, animation loop or network. v1.0.2 launcher CI passed. Owner reported a brief real charging Dream before Pixel's clock replaced it; low-light substitution suspected, disabling low-light not confirmed. v1.0.3 build and phone tests pending.

## v1.0.4 Mikan Drive

Settings > Home screen > Mikan Drive > Activate with Android Auto (off by default). Official AndroidX CarConnection API checks projection while launcher is resumed, and rechecks on return. Simplified phone Home, two large cards: Maps shortcut (opens installed Google Maps or geo intent), music with larger artwork/transport controls, no seeking or auto-launch. Regular Home layout/settings unchanged; disconnect restores Home. Exit suppresses automatic activation for the current observed projection until confirmed disconnect (a disconnected preview exit does not suppress future activation); process restart clears session override. Preview Drive mode works without car connection; Exit closes preview. Settings/edit/search are not interrupted. No car display integration, Bluetooth/location runtime permission, notification-text heuristics, background polling or lock-screen changes. Existing media permission still applies. Use Android Auto on the car display while driving and test phone layout while parked. AndroidX Car App Library 1.4.0 added, compile/device checks pending. v1.0.3 launcher CI passed.

## v1.0.5 Drive layout refinement

Owner confirmed v1.0.4 automatic Drive activation and media display, but screenshot showed Maps label clipped and music card taking excessive vertical space. Use natural-height cards centered in fill-viewport scroll, no nested vertical height weights in Drive. Maps icon/title/subtitle remain together; portrait music uses larger centered square artwork, two-line track title, grouped transport controls and noninteractive amber progress with elapsed/total time. Landscape remains side by side, compact horizontal metadata. Short screens scroll rather than clip. Regular Home music layout, connection observer, permissions and stored layouts unchanged. v1.0.4 launcher CI passed; v1.0.5 build and physical layout checks pending.

## v1.0.6 Dream full-charge estimate

Battery information now includes a separate Est. full by line below the charge bar when Android's BatteryManager.computeChargeTimeRemaining (API 28+) returns a positive estimate while plugged in below full. Device-local clock format, day label for midnight rollover; uses actual time rather than simulated preview hour. Unknown estimate, full or unplugged hides the line; paused/adaptive charging only displays a system-provided estimate. No custom charging prediction or charging-limit claims. Existing minute tick and Battery information toggle, accessible footer and artwork clearance, no new permissions or background work. v1.0.5 launcher CI passed; v1.0.6 CI and physical Dream tests pending.

## v1.0.7 Dream footer refinement

Greeting remains centered above a compact two-column footer: weather and alarm on the left, battery percentage/status, progress and estimated full-charge time on the right. Theme-colored Canvas icons reflect the cached Open-Meteo code and day/night flag (sun/moon, partly cloudy, overcast, fog, rain, snow, thunderstorm or unknown); cached/unavailable text remains explicit. No emoji font or additional network calls. Single enabled group centers, constrained regions stack, footer space is reserved before sizing artwork and respects date clearance, dimming and pixel shift. Existing display toggles and data/refresh behavior unchanged. v1.0.6 launcher CI passed; owner screenshot shows progress/weather/alarm but not ETA. v1.0.7 tests expanded, CI/device layout verification pending.

## v1.0.8 Dream charge estimate availability

Owner screenshot confirms v1.0.7 grouped portrait footer, but no full-charge time at 93% charging. The renderer still supports ETA; Android's estimate may be unavailable, exact device cause unconfirmed. While charging below full (or plugged-paused), show Charge time unavailable if the public system API has no usable estimate instead of silently hiding the row. Query on charging status even if plugged flag is missing. Full/unplugged remain hidden. Existing minute tick retries automatically; no extrapolation, new permissions or changed footer design. v1.0.7 launcher CI passed; v1.0.8 CI/device verification pending.
