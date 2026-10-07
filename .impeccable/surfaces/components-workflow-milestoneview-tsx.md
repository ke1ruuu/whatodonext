---
version: 1
slug: "components-workflow-milestoneview-tsx"
primary_target: "components/workflow/MilestoneView.tsx"
related_targets: ["app/space/WorkspaceClient.tsx","components/workflow/PhaseAgent.tsx","components/workflow/ResourceList.tsx","components/workflow/useTaskAgent.ts"]
---

# Milestone view (phases → Sunsama track → zen)

Scope: what opens when a milestone is clicked on the roadmap canvas (`components/workflow/MilestoneView.tsx`, mounted by `app/space/WorkspaceClient.tsx`; URL `/space?milestone=<id>&phase=<taskId>&task=<stepId>[&zen=1]`; `/space/phase/[id]` redirects in). Mode: Operate.

Vocabulary (user-confirmed): on screen a milestone holds PHASES and a phase holds TASKS. In the data these are tasks and their steps. The canvas still says tasks/steps.

Job: get from "this milestone" to doing one task with full focus, in three clicks or one ("Focus on the next task"), with the phase's resources and the agent always visible beside the work.

Constraints (user-confirmed): click milestone → its phases; click a phase → straight onto the Sunsama view: the phase's tasks on the horizontal step track, the next open task centred — the vertical list of a phase's tasks was removed at the user's request (2026-10-07, with screenshots: "remove the first one and direct to that sunsama mode"); click the centred task (or Start) → zen: that one task alone, nothing around it but the help rail. Help rail widened at the user's request. Agent and resources in an always-open right rail — resources on top, agent beneath — at every level, not at the bottom. Timer runs in the view (shared lib/focusSession). Full window, no sheet, no header bar. Achromatic Precision; no new hue.

Unresolved: whether the canvas should also rename tasks/steps to phases/tasks (offered to the user, not done).

## Direction contract

THESIS: Opening a milestone is zooming in, one level per click, until a single task fills the work area — and help never leaves the right edge. Refuses the side sheet, the separate page with a chat column, and the help row at the bottom.

OWN-WORLD: Achromatic Precision: --bg work area, --bg-sunken rail behind a hairline, --fg ink, the grey ramp, pills. Phases and tasks run down one vertical rail with stations (filled done, inked ring for Now/Next, hollow ahead, dashed locked) and ink under finished stations — the canvas's own language. Sunsama track: the phase's tasks on one horizontal rule — the picked task the one raised card (--bg-elevated, --shadow-2) on a --bg-sunken work area, the rest receding left (done) and right (ahead) by scale, never opacity; stations at each card's left edge, ink from the first station to the next open task; a tabular clock in grey until it runs with a 2px ink progress line. No hue.

STORY: The visitor sees the milestone's phases, opens the one marked Now, sees its tasks, opens the next one, starts the clock, glances right for a doc or asks the agent, presses Done and lands on the next task.

FIRST VIEWPORT: Left: a quiet trail (← Roadmap / milestone / phase), on the milestone level its title at display scale, a meta line, one primary "Focus on the next task" with what it starts, then the phases' station list; on the track, the horizontal rule across a sunken work area: the centre card with the task title at display scale (a button into zen), meta, the clock, Start (runs the clock and lifts it into zen) + Done; done tasks shrunk to the left, upcoming to the right; an end-of-phase card past the last task ("Phase done." → next phase's first task); key hints beneath. In zen, on the page ground: the task title at display scale, meta, a big tabular clock, Start timer + Done (Done brings on the next task in zen), key hints. Under the milestone's list, a hairline foot naming the milestones either side ("After … / Then …", with a button to the next once all is done) — carried from the Step track contract's caps, which the user approved last round. Right, full height (clamp(22rem, 32vw, 34rem)): Resources (count, "For <phase>", the links) above Agent (log, Break down / Go find, composer). Below 1024px the rail follows the work and the top line carries "Resources (n)" and "Agent" jumps; below 640px the trail is one "← <parent>" crumb.

FORM: user-dictated drill-down (milestone → phases → Sunsama track → zen; "Focus on the next task" jumps straight to zen); no roll and no seed key this round. (The previous round's roll — seed 9523c295, printed by concept-seed in the session that built the Step track — chose the surface this replaces.)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Signature interaction: Done (or →) slides the track one stop, the finished card shrinking into the done side as its station fills. Across levels, a title carries — the clicked row's title travels up into the page heading (and back down on the way out), the milestone's heading shrinks into the trail, and the rest rises in out of the house's soft blur.
