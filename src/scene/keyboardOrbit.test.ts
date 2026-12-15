import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ORBIT_STEP, orbitOffset, ZOOM_STEP, type OrbitLimits } from './keyboardOrbit';

const limits: OrbitLimits = { minDistance: 2.5, maxDistance: 28, maxPolarAngle: Math.PI / 2.05 };
const start = new Vector3(0, 4, 10);

describe('orbitOffset', () => {
  it('swings round the target without changing distance or height', () => {
    const right = orbitOffset(start, 'ArrowRight', limits)!;
    expect(right.length()).toBeCloseTo(start.length());
    expect(right.y).toBeCloseTo(start.y);
    expect(right.x).toBeGreaterThan(0);
    const left = orbitOffset(start, 'ArrowLeft', limits)!;
    expect(left.x).toBeLessThan(0);
  });

  it('turns by the step size per press', () => {
    const right = orbitOffset(start, 'ArrowRight', limits)!;
    const angle = Math.atan2(right.x, right.z) - Math.atan2(start.x, start.z);
    expect(angle).toBeCloseTo(ORBIT_STEP);
  });

  it('zooms in with up and out with down', () => {
    expect(orbitOffset(start, 'ArrowUp', limits)!.length()).toBeCloseTo(start.length() * ZOOM_STEP);
    expect(orbitOffset(start, 'ArrowDown', limits)!.length()).toBeCloseTo(
      start.length() / ZOOM_STEP,
    );
  });

  it('stops at the zoom limits', () => {
    const near = new Vector3(0, 0, 2.6);
    expect(orbitOffset(near, 'ArrowUp', limits)!.length()).toBeCloseTo(limits.minDistance);
    const far = new Vector3(0, 0, 27.9);
    expect(orbitOffset(far, 'ArrowDown', limits)!.length()).toBeCloseTo(limits.maxDistance);
  });

  it('keeps the camera above the floor', () => {
    const low = new Vector3(0, -2, 10);
    expect(orbitOffset(low, 'ArrowRight', limits)!.y).toBeGreaterThanOrEqual(0);
  });

  it('returns null for keys that do not move the camera', () => {
    expect(orbitOffset(start, 'Enter', limits)).toBeNull();
    expect(orbitOffset(start, 'a', limits)).toBeNull();
  });
});
