export type EnergyLevel = 'low' | 'medium' | 'high';

export type ContextType = 'quick_win' | 'deep_work' | 'creative' | 'admin' | 'research';

export type GoalCategory = 'tech' | 'business' | 'health' | 'writing' | 'learning' | 'life';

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
  isArchived?: boolean;
}

export interface NextActionAnalysis {
  task: TaskItem | null;
  milestone: Milestone | null;
  reason: string;
  matchScore: number;
  allEligibleTasks: { task: TaskItem; milestone: Milestone; reason: string }[];
}

export interface FilterOptions {
  maxMinutes?: number; // e.g. 15, 30, 60, or undefined for any
  energyLevel?: EnergyLevel | 'any';
  context?: ContextType | 'any';
  milestoneId?: string | 'all';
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
