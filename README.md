# Receipt Tracker

A local tool for watching a folder of receipt images and tracking them via a small web UI.

## Components

- `receipt-tracker.html` — Web UI for viewing/managing receipts.
- `receipt-tracker.jsx` — React source for the UI.
- `receipt-watcher-server.js` — Local Node.js HTTP server (port `43827`) that watches a folder for new image files.
- `start-receipt-watcher.command` — macOS launcher to start the watcher server.

## Requirements

- Node.js (v16+ recommended)
- macOS (for the `.command` launcher; the server itself runs anywhere Node does)

## Usage

Start the watcher server:

```sh
node receipt-watcher-server.js
```

Or on macOS, double-click `start-receipt-watcher.command`.

Then open `receipt-tracker.html` in your browser.

## Supported image types

`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.bmp`, `.heic`, `.heif`
