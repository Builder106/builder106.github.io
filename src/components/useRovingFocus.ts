import { useRef, useState, type KeyboardEvent } from 'react';

// Where arrow keys, Home and End take focus inside a row of buttons.
// Returns null for any other key. Wraps at both ends.
export function rovingTarget(key: string, at: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (at + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

// Makes a group of buttons a single Tab stop: Tab enters on one button,
// arrow keys move between them, Tab leaves. Without it every project is its
// own stop and a visitor tabs through all of them to reach the controls
// that follow. `anchor` is the button that should hold the Tab stop when the
// group is first reached, e.g. the rack currently on screen.
export function useRovingFocus<T extends HTMLElement = HTMLElement>(anchor = 0) {
  const groupRef = useRef<T>(null);
  const [current, setCurrent] = useState(anchor);
  const [seenAnchor, setSeenAnchor] = useState(anchor);
  if (anchor !== seenAnchor) {
    setSeenAnchor(anchor);
    setCurrent(anchor);
  }

  const onKeyDown = (e: KeyboardEvent<T>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const items = Array.from(groupRef.current?.querySelectorAll<HTMLElement>('button') ?? []);
    const at = items.indexOf(e.target as HTMLElement);
    if (at === -1) return;
    const to = rovingTarget(e.key, at, items.length);
    if (to === null) return;
    e.preventDefault();
    setCurrent(to);
    items[to].focus();
  };

  return {
    groupRef,
    current,
    onKeyDown,
    tabIndexFor: (i: number) => (i === current ? 0 : -1),
    onItemFocus: (i: number) => setCurrent(i),
  };
}
