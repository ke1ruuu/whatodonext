/**
 * Every keyboard shortcut in the app, in one place.
 *
 * Shortcuts used to live wherever the handler did — three `metaKey` ladders in
 * `WorkspaceClient`, three more in `RoadmapCanvas`, each one hard-coding its
 * own key. That works right up until someone wants to know what the shortcuts
 * *are*, or wants a different one, and then there is nothing to show them and
 * nothing to change.
 *
 * So the binding moves out of the handler. This file owns the list, the
 * defaults, the overrides someone has saved, and the matching; a handler asks
 * "was this event the fit-to-view action?" and stops caring which keys that is.
 *
 * ### One chord, not sequences
 *
 * A binding is a single chord — modifiers plus one key. Vim-style sequences
 * (`g` then `s`) are deliberately out: they need a pending-key timeout, they
 * swallow keystrokes while they wait, and they are miserable to display in a
 * settings row. Everything here fits in one press.
 */

/** `mod` is ⌘ on a Mac and Ctrl everywhere else — one binding, both platforms. */
export interface Chord {
  mod: boolean;
  alt: boolean;
  shift: boolean;
  /** Lowercased `event.key`, or a canonical name for the non-printing ones. */
  key: string;
}

export type ActionId =
  | 'palette'
  | 'newGoal'
  | 'settings'
  | 'toggleSidebar'
  | 'nextGoal'
  | 'prevGoal'
  | 'openPhase'
  | 'startFocus'
  | 'fitView'
  | 'zoomIn'
  | 'zoomOut'
  | 'expandAll'
  | 'collapseAll'
  | 'branchPhase'
  | 'deletePhase'
  | 'toggleTheme'
  | 'toggleMute'
  | 'clearFilters';

export type ActionGroup = 'Navigation' | 'Canvas' | 'Working' | 'View';

export interface ActionSpec {
  id: ActionId;
  group: ActionGroup;
  label: string;
  /** What it does, for the settings row. Kept to one line. */
  hint: string;
  /** Where it works, when that is not everywhere. */
  scope?: string;
  binding: string;
}

/**
 * The defaults.
 *
 * Chosen against platform convention first — ⌘K, ⌘N and ⌘, are muscle memory
 * and are not worth being clever about — then against what the browser leaves
 * alone.
 *
 * That second filter is not a formality. A browser swallows its own shortcuts
 * before the page is told anything happened, so a binding that collides with
 * one is not merely awkward, it is silently dead: the key does nothing here
 * and there is no event to notice. ⌘⇧C (inspect element), ⌘⇧B (bookmarks bar)
 * and ⌘⇧M (profile switcher) were all picked and then moved for exactly that
 * reason. ⌘⇧I, ⌘⇧J, ⌘⇧N, ⌘⇧T, ⌘⇧W, ⌘⇧A, ⌘⇧D, ⌘⇧R and ⌘⇧[ / ⌘⇧] are the rest
 * of the list worth avoiding on Chrome.
 *
 * Someone rebinding onto one of those gets a shortcut that will not fire, and
 * the settings page says so rather than pretending to have saved something
 * that works.
 */
