# Handoff: build the VTable redesign

For Claude Code, working in `CompilerSociety/Compiler2.0`. Written against commit `19e528b` (28 December 2026). If the repo has moved on, trust the repo.

## The job

Rebuild VTable's phone interface to match the prototype, on real data, following `DESIGN.md`. Keep the stack: vanilla HTML, CSS and JS, with no framework and no build step.

**Read in this order**

1. `docs/design/DESIGN.md`: the rules. They win over anything unclear in the prototype.
2. This file: what to build, and where the prototype and reality differ.
3. `docs/design/reference/screens/`: pictures of every screen and state.
4. `docs/design/reference/VTable-prototype.html`: the working prototype.

**To open the prototype,** serve the repo root (`python3 -m http.server 8000`) and visit `/docs/design/reference/VTable-prototype.html`. Add `?start=` with `day`, `moved`, `drive`, `light`, `explore`, `rooms`, `bus`, `events`, `exams`, `teachers`, `friends`, `setup`, `code`, `confirm`, `register`, `manual`, `guest`, `papers`, `dayoff`, `offline`, `seat`, `showup`, `examguest`, `lookup`, `courses`, `addcourse`, `details`, `notify`, `requests`, `friendnew`, `arcade`, `game`, `gameover`, `roomsoff`, `eventsoff` or `busoff`, and `&theme=dark`.

The prototype is a reference, not code to ship. Its `{{holes}}`, `sc-if`, `support.js` and React are only its viewer. Its CSS values, geometry and motion are final, so take those. **All its data is invented.**

**Before writing code:** read the files named below, then propose a plan and wait for a yes. Work on a branch, one phase per pull request.

## Where the prototype and reality differ

This is the part most likely to go wrong. Never fill a gap with invented data.

| The prototype shows | Reality | Do this |
| --- | --- | --- |
| An email code after the NU ID, where any six digits work and `000000` fails | The real code flow is `doSignIn`, `showSigninCode` and `restoreSigninCode` | Keep the real flow and its error messages. Restore a pending code after a reload, as today |
| "Rescheduled" on a class | Notes only say "Cancelled" or "Rescheduled" (`extractNote`) | Copper dot plus that word. Never state an old room. A cancelled class doesn't count towards when the day ends |
| Exam papers on Today, one with a seat | Papers come from `myUpcomingPapers`. Seats come from the seating plan, which arrives later | Show the seat and room once the plan has them. Until then the big line is the start time and the card says "Seating plan isn't out yet" |
| Saturday only as a day off | The data also has Saturday classes | Show Saturday in the day menu when that student has a class on it |
| Bus times | `BUS_API` is `null` in `mobile.js`, so there are none | Build against the shape in the comment above `BUS_API`, testing with `?busdemo=1`. While it's off, choosing the bus still works, and the day ends with "You're free from" the finish time plus "Bus times are coming soon" |
| "Home by 7:50" | A stop only sometimes has its own `from_uni` time | Show it only when the stop has one. Otherwise give the time the bus leaves |
| Events | The Events screen is a "coming soon" page. `events-backend/` serves `GET /api/events` but isn't connected | Build it behind one constant like `BUS_API`. While it's off, show an honest empty state, and leave events out of the day and out of setup |
| Friends' status | Works out from their timetable, for accepted friends only (`api/friends.mjs`) | Calculate it on the device. Keep requests, accept, decline and cancel. Design them as rows |
| "Project partner" and "Arcade" | Partner is coming soon. The arcade works | Keep both as rows in Explore. Double-tapping the open card on Today still opens the arcade |

If the events or bus service runs on another host, add that host to `connect-src` in `vercel.json`.

## The smaller screens

These all exist in the prototype now. Keep the logic in `mobile.js` and `app.js` and change what people see.

