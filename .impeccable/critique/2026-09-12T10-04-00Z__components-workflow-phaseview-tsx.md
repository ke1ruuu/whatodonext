---
target: the phase page
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 2
target_identity: "file:/Users/keiru/Documents/whatodonext/components/workflow/PhaseView.tsx"
target_fingerprint: "sha256:cdc4f926a03d5d8823d48d54dfa9c8e9c845d021a4fa4c1c505c0df1a1f35093"
target_path: /Users/keiru/Documents/whatodonext/components/workflow/PhaseView.tsx
timestamp: 2026-09-12T10-04-00Z
slug: components-workflow-phaseview-tsx
---
⚠️ DEGRADED: single-context (sub-agent terminated by account session rate limit before start; both assessments run inline)

Target: components/workflow/PhaseView.tsx · live at /xd-preview/phase · Mode: Operate

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | Progress/gating/research stages good; panel-to-row link is a 2px hairline nobody sees |
| 2 | Match System / Real World | 3 | "Then"/"To read first"/"waits on" excellent; "Steps / Research" are system labels; select has no visible label |
| 3 | User Control and Freedom | 2 | Delete immediate, no confirm; re-breakdown silently destroys previous steps; link removal no undo |
| 4 | Consistency and Standards | 2 | DESIGN.md documents Liquid Glass (blur, #007aff, Bricolage, 20px radii, pills); shipped is flat monochrome system-font. Documented world is fiction |
| 5 | Error Prevention | 2 | Three destructive paths, no guard on any |
| 6 | Recognition Rather Than Recall | 3 | Strong; the action select truncates mid-word |
| 7 | Flexibility and Efficiency | 2 | Keyboard reorder exists; nothing else — no composer shortcut, no mode switch, no action jump |
| 8 | Aesthetic and Minimalist Design | 2 | 473px dead margin, 171px metadata slab above the work, panel ~60% empty and ends mid-page |
| 9 | Error Recovery | 3 | Errors say what did not change; no retry affordance |
| 10 | Help and Documentation | 2 | Research warning is good; locked and empty phases explain nothing |
| **Total** | | **24/40** | **Needs work** |

## Design Specificity Verdict

Category-interchangeable, and worse: the layout argues against the product.

"Task list left, AI chat right" is the most-copied SaaS composition of the last two years. Strip the copy and this could be a CRM or a support desk.

The sharper problem: PRODUCT.md commits to "surface only the single most important next action" and "Focus over fragmentation." The first two viewports carry ~25 interactive targets. The page that promises to end decision fatigue is a decision-fatigue surface. Everything else is a symptom.

Deterministic scan: `impeccable detect --json` over all four component files — 0 findings, exit 0. Clean. The detector cannot catch a composition that contradicts its own product thesis. No overlay injected; nothing to overlay.

Measured (1653x978):
- .pp = 1180px on 1653px window -> 473px unused (29% of screen)
- .pp-facts = 171px tall, between the title and the first real thing
- .pa = 720px, .pa-log = 510px, holding 3 chips at rest
- .pp-work = 1248px vs .pa = 720px -> panel dies 528px before content
- Dark: page #000, panel #101012 — ~1.05:1 surface separation

## Overall Impression

The information architecture is sound: read/change split, promoted action, gating, links attached to the action that needs them. What fails is that this was laid out as two documents side by side rather than one composition. Left column is a well-set article; right is a chat widget. They share a top edge at y=270 and then have nothing to do with each other — different heights, surfaces, rhythms, no shared grid.

171px of gray metadata sits between the eye and the thing the user came to do. Demoting the rail to a "facts line" kept all five facts and let two break full-width; it became a form.

Biggest opportunity: stop treating the phase as a page with a sidebar. Make the action the composition.

## What's Working

1. Gating language — "Nothing here can start yet. Schema & Auth Foundation has 3 actions left." A real sentence with real data that tells you what to do instead. Keep verbatim.
2. Resources attached to the action, not the page. The three-density system (full / compact / transcript) is correct. ResourceList is the best-built thing here.
3. The research wait is told honestly — real staged copy over 95s plus a warning before commitment, instead of a skeleton.

## Priority Issues

### [P0] The layout contradicts the product's one promise
Why: Users are here because they cannot decide. The page answers with everything at once. The promoted action — the product thesis — is a 32px headline under a 52px headline and a 171px metadata block, at ~25% of the visual weight it deserves.
Fix: Invert. Action becomes the hero: full content width, large, alone in the first viewport, with its steps and links. Phase identity shrinks to an eyebrow. "Then" moves below the fold — it is reference, not subject. Kill the 52px phase title as a display headline.
Command: /impeccable layout, then /impeccable distill

### [P0] Mobile shows a chat panel about an action you have not seen yet
Why: At narrow widths the order is title -> agent panel -> metadata -> action. The action starts below 480px. The user is asked to converse about something the page has not shown them.
Fix: Action first, always. Agent becomes a bottom sheet or docked bar, invoked rather than scrolled past.
Command: /impeccable adapt

### [P1] The agent panel is 60% empty and ends mid-page
Why: A 720px panel holding three chips reads as broken, not spacious. In light mode it is a gray rectangle beside running content with 528px of nothing under it.
Fix: Either the panel earns its height (show what the agent has already done for this action as live state), or it collapses to content and docks. Not a fixed-height void.
Command: /impeccable layout

### [P1] The documented design system is fiction
Why: DESIGN.md specifies Liquid Glass, Apple blue, Bricolage Grotesque, 20px radii, pills. Shipped page has none of it. Every future change re-litigates which world is real, and "modern" has no agreed meaning here.
Fix: Pick one and commit — restore the glass world on this surface, or rewrite DESIGN.md to the shipped flat monochrome system. Do not split the difference.
Command: /impeccable document, or redesign under new-work

### [P2] Three destructive actions, zero guards
Why: Delete removes instantly. A new breakdown silently destroys previous steps (code deletes the old rows). Link removal is instant. None undoable; Delete sits in the same ghost row as Edit.
Fix: Undo toast on all three (.pp-notice already exists — make it hold an action). At minimum warn before a re-breakdown discards steps.
Command: /impeccable harden

## Persona Red Flags

Maya (CS student, PRODUCT.md audience): eye-level content is "Position 2 of 4 · Progress 1 of 4 done · Left 195 min · Waits on · Unlocks" — five facts, none actionable. "195 min left" is the worst: she has 20 minutes and the page opens by telling her the phase needs three hours. She scrolls past her own work to find it.

Dev (indie founder): asks for a re-breakdown, and his existing three steps vanish including a hand-edited one. No warning, no undo. He stops trusting the agent panel.

Alex (power user): no keyboard path into the composer, no mode-switch shortcut, reorder controls only appear on hover, and the subject select truncates.

Jordan (first-timer): lands on an empty phase and gets a title, "Nothing in it yet", an empty panel, and an add field. Nothing says the agent could build the list for him.

## Minor Observations

- .pp-title (52px) and .wf-now-title (32px) are both display-weight, 200px apart, competing.
- The action select truncates mid-word at 420px; a button opening a picker would fix it.
- The "asking" hairline (inset 2px 0 0) is invisible against hover fill.
- --accent is defined and used nowhere on this page. Two 5px dots carry all color.
- Dark panel #101012 on #000 reads as a border, not a material.
- "Saved for this action" details sits between log and composer, splitting the panel into three unrelated bands.

## Questions to Consider

- What if the page showed one action and you had to deliberately ask for the list?
- The product's promise is that it decides for you. Where does this page feel like something decided?
- What if the agent were not a panel at all — a command bar, or output appearing in the action itself?
- Why is the phase title the largest thing on a page about a task?
- Is 195 minutes ever information someone wants, or only information we had?
