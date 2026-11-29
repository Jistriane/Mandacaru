// E2E mode detection utility
export function isE2EMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('e2e') === 'true';
}