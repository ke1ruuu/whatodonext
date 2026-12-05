# Design System

<!-- impeccable:design-schema 1 -->

This file records the system the code actually ships. An earlier version of it
described a "Liquid Glass" world — backdrop blur everywhere, Apple blue accents,
Bricolage Grotesque, 20px radii, pill buttons on glass cards — that the
implementation never built and has since diverged from entirely. That document
was aspiration; this one is derived from `app/globals.css` and the shipped
components, and is the authority.

## Visual Identity: Achromatic Precision

A monochrome, high-contrast interface for people doing focused technical work at
a desk, often for hours, often after dark. There is no brand colour. Hierarchy
is carried entirely by **type weight, surface elevation, and space** — which is
the harder discipline and the reason the interface stays quiet while a person
concentrates inside it.

The character is in the restraint and in the small decisions: real numerals in
tabular figures, themed browser surfaces, copy in the product's own voice, and
depth that means something.

## Colour

Colour is rationed, and every use of it carries data that shape cannot.

### Light

| Token | Value | Role |
|---|---|---|
| `--bg` | `#ffffff` | Page ground for most surfaces |
| `--bg-sunken` | `#f5f5f7` | The ground a raised surface sits on |
| `--bg-elevated` | `#ffffff` | Raised surfaces — cards, sheets, popovers |
| `--fg` | `#1d1d1f` | Primary text |
| `--fg-secondary` | `#6e6e73` | Secondary text — 5.1:1 on `--bg`, 4.7:1 on `--bg-sunken` (measured) |
| `--fg-tertiary` | `#86868b` | Meta, labels, placeholders — 3.6:1 on `--bg`, 3.3:1 on `--bg-sunken` (measured; below 4.5:1 for small text, open decision) |
| `--separator` | `rgba(0,0,0,0.09)` | Hairlines |
| `--separator-strong` | `rgba(0,0,0,0.16)` | Input borders, scrollbar thumb |
| `--fill` / `-hover` / `-active` | `rgba(0,0,0,0.045 / .075 / .11)` | Translucent overlays |
| `--scrim` | `rgba(0,0,0,0.28)` | Modal backdrop |

### Dark

Not a filter over light — the same two values with their roles swapped, on true
black, because that is the ground a Mac actually shows at night. Chosen from the
use scene, not from category habit.

| Token | Value |
|---|---|
| `--bg` | `#000000` |
| `--bg-sunken` | `#101012` |
| `--bg-elevated` | `#1a1a1c` |
| `--fg` | `#f5f5f7` |
| `--fg-secondary` | `#a1a1a6` — 8.2:1 on black |
| `--fg-tertiary` | `#86868b` — 5.8:1 on black |
| `--separator` / `-strong` | `rgba(255,255,255,0.11 / 0.2)` |
| `--fill` / `-hover` / `-active` | `rgba(255,255,255,0.06 / .1 / .15)` |

### The three hues, and what each is for

There is no accent token, and adding one is a change to the system, not a
decoration. Three hues exist and each is reserved:

- `--danger` — `#c4262e` light / `#ff6961` dark. **Destructive actions only.**
  Darkened from the platform red so 0.8125rem body text clears 4.5:1.
- `--chain-core` — `#1f5cc4` / `#4c8dff`. A roadmap link the decomposition agent
  produced: the fixed spine you cannot cut.
- `--chain-added` — `#9a6700` / `#d29922`. A link the person drew themselves.

The chain hues exist because on the canvas colour carries information the line's
shape cannot. Both clear 4.5:1 on the canvas ground. Neither may be borrowed for
emphasis elsewhere, and colour never carries meaning alone — every chain link
also ships a `title` and screen-reader text saying which kind it is. A
resource's kind is not a chain: its icon sits on a neutral `--fill` tile in
`--fg-secondary` for every kind, and the kind is named in words beneath the
title.

## Typography

### Faces

```
--font-text     -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, …
--font-display  -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, …
--font-num      ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace
```

Real SF wherever the machine has it — this is a Mac app. **Inter is
self-hosted**, matched on metrics and grade, as the stand-in everywhere else.

`--font-num` is for figures a person compares — counts, durations, progress
— never as a costume for "technical".

### Scale

Classes live in `globals.css`: `.type-display`, `.type-headline`, `.type-title`,
`.type-body`, `.type-read`, `.type-label`, `.type-num`. Sizes use `clamp()`.
Tracking tightens as size grows and bottoms out near `-0.04em`.

## Materials & Elevation

There is one elevation rule and it holds in both themes: **a raised surface sits
on a sunken ground.** Where a card would otherwise be the same colour as the
page (white on white in light mode), sink the page rather than tint the card —
see the milestone view's right rail, which sets `--bg-sunken` as its ground so
the agent's composer field and its active mode (`--bg-elevated`, the active
mode at `--shadow-1`) genuinely rise off it.

A surface that must read as recessed *inside* a raised one uses `--fill`
rather than a fixed colour, so it darkens in light and lifts in dark and works
on either ground.

