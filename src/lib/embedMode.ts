/**
 * Embed mode.
 *
 * Bansify Browser opens this app inside a chrome-less container
 * (`https://mail.bansify.com/?embed=1`) so it feels like a native screen of the browser
 * rather than a website. In that container the browser draws its own top bar, so this app
 * must not draw a second one — two headers is what gives the illusion away.
 *
 * When `embed=1` is present we set `data-embed="true"` on <html>. CSS in `index.css` then
 * hides every element marked `data-browser-chrome`, and the app keeps only status-bar padding.
 *
 * DO NOT REMOVE. Without this the browser shows two stacked headers and the user can tell
 * they are looking at a web page. See docs/EMBED_MODE.md.
 */

const EMBED_PARAM = 'embed';

/** True when the page was opened by Bansify Browser's services hub. */
export function isEmbedMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const value = new URLSearchParams(window.location.search).get(EMBED_PARAM);
    return value === '1' || value === 'true';
  } catch {
    return false;
  }
}

/**
 * Applies the embed flag to <html> before the first render, so there is no flash of the
 * full header before it disappears.
 */
export function applyEmbedMode(): boolean {
  if (typeof document === 'undefined') return false;
  const embed = isEmbedMode();
  if (embed) {
    document.documentElement.dataset.embed = 'true';
  } else {
    delete document.documentElement.dataset.embed;
  }
  return embed;
}
