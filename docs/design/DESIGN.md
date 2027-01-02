# VTable design language ("the bible")

Every change to VTable's interface follows this file. If a change needs something this file doesn't cover, add the rule here in the same pull request. If a request conflicts with this file, say so and ask before building it.

- Exact values: `web/css/tokens.css`
- What it looks like: `docs/design/reference/`
- It replaces the older green design in `VTable mobile app design/`. Do not use that folder.

## 1. The manifesto

People open VTable in a corridor, on a phone, a few minutes before class. We uphold ten things for them.

1. **UX over all.** If a feature, a deadline or a clever idea makes the app harder to use, it waits. When two rules here pull apart, this one decides.
2. **The phone comes first.** Design at 390 px, for one thumb, and widen from there. Touch targets are at least 44 px. Nothing ships on desktop alone.
3. **Nobody wonders if it worked.** Every tap answers at once. Anything that could pass one second shows it is working, inside the button that was pressed or in the space being filled.
4. **Everything comes from somewhere.** A menu grows out of the button that opened it and shrinks back into it. Going deeper moves one way, going back moves the other.
5. **Motion is small and quick.** It explains what changed, then gets out of the way.
6. **Things live where people look.** If the apps students already use agree on a place, we use it too.
7. **One loud thing per screen.** Each screen answers one question, and only that answer gets solid indigo.
8. **Focus follows the shape.** No outline, border or browser autofill colour in a text field, ever.
9. **Build from the parts.** Colours, sizes, corners and timings come from the tokens, never typed in by hand.
10. **Say it plainly.** Sentence case, short words, the names students use.

## 2. Colour

Black, white and grey do nearly all the work: about 62% ground, 24% ink and greys, 9% indigo, 5% copper.

| Token | Light | Dark | Job |
| --- | --- | --- | --- |
| `--vt-bg` | `#ffffff` | `#111113` | The page |
| `--vt-sunk` | `#f4f4f6` | `#1b1b1f` | Fields, chips, resting cards |
| `--vt-deep` | `#e6e6ec` | `#2b2b32` | A field in use, empty ticks, loading outlines |
| `--vt-pop` | `#ffffff` | `#26262c` | Menus |
| `--vt-ink` | `#17171c` | `#f1f1f4` | Text |
| `--vt-quiet` | `#5f5f6b` | `#a2a2ad` | Supporting text |
| `--vt-main` | `#6057e8` | `#6057e8` | Now, free, done, switches that are on |
| `--vt-link` | `#4f46d0` | `#aaa6ff` | Small indigo text and icons |
| `--vt-accent` | `#ca7834` | `#db8845` | Rescheduled, cancelled, failed, needs a look |
| `--vt-btn` | `#17171c` | `#056c6b` | Main buttons and selected options |
| `--vt-btn-text` | `#ffffff` | `#f1f1f4` | Text on those |

**Where the colours come from.** Indigo is the Compiler Society logo. Turn the colour wheel by the golden angle (137.5°) and soften to 0.618 of the strength: copper. Turn once more, softer and darker: teal. That is the whole palette. There is no fourth colour.

**Rules**

- Success uses the main colour. Failure uses the accent. There is no red and no green.
- Status is a 10 px dot plus a plain word in ink. Never colour the word. Never put a status in a tinted pill.
- Teal appears only in dark mode, only on main buttons and selected options. White buttons glare there.
- An element that expands keeps its colour.
- Dark mode is its own theme: page, resting, floating and pressed (`#32323a`) each step lighter. Don't rely on shadows. Greys stay neutral, with no green or purple cast.
- The lightning blue on the credits screen belongs to that screen only.

## 3. Type

Figtree for words. DM Mono only for things you look up: times, rooms, seats, IDs.

| Size / line | Weight | Use |
| --- | --- | --- |
| 28 / 34 | 600 | Screen titles. Also the one big answer, in DM Mono 400 at 28 / 40 |
| 20 / 28 | 600 | The name on a card |
| 16 / 24 | 400 to 600 | Body, rows, buttons, fields |
| 14 / 20 | 400 to 600 | Labels and supporting text |
| 12 / 16 | 600 | Tab names only |

