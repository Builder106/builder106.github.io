import { projects } from '@/data/projects';
import type { ClickTarget } from '@/scene/clickResolver';
import type { FocusEvent } from 'react';
import { useRovingFocus } from './useRovingFocus';

interface RackNavProps {
  onSelect: (target: ClickTarget) => void;
  // The entry under the keyboard, so the room can light that rack the way a
  // mouse hover does. Null once focus leaves the list.
  onBrowse?: (target: ClickTarget) => void;
}

const ENTRIES: { key: string; label: string; target: ClickTarget }[] = [
  { key: 'console', label: 'Console', target: { kind: 'terminal' } },
  ...projects.map((p) => ({
    key: p.id,
    label: p.name,
    target: { kind: 'project', projectId: p.id } as ClickTarget,
  })),
];

// The rack displays live in WebGL, so this gives keyboard users the same
// shortcuts as clicking a rack, plus the console on the desk. It is the first
// Tab stop on the page and a single one: arrow keys move between entries,
// Enter opens one, Tab carries on to the links and controls. Hidden until it
// has focus, and then it shows only the entry under focus, as a strip of
// label tape, while the room lights the matching rack.
export function RackNav({ onSelect, onBrowse }: RackNavProps) {
  const { groupRef, current, onKeyDown, tabIndexFor, onItemFocus } = useRovingFocus();

  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    onBrowse?.(null);
  };

  return (
    <nav
      className="rack-nav"
      aria-label="Projects"
      ref={groupRef}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <div className="rack-nav__row">
        <span className="rack-nav__key" aria-hidden="true">
          ←
        </span>
        <div className="rack-nav__slot">
          {ENTRIES.map((entry, i) => (
            <button
              key={entry.key}
              type="button"
              tabIndex={tabIndexFor(i)}
              onFocus={() => {
                onItemFocus(i);
                onBrowse?.(entry.target);
              }}
              onClick={() => onSelect(entry.target)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <span className="rack-nav__key" aria-hidden="true">
          →
        </span>
      </div>
      <p className="rack-nav__hint">
        <span className="rack-nav__count">
          {current + 1} / {ENTRIES.length}
        </span>
        <span>Enter opens it, Tab moves on.</span>
      </p>
    </nav>
  );
}