export const ACTIONS: readonly ActionSpec[] = [
  {
    id: 'palette',
    group: 'Navigation',
    label: 'Command palette',
    hint: 'Search goals, phases and commands',
    binding: 'mod+k',
  },
  {
    id: 'newGoal',
    group: 'Navigation',
    label: 'New goal',
    hint: 'Start the intake conversation',
    binding: 'mod+n',
  },
  {
    id: 'settings',
    group: 'Navigation',
    label: 'Settings',
    hint: 'Open this page',
    binding: 'mod+,',
  },
  {
    id: 'toggleSidebar',
    group: 'Navigation',
    label: 'Goals sidebar',
    hint: 'Show or hide the list of goals',
    binding: 'mod+\\',
  },
  {
    id: 'nextGoal',
    group: 'Navigation',
    label: 'Next goal',
    hint: 'Switch to the goal below this one',
    binding: 'alt+arrowdown',
  },
  {
    id: 'prevGoal',
    group: 'Navigation',
    label: 'Previous goal',
    hint: 'Switch to the goal above this one',
    binding: 'alt+arrowup',
  },
  {
    id: 'openPhase',
    group: 'Working',
    label: 'Fold branch',
    hint: 'Fold or unfold the selected node on the roadmap',
    scope: 'With a node selected',
    binding: 'enter',
  },
  {
    id: 'startFocus',
    group: 'Working',
    label: 'Start focus',
    hint: 'Open focus mode on the action you are on',
    binding: 'mod+shift+f',
  },
  {
    id: 'clearFilters',
    group: 'Working',
    label: 'Clear time and energy',
    hint: 'Drop the constraint and light the whole roadmap',
    binding: 'mod+shift+x',
  },
  {
    id: 'fitView',
    group: 'Canvas',
    label: 'Fit to view',
    hint: 'Frame the whole roadmap',
    binding: 'mod+0',
  },
  {
    id: 'zoomIn',
    group: 'Canvas',
    label: 'Zoom in',
    hint: 'Closer, one step',
    binding: 'mod+=',
  },
  {
    id: 'zoomOut',
    group: 'Canvas',
    label: 'Zoom out',
    hint: 'Further out, one step',
    binding: 'mod+-',
  },
  {
    id: 'expandAll',
    group: 'Canvas',
    label: 'Unfold everything',
    hint: 'Open every milestone and every task on the roadmap',
    binding: 'mod+shift+e',
  },
  {
    id: 'collapseAll',
    group: 'Canvas',
    label: 'Fold to milestones',
    hint: 'Fold the roadmap back to its milestones',
    binding: 'mod+shift+u',
  },
  {
    id: 'branchPhase',
    group: 'Canvas',
    label: 'Add a milestone after',
    hint: 'Add a milestone that starts after the selected one',
    scope: 'With a milestone selected',
    binding: 'mod+shift+p',
  },
  {
    id: 'deletePhase',
    group: 'Canvas',
    label: 'Delete',
    hint: 'Remove the selected milestone, with a confirmation',
    scope: 'With a node selected',
    binding: 'mod+backspace',
  },
  {
    id: 'toggleTheme',
    group: 'View',
    label: 'Light / dark',
    hint: 'Switch appearance',
    binding: 'mod+shift+l',
  },
  {
    id: 'toggleMute',
    group: 'View',
    label: 'Mute sounds',
    hint: 'Silence the interface, or bring it back',
    binding: 'mod+shift+s',
  },
];

export const GROUPS: readonly ActionGroup[] = [
  'Navigation',
  'Canvas',
  'Working',
  'View',
];

/** An override per action. A `null` is "unbound on purpose", not "unset". */
export type Keymap = Record<ActionId, string | null>;

const STORAGE_KEY = 'whatodonext_keymap_v1';
/** Fired on this window when the map changes, so open views resync in place. */
const CHANGED = 'wtdn:keymap';

export const DEFAULT_KEYMAP: Keymap = Object.fromEntries(
  ACTIONS.map((a) => [a.id, a.binding])
) as Keymap;

/* ---- chords ---------------------------------------------------------- */

/**
 * Keys whose `event.key` is a word rather than the character it types, plus the
 * ones whose character is ambiguous enough to be worth naming.
 */
const NAMED: Record<string, string> = {
  ' ': 'space',
  escape: 'escape',
  enter: 'enter',
  tab: 'tab',
  backspace: 'backspace',
  delete: 'delete',
  arrowup: 'arrowup',
  arrowdown: 'arrowdown',
  arrowleft: 'arrowleft',
  arrowright: 'arrowright',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
};

/** Modifiers are not chords on their own — a lone ⌘ is not a shortcut. */
const MODIFIER_KEYS = new Set([
  'meta',
  'control',
  'alt',
  'shift',
  'capslock',
  'dead',
]);

