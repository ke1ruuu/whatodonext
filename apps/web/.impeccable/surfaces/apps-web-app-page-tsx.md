---
version: 1
slug: "apps-web-app-page-tsx"
primary_target: "apps/web/app/page.tsx"
related_targets: ["apps/web/components/LandingNav.tsx"]
---

Scope: the public landing page (`apps/web/app/page.tsx`). Visitor mode: Persuade.

Audience: software engineers / technical creators, solo founders / indie hackers, CS and tech students, each with decision fatigue. Job: understand in seconds that this turns one goal into one next action, believe it by watching the product work, and start. Action: "Plan my evening" → /sign-up (signed in: /space). Proof: the product itself only: real interface states, the real scoring terms, an example evening labelled as an example. No invented users, quotes, or metrics. Constraints: monochrome only (user-pinned three times, confirmed again 2026-12-05 as "monochrome, cinematic"); SF / Inter; Lucide icons; reduced motion honoured; works in Firefox (no CSS scroll timelines: Framer Motion scroll hooks).

## Direction contract

THESIS: The page is one evening of work and the scroll is its clock. Refuses the SaaS zig-zag of text-beside-screenshot sections and the eyebrow-over-heading stack; every scene of the story is a time on the same night, and each scene's time is the live evening clock, not a label. After the story, two untimed sections (who it is for; the rest of what is built) sit in the night before the close returns to 7:02.

OWN-WORLD: Night monochrome. True black ground, #f5f5f7 ink, two greys that clear 4.5:1, hairlines edge to edge; type is the only ornament. Thin, enormous tabular clock figures; real app surfaces at full size on raised #1a1a1c; one light-flood moment where the page turns white when the work ships.

STORY: 7:02 PM, forty reasonable things and two hours. The visitor picks whose evening it is (side project / launch / exam), watches one sentence become a plan, sees the sixteen actions of that plan ruled out down to one with reasons and arithmetic, runs the timer by scrolling, and lands at the time the evening's estimates actually add up to (before 9:30 PM) with work shipped and tomorrow already decided. Then starts.

FIRST VIEWPORT: Nav, then a thin display clock "7:02 PM" across the upper half (clamp to ~10rem); under it the hook "Two free hours. Forty things you could do." and one line of promise; an audience switch that rotates on its own until touched, typing that person's goal; primary pill "Plan my evening" and a quiet "Watch tonight". Behind, faint task titles drift in three parallax depths.

FORM: Option 7 of 7 on the ranked structural list (the scroll-scrubbed evening clock); seed key 63a4f861. Signature interaction: scroll is time: the evening clock in the corner and the focus timer both run with the scroll, and scrolling back rewinds them. Motion grammar: scrubbed for time and for pinned scenes, one exponential ease-out for everything triggered; parallax only on the backlog depths.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Memorable moment: the focus scene, where the visitor's own scroll counts a 45:00 timer down to zero while the corner clock races forty-five minutes ahead.

Unresolved: none blocking. The landing is dark in both system appearances (the evening is the concept); the light-flood section is the page's only white: it opens from a lit window, holds, and closes back to night.