Shadows always carry an offset and a soft blur; a zero-offset halo is decoration
and is not used.

```
--shadow-1   0 1px 1px …, 0 3px 10px …      resting cards, primary buttons
--shadow-2   0 2px 6px …, 0 18px 40px -10px  hover lift, floating panels
--shadow-3   0 4px 12px …, 0 40px 80px -20px modals, the command palette
```

Blur is a specific effect, never a texture: it appears on sticky bars over
scrolling content, where it exists to keep the bar legible.

### Elevation as attention, on the canvas

The canvas has one more use for elevation, and it is the only place in the
system where a card's height off the page answers a question about *now*
rather than about structure. Set a time or an energy level and the drawing
lights the route that state can travel: a phase holding work that suits it
rises to `--shadow-2` on `--rc-frame-fill`, and everything else lies flat on
`--rc-surface-raised` with no shadow at all. The sub-graph does the same one
step shallower, at `--shadow-1`, so a lit step never outranks the phase it
hangs from.

Two rules govern it:

- **While a constraint is on, the route outranks the plan state.** A roadmap
  is mostly locked, and a locked card already sits flat — leaving state in
  charge would make a lit phase three stops ahead indistinguishable from a
  dark one beside it. A raised locked card keeps its dashed edge and its
  padlock, so "on your route" and "not open yet" are said by different means
  at the same time.
- **Nothing recedes by opacity.** An off-route card is still clickable,
  focusable and readable; a card faded to 40% puts its own title at 2.5:1.
  Only the wires — which are strokes, not text — drop to `0.3`.

The one thing the route never dims is the phase carrying the promoted action.
The route answers *where could I go*; that card answers *where am I*. When the
two disagree, the constraint island says so in words ("None ready") rather
than letting the drawing quietly grey out the card it has just labelled Now.

### Radii

`--r-xs 6px` · `--r-sm 9px` · `--r-md 12px` · `--r-lg 18px` · `--r-xl 24px` ·
`--r-pill 999px`

Pills are for buttons and chips. Panels and cards use `--r-md` through `--r-xl`,
scaled to the surface's size.

## Motion

```
--ease       cubic-bezier(0.16, 1, 0.3, 1)     exponential ease-out, the default
--ease-soft  cubic-bezier(0.32, 0.72, 0, 1)    entrances, sheets
--ease-over  cubic-bezier(0.22, 1, 0.36, 1)    slight overshoot, button press
--t-fast 160ms · --t-base 260ms · --t-slow 480ms
```

One authored moment per surface, not an identical entrance on every section.
Every animation is behind `@media (prefers-reduced-motion: reduce)`.

### Motion the canvas owns, in JavaScript

The canvas is the one surface that cannot express its motion in CSS. React
Flow paints a node with `transform: translate(...)`, so a transition on
`.react-flow__node` glides the cards for free — but edge paths are recomputed
from the *store's* positions on every render, so a transitioned card slides
while the line attached to it has already snapped to the destination, and for
the length of the transition the sub-graph is visibly unhooked from itself.

`lib/canvasMotion.ts` interpolates the positions themselves instead, over
420ms on the same exponential ease-out the tokens use, so the wires arrive with
the cards that carry them. A node appearing for the first time starts on top of
its parent and travels out, which is what makes unfolding read as the card
opening rather than three cards materialising in formation below it. The hook
reads `prefers-reduced-motion` and, when it is set, skips the frame loop and
places everything directly.

`framer-motion` is a dependency and is used for modal and canvas work; ordinary
state changes are CSS transitions.

## Browser Surfaces

The parts nobody draws still carry the design, and they are themed here rather
than left at browser defaults:

- `::selection` — `--fill-active`, foreground `--fg`
- `:focus-visible` — 2px solid `--fg`, 2px offset, `--r-xs`
- Scrollbars — 11px, transparent track, `--separator-strong` thumb inset by a
  3px transparent border so it reads as an overlay
- Tabular figures via `--font-num` wherever numbers are compared

## Non-Negotiable Rules

1. **No brand accent.** The system is achromatic. `--danger` and the two chain
   hues are reserved for their stated meanings and nothing else.
2. **Colour never carries meaning alone.** Anything the hue says, text or shape
   says too.
3. **Depth means something.** Elevation marks a real relationship; it is not
   applied for richness.
4. **No decorative gradients.** Gradients express progress or a real light
   source, or they do not ship.
5. **No glass as texture.** Blur is functional — legibility over moving content.
6. **Icons from Lucide only**, one stroke weight. No emoji standing in for an
   icon. A third party's brand mark is identity, not an icon, and Lucide ships
   none: provider marks are drawn as monochrome `currentColor` SVG, never in
   their brand colours.
7. **Monospace is for figures**, not for atmosphere.
8. **No hardcoded type or spacing.** `clamp()` and the token scale.
9. **Theme both directions.** No colour may be defined only inside a dark block.
   The landing's `.lp-night` / `.lp-day` scopes are a matched pair, not an
   exception.