export function chordFromEvent(event: KeyboardEvent): Chord | null {
  const raw = event.key.toLowerCase();
  if (MODIFIER_KEYS.has(raw)) return null;

  /* `+` and `=` are the same physical key, and which one `event.key` reports
     depends on Shift. Folding them means ⌘+ and ⌘= are one binding, which is
     what everybody means by "zoom in" anyway. */
  const key = NAMED[raw] ?? (raw === '+' ? '=' : raw);

  return {
    mod: event.metaKey || event.ctrlKey,
    alt: event.altKey,
    /* Shift is only part of the chord when it is not already implied by the
       character. ⇧/ types ? on most layouts, and recording that as
       `shift+?` would never match the event that produced it. */
    shift: event.shiftKey && (key.length > 1 || key === raw),
    key,
  };
}

export function serializeChord(chord: Chord): string {
  const parts: string[] = [];
  if (chord.mod) parts.push('mod');
  if (chord.alt) parts.push('alt');
  if (chord.shift) parts.push('shift');
  parts.push(chord.key);
  return parts.join('+');
}

export function parseChord(binding: string): Chord | null {
  if (!binding) return null;
  /* Split on `+` but not on a trailing `+` that *is* the key, so `mod++`
     parses. The last segment is always the key, however many separators the
     ones before it used. */
  const parts = binding.split('+');
  const key = parts.pop() || '+';
  const mods = new Set(parts);
  return {
    mod: mods.has('mod'),
    alt: mods.has('alt'),
    shift: mods.has('shift'),
    key,
  };
}

export function chordsEqual(a: Chord, b: Chord): boolean {
  return a.mod === b.mod && a.alt === b.alt && a.shift === b.shift && a.key === b.key;
}

export function matchesBinding(event: KeyboardEvent, binding: string | null): boolean {
  if (!binding) return false;
  const chord = chordFromEvent(event);
  const want = parseChord(binding);
  return Boolean(chord && want && chordsEqual(chord, want));
}

/* ---- display --------------------------------------------------------- */

const APPLE = /mac|iphone|ipad|ipod/i;

export function isApple(): boolean {
  if (typeof navigator === 'undefined') return true;
  return APPLE.test(navigator.platform || navigator.userAgent);
}

const GLYPH: Record<string, string> = {
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: '↩',
  escape: 'esc',
  backspace: '⌫',
  delete: '⌦',
  tab: '⇥',
  space: 'space',
  pageup: 'pgup',
  pagedown: 'pgdn',
};

/**
 * A chord as a person reads it.
 *
 * Mac gets the glyphs it expects and no separators, because that is how every
 * menu on the machine prints them. Everywhere else spells the modifiers out
 * and joins with `+`, which is how every other platform does.
 */
export function formatBinding(binding: string | null, apple = isApple()): string {
  if (!binding) return '';
  const chord = parseChord(binding);
  if (!chord) return '';
  const key = GLYPH[chord.key] ?? chord.key.toUpperCase();
  if (apple) {
    return `${chord.mod ? '⌘' : ''}${chord.alt ? '⌥' : ''}${chord.shift ? '⇧' : ''}${key}`;
  }
  const parts: string[] = [];
  if (chord.mod) parts.push('Ctrl');
  if (chord.alt) parts.push('Alt');
  if (chord.shift) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

/* ---- storage --------------------------------------------------------- */

export function loadKeymap(): Keymap {
  if (typeof window === 'undefined') return DEFAULT_KEYMAP;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_KEYMAP;
    const saved = JSON.parse(raw) as Partial<Keymap>;
    /* Rebuilt from the defaults rather than spread over them, so an action
       added in a later version arrives bound instead of undefined, and one
       removed since does not linger in the resolved map. */
    const map = { ...DEFAULT_KEYMAP };
    for (const action of ACTIONS) {
      if (Object.prototype.hasOwnProperty.call(saved, action.id)) {
        map[action.id] = saved[action.id] ?? null;
      }
    }
    return map;
  } catch {
    return DEFAULT_KEYMAP;
  }
}

