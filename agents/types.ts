import { GoalCategory, EnergyLevel, ContextType } from '@/types';

export interface AIRoadmapTaskInput {
  title: string;
  description: string;
  estimatedMinutes: number;
  energyLevel: EnergyLevel;
  context: ContextType;
  order: number;
  prerequisites?: string[];
  rationale?: string;
}

export interface AIRoadmapMilestoneInput {
  title: string;
  description: string;
  order: number;
  tasks: AIRoadmapTaskInput[];
}

export interface AIRoadmapResult {
  title: string;
  category: GoalCategory;
  whyStatement: string;
  description: string;
  milestones: AIRoadmapMilestoneInput[];
}

export interface AIRoadmapRequest {
  prompt: string;
  category?: GoalCategory;
  targetDays?: number;
  contextNotes?: string;
}

export interface AITaskBreakdownRequest {
  taskTitle: string;
  taskDescription?: string;
  goalTitle: string;
  milestoneTitle: string;
}

export interface AISubtaskOutput {
  title: string;
  description: string;
  estimatedMinutes: number;
  energyLevel: EnergyLevel;
  context: ContextType;
  stepNumber: number;
}

export interface AITaskBreakdownResult {
  parentTaskTitle: string;
  subtasks: AISubtaskOutput[];
}
