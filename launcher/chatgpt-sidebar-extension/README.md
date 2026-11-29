# Mikan ChatGPT Sidebar
Experimental explicit snapshot exporter, no API keys, private endpoints, cookies, background page polling or network requests.
1. On desktop Vivaldi open vivaldi://extensions, enable Developer mode, Load unpacked and select this directory.
2. Sign in to chatgpt.com normally and expand the sidebar. Click the extension, Capture sidebar, Copy snapshot.
3. Transfer the JSON privately (it contains private project/chat titles and URLs). In Mikan Launcher Settings > Widgets > Manage ChatGPT workspace > Import sidebar snapshot, paste and import.
The snapshot replaces the earlier import; pinned links remain. Only links present in the visible sidebar DOM are available, so expand/scroll the relevant sections first. Order is sidebar order, not independently verified timestamps. The selector is experimental and may break with UI changes. Native Android app link routing depends on Android and ChatGPT app support; browser fallback may require login. No NAS/automatic sync in this release.
