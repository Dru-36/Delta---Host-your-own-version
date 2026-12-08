# Delta design system: Lab

Personal training and health log for one person. A performance lab: cool graph paper, white cards, mono readings, one cobalt for acting and one lime for records. The product is the set you are logging, compared with last time. The tokens live in `src/index.css`; class strings in `src/components/ui.ts`.

## Principles

1. **The set is the product.** Chrome and empty states exist to get a weight and a rep on screen and say whether it beat last time.
2. **Flat and ruled.** Cards are flat, with a hairline, on the graph paper. No shadows on content; only floating chrome (tab dock, rest bar, sheets, toast) has one.
3. **Colour has one job each.** Cobalt acts and selects. Lime marks records. Ink carries data. Orange is worse or destructive. There is no red.
4. **Say the next action.** Empty states name the one thing to do.

## Themes

Two themes from one set of tokens.

- **Clinical** (light, the default): the lab report. Cool white-grey ground (`#f4f6f4`), white cards, ink text, cobalt `#1f47d6`.
- **Lab Night** (dark): the same lab after hours. Graphite ground (`#101412`), graphite cards (`#181d1a`), white text, brighter cobalt `#3d63ff`, and lime as "better".

`src/app/theme.ts` holds the preference: `system` (follows the phone), `light` or `dark`, stored under `delta:theme` and chosen in Settings. It sets `data-theme` on `<html>` and the browser bar colour; `index.html` runs the same before first paint. Clinical lives in `:root`, Lab Night in `[data-theme='dark']`. Tailwind's `dark:` variant targets `[data-theme=dark]`, but screens should use the tokens and let both themes follow. Check every screen in both.

## Colour roles

| Token | Clinical / Night | Meaning |
| --- | --- | --- |
| `--bg` | `#f4f6f4` / `#101412` | The ground, under the 20 px graph-paper grid (`--grid`) |
| `--surface` | `#ffffff` / `#181d1a` | Cards, keys, the dock, sheets |
| `--surface-2` | `#e8ece8` / `#212823` | Wells, tracks, empty or pending cells, open ticks |
| `--fg` | `#0f1411` / `#eef2ee` | Ink: text, figures, neutral data, chart series |
| `--muted` / `--ghost` | `#5b645e` `#8c948e` / `#8a948d` `#5f6962` | Secondary text; placeholders |
| `--line` | `#dce2dc` / `#2a322c` | Hairlines |
| `--accent` / `--accent-fg` | `#1f47d6` / `#3d63ff`, white | Cobalt: act and selected (primary button, current tab, selected chip, links, the Skip button, the volume bar) |
| `--beat` / `--beat-fg` | cobalt, white / lime `#c6ff3d`, graphite | Better than last time |
| `--match` | `#5b645e` / `#8a948d` | Matched last time |
| `--pr` | `#3f7a00` / `#c6ff3d` | Record text and strokes, readable on the ground |
| `--pr-fill` / `--pr-fg` | `#c6ff3d`, ink / `#c6ff3d`, graphite | The lime record fill and what sits on it |
| `--warn` | `#c2410c` / `#ff7a45` | Worse |
| `--danger` | `#c2410c` / `#ff7a45` | Delete, discard, failed sync (orange, never red) |
| `--chart` / `--chart-grid` | ink / white | Default chart series and grid |
| `--protein` `--carbs` `--fat` | cobalt, green `#3f7a00` or lime, orange | Macro bars |
| `--sleep` | cobalt | Sleep series |
| `--strain` | ink | Strain series |
| `--recovery-green/yellow/red` | cobalt, `#a16207`, `#c2410c` / lime, `#e3b341`, `#ff7a45` | Good, ok, low recovery; a word and number always come with the colour |
| `--sage` `--stone` `--rose` | neutral tints | Legacy names. Prefer the role tokens above |
| `--material` / `--scrim` | translucent surface / dim | Blurred bars; the sheet backdrop |

Rules: never lime text on the light ground (use `text-pr`); lime fills always carry `text-pr-fg`. Better is `text-beat`, worse `text-warn`. Cobalt is never plain data. Selection is never colour alone: a chip, tab or segment is filled.

## Type

Three faces, each with a job.

- **Barlow Condensed**, heavy italic (`serif`, `display`, `large-title`, `figure`): titles, section headings and every figure, like a race number. Titles and `serif` headings are upper case; figures are not transformed.
- **Inter** (body): text, buttons, labels, the one coach sentence (`serif italic` is Inter semibold, sentence case).
- **JetBrains Mono** (`eyebrow`, `mono`): instrument readings. 11 px, upper case, letter-spaced, muted.

Compared numbers use tabular figures.

| Size | Use |
| --- | --- |
| 10 to 11 | Eyebrow, column heads |
| 13 | Caption, footnote, units beside figures |
| 15 | Secondary text, steppers, button labels |
| 17 | Body, set values |
| 24 | Section title (`serif`), the set number |
| 28 to 30 | Tile figure, rest time, keypad keys |
| 40 | Page title (`large-title`) |
| 52 | Tab roots and the live session title (`display`) |

