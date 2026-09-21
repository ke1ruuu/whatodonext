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
| `--fg-secondary` | `#6e6e73` | Secondary text — 5.4:1 |
| `--fg-tertiary` | `#86868b` | Meta, labels, placeholders — 4.6:1 |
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
| `--fg-secondary` | `#a1a1a6` — 8.1:1 |
| `--fg-tertiary` | `#86868b` — 5.6:1 |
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
also ships a `title` and screen-reader text saying which kind it is.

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
see `.pp`, which sets `--bg-sunken` as its ground so `.pp-hero` can genuinely
rise off it.

A surface that must read as recessed *inside* a raised one — the phase page's
agent thread, for example — uses `--fill` rather than a fixed colour, so it
darkens in light and lifts in dark and works on either ground.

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
rises to `--shadow-2` on `--rc-node-fill`, and everything else lies flat on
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
   icon.
7. **Monospace is for figures**, not for atmosphere.
8. **No hardcoded type or spacing.** `clamp()` and the token scale.
9. **Theme both directions.** No colour may be defined only inside a dark block.

## Layout Tokens

```
--gutter   clamp(1.5rem, 4vw, 4.5rem)   page gutter
--measure  68ch                          reading measure
--rail     268px                         goal sidebar
--dock-w   3.25rem  ·  --dock-inset 1rem
```

Breakpoints are Tailwind defaults. The phase page carries its own measure
(`--pp-measure: 860px`) because it is a focus surface rather than a document.

## Surfaces

- **Landing** (`app/page.tsx`) — Persuade.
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
- **Space / canvas** (`app/space`) — the roadmap as a drawn graph. The one place
  colour carries data, and the one place elevation carries attention. Wires
  between phases arc rather than run straight: the generated roadmap lays its
  phases out in a row, and a cubic with horizontal arms between two ports at
  the same height is a ruled line. A forward wire leaves horizontally, rises
  through an apex in the gutter above the row, and arrives horizontally, so the
  arrowhead still points along +x and the badge still sits on the line. A wire
  that wraps to the next band cannot arc without crossing the cards it passes,
  so it routes through the band gap on generous corner radii instead.

  There is exactly one `Now` on the sheet, and it sits at the depth the work
  actually lives. A task that has been broken down is a container for its
  steps, so the badge moves off it and onto the promoted step; the phase card
  names that step too, rather than the task holding it. The rule is that every
  surface pointing at "the next action" points at the same object — the card,
  the sub-graph and the focus timer all read one promoted node.

  **Depth is asked for, never assumed.** Every task arrives from the generator
  already broken into micro-steps, so "has a breakdown" says nothing about what
  deserves a node: a six-phase roadmap is two dozen actions and seventy-odd
  steps. The sheet stays the roadmap until a card is opened, one at a time,
  from a disclosure on its bottom edge that points into the space its children
  will occupy. Opening is a separate intent from selecting — the sheet already
  answers "tell me about this phase", and doing both from one click would say
  the same thing twice in two places.

  **A task's steps are a fork, not a list.** They cost different amounts of
  time and different amounts of a person, so with no constraint set none of
  them is *the* way through and they stack straight under their task. State a
  time or an energy level and the same three become a decision: the ones that
  suit you stay on that descent, and the ones that do not step off it to the
  left, far enough that the wire to them visibly leaves the line. The route
  treatment says which are lit; position says which are on the way, and those
  are different sentences. A folded step keeps its dashed edge and strikes
  through its own cost, so the reason it was ruled out is readable on it.
- **Phase** (`app/space/phase/[phaseId]`) — Operate. One column, the action
  first, context in a sticky bar, the agent attached to the action it is
  changing. See `.impeccable/critique/` for the assessment that produced this
  composition.
- **Focus mode** — a modal timer surface.

## Accessibility

- Body text ≥4.5:1, large text ≥3:1. The secondary and tertiary foregrounds are
  chosen at their ratios and documented above; do not lighten them.
- Every interactive element reachable and operable by keyboard. Where a gesture
  is pointer-only (drag to reorder), a keyboard equivalent sits in the same
  place at the same weight.
- `prefers-reduced-motion` honoured everywhere.
- Dark mode follows the system by default.

## Asset Provenance

- **Lucide React** (MIT) — all icons.
- **Inter** (OFL) — self-hosted, the non-Apple fallback for both text and
  display roles.
- **Images** — none; this is a text interface.
