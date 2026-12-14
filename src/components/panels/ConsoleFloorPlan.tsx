import { CLUSTER_DISPLAY, TOUR_ORDER, projects } from '@/data/projects';
import type { ActivePanel } from '@/scene/activePanel';
import { useState, type CSSProperties } from 'react';

interface ConsoleFloorPlanProps {
  onNavigate: (target: ActivePanel) => void;
  // Racks to flash right now (a command just reported on them).
  pinged: ReadonlySet<string>;
}

const RACKS = TOUR_ORDER.map((id) => projects.find((p) => p.id === id)).filter(
  (p): p is (typeof projects)[number] => p !== undefined,
);

// TOUR_ORDER runs clockwise around the landscape room seen from above:
// back wall left to right, right wall back to front, front wall right to
// left, then left wall front to back. Place each rack on its wall as a
// percentage of the plan.
function spot(i: number): { x: number; y: number } {
  if (i < 3) return { x: 34 + i * 16, y: 9 };
  if (i < 6) return { x: 91, y: 32 + (i - 3) * 18 };
  if (i < 9) return { x: 66 - (i - 6) * 16, y: 91 };
  const k = i - 9;
  return { x: 9, y: 82 - k * 13 };
}

// Top-down floor plan of the server room on the console's own screen.
// Each rack sits on its wall in its brand colour, numbered like the KVM
// keys on the drawer; a light sweep runs around the room, and racks
// flash when a command reports on them.
export function ConsoleFloorPlan({ onNavigate, pinged }: ConsoleFloorPlanProps) {
  const [focus, setFocus] = useState<number | null>(null);
  const shown = focus === null ? null : RACKS[focus];

  return (
    <div className="floor-plan">
      <div className="floor-plan__room">
        <span className="floor-plan__desk" aria-hidden>
          you are here
        </span>
        {RACKS.map((rack, i) => {
          const { x, y } = spot(i);
          const classes = ['floor-plan__rack'];
          if (pinged.has(rack.id)) classes.push('floor-plan__rack--ping');
          return (
            <button
              key={rack.id}
              type="button"
              className={classes.join(' ')}
              style={
                {
                  left: `${x}%`,
                  top: `${y}%`,
                  '--rack': rack.color ?? '#4cf2ff',
                  '--i': i,
                } as CSSProperties
              }
              aria-label={`Rack ${i + 1}: ${rack.name}`}
              onPointerEnter={() => setFocus(i)}
              onPointerLeave={() => setFocus(null)}
              onFocus={() => setFocus(i)}
              onBlur={() => setFocus(null)}
              onClick={() => onNavigate({ kind: 'project', projectId: rack.id })}
            >
              {String(i + 1).padStart(2, '0')}
            </button>
          );
        })}
      </div>
      <p className="floor-plan__caption" aria-live="polite">
        {shown ? (
          <>
            <span style={{ color: shown.color }}>{shown.name}</span>
            <span className="floor-plan__muted"> {CLUSTER_DISPLAY[shown.cluster]} wing</span>
          </>
        ) : (
          <span className="floor-plan__muted">point at a rack, click to open it</span>
        )}
      </p>
    </div>
  );
}
