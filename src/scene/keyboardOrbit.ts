import { MathUtils, Spherical, Vector3 } from 'three';

// Degrees the camera swings round the room per arrow press, and the share
// of the distance kept per zoom press. Key repeat turns a held key into a
// steady glide.
export const ORBIT_STEP = MathUtils.degToRad(4);
export const ZOOM_STEP = 0.92;

export interface OrbitLimits {
  minDistance: number;
  maxDistance: number;
  maxPolarAngle: number;
}

// Where the camera sits, relative to its orbit target, after one key press.
// Left and right swing it round the target, up and down move it closer or
// further. Returns null for any other key.
export function orbitOffset(offset: Vector3, key: string, limits: OrbitLimits): Vector3 | null {
  const s = new Spherical().setFromVector3(offset);
  switch (key) {
    case 'ArrowLeft':
      s.theta -= ORBIT_STEP;
      break;
    case 'ArrowRight':
      s.theta += ORBIT_STEP;
      break;
    case 'ArrowUp':
      s.radius *= ZOOM_STEP;
      break;
    case 'ArrowDown':
      s.radius /= ZOOM_STEP;
      break;
    default:
      return null;
  }
  s.radius = MathUtils.clamp(s.radius, limits.minDistance, limits.maxDistance);
  s.phi = Math.min(s.phi, limits.maxPolarAngle);
  return new Vector3().setFromSpherical(s);
}