| Screen | `?start=` | Real code | Notes |
| --- | --- | --- | --- |
| Email code | `code` | `showSigninCode` | Unfolds under the NU ID. "Send it again" follows the real cooldown |
| Is this you? | `confirm` | `renderOnboard` | Section can be fixed on the spot. The switch asks for notification permission, so it only turns on once the phone says yes |
| New student | `register` | `renderRegister`, `saveRegistration` | Only offer programs that publish this batch |
| Engineering setup | `manual` | `renderManual`, `saveManual` | Section level only, kept on the device |
| Guest | `guest` | `skipped`, `lockedHTML` | Today and Friends explain themselves. Everything in Explore still works |
| Exam season | `papers` | `renderPapersToday` | The same list as a normal day, with papers in it |
| Offline | `offline` | none yet | One quiet line above the button, with the time the copy was saved |
| Exams | `exams`, `seat`, `showup`, `examguest` | `renderExamSchedule`, `runSeatSearch`, `renderShowup` | Members see their own. Guests get the picker. Members also need a way to see the full schedule for any batch: put it under the list as "Another batch". Seat search also takes a name today; keep that and list the matches |
| Any timetable | `lookup` | `renderLookup`, `addLookupCourse` | Replaces the Lookup tab. Opens on your own program and batch |
| My courses | `courses`, `addcourse` | `renderCoursesList`, `addMyCourse` | Removing is undoable. Handle "already added" and "list is full" |
| Your details | `details` | `renderProfile`, `changeProfileSection` | Replaces the profile page, with Notifications |
| Notifications | `notify` | `NOTIFICATION_CATEGORIES`, `enableSeatAlerts` | Turning on waits for the phone. If the browser blocks it, say so under the switch and how to allow it. Leave out the free-room digest until it exists |
| Friends | `requests`, `friendnew` | `friendAction`, `lookupFriend` | Requests come first. Also show "Request sent" on people who haven't accepted, with a way to cancel |
| Free rooms, paused | `roomsoff` | `roomAvailabilityMessage` | Use the real message. Picking a block groups rooms by floor |
| Arcade | `arcade`, `gameover` | `GAMES`, `onGameOver` | The game canvas fills the space. Leaderboard stays. Chess says "Coming soon" |

**Also keep:** the install prompt, and the couplet people get when they try to add themselves as a friend.

**Desktop isn't designed yet.** From 768 px up the same markup is laid out by `web/css/desktop.css`. It must keep working and looking right while the phone changes. Say in your plan how you'll protect it.

## The Today screen

This is the heart of the redesign, and the hardest part. The logic is in the prototype: `items()`, `from()`, `place()`, `dayDown/Move/Up`, `wheel()`.

- **One list for the whole day.** Classes, gaps of 40 minutes or more, events you've added, the way home, then tomorrow's first class.
- **One item is open at a time.** The rest are rows. It opens on what's happening now.
- **Four items show at once.** From now on, then one row of what came before. The rest fade past the edge, with "2 more today" underneath.
- **Sizes at 390 x 844:** the open card is 236 to 288 px tall, rows are 60 px, spaced 60 to 88 px apart. Work these out from the space available, not from fixed screen heights.
- **Moving:** swipe up for later, tap a row, arrow keys, or scroll. The card and rows blend with the finger, then settle in 300 ms. Past the ends it rubber-bands.
- **The right now card always has a countdown,** to the next thing that matters. In class: "Now 26:50 left". Before a class: "Starts in 26:50". In a gap, after the last class or on a day off: "Next class in 15:09:56". Waiting for the bus: "Leaves in 9:56". Exams: "Starts in", then "left". A day or more away reads "3d 20h". Cancelled and rescheduled keep their word at the top, with the countdown on the last line. Other cards don't count.
- **Only the class happening now is indigo.** Other open items are grey.
- **Real screens:** support short phones (about 640 px of height), larger text settings and safe areas. If the four items don't fit, show fewer.
- Vertical swipes must not trigger the browser's pull-to-refresh.

**The main button follows the open item**

| Open item | Button |
| --- | --- |
| Class | See whole week (see decision 1) |
| Paper | Find your seat, or See all papers |
| Day off | See whole week |
| Gap | See all free rooms |
| Event | About this event |
| Bus | Bus times and stops |
| Pickup | Send on WhatsApp |
| Car, hostel, or not set | Change how I travel |
| Tomorrow | See Wednesday |

