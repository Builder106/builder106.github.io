import { useLayoutEffect, useRef } from 'react';
import {
  AdditiveBlending,
  Color,
  Matrix4,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type Texture,
} from 'three';

// Overhead structure for the portrait aisle: steel cross beams between rack
// pairs, recessed light fixtures in each bay washing the ceiling, and two
// ladder cable trays hung on rods above the rack rows. A plain slab with a
// single line of lights read as an empty void over the top third of the
// phone frame. Every repeated part is one InstancedMesh, so the whole
// ceiling costs eleven draw calls.

export const CEIL_Y = 6.25;
const BEAM = { w: 14, h: 0.42, d: 0.26 };
const TRAY = { x: 1.75, y: 4.4, w: 0.56, railH: 0.12 };
const RUNG_STEP = 0.45;
// Fixtures hang just below the beams; recessed into the slab, the beams
// hid every one past the third bay.
const FIXTURE_Y = CEIL_Y - BEAM.h - 0.14;

type Part = [position: [number, number, number], scale: [number, number, number]];

function fill(mesh: InstancedMesh | null, parts: Part[], rotation?: Quaternion) {
  if (!mesh) return;
  const m = new Matrix4();
  const q = rotation ?? new Quaternion();
  parts.forEach(([p, s], i) =>
    mesh.setMatrixAt(i, m.compose(new Vector3(...p), q, new Vector3(...s))),
  );
  mesh.instanceMatrix.needsUpdate = true;
}

interface AisleCeilingProps {
  // z of the first rack pair, distance between pairs, number of pairs.
  zStart: number;
  spacing: number;
  bays: number;
  // z of the terminus wall that caps the corridor.
  zEnd: number;
  glow: Texture;
}

