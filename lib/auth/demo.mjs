// lib/auth/demo.mjs
// One test account that signs in with a fixed PIN instead of an emailed code.
//
// 69I-0420 has no real mailbox, so request-code never emails it and verify
// checks the PIN instead of a code. The PIN lives only in the DEMO_ACCOUNT_PIN
// environment variable (the repository is public, so it can't be written
// here). With the variable unset the account can't sign in at all.

import { timingSafeEqual } from 'node:crypto';

export const DEMO_NUID = '69I-0420';

// Wrong PINs allowed per IP, and in total, per window. A short PIN is easy to
// guess without these.
export const DEMO_PIN_MAX_PER_IP = 5;
export const DEMO_PIN_MAX_TOTAL = 30;
export const DEMO_PIN_WINDOW_MS = 15 * 60 * 1000;

export function isDemoNuid(nuid) {
  return String(nuid || '').trim().toUpperCase() === DEMO_NUID;
}

export function demoPin() {
  return String(process.env.DEMO_ACCOUNT_PIN || '').trim();
}

export function demoEnabled() {
  return /^\d{4,6}$/.test(demoPin());
}

export function demoPinMatches(code) {
  const pin = demoPin();
  const given = String(code || '').trim();
  if (!demoEnabled() || given.length !== pin.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(pin));
}

// Shown as the test account's roster row, so signing in lands on a real
// timetable instead of the registration form (which would add a fake student
// to the directory). The section can be changed in settings as usual.
export const DEMO_STUDENT = Object.freeze({
  name: 'Test Account',
  nuid: DEMO_NUID,
  department: 'CS',
  batch: '25',
  section: 'A',
});
