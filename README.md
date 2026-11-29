# LinkedIn Auto See More

A lightweight Chrome/Edge extension for expanding truncated LinkedIn job descriptions and (optionally) posts and other profile text.

## What's new in 1.2.3

- Job descriptions now auto-expand **without changing the page scroll or the right-hand job-details panel scroll**. The extension restores both during LinkedIn's short layout update, while immediately yielding to user scrolling.


- **Expand posts** stays optional and **off by default**. Company post previews no longer trigger navigation to the first post.
- Job-description expansion remains on by default and works when selecting another job in LinkedIn Jobs.
- Company **Home → Overview → Show all** now activates automatically, including when LinkedIn takes you to the full **About** tab. Unlike a post-preview link, this is intentionally permitted.
- Company About text is expanded in place when LinkedIn supplies an inline expander or CSS-clamped full text. Sidebar **Show all** and post links are excluded.
- When post expansion is enabled, only posts whose **See more** link is visible on screen are expanded. The extension no longer expands every off-screen post in the feed.
- The extension preserves the page and scrollable-container positions while expanding text, including jobs and posts to avoid unwanted scrolling caused by LinkedIn layout changes.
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

When **Expand posts** is off, **About the job** and company **Overview** expansion continue to work. Profile About text is supported when LinkedIn provides a verifiable inline expander. On company Home pages, the dedicated **Overview → Show all** action is automatic, even when it navigates to **About**. Other **Show all** links (recommendations, posts, etc.) are not clicked.

## Behavior and privacy

- Expands truncated descriptions and activates the dedicated company Overview **Show all** action. Does not click **Apply**, **See more comments**, **Show more jobs**, or similar controls.
- Supports dynamically loaded content in LinkedIn's single-page UI.
- Optional post expansion works for recognizable inline text expanders; links opening post details are never auto-clicked.
- Only runs on LinkedIn, with no tracking or external network calls.
- LinkedIn may change its markup over time; selectors are best-effort.
- Not affiliated with LinkedIn.

## Files

- `manifest.json`: Manifest V3 extension configuration.
- `content.js`: expanders, post classification and scroll-jump prevention.
- `popup.html`, `popup.css`, `popup.js`: independent settings.
- `icons/`: extension icons.