export function AisleCeiling({ zStart, spacing, bays, zEnd, glow }: AisleCeilingProps) {
  // Beams and fixtures start behind the first rack pair. Any nearer and the
  // entrance camera shows a lit beam edge right behind the header name and
  // an oversized glowing slab at the top of the frame.
  const beamZ = Array.from({ length: bays }, (_, i) => zStart - spacing / 2 - i * spacing);
  const fixtureZ = Array.from({ length: bays - 1 }, (_, i) => zStart - (i + 1) * spacing);
  // Trays run on past the entrance camera so they enter from the frame's
  // sides instead of ending in mid-air with a visible cut end.
  const trayTop = zStart + 7;
  const trayLen = trayTop - zEnd;
  const trayMid = (trayTop + zEnd) / 2;
  const rungCount = Math.floor(trayLen / RUNG_STEP);
  const rodLen = CEIL_Y - BEAM.h - (TRAY.y + TRAY.railH / 2);
  const rodY = TRAY.y + TRAY.railH / 2 + rodLen / 2;

  const beams = useRef<InstancedMesh>(null);
  const beamEdges = useRef<InstancedMesh>(null);
  const housings = useRef<InstancedMesh>(null);
  const panels = useRef<InstancedMesh>(null);
  const pools = useRef<InstancedMesh>(null);
  const rails = useRef<InstancedMesh>(null);
  const rungs = useRef<InstancedMesh>(null);
  const rods = useRef<InstancedMesh>(null);
  const cables = useRef<InstancedMesh>(null);
  const fibers = useRef<InstancedMesh>(null);

  const sides = [-1, 1];
  const rodCount = beamZ.length * sides.length * 2;

  useLayoutEffect(() => {
    fill(
      beams.current,
      beamZ.map((z) => [
        [0, CEIL_Y - BEAM.h / 2, z],
        [BEAM.w, BEAM.h, BEAM.d],
      ]),
    );
    // Lit lower edge on the side facing the camera, so each beam reads as
    // a solid member against the dark ceiling.
    fill(
      beamEdges.current,
      beamZ.map((z) => [
        [0, CEIL_Y - BEAM.h, z + BEAM.d / 2],
        [BEAM.w, 0.025, 0.025],
      ]),
    );
    fill(
      housings.current,
      fixtureZ.map((z) => [
        [0, FIXTURE_Y + 0.07, z],
        [0.5, 0.16, 1.85],
      ]),
    );
    fill(
      panels.current,
      fixtureZ.map((z) => [
        [0, FIXTURE_Y, z],
        [0.34, 0.05, 1.62],
      ]),
    );
    fill(
      pools.current,
      fixtureZ.map((z) => [
        [0, CEIL_Y - 0.01, z],
        [4.2, 2.6, 1],
      ]),
      new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2),
    );

    const railParts: Part[] = [];
    const rungParts: Part[] = [];
    const rodParts: Part[] = [];
    const cableParts: Part[] = [];
    const fiberParts: Part[] = [];
    for (const side of sides) {
      const x = side * TRAY.x;
      for (const edge of [-1, 1]) {
        railParts.push([
          [x + (edge * TRAY.w) / 2, TRAY.y, trayMid],
          [0.035, TRAY.railH, trayLen],
        ]);
        for (const z of beamZ) {
          rodParts.push([
            [x + (edge * TRAY.w) / 2, rodY, z],
            [0.022, rodLen, 0.022],
          ]);
        }
      }
      for (let i = 0; i < rungCount; i++) {
        rungParts.push([
          [x, TRAY.y - TRAY.railH / 2 + 0.01, trayTop - i * RUNG_STEP],
          [TRAY.w, 0.02, 0.04],
        ]);
      }
      // Two dark bundles and one lit fibre run along each tray.
      cableParts.push(
        [
          [x - 0.14, TRAY.y - 0.01, trayMid],
          [0.15, 0.08, trayLen],
        ],
        [
          [x + 0.12, TRAY.y - 0.02, trayMid],
          [0.12, 0.06, trayLen],
        ],
      );
      fiberParts.push([
        [x - 0.01, TRAY.y + 0.01, trayMid],
        [0.04, 0.04, trayLen],
      ]);
    }
    fill(rails.current, railParts);
    fill(rungs.current, rungParts);
    fill(rods.current, rodParts);
    fill(cables.current, cableParts);
    fill(fibers.current, fiberParts);
    const fiberColors = ['#4cf2ff', '#ff9f43'];
    fiberColors.forEach((c, i) => fibers.current?.setColorAt(i, new Color(c).multiplyScalar(0.75)));
    if (fibers.current?.instanceColor) fibers.current.instanceColor.needsUpdate = true;
    // Geometry is fixed for the life of the component; bounds only need
    // computing once the matrices are in.
    for (const mesh of [
      beams,
      beamEdges,
      housings,
      panels,
      pools,
      rails,
      rungs,
      rods,
      cables,
      fibers,
    ]) {
      mesh.current?.computeBoundingSphere();
    }
  });

  return (
    <group name="aisle-ceiling">
      <instancedMesh ref={beams} args={[undefined, undefined, beamZ.length]}>
        <boxGeometry />
        <meshBasicMaterial color="#141c2f" />
      </instancedMesh>
      <instancedMesh ref={beamEdges} args={[undefined, undefined, beamZ.length]}>
        <boxGeometry />
        <meshBasicMaterial color="#3d6a92" toneMapped={false} />
      </instancedMesh>

      {/* Recessed troffers between the beams, each throwing a soft pool of
          light across the ceiling slab around it. */}
      <instancedMesh ref={housings} args={[undefined, undefined, fixtureZ.length]}>
        <boxGeometry />
        <meshBasicMaterial color="#141a28" />
      </instancedMesh>
      <instancedMesh ref={panels} args={[undefined, undefined, fixtureZ.length]}>
        <boxGeometry />
        <meshBasicMaterial color="#9fe6ff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={pools} args={[undefined, undefined, fixtureZ.length]}>
        <planeGeometry />
        <meshBasicMaterial
          map={glow}
          color="#4f9fc8"
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Ladder cable trays over each rack row, hung from the beams. */}
      <instancedMesh ref={rails} args={[undefined, undefined, 4]}>
        <boxGeometry />
        <meshBasicMaterial color="#2a3349" />
      </instancedMesh>
      <instancedMesh ref={rungs} args={[undefined, undefined, rungCount * sides.length]}>
        <boxGeometry />
        <meshBasicMaterial color="#202839" />
      </instancedMesh>
      <instancedMesh ref={rods} args={[undefined, undefined, rodCount]}>
        <boxGeometry />
        <meshBasicMaterial color="#1c2232" />
      </instancedMesh>
      <instancedMesh ref={cables} args={[undefined, undefined, 4]}>
        <boxGeometry />
        <meshBasicMaterial color="#171e30" />
      </instancedMesh>
      <instancedMesh ref={fibers} args={[undefined, undefined, 2]}>
        <boxGeometry />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Lit cove where the ceiling meets the terminus wall. */}
      <mesh position={[0, CEIL_Y - 0.06, zEnd + 0.07]}>
        <planeGeometry args={[40, 0.06]} />
        <meshBasicMaterial color="#3d6a92" toneMapped={false} />
      </mesh>
    </group>
  );
}
