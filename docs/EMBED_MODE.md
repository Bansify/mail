# Embed mode (`?embed=1`)

**Do not remove this.** It exists for one consumer, and removing it silently breaks it.

## What it is

Bansify Browser can open this app inside its own chrome-less container:

```
https://mail.bansify.com/?embed=1
```

In that container the browser draws the top bar (back, app name, refresh, overflow) and shows
the page full screen with no address bar. The goal is that the user cannot tell they are
looking at a website.

## Why the app has to cooperate

The browser hides **its** chrome; it cannot hide ours. If this app keeps its own header, the
user sees two stacked headers — the browser's and ours — and the illusion collapses instantly.

So when `embed=1` is present:

- our own top bar / header is hidden
- the desktop sidebar is hidden
- only `env(safe-area-inset-top)` padding remains, so content clears the status bar

## How it works

| Piece | File | What it does |
|---|---|---|
| Detection | `src/lib/embedMode.ts` | reads the `embed` query param, sets `data-embed="true"` on `<html>` |
| Entry | `src/main.tsx` | calls `applyEmbedMode()` before the first render, so the header never flashes |
| CSS | `src/index.css` | `[data-embed='true'] [data-browser-chrome] { display: none }` |
| Markers | `src/components/MailShell.tsx` | `data-browser-chrome` on the header, the mobile header and the sidebar |

## Rules for future changes

1. **Never delete `src/lib/embedMode.ts` or the CSS block in `index.css`.** They look unused
   because nothing in this repository calls them with `embed=1`; the browser does.
2. **Any new top-level chrome must carry `data-browser-chrome`** — a new toolbar, banner or
   footer. Otherwise it will show up inside the browser container and break the layout.
3. **Do not gate embed mode behind a build flag or an env var.** It must work on the deployed
   site for every user of the browser.
4. Normal browsing is unaffected: without the parameter, `data-embed` is never set and nothing
   is hidden.

## Testing

```
npm run dev
# open http://localhost:5173/?embed=1  -> no header, no sidebar
# open http://localhost:5173/          -> full app, unchanged
```
