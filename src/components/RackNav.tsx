import { projects } from '@/data/projects';
import type { ClickTarget } from '@/scene/clickResolver';
import { useRovingFocus } from './useRovingFocus';

interface RackNavProps {
  onSelect: (target: ClickTarget) => void;
}

// The rack displays live in WebGL, so this gives keyboard users the same
// shortcuts as clicking a rack, plus the console on the desk. It is the first
// Tab stop on the page and a single one: arrow keys move between entries,
// Enter opens one, Tab carries on to the links and controls. Hidden until it
// has focus.
export function RackNav({ onSelect }: RackNavProps) {
  const { groupRef, onKeyDown, tabIndexFor, onItemFocus } = useRovingFocus();
  const entries: { key: string; label: string; target: ClickTarget }[] = [
    { key: 'console', label: 'Console', target: { kind: 'terminal' } },
    ...projects.map((p) => ({
      key: p.id,
      label: p.name,
      target: { kind: 'project', projectId: p.id } as ClickTarget,
    })),
  ];

  return (
    <nav className="rack-nav" aria-label="Projects" ref={groupRef} onKeyDown={onKeyDown}>
      <p className="rack-nav__hint">Arrow keys to browse, Enter to open, Tab to move on.</p>
      {entries.map((entry, i) => (
        <button
          key={entry.key}
          type="button"
          tabIndex={tabIndexFor(i)}
          onFocus={() => onItemFocus(i)}
          onClick={() => onSelect(entry.target)}
        >
          {entry.label}
        </button>
      ))}
    </nav>
  );
}
