-- Phases: the grouping above milestones.
--
-- The plan is four levels deep — phase, milestone, task, micro-step — and the
-- top one had no home. A roadmap of twenty milestones is not something a person
-- reads; the level that makes it readable is the one that says "foundations,
-- then the product, then ship".
--
-- Safe to run more than once. Until it is run, `effectivePhases` synthesizes a
-- grouping in memory and every existing goal opens correctly — this table only
-- makes the grouping editable and durable.

CREATE TABLE IF NOT EXISTS phases (
  id           text PRIMARY KEY,
  goal_id      text NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  title        text NOT NULL,
  description  text,
  order_num    integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS phases_goal_id_idx ON phases (goal_id);

-- Which phase a milestone belongs to. Nullable on purpose: a milestone added
-- outside any phase is still reachable — `effectivePhases` sweeps the
-- unclaimed ones into a trailing group rather than dropping them.
ALTER TABLE milestones ADD COLUMN IF NOT EXISTS phase_id text;

CREATE INDEX IF NOT EXISTS milestones_phase_id_idx ON milestones (phase_id);
