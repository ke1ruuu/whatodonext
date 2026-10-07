'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  type ActionId,
  type Keymap,
  isApple,
  keymapSnapshot,
  matchesBinding,
  onKeymapChange,
  serverKeymap,
} from '@/lib/keymap';

/**
 * The keymap as it currently stands, kept in step with the settings page.
 *
 * The server renders the defaults and the client swaps to the saved map on
 * hydration, which is exactly the contract `useSyncExternalStore` exists for —
 * and it is why this is not a `useState` plus an effect: React knows about the
 * mismatch this way and patches it without a cascading render.
 */
export function useKeymap(): Keymap {
  return useSyncExternalStore(onKeymapChange, keymapSnapshot, serverKeymap);
}

/* Never changes within a session, so there is nothing to subscribe to — but it
   still differs between the server render and the client, which is the part
   that needs saying out loud rather than papering over. */
const NO_CHANGES = () => () => {};
const APPLE_ON_SERVER = () => true;

/** ⌘ or Ctrl, for anything that prints a shortcut. */
export function useIsApple(): boolean {
  return useSyncExternalStore(NO_CHANGES, isApple, APPLE_ON_SERVER);
}

type Handlers = Partial<Record<ActionId, (event: KeyboardEvent) => void>>;

interface Options {
  /** False takes the whole set out of play — a modal is open, say. */
  enabled?: boolean;
  /**
   * Let the shortcut fire even while something is being typed into.
   *
   * Off by default, and it should stay off for anything with a bare letter in
   * it. ⌘K is safe inside a text field; `F` is not.
   */
  whileTyping?: boolean;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
  );
}

/**
 * Bind handlers to actions rather than to keys.
 *
 * One listener for the whole set, and the handlers live in a ref so that
 * passing fresh closures every render — which every component here does —
 * does not tear the listener down and rebuild it on every render.
 */
export function useShortcuts(handlers: Handlers, options: Options = {}): void {
  const { enabled = true, whileTyping = false } = options;
  const map = useKeymap();
  const latest = useRef(handlers);
  // In an effect, not in the render body: writing a ref during render is a
  // side effect, and under a concurrent re-render that is thrown away the ref
  // keeps the handlers from the attempt that never committed.
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!whileTyping && isTyping(event.target)) return;
      for (const [id, fn] of Object.entries(latest.current)) {
        if (!fn) continue;
        if (matchesBinding(event, map[id as ActionId])) {
          event.preventDefault();
          fn(event);
          return;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, map, whileTyping]);
}