Nothing below 12 px. No capitals-only labels.

## 4. Shape and space

- Space comes in 4, 8, 12, 16, 20 and 28. Screen edges are 20.
- Corners: 12 menu items, 16 fields, 20 cards and menus, full for buttons and chips.
- Lists use a thin line between rows, not a card around each one.
- A list people live in shows about four things at once and says how many are left ("2 more today").
- Don't leave half a screen empty, and don't fill it just because it's there. Spread rows and grow the open card first.
- Only things that float (menus, sheets) have a shadow.

## 5. Motion

One curve everywhere: `cubic-bezier(.22, 1, .36, 1)`.

| Speed | Use |
| --- | --- |
| 120 ms | Presses, colour changes, anything leaving |
| 220 ms | Menus, tabs, switches, rows opening |
| 300 ms | Whole screens, sheets, the day moving |

Only two moments may take up to 600 ms: launch, and changing the theme.

**Moves we use.** At most one of these per moment.

- **Press:** scale to .97 in 120 ms. Every control, no exceptions.
- **Origin-aware menu:** scales from .88 out of its button in 220 ms and leaves in 120 ms.
- **Expand in place:** a row grows into its own details. Same colour, same corners.
- **Push and pop:** a deeper screen comes in from the right by 28 px, back from the left.
- **Side-by-side tabs:** Today, Explore and Friends sit next to each other. A swipe moves both screens with the finger, one to one, and a tap plays the same slide. The tab marker and the main button travel along. No blank frame in between.
- **Label crossfade:** button labels and icons swap with a 4 px blur. Keep blur on small things.
- **Rubber band:** pulling past the end gives a little, then settles.
- **Mask:** a changed value slides in from behind an edge.
- **Stage the focus:** when one thing is open, the others fade to 40%.
- **Pulse:** one soft ring when something was really saved. Never loops.

With `prefers-reduced-motion`, all of it becomes a plain swap.

## 6. Waiting and failing

| Time | What people see |
| --- | --- |
| At once | The control presses in |
| 300 ms | A spinner replaces the label. If it finishes sooner, no spinner, so nothing flickers |
| 1 s | Words that say what is happening: "Finding your section" |
| 8 s | A way out: "Try again", plus any saved copy we have |

- The spinner is a ring in the logo's shape, in the colour of the text beside it.
- Lists load as the outline of what's coming, in the same place. Nothing jumps.
- Show the saved copy first, then refresh it.
- **Failure is calm.** The button keeps its colour and says "Try again". The reason sits underneath in plain words with a copper icon: "You're offline, so it wasn't saved."
- Never claim something happened that the app can't know. "Opening WhatsApp", not "Sent".

## 7. The parts

Each part has one job. Use these before inventing anything. A new part joins this list once two features need it.

- **Main button:** 52 px, full width, above the tabs. One per screen. States: ready, working, done, failed. It never changes size.
- **Quiet button:** same shape in `--vt-sunk`. Any other choice.
- **Text button:** goes somewhere, changes nothing.
- **Field:** 52 px. The label sits above and never disappears. No border or outline in any state. In use, the fill deepens and the label turns indigo.
- **Chips:** 44 px. Filter the list below them. Up to about eight, then use a menu.
- **Switcher:** two or three views of the same thing, with a sliding thumb.
- **Switch:** on or off, takes effect right away. Never needs a Save button.
- **Option row:** a card with a round tick, for one-tap questions.
- **Picker:** for school, program, batch and section. Asks one thing at a time, starts from a good guess (your own program and batch), and clears what comes after when you change an earlier answer. When it is done it folds into one line, "BS CS 2025-B", that opens again on a tap. Never show all the chip rows at once.
- **Day placeholder:** the faded outline of a day, for guests and first use, with one line saying what goes there.
- **Menu:** actions for one thing. Opens from the button that owns it.
- **Sheet:** short input on a phone. Slides from the bottom and drags down to close.
- **Row:** lead, name, detail, in that order. At least 64 px. An arrow means it opens something.
- **Loud card:** indigo, one per screen at most, for the thing people came for.
- **Soft card:** `--vt-sunk`, for the open item or a group that belongs together.
- **Undo message:** a pill above the tabs, for 5 seconds.

