import { projects, type Project } from '@/data/projects';
import { RoundedBox, useTexture } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Box3,
  CanvasTexture,
  LinearFilter,
  SRGBColorSpace,
  Vector3,
  type Object3D,
  type Texture,
} from 'three';
import type { SceneAnchor } from '../anchors';

// Each rack carries a small lit display: the project's logo and name in
// its brand colour over tinted glass, plus a looping readout from the
// Glaxnimate sprite sheet (scripts/rack-readouts/build.py). Landscape
// mounts the display on a post above the rack; the portrait aisle puts
// a display on each rack, angled toward the camera.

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
const CANVAS_W = 1024;
const CANVAS_H = 384;
const SCREEN_W = 1.2;
const SCREEN_H = (SCREEN_W * CANVAS_H) / CANVAS_W;
const PX = SCREEN_W / CANVAS_W;
const TEXT_X = 290;

// Default landscape camera position (Scene.tsx ResponsiveCamera).
const LANDSCAPE_CAMERA = new Vector3(8, 6.2, 8);

const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function drawScreen(project: Project, logo: Texture | undefined): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const brand = project.color ?? '#4cf2ff';

  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const glow = ctx.createRadialGradient(150, CANVAS_H / 2, 10, 150, CANVAS_H / 2, 620);
  glow.addColorStop(0, `${brand}40`);
  glow.addColorStop(1, `${brand}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < CANVAS_H; y += 4) ctx.fillRect(0, y, CANVAS_W, 1);
  ctx.strokeStyle = `${brand}66`;
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, CANVAS_W - 24, CANVAS_H - 24);

  const img = logo?.image as CanvasImageSource & { width: number; height: number };
  if (img?.width) {
    const box = 216;
    const s = Math.min(box / img.width, box / img.height);
    const w = img.width * s;
    const h = img.height * s;
    ctx.drawImage(img, 40 + (box - w) / 2, (CANVAS_H - h) / 2, w, h);
  }

  let size = 72;
  ctx.font = `700 ${size}px ${FONT}`;
  while (ctx.measureText(project.name).width > CANVAS_W - TEXT_X - 50 && size > 36) {
    size -= 2;
    ctx.font = `700 ${size}px ${FONT}`;
  }
  ctx.fillStyle = brand;
  ctx.shadowColor = brand;
  ctx.shadowBlur = 18;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(project.name, TEXT_X, 150);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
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
    const scale = Math.min(Math.max(dist / 8, 1), 1.4);
    const postHeight = 0.22 + (tier.get(id) ?? 0) * SCREEN_H * 0.75;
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
  logoTextures: Record<string, Texture>;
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
  logoTextures,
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
    const out: Record<string, CanvasTexture> = {};
    for (const id of new Set(placements.map((p) => p.id))) {
      const project = projectsById.get(id);
      if (project) out[id] = drawScreen(project, logoTextures[id]);
    }
    return out;
  }, [placements, projectsById, logoTextures]);
  useLayoutEffect(() => () => Object.values(screens).forEach((t) => t.dispose()), [screens]);

  // One texture clone per display so each can sit on its own row; clones
  // share the image source, so the sheet uploads once.
  const readouts = useMemo(() => {
    const out: { tex: Texture; row: number }[] = [];
    const byId: Record<string, Texture> = {};
    for (const id of new Set(placements.map((p) => p.id))) {
      const row = SHEET_ROWS.indexOf(id);
      if (row < 0) continue;
      const tex = sheet.clone();
      tex.repeat.set(CROP_W / COLS, 1 / (BLOCKS * SHEET_ROWS.length));
      out.push({ tex, row });
      byId[id] = tex;
    }
    return { list: out, byId };
  }, [placements, sheet]);

  const frameRef = useRef(-1);
  const clockRef = useRef(0);
  useFrame((_, delta) => {
    clockRef.current += delta;
    const frame = Math.floor(clockRef.current * FPS) % FRAMES;
    if (frame === frameRef.current) return;
    frameRef.current = frame;
    const col = frame % COLS;
    const block = Math.floor(frame / COLS);
    const rowsPerBlock = SHEET_ROWS.length;
    for (const { tex, row } of readouts.list) {
      tex.offset.set(
        (col + CROP_X0) / COLS,
        1 - (block * rowsPerBlock + row + 1) / (BLOCKS * rowsPerBlock),
      );
    }
  });

  const readoutH = 0.21;
  const readoutW = readoutH * READOUT_ASPECT;
  const readoutX = TEXT_X * PX - SCREEN_W / 2 + readoutW / 2;
  const readoutY = -0.06;

  return (
    <group>
      {placements.map((p) => {
        const screen = screens[p.id];
        const readout = readouts.byId[p.id];
        if (!screen) return null;
        return (
          <group key={p.key} position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
            <mesh position={[0, -SCREEN_H / 2 - 0.04 - p.postHeight / 2, -0.04]}>
              <boxGeometry args={[0.07, p.postHeight, 0.07]} />
              <meshStandardMaterial color="#141820" metalness={0.85} roughness={0.35} />
            </mesh>
            <group
              rotation={[p.tilt, 0, 0]}
              name={`Screen_${p.id}`}
              onClick={onClick}
              onPointerOver={onPointerOver}
              onPointerOut={onPointerOut}
            >
              <RoundedBox
                args={[SCREEN_W + 0.08, SCREEN_H + 0.08, 0.06]}
                radius={0.022}
                smoothness={3}
                position={[0, 0, -0.032]}
              >
                <meshStandardMaterial color="#151922" metalness={0.85} roughness={0.32} />
              </RoundedBox>
              <mesh>
                <planeGeometry args={[SCREEN_W, SCREEN_H]} />
                <meshBasicMaterial map={screen} toneMapped={false} />
              </mesh>
              {readout && (
                <mesh position={[readoutX, readoutY, 0.002]}>
                  <planeGeometry args={[readoutW, readoutH]} />
                  <meshBasicMaterial map={readout} transparent toneMapped={false} />
                </mesh>
              )}
            </group>
          </group>
        );
      })}
    </group>
  );
}
