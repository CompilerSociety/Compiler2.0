// lib/auth/dev.mjs
// The accounts that may preview the redesigned phone interface in production.
//
// This list is the only gate. /api/auth/me reports `dev: true` for these NU IDs
// and is the only place the new interface's code is served from, and only to a
// verified session on one of these accounts. Everyone else keeps the current
// interface and never downloads the new one.

const DEV_NUIDS = new Set([
  '25I-0816',
  '25I-0656',
  '25I-0632',
  '25I-0977',
  '25I-0984',
  // The test account (lib/auth/demo.mjs). Anyone with its PIN gets the preview.
  '69I-0420',
]);

export function isDevNuid(nuid) {
  return DEV_NUIDS.has(String(nuid || '').trim().toUpperCase());
}
