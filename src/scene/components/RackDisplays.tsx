import { projects, type Project } from '@/data/projects';
import { useTexture } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  DoubleSide,
  LinearFilter,
  SRGBColorSpace,
  Vector3,
  type Group,
  type MeshBasicMaterial,
  type Object3D,
  type Texture,
} from 'three';
import type { SceneAnchor } from '../anchors';

// Each rack projects a hologram: an emitter on the rack top casts a faint
// beam up into a see-through panel carrying the project's name in its
// brand colour (the logo stays on the rack front), plus a looping readout
// from the Glaxnimate sprite sheet (scripts/rack-readouts/build.py).
// Everything is drawn additively, so the panels read as light, not glass.
// The portrait aisle puts a hologram on each rack, angled toward the
// camera.

// Sprite sheet layout, as printed by build.py.
const SHEET_URL = '/img/projects/readouts.png';
const SHEET_ROWS = [
  'econos',
  'ocaml-lob',
  'qforge',
  'micromatch',
  'staija',
  'studysprint',
  'capitol-alpha',
  'datafest-2026',
  'linuxbenchhub',
  'clearhash',
  'halberd',
  'quarry',
  'tcg-cabt-lab',
  'vgc-rulebreak',
  'tradetell',
];
const FRAMES = 12;
const COLS = 6;
const BLOCKS = FRAMES / COLS;
const FPS = 8;
// Readout art sits in x 48..152 of each 192-wide cell; crop to it.
const CROP_X0 = 48 / 192;
const CROP_W = 104 / 192;
const READOUT_ASPECT = (CROP_W * 192) / 48;

// Screen canvas and its size in metres.
const CANVAS_W = 768;
const CANVAS_H = 288;
const SCREEN_W = 0.9;
const SCREEN_H = (SCREEN_W * CANVAS_H) / CANVAS_W;
const PX = SCREEN_W / CANVAS_W;
const TEXT_X = 44;

// Default landscape camera position (Scene.tsx ResponsiveCamera).
const LANDSCAPE_CAMERA = new Vector3(8, 6.2, 8);

const IDLE_BRIGHTNESS = 0.7;

const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function drawScreen(project: Project): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const brand = project.color ?? '#4cf2ff';

  // Transparent canvas: only what is drawn here gives off light.
  const haze = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  haze.addColorStop(0, `${brand}08`);
  haze.addColorStop(1, `${brand}24`);
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = `${brand}1c`;
  for (let y = 0; y < CANVAS_H; y += 6) ctx.fillRect(0, y, CANVAS_W, 2);
  // Corner brackets instead of a frame.
  ctx.strokeStyle = `${brand}b0`;
  ctx.lineWidth = 4;
  const m = 10;
  const arm = 40;
  for (const [x, y, dx, dy] of [
    [m, m, 1, 1],
    [CANVAS_W - m, m, -1, 1],
    [m, CANVAS_H - m, 1, -1],
    [CANVAS_W - m, CANVAS_H - m, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * arm);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * arm, y);
    ctx.stroke();
  }

  let size = 80;
  ctx.font = `700 ${size}px ${FONT}`;
  while (ctx.measureText(project.name).width > CANVAS_W - TEXT_X - 40 && size > 32) {
    size -= 2;
    ctx.font = `700 ${size}px ${FONT}`;
  }
  // Brand glow first, then a white-hot core on top so the name reads
  // against anything behind the panel.
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = brand;
  ctx.shadowBlur = 28;
  ctx.fillStyle = brand;
  ctx.fillText(project.name, TEXT_X, 120);
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffffffe0';
  ctx.fillText(project.name, TEXT_X, 120);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Beam from the emitter to the panel: bright at the base, fading upward,
