/** A parked preview has no live effect. An adapter can open another compatible route
 * in the same document; the host may discard it at any time. */
export interface PreviewAdapter {
  park(): boolean;
  canOpen(href: string): boolean;
  open(href: string): boolean;
  release(): void;
}
declare global {
  interface Window { __gamedevPreviewAdapter?: PreviewAdapter }
}
export function registerPreviewAdapter(adapter: PreviewAdapter) {
  window.__gamedevPreviewAdapter = adapter;
}