Within a screen, section headings are all `serif` or all eyebrows. **One coach sentence per screen**: the one line that interprets it (the insight, the strain verdict, the 1RM change, the progression hint), with a 4 px cobalt left border. Units sit beside a figure, smaller and muted. Figures and labels that must not break use `whitespace-nowrap` or `truncate`.

## Surfaces and shape

- Card: `rounded-2xl border border-line bg-surface` (`card` in `ui.ts`). Well: `rounded-2xl bg-surface-2`, no border, for secondary facts and explanations.
- 16 px (`rounded-2xl`): cards, wells, the rest bar, sheet tops.
- 12 px (`rounded-xl`): buttons, inputs, keypad keys, set cells and ticks, tiles, the tab dock's tabs.
- 8 px (`rounded-lg`): chips and small badges.
- `rounded-full`: dots, rings and avatars only. Never buttons.
- The `raised*` and `inset*` utilities remain in `index.css` only so old code compiles. Do not use them.
- Floating chrome: a hairline plus `0 10px 30px -14px rgba(0,0,0,.35)`. Press scales to 0.97 on pointer-down. Reduced motion drops movement and keeps colour changes. Touch targets are at least 44 px.

## Spacing

Gutter 16 px. One block gap of 18 px between sections (`gap-[18px]`). 8 px from a section heading to its card. Footnotes have no extra inset. AppShell supplies a 20 px top and the same bottom clearance for the dock and anything stacked above it, so pages add no bottom padding of their own.

## Header

`PageHeader`: top-aligned row of Back (44 px icon button), the condensed title and an optional 15 px muted `subtitle`, plus a `trailing` slot for one action or a `Stepper`. `size="compact"` steps long names down; `size="display"` is for tab roots. `Stepper` is a chevron, label, chevron, for day and week paging on health screens; swiping also steps. Today has no title: its top bar says who and which day.

## Formats

One formatter set in `src/features/workout/format.ts`. Durations: "48 min", "1 h", "1 h 04 min". Dates: "Sat 31 Oct", "Saturday 31 October · 18:05", ranges "12 – 18 Oct". 24-hour time, day before month, year only when it isn't this year. No ad-hoc `toLocaleDateString`.

## Charts

Recharts, one shape: `YAxis width={44}` with nice ticks and k-formatting over 1000; `XAxis tickMargin={8}`; faint dots for daily values with a 7-day line over them. Series are ink or the metric's own token (sleep cobalt, strain and body ink); lime or `--pr` only for 1RM and records. Scores use fixed domains (0 to 100, strain 0 to 21); sleep may use 50 to 100. Every chart has a Table toggle.

## Identity

- **Mark, the Facet:** a pyramid in two faces, the left cobalt and the right lime, on a graphite tile. In the app it is `Logo` in `src/components/icons.tsx` (current colour, so `text-accent`, plus the lime face). The PWA icons (`public/icon.svg` and the PNGs) are the same cobalt `#3d63ff` and lime on graphite `#101412`. On a lime banner the mark is drawn in ink instead.
- **Welcome:** shown on every cold open for 3.2 s (`WELCOME.holdMs`): mark, name, one line and a progress bar. Tap to skip.
- **Tab dock:** Today, Workout, Progress in a flat floating bar (16 px radius, hairline), 16 px from the sides, above the home indicator. The current tab is filled cobalt. A pushed screen keeps its originating tab current. The rest bar, Resume bar and undo toast stack above the dock.

## Components

**Buttons.** `btn.primary` is cobalt, upper case, bold; one per screen, the action that continues the session (Start, Finish, Save). `btn.secondary` is a surface with a hairline. `btn.ghost` is cobalt text for in-page navigation. `btn.danger` is a surface with orange text. All are `rounded-xl`, 44 px or taller.

**Chip.** `rounded-lg`, 36 px (44 with `hit`). Off is a surface with a hairline; on is filled cobalt.

**Live session.** The most important screen.
- Header: the routine as a `display` title; beneath it the elapsed time as a condensed figure, then "9 of 22 sets · 3,240 kg" muted; an outlined Finish (`border-[1.5px] border-fg`, upper case) at the right.
- Volume bar: a mono "Volume vs last time" line with the percentage in `text-beat`, over an 8 px `surface-2` track filled `bg-beat` once ahead, cobalt while behind.
- Exercise card: name (18 px bold), "Last" line, the coach sentence, then a grid of Set, Previous, kg, Reps and the tick.
- Set row: the set number in condensed 24 px; Previous muted with the result under it ("+1 rep", "Best 1RM"); kg and reps cells (`rounded-xl`, hairline, `surface-2` while pending, `bg` once done); a 44 px tick.
- Result washes and ticks: a better set takes a 10 % wash of `--beat` and a `bg-beat text-beat-fg` tick; a record takes an 18 % wash of `--pr-fill` and a `bg-pr-fill text-pr-fg` tick; a matched set has a `bg-match` tick; an open set's tick is `bg-surface-2 text-muted`.
- Record banner: `bg-pr-fill text-pr-fg`, the Facet in ink, a mono "New record" eyebrow and a condensed figure. The finish summary's Records card is the same component (`RecordCard`).
- Editing a past workout hides Previous.

