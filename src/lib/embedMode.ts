/**
 * Embed mode stub.
 *
 * The application always renders its full navigation and header chrome even when
 * embedded inside an iframe or opened with `?embed=1`.
 */

export function isEmbedMode(): boolean {
  return false;
}

export function applyEmbedMode(): boolean {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.embed;
  }
  return false;
}