// with faint vertical streaks.
function drawBeam(brand: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const fade = ctx.createLinearGradient(0, 128, 0, 0);
  fade.addColorStop(0, `${brand}48`);
  fade.addColorStop(1, `${brand}00`);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = `${brand}14`;
  for (let x = 0; x < 64; x += 8) ctx.fillRect(x, 0, 2, 128);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

interface Placement {
  key: string;
  id: string;
  position: [number, number, number];
  rotationY: number;
  tilt: number;
  postHeight: number;
  scale: number;
}

function placeDisplays(
  scene: Object3D,
  anchors: Map<string, SceneAnchor>,
  portrait: boolean,
  wallNormalFor: (p: Vector3) => Vector3,
): Placement[] {
  scene.updateMatrixWorld(true);
  // Racks in one cluster stand in a line receding from the camera. Step
  // their posts up by distance (nearest lowest) so a nearer display
  // never hides the one behind it.
  const rackBox = new Box3();
  const distance = new Map<string, number>();
  for (const id of anchors.keys()) {
    const rack = scene.getObjectByName(`Rack_${id}`);
    if (!rack) continue;
    rackBox.setFromObject(rack);
    const c = rackBox.getCenter(new Vector3());
    distance.set(id, Math.hypot(LANDSCAPE_CAMERA.x - c.x, LANDSCAPE_CAMERA.z - c.z));
  }
  const tier = new Map<string, number>();
  const clusterOf = new Map(projects.map((p) => [p.id, p.cluster]));
  for (const cluster of new Set(clusterOf.values())) {
    [...distance.keys()]
      .filter((id) => clusterOf.get(id) === cluster)
      .sort((x, y) => (distance.get(x) ?? 0) - (distance.get(y) ?? 0))
      .forEach((id, i) => tier.set(id, i));
  }
  const box = new Box3();
  const out: Placement[] = [];
  for (const [id, anchor] of anchors) {
    const rack = scene.getObjectByName(`Rack_${id}`);
    if (!rack) continue;
    box.setFromObject(rack);
    const top = box.max.y;
    if (portrait) {
      // The aisle mirrors every rack across the corridor. Put a display
      // on both, turned partway from the aisle toward the camera so the
      // screens read as you walk.
      const x = Math.abs((box.min.x + box.max.x) / 2);
      const z = (box.min.z + box.max.z) / 2;
      for (const side of [-1, 1]) {
        out.push({
          key: `${id}${side}`,
          id,
          position: [side * x, top + 0.12 + SCREEN_H / 2, z],
          rotationY: Math.atan2(-side, 2.6),
          tilt: 0,
          postHeight: 0.08,
          scale: 0.85,
        });
      }
      continue;
    }
    const n = wallNormalFor(anchor.position);
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    // Turn each display halfway from its wall toward the opening camera,
    // so side-wall racks aren't read edge-on, and grow the far ones so
    // the back row stays legible.
    const toCam = new Vector3(LANDSCAPE_CAMERA.x - cx, 0, LANDSCAPE_CAMERA.z - cz);
    const dist = toCam.length();
    const facing = n.clone().add(toCam.normalize());
    const scale = Math.min(Math.max(dist / 8, 1.1), 1.4);
    const postHeight = 0.22 + (tier.get(id) ?? 0) * SCREEN_H * 0.7;
    out.push({
      key: id,
      id,
      position: [cx + n.x * 0.1, top + (postHeight + SCREEN_H / 2 + 0.04) * scale, cz + n.z * 0.1],
      rotationY: Math.atan2(facing.x, facing.z),
      tilt: -0.14,
      postHeight,
      scale,
    });
  }
  return out;
}

interface RackDisplaysProps {
  scene: Object3D;
  anchors: Map<string, SceneAnchor>;
  projectsById: Map<string, Project>;
  hoverId: string | null;
  wake: RefObject<Map<string, number>>;
  portrait: boolean;
  wallNormalFor: (p: Vector3) => Vector3;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (e: ThreeEvent<PointerEvent>) => void;
}

export function RackDisplays({
  scene,
  anchors,
  projectsById,
  hoverId,
  wake,
  portrait,
  wallNormalFor,
  onClick,
  onPointerOver,
  onPointerOut,
}: RackDisplaysProps) {
  const sheet = useTexture(SHEET_URL, (tex) => {
    tex.colorSpace = SRGBColorSpace;
    // Neighbouring frames touch, so mipmaps would bleed them together.
    tex.generateMipmaps = false;
    tex.minFilter = LinearFilter;
  }) as Texture;

  const placements = useMemo(
    () => placeDisplays(scene, anchors, portrait, wallNormalFor),
    [scene, anchors, portrait, wallNormalFor],
  );

  const screens = useMemo(() => {
    const out: Record<string, { panel: CanvasTexture; beam: CanvasTexture; brand: string }> = {};
    for (const id of new Set(placements.map((p) => p.id))) {
      const project = projectsById.get(id);
      if (!project) continue;
      const brand = project.color ?? '#4cf2ff';
      out[id] = { panel: drawScreen(project), beam: drawBeam(brand), brand };
    }
    return out;
  }, [placements, projectsById]);
  useLayoutEffect(
    () => () =>
      Object.values(screens).forEach((s) => {
        s.panel.dispose();
        s.beam.dispose();
      }),
    [screens],
  );

  // One texture clone per display so each can sit on its own row; clones
  // share the image source, so the sheet uploads once.
  const readouts = useMemo(() => {
    const out: { id: string; tex: Texture; row: number }[] = [];
    const byId: Record<string, Texture> = {};
    for (const id of new Set(placements.map((p) => p.id))) {
      const row = SHEET_ROWS.indexOf(id);
      if (row < 0) continue;
      const tex = sheet.clone();
      tex.repeat.set(CROP_W / COLS, 1 / (BLOCKS * SHEET_ROWS.length));
      out.push({ id, tex, row });
      byId[id] = tex;
    }
    return { list: out, byId };
  }, [placements, sheet]);

  // Idle displays sit dim with their readout frozen. Hovering a rack or
  // the idle light sweep passing over it wakes the display: it comes up
  // to full brightness and the readout plays, then it settles back.
  const materials = useRef(new Map<string, MeshBasicMaterial[]>());
  const state = useRef(new Map<string, { level: number; clock: number; frame: number }>());
  const panels = useRef(new Map<string, Group>());
  useFrame(({ clock }, delta) => {
    // Panels drift slowly on the beam, each on its own phase.
    let i = 0;
    for (const g of panels.current.values()) {
      g.position.y = Math.sin(clock.elapsedTime * 0.8 + i * 1.7) * 0.012;
      i += 1;
    }
    const rowsPerBlock = SHEET_ROWS.length;
    for (const { id, tex, row } of readouts.list) {
      const st = state.current.get(id) ?? { level: 0, clock: 0, frame: -1 };
      const target = id === hoverId ? 1 : Math.min(1, (wake.current.get(id) ?? 0) * 1.5);
      st.level += (target - st.level) * (target > st.level ? 0.25 : 0.03);
      const bright = IDLE_BRIGHTNESS + (1 - IDLE_BRIGHTNESS) * st.level;
      for (const m of materials.current.get(id) ?? []) m.color.setScalar(bright);
      if (st.level > 0.5) st.clock += delta;
      const frame = Math.floor(st.clock * FPS) % FRAMES;
      if (frame !== st.frame) {
        st.frame = frame;
        const block = Math.floor(frame / COLS);
        tex.offset.set(
          ((frame % COLS) + CROP_X0) / COLS,
          1 - (block * rowsPerBlock + row + 1) / (BLOCKS * rowsPerBlock),
        );
      }
      state.current.set(id, st);
    }
  });
  const collect = (id: string) => (m: MeshBasicMaterial | null) => {
    if (!m) return;
    const list = materials.current.get(id) ?? [];
    if (!list.includes(m)) list.push(m);
    materials.current.set(id, list);
  };
  const holdPanel = (key: string) => (g: Group | null) => {
    if (g) panels.current.set(key, g);
    else panels.current.delete(key);
  };

  const readoutH = 0.14;
  const readoutW = readoutH * READOUT_ASPECT;
  const readoutX = TEXT_X * PX - SCREEN_W / 2 + readoutW / 2;
  const readoutY = -0.07;

  return (
    <group>
      {placements.map((p) => {
        const screen = screens[p.id];
        const readout = readouts.byId[p.id];
        if (!screen) return null;
        const beamH = p.postHeight + 0.04;
        const beamY = -SCREEN_H / 2 - beamH / 2;
        const holo = {
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        } as const;
        return (
          <group key={p.key} position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
            <mesh position={[0, beamY - beamH / 2 + 0.01, 0]}>
              <cylinderGeometry args={[0.07, 0.08, 0.02, 24]} />
              <meshBasicMaterial color={screen.brand} toneMapped={false} />
            </mesh>
            <mesh position={[0, beamY, 0]} scale={[1, 1, 0.12]}>
              <cylinderGeometry args={[SCREEN_W / 2, 0.06, beamH, 24, 1, true]} />
              <meshBasicMaterial
                ref={collect(p.id)}
                map={screen.beam}
                side={DoubleSide}
                {...holo}
              />
            </mesh>
            <group ref={holdPanel(p.key)}>
              <group
                rotation={[p.tilt, 0, 0]}
                name={`Screen_${p.id}`}
                onClick={onClick}
                onPointerOver={onPointerOver}
                onPointerOut={onPointerOut}
              >
                {/* Smoked glass behind the light mutes whatever sits
                    behind the panel, so the name keeps its contrast. */}
                <mesh position={[0, 0, -0.004]} renderOrder={1}>
                  <planeGeometry args={[SCREEN_W, SCREEN_H]} />
                  <meshBasicMaterial
                    color="#03050b"
                    transparent
                    opacity={0.6}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
                <mesh renderOrder={2}>
                  <planeGeometry args={[SCREEN_W, SCREEN_H]} />
                  <meshBasicMaterial ref={collect(p.id)} map={screen.panel} {...holo} />
                </mesh>
                {readout && (
                  <mesh position={[readoutX, readoutY, 0.002]} renderOrder={3}>
                    <planeGeometry args={[readoutW, readoutH]} />
                    <meshBasicMaterial ref={collect(p.id)} map={readout} {...holo} />
                  </mesh>
                )}
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
}