**Rest bar.** Inverted (`bg-fg text-bg`), above the dock: a cobalt ring, a mono "Rest", "Ahead" or "New best" eyebrow, the time in 30 px condensed, a 13 px note (up to two lines), "−15", "+15 s" and a cobalt Skip. Over, it says "Go" and offers Close.

**Keypad.** A sheet over the live session (the set stays visible behind it). The field is a surface with a cobalt ring and a 44 px condensed figure; keys are flat `bg-surface` with a hairline, `rounded-xl`, condensed figures, and go `surface-2` while held; Next and Done are cobalt, upper case. The top is `rounded-t-2xl`.

**Sheet.** A grabber, a condensed upper-case title, a close button, a scrim. The top is `rounded-t-2xl` with a hairline. Drags, flicks and Escape close it on a spring that respects reduced motion. Use it for a choice, not a task you live in; the keypad is the exception.

**Dial.** A bare gauge ring with a condensed figure in the middle, the name below as the link. Empty is the track and "–".

**Today.** Dials, a coach card with a cobalt left border, a Health Monitor row, "My Day" training card (week strip, then the day's workouts, routines, Start without a routine), and Weight and Energy tiles. Week strip: trained days are filled cobalt squares (`rounded-[10px]`), rest days have a dashed border, today has a 2 px ink outline.

**Undo toast.** Anything reversible acts at once; the toast says what happened with Undo for 7 seconds. Deletes are soft.

**Resume bar.** A cobalt bar above the dock while a workout runs, with the elapsed time in condensed figures.

**Skeleton.** Bones in the real layout, shown only when a load passes 300 ms.

**Finish summary.** The Facet, the routine name and date (and streak day), then duration, volume and working sets in tiles, "Since last time" (volume up is `text-beat`, down is muted, never alarming), records in the lime record banner, each exercise's best set against last time, and muscles worked.

**Muscle map.** Front and back body, shaded in steps from `--surface-2` through the tints to cobalt, with a legend and a List toggle. Each muscle is a button.

## Screen roles

| Screen | The subject | The one action |
| --- | --- | --- |
| Today | State of your body, then this day's training | Start or resume |
| Workout | The program | Start a routine, or an empty session |
| Session | The set in front of you | Tick it, then finish |
| Finish summary | The workout you just did | Read it, then Done |
| Routine | One plan | Save, or start it |
| Exercises | The library | Open a lift |
| History / Session detail | Finished sessions by week; one session with records and effort | Open one; view summary, edit, delete |
| Progress | Are you getting stronger (training, body, health) | Switch segment, then read |
| Recovery, Sleep, Strain, Energy, Health Monitor, Pulse Age | One health measure for a day or week | Read it; step the day |
| Body | Weigh-ins, trend and measurements | Correct a reading or add measurements |
| Settings | The phone and you | Theme, export, profile, gym, sign out |

## Text that fits

Checked at 360 px with the longest real names (the library's longest exercise is 58 characters) and long values ("1 h 04 min", "237.5 × 12", "18.6 t"). `tests/e2e/fit.spec.ts` fails if text spills out of its box.

- **Units beside figures are smaller and muted.** Use `Figure` from `src/components/StatStrip.tsx`; it styles h, min, kg, t and %.
- **Stat strips are one card cut into cells** (`StatStrip`), never separate boxes with gaps. Cell labels are one short word on one line: "Sets", not "Working sets".
- **No four-across row of times on a phone.** Use a 2×2 grid.
- **Names wrap; they aren't cut off.** Routine and exercise names wrap to at most two lines (`line-clamp-2`). The exceptions are one-line list rows (History) and chips, which truncate and carry the full name in their label.
- **Status words are never cut off.** Put "Done" and record counts where a long name can't push them out: at the start of the second line, or in a badge.
- **Titles break into balanced lines** (`text-wrap: balance` on `h1`, `.display`, `.large-title`, `.serif`).
- **Records cards** list each lift as its name at full width, then the set and short labels ("Heaviest · Best 1RM · Best volume", `PR_SHORT_LABEL`).
- **Native date and time inputs** get their own fields (Date, Start); a combined date-and-time input is cut off at 360 px.

## Review rules that still hold

- One interpreting sentence per screen.
- Numbers never break mid-value; keep `whitespace-nowrap` on values.
- Check 360 px for wrapping and horizontal scroll.
- Check both themes; low contrast is the usual dark failure, lime text the usual light failure.
- Bump condensed figures 15 to 25 % over what a serif needed.
- Records are named, not celebrated: "Best 1RM", "Heaviest".

## Voice

Short and specific. "Start a workout." Not "A quiet week." If a day is empty, say what to do next.
