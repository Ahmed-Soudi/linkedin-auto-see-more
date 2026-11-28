# LinkedIn Auto See More

A lightweight Chrome/Edge extension for expanding truncated LinkedIn job descriptions and (optionally) posts and other profile text.

## What's new in 1.2.0

- **Expand posts** has a separate switch in the extension popup, **off by default**.
- Job-description expansion remains on by default and works when selecting another job in LinkedIn Jobs.
- When post expansion is enabled, only posts whose **See more** link is visible on screen are expanded. The extension no longer expands every off-screen post in the feed.
- The extension preserves the page and scrollable-container positions while expanding a post to avoid unwanted scrolling caused by LinkedIn layout changes.
- Avoids repeated clicking on the same expander during mutation/scroll events.

## Install or update (Chrome / Edge)

1. Download the repository ZIP and extract it to a permanent directory.
2. Open `chrome://extensions/` (or `edge://extensions/`).
3. Enable **Developer mode**.
4. To update a previously loaded unpacked version, **replace the old extension files with these files** and click **Reload** in the extension card. Alternatively, remove the old unpacked extension and load this folder anew.
5. If installing for the first time, click **Load unpacked** and select the folder containing `manifest.json`.
6. Refresh the LinkedIn tab.

## Settings

| Option | Default | Behavior |
|---|---|---|
| Auto-expand | On | Master switch for all automatic text expansion |
| Expand posts | **Off** | Expand post text only once the **See more** link is visible on screen. Does not expand off-screen posts. |

When **Expand posts** is off, **About the job** expansion continues to work. Profile About text is also supported where LinkedIn presents a matching text-expansion control outside a post.

## Behavior and privacy

- Expands truncated descriptions only. Does not click **Apply**, **See more comments**, **Show more jobs**, or similar controls.
- Supports dynamically loaded content in LinkedIn's single-page UI.
- Posts can be found in the feed, individual post pages, company pages and recent-activity pages.
- Only runs on LinkedIn, with no tracking or external network calls.
- LinkedIn may change its markup over time; selectors are best-effort.
- Not affiliated with LinkedIn.

## Files

- `manifest.json`: Manifest V3 extension configuration.
- `content.js`: expanders, post classification and scroll-jump prevention.
- `popup.html`, `popup.css`, `popup.js`: independent settings.
- `icons/`: extension icons.
