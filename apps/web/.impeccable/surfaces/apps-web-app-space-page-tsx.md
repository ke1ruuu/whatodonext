---
version: 1
slug: "apps-web-app-space-page-tsx"
primary_target: "apps/web/app/space/page.tsx"
related_targets: ["apps/web/app/space/WorkspaceClient.tsx"]
---

# /space — the workspace

Scope: `apps/web/app/space` (WorkspaceClient) with `components/workflow/GoalOrbit.tsx` and `components/SpaceRail.tsx`. Mode: Operate.

Audience and job: an engineer, founder or student opening the app for a short burst or a long session. They need to see the one action to do now and stay reminded of the goal it serves. The milestone drill-down (phases → track → zen) and the goals rail are kept; the roadmap canvas leaves this page (the intake page still uses it).

Constraints: achromatic system from DESIGN.md; keyboard-first; reduced motion honoured; the user's vocabulary (milestone → phases → tasks).

## Direction contract

THESIS: Everything circles the goal; the action to do now is the one facing you. Refuses the category's board/list/canvas dashboard of everything at once.

OWN-WORLD: true-black (light: sunken grey) window ground; the goal at the centre as the light source (a soft radial light, the only gradient); milestones as concentric hairline ellipses seen in tilt, done rings thin solid, the current ring bright 1.5px, rings ahead dashed (the lock language); phases as dots riding their ring, filled when done; one raised `--bg-elevated` card with `--shadow-3`; thin tabular figures for counts.

STORY: The visitor sees the goal and why first, sees how far in they are (rings passed), reads the one action at the front, and starts it, finishes it, or opens its milestone.

FIRST VIEWPORT: rail left; orbit centred in the remaining stage, centre ~42% down; goal title (display 600) and why lifted just above the centre point; first milestone outermost, last innermost, so progress moves inward toward the goal; the NOW card hangs below the front of the current ring on a hairline stem with Start, Done and Open; time/energy chips under it; a milestone index down the right edge mirroring the rings.

FORM: The Orbit, structure 5 of my ordered list, dealt on re-roll 1; seed key 0692249a.

Signature interaction: Done fills the dot, the current ring turns to bring the next phase's dot to the front, and the card is replaced; finishing a milestone moves every ring one step inward. Rings drift slowly; the orbit leans toward the pointer.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