## Layout Tokens

```
--gutter   clamp(1.5rem, 4vw, 4.5rem)   page gutter
--measure  68ch                          reading measure
--wr-w     64px (52px on a phone)        the workspace rail's column
--wr-tile  40px (36px)                   one rail tile
--wr-open  284px                         the rail opened
--sp-gap   10px (6px)                    the sheet's margin on the window ground
--dock-inset 1rem (0.5rem)               floating islands' distance from the edge
```

Breakpoints are Tailwind defaults.

## Surfaces

- **Landing** (`app/page.tsx`, `components/landing/`, `components/LandingNav.tsx`,
  `components/LandingCta.tsx`) — Persuade. "One Evening": the page is one
  evening of work, and the scroll is its clock. It opens at 7:02 PM with two
  free hours, and every scene after that is a later time on the same night.

  **It is night in both appearances.** The landing's tokens are scoped by
  class rather than by `html.dark`: `.lp-night` (in `landing.css`) redefines
  the system's own variables as the dark set on true black, with `#0d0d0f`
  sunken, `#1a1a1c` raised windows, `#f5f5f7` ink and `#a1a1a6` / `#8e8e93`
  greys, and the root `html`/`body` turn black under `html:has(.lp-root)` so
  the overscroll bounce and scrollbar track are night too. Because nothing
  is toggled on `<html>`, leaving for /sign-up hands the app back whatever
  appearance the machine asked for. There is no appearance switch in the
  landing nav.

  **The only white is the Shipped flood.** `.lp-day` is the light set, used
  once: a small lit window opens in the dark with the clock inside it, the
  scroll widens it (`clip-path`) until it is the whole page and the list of
  what got done arrives, then it closes back to nothing and the night
  returns for the rest of the page. No other section is light.

  **Thin figures, heavy words.** The display signature is the clock: weight
  200, tabular figures, `-0.045em`, up to `clamp(5rem, 14.5vw, 10rem)`, with
  its AM/PM at regular weight in `--fg-secondary`. The focus timer and the
  funnel's remaining-actions count use the same thin tabular figure.
  Headings are the opposite pole: the hook at 700, `clamp(2.375rem, 5vw,
  4.5rem)`, `-0.04em`, line-height 1; section headings at 700,
  `clamp(2rem, 3.8vw, 3.5rem)`, `-0.038em`, balanced. A scene's time is set
  *inside* its heading as a thin grey first line (`.lp-time`), never as a
  label above it; in the focus scene it grows to 1.9em in ink and races
  beside the timer. Ledes are `--fg-secondary` at a 34rem measure.

  **The scroll is the evening clock.** `EveningContext.tsx` holds one
  motion value in minutes since midnight. Each pinned scene (`Scene.tsx`: a
  section `length` viewports tall with a sticky 100svh stage) writes its own
  segment of it across its progress, and writes the endpoint on a boundary
  crossing so a fast flick still lands on the exact time; scrolling back
  rewinds it. Over the hero the big figure is the time; past the hero the
  nav gathers into a floating near-opaque pill (`rgba(16,16,18,0.96)`, so its
  grey text holds contrast over the white flood too) and takes the clock
  over beside a Lucide moon. The signature moment is Focus: the visitor's
  own scroll runs a 45:00 timer to zero while the clock races the same
  minutes forward.

  Scroll progress is copied out of `useScroll` into a plain motion value
  (`useScrollProgress`) before anything derives from it. Framer Motion 13
  hands opacity and transforms derived straight from `useScroll` to a native
  ViewTimeline that writes keyframes only across the input range, so a
  fade-in fades back out past its end, differently per engine. Every scrubbed
  value on the page goes through the plain-value path; don't bypass it.

  **Every number is computed.** `evening.ts` holds three labelled example
  plans (side project / launch / exam), `judge()` scores and rules out
  actions the way the product does (locked behind unfinished milestones,
  over the time, over the energy), and `tonight()` adds the ranked
  estimates from the first action's start until they no longer fit before
  9:30 PM — which is why the shipped time is not round. The hero's audience
  switch (it rotates on its own until touched, typing that person's goal
  into the composer) and the funnel's Time / Energy segmented controls are
  live, and every later scene reads the same judgement. No testimonials, no
  invented users or metrics; the proof is the product's arithmetic.

  **Real surfaces at size.** App windows are quoted on `--bg-elevated` with
  a hairline, `--r-xl` and `--shadow-3`. Funnel rows are flat hairline rows;
  ruled-out rows are struck by a 1.5px line drawn by `scaleX` with the
  reason beside them, and the survivors grow 3px score bars. The hero's
  backlog is the card pile described below. After the story, two untimed night sections (who it is for, with
  2px `--fg` rules over each column; the marquee of shipped features) lead
  to the close, where the clock reads 7:02 PM again.

  **The depth is the backlog, on a desk.** The hero pins for 190svh. Beside
  the copy, forty cards lie in an even 5 x 8 grid on a plane seen in soft
  perspective (`BacklogPile.tsx`: a 660 x 760 desk, `rotateX(56deg)
  rotateZ(-32deg)` under `perspective: 1700px`, with a faint radial pool of
  light under it). Sixteen are the evening's real actions (`#1b1b1e`, ink
  titles, minutes); twenty-four are distractions (`#141416`, tertiary
  titles, "Someday"). At 0.6 scale they read as a texture first and a list
  second. While it is a desk it leans a few degrees toward the pointer. The
  hero's scroll clears it the way the product does: each distraction is
  struck through and lifts off the desk (up in Z, blurring out), the sixteen
  slide into their three milestone columns under hairline heads, and the
  desk turns to face the reader, so the hero's last frame is the plan
  head-on. The desk is a canvas: the app's own 20px dot grid with a major
  line every 80px (`.lp-desk-grid`), drawn out from the centre on arrival,
  panning one major cell every 26s like an endless sheet, with a band of
  light passing over its lines every 7.5s. The cards hover 14px above it, so
  the lean shows real parallax. Once the columns have filed, the plan's
  edges draw in the canvas's language (1.5px, round caps): a rail across the
  three milestones with a gate at each, the first solid and the later two
  locked and dashed, and a spine down each column with a node at every
  action. On wide screens a mask fades the desk's near corner before it
  reaches the headline. On phones the desk waits dim and low under the copy,
  then rises to the middle once the copy has gone.

  **Depth elsewhere is perspective and hand-over, nothing added.** App
  windows tilt up into place as their scene starts (`rotateX` 16° to 0
  about their bottom edge, at a 1400px perspective). In its last tenth,
  every pinned scene except Shipped steps back (scale 0.94, opacity 0.35,
  5px blur), so the next scene arrives in front of it.

  The same cards carry the rest of the story. Beside the funnel's count, a
  deck holds one card per action, with locked ones on top, then the ones
  that won't fit tonight, then the also-rans. Each time the count drops, a
  card is flicked off, until the last one turns over lit (`#f5f5f7` ground
  with a soft white glow). At the close, tomorrow's first action (from
  `tonight()`) is the one lit card on the desk. It is a white `.lp-day` card
  with a "Next" chip and a "Start the clock" pill, and it leans toward the
  pointer in 3D. Past the close's midpoint the bar's clock turns over to
  7:02, tomorrow. Under the whole page lies the same canvas
  (`Atmosphere.tsx`): the app canvas's 20px dot grid at white 0.11, dots only (the ruled lines belong to the desk), fixed,
  moving at 0.35x the scroll, so the story glides over it. The pointer
  carries a 280px light that brings a brighter copy of the sheet up where it
  passes, so no stretch of the page is plain black. Over everything sits film grain, one fractal-noise tile at
  0.1, stepped six times every 0.9s. The grain and the card float are still
  under reduced motion, and so is the pile, which rests unsorted.
  Depth comes from the product's own objects: no glows, no gradients, no
  decorative shapes.

  **Reduced motion renders every scene statically at its finished state.**
  Scene progress becomes a constant 1, sections drop to ordinary height and
  stop pinning, scene times print their own minute instead of following the
  clock, typing is instant, the caret stops, the flood is a plain white
  section, and the marquee wraps in place as a single copy.

  **Mobile is edited, not shrunk.** Under 640px the ten locked rows
  collapse into one summary row ("n actions in later milestones"), score
  bars drop and open rows wrap to two lines beside their score; the plan
  shows one action per milestone (three from 640px, all from 1024px); ledes in the pinned
  scenes are hidden so each stage fits one viewport; the stage clears the
  bar with 4.25rem of top padding below 1024px; the backlog loses its
  deepest layer and moves under the copy.

  The primary door is the house pill ("Plan my evening", then "Open your
  goals" when signed in) carrying `.cta-shine` from `globals.css`: a slow
  sweep in the button's own `currentColor` that travels half the cycle and
  rests the other half. No eyebrows or kickers over headings, no section
  numbers.
- **Auth** (`app/sign-in`, `app/sign-up`, `components/auth/`) — Operate. The
  door makes the product's argument: one question per step, set at display
  scale (`clamp(2.5rem, 5.4vw, 4.75rem)`, `-0.04em`, the size zen gives a
  task title), with one field under it. No card; the page is the
  form. The question is top-aligned at a fixed offset rather than centred, so
  it stands at the same height on every step and only its words change.

  The field is headline-size type on one 1.5px `--separator-strong` rule.
  Focus runs a 2px `--fg` line along it from the left, and that ink line *is*
  the focus indicator — the global outline stands down there and nowhere else.
  A code is six underlined cells in tabular figures over one real, invisible
  input, so paste, SMS autofill and screen readers meet a single field.
  Errors are `--fg` at a heavier weight with an icon, and the field nudges
  once; `--danger` stays reserved for destructive actions.

  From 1024px the answers so far sit beside the question on a rail in the
  same station language as the milestone view's rail: filled stops for answered, an
  inked ring carrying an outlined uppercase `Now` pill for the question on
  screen, dashed for what is still to come, ink down the travelled stretch.
  The rail is one grid shared by every stop through subgrid, so each Edit
  sits beside the answer it changes and all of them share one column. Other
  ways in are outline pills under a hairline, their provider marks monochrome
  `currentColor` SVG.

  There is no bar above the question; the page is the form all the way to the
  top. One foot line under the form carries the other door (sign in / sign up,
  an underlined `--fg` link) and, below 1024px only, where the rail has no
  room, the count: pill ticks inked `--fg` for answered on `--fill-active`,
  with the `n / m` fraction in tabular figures beside them. From 1024px the
  ticks step aside and the rail carries the count alone. The foot sits
  outside the animated block, so it holds still while the questions change.

  Moving between steps is the surface's one authored moment: the answered
  question leaves up through the top of its crop, the next rises from below
  it, and the answer settles onto the rail out of a 7px blur.

  **No Clerk-drawn UI.** Every step is built on Clerk's signal hooks
  (`useSignIn`, `useSignUp`); the OAuth return page wraps
  `AuthenticateWithRedirectCallback` in the same shell and routes every
  unfinished state back into these flows, never to a Clerk screen.
- **Intake** (`app/space/new`) — Operate. Two columns: the conversation that
  produces a plan on the left, the plan being drawn on the right. They are one
  thing, and the split is what makes the interview specific — the agent's next
  question comes off what the drawing still cannot show, so it cannot ask a
  lazy question without drawing a lazy plan first.

  The right column is the workspace's own `RoadmapCanvas` with editing off,
  via `stretch`. A lighter preview would have been less code and would have
  broken the one promise the surface makes: that what you are watching is the
  plan you are about to keep. Below 1024px the columns cannot coexist, so the
  drawing becomes a band above the conversation that opens on demand — and its
  height has to be *stated* rather than capped, because a canvas asking for
  100% of an `auto` row resolves to nothing.

  **The wait is narrated, and the narration is true.** A turn takes twenty
  seconds or more, and three dots spend all of it saying "something is
  happening". `lib/thinking.ts` walks a script of the stages the agent is
  genuinely in — and only those: "Checking this is something I can plan"
  appears on the first turn alone, because the intent verifier runs once. The
  timings estimate when each stage is likely running; there is no progress to
  report from inside a single structured call. An honest account of the process
  and no invented percentage to go with it. Past five seconds it counts, and it
  stops counting the moment the roadmap stream sends a real message, because
  whoever owns the words owns the clock.

  **Saying "that's enough" is a way out.** A go-ahead is matched on the client
  before anything is sent, since the one thing a person asking you to stop
  asking must not get is another wait while a model decides whether they meant
  it; the agent reports the phrasings no list catches (`buildNow`). Either way
  it builds, saves and lands in the workspace in one motion — they agreed to
  the plan by answering, and charging two more clicks for a confirmation of
  something they watched being drawn is a toll, not a safeguard. A failed save
  is the one case that stops and shows the plan again.

  Two rules the surface cannot break. The canvas stays empty when the input was
  refused — a drawing that sketches something for a goal the product just
  declined makes the refusal look negotiable. And every revision says what it
  did in a live region (`describeChange`), because the drawing is the whole
  right-hand column and a screen reader cannot see any of it.
- **Space / orbit** (`app/space`, `components/workflow/GoalOrbit.tsx`,
  `components/SpaceRail.tsx`) — Operate. Everything circles the goal; the
  action to do now is the one facing you. The roadmap canvas does not live
  here any more (the intake page still draws it, below).
  **The window is the ground.** `--sp-ground` is `#000` at night and
  `#f0f0f2` by day, and the page is two things on it: the rail at the left
  and the orbit.
  **One rail for goals and tools.** `SpaceRail` stands on the ground with no
  capsule: the toggle, every goal as its category icon on a `--fill` tile
  with a 2px meter inside it (the goal you are in rises: `--bg-elevated`,
  `--shadow-1`), the new-goal tile in `--fg`, then search, sound,
  appearance, settings and you. ⌘\\ opens it into a raised panel over the
  orbit (`--bg-elevated`, `--shadow-3`, `--wr-open`); the contents keep the
  open width and are clipped, so no tile moves under the pointer. Deleting a
  goal confirms in its own row. There is no other left-hand control.
  **The orbit.** One perspective (1600px), one plane tilted back 64deg. Each
  milestone is a ring on it, first milestone outermost, so working through
  the plan is travelling inward toward the goal. The ring you are on keeps a
  fixed radius and is drawn bright (`--fg`, 1.5px); rings passed widen away
  thin and fading (`--fg-tertiary`); rings ahead are dashed
  (`--separator-strong`), the lock language. Finishing a milestone moves
  every ring one step out and the goal one step nearer. A phase is a dot on
  its ring, filled when done. Other rings space their dots evenly and drift;
  the ring you are on fans its phases round the front instead, the Now
  phase nearest you, the ones done to its left and the ones ahead to its
  right, never more than 120deg either side, so the back of the ring behind
  the goal stays clear and every Done visibly slides the dots along. The rings are real CSS 3D, and a fade never
  sits on a preserve-3d element (it would flatten the dots into the plane):
  it rides `--go-fade` on the line and each dot.
  **The goal is the light.** Title at 650 / `-0.032em`, balanced, the why
  in `--fg-secondary` beneath, then the share done as a thin 200-weight
  figure. It stands just above the centre and outside the 3D scene; the
  rings are masked away from under its measured box (an ellipse 1.42x the
  box, soft from 72%), so no line crosses its words; the centre point is
  drawn in the goal's own layer, outside the mask. The only gradient is the pool it throws on the plane: white light
  in both appearances (on the grey day ground it brightens toward `#fff`).
  **One card, hung on a stem.** The ring you are on turns its next phase to
  the front, nearest you, and the action to do now hangs below that dot on a
  1px `--fg` stem: the page's single raised card (`--bg-elevated`,
  `--shadow-3`), with the milestone and phase as plain secondary text and
  "2 of 3" (tabular sans figures) when the action is one task of several, the title, minutes and
  energy, then Start (ink), Done and Open milestone. The front dot fills
  round as its tasks are done (a conic fill on a registered `--go-p`), so a
  Done that finishes one task of several still moves the orbit; one that
  finishes the phase turns the ring to the next. Under the card, "Any time"
  and "Any energy" segmented controls re-pick it live, and when nothing fits
  the card says so and offers to loosen the setting.
  **The rings as a list.** Down the right edge, each milestone as a row with
  a mark drawn the way its ring is (filled tertiary when done, a bright
  ring with a dot when current, dashed ahead), its title and `done/total` in
  tabular figures. Hovering a row brightens its ring; clicking a row, a dot
  or Open milestone opens the milestone view. "Add a milestone" adds one at
  the end and opens it to be named.
  **Motion.** Rings fade in from the centre outward on arrival; the current
  ring springs to its next phase; the others drift slowly in opposite
  directions; the plane leans a few degrees toward the pointer; the card
  is replaced with a short blur-and-rise. Reduced motion stills all of it.
  Below 900px the milestone list follows the orbit down the page, and below
  480px "Open milestone" reads "Open" so the card's actions keep one row.

