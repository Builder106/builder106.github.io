import { orbitOffset } from '@/scene/keyboardOrbit';
import { useThree } from '@react-three/fiber';
import { useEffect, type RefObject } from 'react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

interface KeyboardOrbitProps {
  controlsRef: RefObject<OrbitControlsImpl | null>;
  active: boolean;
}

// Arrow keys look around the room, the keyboard counterpart of dragging and
// scrolling: left and right orbit, up and down zoom. It only listens while
// nothing is focused, so the arrows keep their own meaning inside the project
// list, a dialog or the console prompt.
export function KeyboardOrbit({ controlsRef, active }: KeyboardOrbitProps) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target !== document.body) return;
      const controls = controlsRef.current;
      if (!controls) return;
      const offset = camera.position.clone().sub(controls.target);
      const next = orbitOffset(offset, e.key, {
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        maxPolarAngle: controls.maxPolarAngle,
      });
      if (!next) return;
      e.preventDefault();
      camera.position.copy(controls.target).add(next);
      controls.update();
      // Counts as activity, so the idle drift waits for the next pause.
      controls.dispatchEvent({ type: 'start', target: controls });
      invalidate();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, camera, controlsRef, invalidate]);

  return null;
}