**The header.** The logo opens the credits. The day name opens the day menu (each day, then Whole week). The pinned friends stack and the account button sit on the right.

**Send on WhatsApp.** The card shows the exact text: "Done at 7:00. Pick me up from the main gate?" The button opens `https://wa.me/?text=` followed by that text, encoded. The student picks the chat and presses send. Say "Opening WhatsApp", never "Sent". No phone number is stored.

## Other behaviour

- **Setup** runs once after the first login: how you get home, then what you're into. Both can be skipped. People who already have a profile get it as a suggestion in Explore, not as a blocker. Skip the interests question while events are off.
- **Explore** suggests one thing at a time. "Not now" hides that one for good.
- **Launch:** the logo is there at 0 ms, becomes the spinner after 300 ms, then glides into the header as Today rises in. A quick launch still gets the glide, about half a second.
- **Dark mode** spreads from the switch like ink in 600 ms (`ink()` in the prototype). The prototype copies the whole screen to do this. A view transition with a clip path is simpler in the real app; if the browser lacks it, just switch.
- **Credits:** open from the logo on Today and on login. Heading, five names in this order, one link. The light is `.led` in the prototype: 11 seconds a lap, following the theme. If it stutters on a cheap phone, remove the wide blur first.
- **Autofill:** test the fix on a browser with saved IDs. It hasn't been confirmed on a real device.

**New things to remember** (on the device, in `try/catch`, like the existing keys): how someone travels, pinned friends, added events, interests, features tried, suggestions dismissed. Reuse `vtable_bus` for the route and stop. Keep existing keys working so nobody loses their setup.

## Suggested order

1. **Foundations.** Link `tokens.css` before `mobile.css`, use the bundled fonts, add the logo files. `mobile.css` and `main.css` currently `@import` Google Fonts, which the site's own Content-Security-Policy appears to block, so check what production really shows.
2. **Parts.** Buttons with their states, fields, chips, rows, menu, sheet, spinner, undo message.
3. **Shell.** Three tabs, header, account menu, screen transitions. Keep the `#/route` links and the browser Back button working. Old links to `lookup`, `rooms`, `faculty`, `exams`, `bus` and `events` must still open the right screen.
4. **Today.**
5. **Explore** and the screens inside it, including Lookup.
6. **Friends**, pins and the fan-out.
7. **Login, setup and getting home.**
8. **Launch, ink dark mode and credits.**
9. **Clean up.** Remove styles nothing uses. Leave desktop's alone.

**In each phase**

- Meet the "Before you merge" list in `DESIGN.md`. Send screenshots at 390 px in light and dark, and one at desktop width.
- Run the existing browser tests in `scripts/test/`. Several find elements by `id`, so update them alongside the markup and don't delete them.
- Bump every `?v=` in `web/index.html`.
- Don't deploy. Hammad does that.

## Decisions for Hammad

Ask these before the phase that needs them. The suggestion is what to do if there's no answer.

1. **The main button during a class** (phase 4). The timetable has no teacher names, so "About the teacher" isn't possible. The prototype uses "See whole week". Suggested: keep that.
2. **Desktop** (phase 3). Suggested: keep today's desktop until it gets its own design.
3. **Events and bus** (phases 5 and 7). When do the services go live, and at which address? Suggested: build both switched off.
4. **The maintenance notice** in `web/js/announcement.js` pops up every time the app opens, which goes against the "no pop-ups" rule. Suggested: turn it into a single line at the top of Today when it's needed.
5. **The logo.** `mark.svg` is a tracing of a screenshot. Suggested: replace it with the original file when there is one.

## What's in this folder

| File | What it is |
| --- | --- |
| `CLAUDE.md` | Short rules Claude Code reads in every session |
| `docs/design/DESIGN.md` | The design language |
| `docs/design/HANDOFF.md` | This file |
| `docs/design/reference/` | Prototype and pictures |
| `web/css/tokens.css` | Colours, type, space and motion as variables |
| `web/assets/fonts/` | Figtree and DM Mono, with their licences |
| `web/assets/brand/` | Logo and logo outline |