- **Roadmap canvas** (`components/workflow/RoadmapCanvas.tsx`, on the intake
  page) — the roadmap as a drawn graph. The one place colour carries data,
  and the one place elevation carries attention.
  **A phase is a frame, not a card.** It holds its actions rather than wiring
  out to them, and that is a claim about the data rather than a preference:
  `apps/agents/app/domain.py` makes every task in phase N depend on all of
  phase N-1 and on nothing inside its own phase, so the actions of a phase are
  siblings. The hundred-odd lines that used to run from a phase to each of its
  actions therefore carried nothing — each said "this belongs to that", which
  is what a container says by existing. Dropping them took a real 114-task goal
  from 119 wires to the four that mean something.

  Siblinghood also decides the arrangement inside. A single row of actions
  implies an order that does not exist and makes an eight-action phase two
  thousand pixels wide, so they wrap into a grid at most three columns across —
  truthful about having no sequence, and roughly square whatever the count.

  **One axis per meaning.** Down is what comes next: depth is a row, phases
  that are equally next share one, and a fork is drawn as a fork. Right is what
  something is made of: a frame's actions, and an opened action's steps. The
  gate leaves a frame's bottom edge and the contents live inside it, so a wire
  never crosses the work of the phase it is leaving.

  **The wires are crisp, and this reverses an earlier commitment.** They were
  drawn with rough.js, and this file pinned that as the one place the roadmap
  still read as sketched rather than generated. At a hundred-odd wires the
  wobble was most of why the canvas felt chaotic, and the pencil was being spent
  on lines that said nothing. The frames took over saying what belongs to what;
  the wires that survived state a fact about the plan, and a fact should not
  wobble. Uniform 1.5px bezier, rounded-orthogonal detour when a wire has to
  double back, circular ports, one small filled arrowhead — the register of a
  node editor, rendered in this system's achromatic tokens. The chain hues stay,
  because they carry data no shape can.

  A milestone's right-click menu opens it (`Open`, into the milestone view)
  and confirms its own delete in place: the menu turns into one sentence
  naming what goes with it and a `--danger` "Delete it", with no separate
  dialog. A new milestone is named on its own card. While the milestone view
  is open the canvas keyboard stands down.

  Hovering a gate offers a `+` that drops a phase into it. Borrowed from n8n,
  and it transfers because the gesture and the meaning already matched: the
  wire *is* the place a phase would go.

  There is exactly one `Now` on the canvas, and it sits at the depth the work
  actually lives — which now moves. With an action's steps folded away the
  promoted step has no node, so the badge sits on the action and names the step
  in its own words; open the action and it moves down onto the step. Either way
  one badge, always on the deepest thing actually drawn, and the frame head
  names it too. Every surface pointing at "the next action" points at the same
  object — the frame, the card and the focus timer all read one promoted node.

  **A phase never hides its work; only the bottom layer is asked for.** Every
  task arrives from the generator already split into two to eight micro-steps,
  so drawing them all is a hundred-odd nodes on a six-phase plan. A frame always
  shows its full list of actions — that is what makes the whole roadmap legible
  from the first frame — and a folded action states its step count in words, and
  under a constraint how many of those steps suit you. So setting a filter
  visibly changes the roadmap at roadmap level, which is where the filter is
  set, without anything having to be unfolded to see that it happened. The
  disclosure is the step meter itself: nineteen floating chevrons over a
  six-frame plan read as a texture, and the words already describe what they
  open.

  **A task's steps are a fork, not a list.** They cost different amounts of
  time and different amounts of a person, so with no constraint set none of
  them is *the* way through and they stack straight under their task. State a
  time or an energy level and the same three become a decision: the ones that
  suit you stay on that descent, and the ones that do not step off it to the
  left, far enough that the wire to them visibly leaves the line. The route
  treatment says which are lit; position says which are on the way, and those
  are different sentences. A folded step keeps its dashed edge and strikes
  through its own cost, so the reason it was ruled out is readable on it.
