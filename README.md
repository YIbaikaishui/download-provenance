<img src="assets/readme/hero.svg" width="100%" alt="Download Provenance: remember where every download came from">

# Download Provenance (MVP)

A local-only Chrome extension that remembers **where every download came from**:
the source page URL and title, a short context snippet, plus your own notes and
tags. No backend, no external APIs, no analytics.

## Stack

TypeScript · Vite · Vitest · Chrome Extension Manifest V3.

## Commands

```sh
npm install
npm test        # Vitest: storage, search, background handlers
npm run typecheck
npm run build   # emits dist/
```

## Load the extension

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `dist/` folder in this project.
5. Click the toolbar icon to open the 420×560 popup.

After code changes: `npm run build`, then press the reload arrow on the
extension card in `chrome://extensions`.

## What it records

On `chrome.downloads.onCreated` the service worker captures:

| Field | Source |
| --- | --- |
| `filename`, `mime`, `fileSize` | download item (filled again on `onChanged`) |
| `downloadUrl` | `finalUrl` or `url` |
| `pageUrl`, `pageTitle` | active tab, falling back to `referrer` |
| `contextSnippet` | selected text or `meta[name=description]`, capped at 280 chars |
| `domain` | hostname of `pageUrl`, then `downloadUrl`, then referrer |

Restricted pages (`chrome://`, `about:`, `file:`, …) and failed script
injections silently yield an empty snippet — no uncaught errors.

Records live in `chrome.storage.local` under `provenance_records`, newest first,
capped at 2000 (oldest evicted first). The popup supports live keyword search,
top-5 domain chips, inline note/tag editing, Open Source, Show File, Delete, and
JSON export/import.

## Permissions

`downloads`, `storage`, `tabs`, `activeTab`, `scripting`. No host permissions
beyond what `activeTab` grants on user action.

## Layout

```
src/shared/      types, storage adapter, search/filter, formatting
src/background/  download listeners + page-context extraction
src/popup/       popup HTML/CSS/TS
public/          manifest.json copied into dist/
tests/           Vitest unit tests (mocked chrome API)
```

## Known MVP limits

- Downloads started from extension pages (e.g. the popup's own JSON export) can
  appear as records with an empty domain.
- No icons/screenshots yet (Chrome shows the default puzzle icon).
- Import merges by record id; it does not deduplicate by download URL.

## Privacy

Records stay in `chrome.storage.local`. The extension never sends them anywhere:
no telemetry, no sync, no remote endpoint. Export is a file you choose to create.

## License

MIT — see [LICENSE](./LICENSE).
