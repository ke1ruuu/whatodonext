import { ContextType, EnergyLevel } from '@/types';

/** The words this product uses for a task's shape, in its own voice. */
export const CONTEXT_LABEL: Record<ContextType, string> = {
  quick_win: 'Quick win',
  deep_work: 'Deep work',
  creative: 'Creative',
  admin: 'Admin',
  research: 'Research',
};

export const ENERGY_LABEL: Record<EnergyLevel, string> = {
  low: 'Low energy',
  medium: 'Medium energy',
  high: 'High energy',
};

export function contextLabel(context?: string) {
  return CONTEXT_LABEL[context as ContextType] ?? 'Task';
}

export function energyLabel(energy?: string) {
  return ENERGY_LABEL[energy as EnergyLevel] ?? '';
}

/** "45 min" / "1 hr 15 min" — never a bare number of minutes. */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—';
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

/**
 * Break one sentence into two or three lines of near-equal length.
 *
 * Where the browser chooses to wrap a sentence set at the display step is not a
 * design decision: the same slot renders one enormous line for a short action
 * and a four-line ragged block for a long one, and everything below it moves
 * when the answer changes. So the breaks are authored here instead — an exact
 * split by cost, where cost is the squared deviation of each line from the mean
 * line width, over a fixed number of lines.
 *
 * `text-wrap: balance` cannot do this. It balances whatever line count the
 * available width happens to produce, and that count is the thing that needs to
 * hold still. This returns the lines; the caller sets each one as its own block
 * and reserves the height.
 */
export function balanceLines(text: string, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const n = words.length;
  if (n === 0) return [];

  // Anything with real length gets three lines, a middling one gets two, and a
  // two-word answer is left alone — splitting "Ship it." reads as a stutter.
  const wanted = n >= 6 || text.length > 34 ? maxLines : text.length > 16 ? 2 : 1;
  const lines = Math.max(1, Math.min(wanted, n));
  if (lines === 1) return [words.join(' ')];
  if (n === lines) return words;

  // Widths in characters, counting the space that joins two words.
  const prefix = [0];
  for (let i = 0; i < n; i++) prefix.push(prefix[i] + words[i].length + 1);
  const width = (from: number, to: number) => prefix[to] - prefix[from] - 1;
  const ideal = width(0, n) / lines;

  // cost[k][i] — cheapest way to set words[i..n) as exactly k lines.
  const cost: number[][] = Array.from({ length: lines + 1 }, () =>
    new Array<number>(n + 1).fill(Infinity)
  );
  const cut: number[][] = Array.from({ length: lines + 1 }, () =>
    new Array<number>(n + 1).fill(-1)
  );
  cost[0][n] = 0;

  for (let k = 1; k <= lines; k++) {
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j <= n; j++) {
        const rest = cost[k - 1][j];
        if (rest === Infinity) continue;
        const off = width(i, j) - ideal;
        const total = rest + off * off;
        if (total < cost[k][i]) {
          cost[k][i] = total;
          cut[k][i] = j;
        }
      }
    }
  }

  const out: string[] = [];
  let at = 0;
  for (let k = lines; k >= 1; k--) {
    const to = cut[k][at];
    if (to < 0) return [words.join(' ')];
    out.push(words.slice(at, to).join(' '));
    at = to;
  }
  return out;
}