- **Milestone view** (`components/workflow/MilestoneView.tsx`, mounted by
  `app/space/WorkspaceClient.tsx`) — Operate. What a milestone opens into from
  the canvas: the whole window, the work on `--bg` on the left and a rail on
  the right that never closes. The words change here and only here: on this
  surface a milestone holds *phases* and a phase holds *tasks* (the data's
  tasks and steps; the canvas keeps its own names).

  **Three levels, one rail.** The milestone lists its phases; clicking one
  opens that phase's tasks side by side on the track, at the task that is
  next (or at its end card when all are done) — there is no separate list of
  a phase's tasks; and zen lifts one task off the track. The phase list runs
  down a single vertical station rail in the canvas's port language: filled
  for done, a larger inked ring for Now, hollow ahead, dashed when locked. A
  1.5px `--separator-strong` line joins the stations and 2px `--fg` ink runs
  under every finished one; the phase in progress inks its own stretch as far as
  its tasks have gone, with a hard-stop gradient (tasks done ÷ tasks) — a
  progress measure, not a fade. A locked milestone marks no phase Now. The
  heading is display weight (`clamp(2.25rem, 4.4vw, 3.75rem)`, `-0.04em`),
  renamed in place on a 2px `--fg` rule; under it "n of m done · time left" in
  tabular figures, and "Focus on the next task", which goes straight to zen.
  Rows are flat — a `--fill` wash on hover, never a raised card. Under the
  milestone's list a hairline foot names the milestones either side ("After … /
  Then …"); once every phase is done, "Then" becomes outline pills that open
  the next milestone.

  **The track is the phase's tasks on one horizontal line, Sunsama's focus
  mode in this world's ink.** Opening a phase lands here, its next open task
  centred. The work area sinks to `--bg-sunken` so the one card
  that matters rises off it: the task you are on, centred at full size on
  `--bg-elevated` with `--shadow-2` and `--r-xl`. A 1.5px `--separator-strong`
  rule runs from the first stop's station to the end card's far edge, with 2px
  `--fg` ink from the first station to the next open task (both drawn as
  translate and scaleX, never width). The rest recede by scale only, never
  opacity: the near pair fits the room between 0.36 and 0.56, then ×0.78,
  ×0.62, ×0.5, and the outermost pair stands placed at opacity 0 so the next
  card slides in from where it already was. Done tasks lie flat on
  `--bg-sunken` to the left, locked ones keep a dashed edge, receding titles
  turn `--fg-secondary`. Each card carries its station at its left edge,
  counter-scaled by `--scale` to hold one size whatever the card's: filled
  done, a larger inked ring for the next open task, hollow ahead, dashed
  locked. A receding card is read by one status line ("Done", "Locked", "Up
  now", or its duration), counter-scaled the same way to 12px; what only the
  centre shows and what only the sides show fold rather than swap, so the
  card's height travels with its scale. From 768px the centre card gives way
  (at most 520px) so the near pair always fits whole — a neighbour cut off at
  the edge reads as a fault; below that the neighbours are blank slivers
  carrying only their station.

  The centre card: the title at display scale (`clamp(1.875rem, 3vw,
  2.75rem)`) and itself the
  way into zen (`.mv-card-open`: a 2px underline, transparent at rest, that
  turns `--separator-strong` on hover), "Task n of m ·
  duration · energy" with the edit pencil, then a clock in `--font-num` at
  light weight that reads grey until it runs — an estimate, then a countdown —
  in ink once it does, its progress a 2px `--fg` line beneath it. Start (the
  primary) runs the clock and lifts the task into zen in one press, with Done
  in outline beside it; while a task times on the track its card shows Pause
  / Resume / Again, Done, and a ghost "Zen" button. Done slides the whole
  track one stop. A task that can't start yet still shows its estimate in
  grey, and "Comes after <task>" names the task in the way as a link that
  centres it — never a dead end. Past the last task stands an end card, a stop of its own (`task=end`
  in the URL): "Phase done." or "Milestone done." with the next phase's first
  task or the next milestone and "All phases"; "End of this phase." with the
  count to go and a way back when tasks remain. Key hints sit at the foot (←
  → move, Space timer, ⌘↵ done, / ask, Esc back), a polite live region names
  the centred task, and Esc and the trail step up one level.

  **Zen is one task lifted off the track, with nothing around it but the
  rail.** It sits on the page's own `--bg`, quieter than the track's sunken
  ground, centred in a 46rem column: the title at display scale
  (`clamp(2.5rem, 5.4vw, 4.75rem)`, 700, `-0.04em`, carried in by the same
  `layoutId`), the meta line with its pencil, then the clock larger still
  (`clamp(3.5rem, 8vw, 6rem)`), grey until it runs, its 2px `--fg` line
  beneath. Start timer (then Pause / Resume / Again) and Done, both centred —
  on both levels Start leads in the primary pill until the clock runs, then
  Done takes it; a task that can't start yet links to the one in the way;
  key hints at the foot (Space timer, ⌘↵ done, ← → tasks, / ask, "Esc back
  to the track"). Done brings the phase's next task on in zen; after the last
  it lands on the track's end card. The arrows trade one task for the next
  without leaving zen. The trail gains the task as a last crumb (on a phone
  the single back crumb reads "All tasks"), and Esc steps zen → track →
  milestone → roadmap.

  **The rail is help a glance away, never behind a button.** Full height,
  `--mv-rail: clamp(22rem, 32vw, 34rem)` wide (set on `.mv`; the bottom
  notice centres on the work area by the same variable), on `--bg-sunken`
  behind a hairline: Resources first (a count, "For <phase>",
  the links), the agent under it (Break down / Go find; a finished phase's
  agent opens on Go find with its research suggestions). The top line is a
  trail, not a bar, and its menu (`--shadow-3`) renames and confirms deletes
  inline, `--danger` filling only the destructive control.

  The timer shares `lib/focusSession` with the Focus Mode window and the focus
  pill, so one session counts wherever it is shown, and a timer running
  elsewhere is named before this one replaces it. Finishing a phase's last
  task completes the phase in the same write. Durations come from
  `formatDuration` in `lib/intl.ts`; figures use tabular numerals, not
  monospace, except the running clock. Small readable text on this surface —
  meta, counts, hints, the rail — is `--fg-secondary`, not `--fg-tertiary`.

  The view lives in the URL as `/space?milestone=<id>&phase=<taskId>&task=<stepId>`,
  with `&zen=1` when that task is lifted into zen.
  Opening pushes one history entry and every level change replaces it, so
  browser Back returns to the roadmap and reload returns to the same level.
  Below 1024px the rail follows the work and the whole view scrolls as one
  page; the top line carries "Resources (n)" / "Agent" jump pills. Below
  640px the trail collapses to one "← <parent>" crumb on its own line and the
  key hints drop.

  The surface's one authored moment is a title that carries across levels
  (framer-motion `layoutId`): a row's title travels up into the page heading
  and back down into its row, the milestone heading into its trail crumb.
  Everything else rises in once out of the house's soft blur. Reduced motion
  is honoured through `MotionConfig reducedMotion="user"` and the view's own
  CSS transitions stand down under `prefers-reduced-motion`.
- **Phase** (`app/space/phase/[phaseId]`) — a redirect only. Old links and
  bookmarks land on `/space?milestone=<id>`, in the milestone view.
- **Focus mode** — a modal timer surface.

## Accessibility

- Body text ≥4.5:1, large text ≥3:1. The secondary and tertiary foregrounds are
  chosen at their ratios and documented above; do not lighten them.
- Every interactive element reachable and operable by keyboard. Where a gesture
  is pointer-only (drag to reorder), a keyboard equivalent sits in the same
  place at the same weight.
- `prefers-reduced-motion` honoured everywhere.
- Dark mode follows the system by default. The landing is the one
  exception: it is night in both appearances by design, scoped by class so
  the app it opens still follows the machine.

## Asset Provenance

- **Lucide React** (MIT) — all icons.
- **GitHub and Google marks** — the providers' own logos, redrawn as
  single-path monochrome SVG in `components/auth/providers.tsx` for the
  provider buttons on /sign-in and /sign-up only.
- **Inter** (OFL) — self-hosted, the non-Apple fallback for both text and
  display roles.
- **Images** — none; this is a text interface.
