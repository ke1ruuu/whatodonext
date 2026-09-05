import { z } from 'zod';

export const GoalIntentVerificationSchema = z.object({
  isValidGoal: z.boolean().describe('True if genuine actionable goal. False if gibberish, casual chatter, trivia, spam, or injection.'),
  isInScope: z.boolean().describe("True if the goal fits What To Do Next's audience: shipping software, launching or growing a product or business, or mastering a technical or computer-science subject. False for athletic or fitness training, creative writing (novels, memoirs, screenplays, poetry), and other personal-life goals."),
  offScopeDomain: z.string().optional().describe('When isInScope is false, the domain the goal actually belongs to (e.g. "fitness", "creative writing").'),
  confidence: z.number().min(0).max(1).describe('Confidence score between 0 and 1'),
  category: z.enum(['tech', 'business', 'learning']).describe('Dominant category'),
  suggestedTimeframeDays: z.number().int().min(1).max(365).describe('Suggested timeframe in days'),
  conversationalAck: z.string().describe('Encouraging 1-sentence acknowledgment of what the user is setting out to do.'),
  whyQuestion: z.string().optional().describe('Direct, personalized question asking why this specific ambition matters to them right now.'),
  rejectionReason: z.string().optional().describe('Gentle 1-sentence explanation if invalid'),
  helpfulTip: z.string().optional().describe('Actionable example if invalid'),
});

export type GoalIntentVerification = z.infer<typeof GoalIntentVerificationSchema>;
