# VTable

Timetable app for FAST-NUCES Islamabad, by Compiler Society. Vanilla HTML, CSS and JS on Vercel, with no framework and no build step. Most users are on phones.

## Any change people can see

Read `docs/design/DESIGN.md` first and follow it. It outranks personal taste and habits from other projects. If a request conflicts with it, say so and ask.

The rules most often broken:

- Use the `--vt-*` tokens in `web/css/tokens.css`. No new hex values, font sizes, corners or timings.
- One indigo thing and one main button per screen.
- Status is a dot plus a plain word. No coloured words, no tinted pills, no red, no green.
- Text fields have no border, outline or autofill colour.
- Every tap responds at once. Anything slow shows progress where it was pressed.
- Failure keeps the button's colour, says "Try again", and gives the reason underneath.
- Menus open from their button. Elements that expand keep their colour.
- Every screen has loading, empty, failed and ready states.
- Touch targets are at least 44 px. Check 390 px first, then dark mode, then reduced motion.
- Never show invented data. If we don't have it, leave it out or say it's coming.

If a change adds a rule or a part, update `DESIGN.md` in the same pull request.

Do not use `VTable mobile app design/`. It is the old green design.

## Working in this repo

- `web/js/mobile.js` is the live interface at every width. It reads globals from `web/js/app.js`, so load order matters.
- `web/css/desktop.css` re-lays out the same markup from 768 px up. Check both widths after changing markup.
- Bump every `?v=` in `web/index.html` when anything under `/css` or `/js` changes.
- The Vercel plan caps a deployment at 12 functions. Don't add files under `api/` without checking the count.
- The Content-Security-Policy is in `vercel.json`. A new outside host has to be added there.
- `events-backend/` (Rust) deploys separately from Vercel.
- `.ctx/log.md` is the running work log. Add a short entry when you finish something.