export function saveKeymap(map: Keymap): void {
  if (typeof window === 'undefined') return;
  try {
    // Only what differs from the defaults, so changing a default later reaches
    // everyone who never touched that row.
    const diff: Partial<Keymap> = {};
    for (const action of ACTIONS) {
      if (map[action.id] !== DEFAULT_KEYMAP[action.id]) {
        diff[action.id] = map[action.id];
      }
    }
    if (Object.keys(diff).length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(diff));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch (e) {
    console.error('Failed to save keymap', e);
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/* ---- the keymap as an external store --------------------------------- --
 *
 * `useSyncExternalStore` needs a snapshot that keeps its identity between
 * changes — `loadKeymap()` parses fresh JSON on every call, so handing it over
 * directly would return a new object every render and spin. The cache below is
 * that stable snapshot, and it is invalidated by a listener this module
 * registers itself.
 *
 * That listener is registered on the first snapshot read, which happens during
 * render, before any subscriber's effect runs. Listeners fire in registration
 * order, so the cache is always already cleared by the time a subscriber asks
 * for the new value.
 */
let snapshot: Keymap | null = null;
let wired = false;

function invalidate(): void {
  snapshot = null;
}

function wire(): void {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener(CHANGED, invalidate);
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) invalidate();
  });
}

/** The current map, same object until something changes it. */
export function keymapSnapshot(): Keymap {
  if (typeof window === 'undefined') return DEFAULT_KEYMAP;
  wire();
  if (!snapshot) snapshot = loadKeymap();
  return snapshot;
}

export function serverKeymap(): Keymap {
  return DEFAULT_KEYMAP;
}

/** Subscribe to keymap changes, in this tab and in others. */
export function onKeymapChange(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  wire();
  const storage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) fn();
  };
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener('storage', storage);
  };
}

/**
 * Chords the browser keeps for itself.
 *
 * A browser handles these before the page hears anything, so binding one here
 * produces a shortcut that silently does nothing — no event, no error, no way
 * for the app to notice. It cannot be prevented, so it is named instead: the
 * settings page warns next to the row rather than saving something dead and
 * letting someone find out later.
 *
 * Chrome on macOS unless noted. Not exhaustive, and it does not need to be —
 * it covers the ones a person reaching for a free chord actually lands on.
 */
const RESERVED: Record<string, string> = {
  'mod+shift+c': 'Inspect Element',
  'mod+shift+i': 'developer tools',
  'mod+shift+j': 'the console',
  'mod+shift+b': 'the bookmarks bar',
  'mod+shift+m': 'the profile switcher',
  'mod+shift+n': 'a new incognito window',
  'mod+shift+t': 'reopening a closed tab',
  'mod+shift+w': 'closing the window',
  'mod+shift+a': 'tab search',
  'mod+shift+d': 'bookmarking every tab',
  'mod+shift+r': 'a hard reload',
  'mod+shift+g': 'find previous',
  'mod+shift+[': 'the previous tab',
  'mod+shift+]': 'the next tab',
  'mod+shift+delete': 'clearing browsing data',
  'mod+t': 'a new tab',
  'mod+w': 'closing the tab',
  'mod+q': 'quitting',
  'mod+r': 'reloading',
  'mod+l': 'the address bar',
  'mod+f': 'find on page',
  'mod+p': 'printing',
  'mod+s': 'saving the page',
  'mod+d': 'bookmarking',
  'mod+o': 'opening a file',
};

/** What the browser does with this chord instead, if anything. */
export function reservedBy(binding: string | null): string | null {
  return binding ? RESERVED[binding] ?? null : null;
}

/**
 * Which other actions already answer to this chord.
 *
 * Two actions on one chord is not refused — the scopes may not overlap, and
 * refusing would make some rebinds impossible without a detour through a third
 * key. It is reported instead, next to both rows.
 */
export function conflictsWith(
  map: Keymap,
  id: ActionId,
  binding: string | null
): ActionId[] {
  if (!binding) return [];
  return ACTIONS.filter((a) => a.id !== id && map[a.id] === binding).map((a) => a.id);
}
