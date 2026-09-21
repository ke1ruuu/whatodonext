export type EnergyLevel = 'low' | 'medium' | 'high';

export type ContextType = 'quick_win' | 'deep_work' | 'creative' | 'admin' | 'research';

export type GoalCategory = 'tech' | 'business' | 'learning';

/** What a resource is, which decides its icon and how it is described. */
export type ResourceKind = 'doc' | 'article' | 'video' | 'repo' | 'course' | 'tool';

/**
 * Something external worth opening before starting an action.
 *
 * Every one of these came back from a page the research agent actually loaded
 * in the AgentCore browser — the service drops anything whose host it never
 * visited — so a link here is a link that resolved at least once.
 */
export interface TaskResource {
  id: string;
  taskId: string;
  title: string;
  url: string;
  kind: ResourceKind;
  /** Publisher or domain, for the line under the title. */
  source: string;
  /** One sentence on why this helps with *this* action. */
  why: string;
  /** Rough read or watch time, when the agent could tell. */
  minutes?: number;
  addedAt?: string;
}

export interface TaskItem {
  id: string;
  milestoneId: string;
  goalId: string;
  title: string;
  description?: string;
  estimatedMinutes: number; // e.g., 5, 15, 30, 45, 60, 90
  energyLevel: EnergyLevel;
  context: ContextType;
  isCompleted: boolean;
  completedAt?: string;
  order: number;
  parentTaskId?: string; // If this task was decomposed from a parent task
  subtasks?: TaskItem[];
  prerequisites?: string[]; // IDs of tasks that must be completed first
  notes?: string;
  /** Links the research agent found and the person kept. */
  resources?: TaskResource[];
}

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  description?: string;
  order: number;
  isCompleted: boolean;
  targetDate?: string;
  tasks: TaskItem[];
  /** Where the user parked this phase on the canvas. Absent until it is
      dragged, and then the auto-layout stops deciding for it. */
  canvasX?: number;
  canvasY?: number;
}

/**
 * A gate between two phases: `toId` stays locked until every task in `fromId`
 * is done. This is the roadmap's real dependency, and since a phase can have
 * several upstreams and several downstreams, the roadmap is a DAG rather than
 * the chain `milestone.order` used to imply.
 */
export interface PhaseDependency {
  fromId: string;
  toId: string;
  /**
   * True for the chain the decomposition agent produced.
   *
   * That chain is the roadmap — the order the work actually has to happen in —
   * so it is not the user's to cut. They can add their own links beside it and
   * remove those freely; these stay put.
   */
  generated?: boolean;
}

export interface Goal {
  id: string;
  title: string;
  originalPrompt: string;
  description?: string;
  category: GoalCategory;
  targetDate?: string;
  createdAt: string;
  updatedAt: string;
  icon?: string;
  color?: string;
  whyStatement?: string;
  milestones: Milestone[];
  /** Phase-to-phase gates. A goal that predates the canvas has none stored, and
      reading one synthesizes the linear chain from `milestone.order`, so it
      opens exactly as it always did. */
  dependencies?: PhaseDependency[];
  isArchived?: boolean;
  /** Aggregate used for goals whose detailed roadmap has not been loaded yet. */
  progressSummary?: {
    totalTasks: number;
    completedTasks: number;
    totalEstimatedMinutes: number;
    completedMinutes: number;
  };
}

export interface FilterOptions {
  maxMinutes?: number; // e.g. 15, 30, 60, or undefined for any
  energyLevel?: EnergyLevel | 'any';
  context?: ContextType | 'any';
}

export interface FocusSessionState {
  isActive: boolean;
  task: TaskItem | null;
  goal: Goal | null;
  mode: 'pomodoro' | 'stopwatch' | 'countdown';
  durationMinutes: number;
  secondsRemaining: number;
  isRunning: boolean;
  ambientSound: 'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe';
  ambientVolume: number; // 0 to 1
  notes: string;
}

export interface UserStats {
  completedTasksCount: number;
  totalFocusMinutes: number;
  streakDays: number;
  lastActiveDate: string;
  goalsCompletedCount: number;
}
