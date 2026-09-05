const STORAGE_KEYS = {
  ACTIVE_GOAL_ID: 'whatodonext_active_goal_id_v1',
  IS_MUTED: 'whatodonext_muted_v1',
  THEME: 'whatodonext_theme_v1',
  RAIL_OPEN: 'whatodonext_rail_open_v1',
};

export function loadActiveGoalId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_KEYS.ACTIVE_GOAL_ID);
  } catch {
    return null;
  }
}

export function saveActiveGoalId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_GOAL_ID, id);
  } catch (e) {
    console.error('Failed to save active goal id', e);
  }
}

export function loadIsMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.IS_MUTED);
    return raw === 'true';
  } catch {
    return false;
  }
}

export function saveIsMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.IS_MUTED, muted ? 'true' : 'false');
  } catch (e) {
    console.error('Failed to save muted state', e);
  }
}

export function loadIsRailOpen(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RAIL_OPEN);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveIsRailOpen(open: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.RAIL_OPEN, open ? 'true' : 'false');
  } catch (e) {
    console.error('Failed to save rail state', e);
  }
}

/**
 * Drop this device's preferences — appearance, sound, the sidebar, the selected
 * goal. Runs alongside Clerk's sign-out so the next person to use this browser
 * does not inherit the last one's window. Goals are server-side and are left
 * alone; this is a sign-out, not a wipe.
 */
export function clearLocalSession(): void {
  if (typeof window === 'undefined') return;
  try {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  } catch (e) {
    console.error('Failed to clear local session', e);
  }
}