**Every screen has four states:** loading, empty, failed, ready. An empty screen says what will be there and how to start. Design all four before calling a screen done.

## 8. Where things go

- Top left: where you are, and the way back.
- Top right: your account and settings.
- Right above the content: whatever narrows it.
- Bottom, in thumb reach: the main button, then the tabs.
- Tabs are Today, Explore and Friends. Never more than five. A feature earns a tab through use; until then it lives in Explore.

| You need to | Use | Not |
| --- | --- | --- |
| Offer a few actions on one thing | A menu | A row of small icons |
| Show more about a row | Open the row in place | A pop-up over the list |
| Show something with its own details | A new screen with a way back | A pop-up that scrolls |
| Ask for a short input on a phone | A sheet | A box in the middle |
| Say that something worked | The button that was pressed | A message somewhere else |
| Undo a removal | A message with Undo | "Are you sure?" every time |
| Stop something that can't be undone | A question naming what will be lost | "OK" and "Cancel" |

**Friends.** People pin up to five. Only pinned friends appear in the stack on Today, and the closed stack shows three at most. Tap it and they fan out; tap one and it grows into their details. The Friends tab is a plain list.

## 9. Helping people find things

The app teaches itself as it's used, with one short look around for new people. No pop-ups.

- **One look around.** Offered once, right after setup. Seven stops at most, about half a minute, on the real screens with the person's own day behind them. Skip is always there, tapping anywhere moves on, Back closes it, and it never comes back by itself. "Show me around" in the account menu plays it again.
- **One arrow, one sentence.** Each stop lights one thing, circles it and says one thing about it in plain words. A new feature replaces a stop or goes without one. The tour doesn't grow.
- **Drawn by hand.** The handwriting (Gaegu, 28), the loops and the arrows belong to the tour and appear nowhere else. They draw themselves in once, then shimmer between three versions like a flipbook: this and the credits light are the only things in the app that loop. With reduced motion they stand still.

- **Bring it to them.** A free room, an event or the way home shows up in the day at the time it matters.
- **Ask once, early.** Two short questions at first launch, both skippable. Never assume the answer: bus, car, pickup and hostel are equal choices.
- **Suggest one thing.** Explore offers one next step at a time. "Not now" is always there, and that suggestion doesn't come back.
- **Let search find features.** "transport" finds Getting home.

## 10. Keyboard and access

- Arrow keys move through the day and open the next item. No ring there: the open card is the focus.
- The Tab key brings up a ring on buttons: 2 px of page colour, then 2 px of indigo. A mouse, a tap or an arrow key never does.
- Text has at least 4.5:1 contrast, and buttons 3:1 against the page.
- A dot never carries meaning alone. The word is always beside it.
- State changes are announced with `aria-live`, and `aria-expanded` and `aria-current` stay correct.

## 11. Words

- Sentence case, contractions, the names students use.
- A button says what it does: "Add to my day", not "Submit".
- Say the useful thing first: "Free until 1:00".
- Errors say how to fix it: "Enter it like 25i-1234."
- No exclamation marks and no blame.

## 12. Adding something new

1. **Name its question.** The one question it answers for a student. If there are two, it's two features.
2. **Find its place.** Where do other apps put the same thing? Put it there.
3. **Use what exists.** Build it from the parts in section 7.
4. **Finish all four states.** Then run the checklist.

## Before you merge

- [ ] I used it on a real phone, with one hand.
- [ ] I tried it on slow 3G, and it always looked alive.
- [ ] I turned the network off, and it told me what to do.
- [ ] Everything that appears also has a way out.
- [ ] I reached every control with the Tab key.
- [ ] It works in dark mode and with reduced motion.
- [ ] I added no new colour, size, corner or timing.
- [ ] One loud thing and one main button per screen.
- [ ] Someone outside the team used it without help.
