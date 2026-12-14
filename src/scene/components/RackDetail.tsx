import type { Project } from '@/data/projects';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Box3,
  CanvasTexture,
  Color,
  Matrix4,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Object3D,
} from 'three';

// Hardware detail for the rack bodies, which ship as plain boxes: metal
// corner posts, perforated vent grilles on both sides and the top, a
// base plinth, and a thin brand-coloured light strip down the front edge
// of each side so a rack seen side-on still says which project it is.
// Each part is one InstancedMesh across every rack, so all of this
// costs five draw calls.

const POST = 0.06;
const PLINTH_H = 0.09;
const STRIP_W = 0.025;

function drawGrille(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#262e3e';
  ctx.fillRect(0, 0, size, size);
  // Recessed panel inside a raised frame.
  ctx.fillStyle = '#1b2130';
  ctx.fillRect(10, 10, size - 20, size - 20);
  ctx.strokeStyle = '#3a4458';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, size - 20, size - 20);
  // Perforations; every fourth row shows a little light from inside.
  const step = 12;
  let row = 0;
  for (let y = 22; y < size - 16; y += step, row += 1) {
    ctx.fillStyle = row % 4 === 1 ? '#2f86a6' : '#05070b';
    for (let x = 22 + (row % 2) * (step / 2); x < size - 16; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface RackBox {
  id: string;
  min: Vector3;
  max: Vector3;
  // Outward front normal (axis-aligned) and the side axis across it.
  front: Vector3;
  side: Vector3;
}

function collectRacks(
  scene: Object3D,
  portrait: boolean,
  wallNormalFor: (p: Vector3) => Vector3,
): RackBox[] {
  scene.updateMatrixWorld(true);
  const out: RackBox[] = [];
  scene.traverse((obj) => {
    if (!obj.name.startsWith('Rack_') || !(obj as Mesh).isMesh) return;
    const box = new Box3().setFromObject(obj);
    const center = box.getCenter(new Vector3());
    const front = portrait
      ? new Vector3(center.x > 0 ? -1 : 1, 0, 0)
      : wallNormalFor(center).clone();
    const side = new Vector3(front.z, 0, -front.x);
    out.push({ id: obj.name.slice('Rack_'.length), min: box.min, max: box.max, front, side });
  });
  return out;
}

interface RackDetailProps {
  scene: Object3D;
  portrait: boolean;
  projectsById: Map<string, Project>;
  wallNormalFor: (p: Vector3) => Vector3;
}

export function RackDetail({ scene, portrait, projectsById, wallNormalFor }: RackDetailProps) {
  const racks = useMemo(
    () => collectRacks(scene, portrait, wallNormalFor),
    [scene, portrait, wallNormalFor],
  );
  const grille = useMemo(() => drawGrille(), []);
  useLayoutEffect(() => () => grille.dispose(), [grille]);

  const posts = useRef<InstancedMesh>(null);
  const sides = useRef<InstancedMesh>(null);
  const tops = useRef<InstancedMesh>(null);
  const plinths = useRef<InstancedMesh>(null);
  const strips = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const p = new Vector3();
    const up = new Vector3(0, 1, 0);
    const color = new Color();
    let iPost = 0;
    let iSide = 0;
    let iStrip = 0;
    racks.forEach((r, i) => {
      const center = r.min.clone().add(r.max).multiplyScalar(0.5);
      const size = r.max.clone().sub(r.min);
      const width = Math.abs(size.dot(r.side));
      const depth = Math.abs(size.dot(r.front));
      const height = size.y;
      const yaw = Math.atan2(r.front.x, r.front.z);
      q.setFromAxisAngle(up, yaw);

      // Corner posts, standing just proud of the body.
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          p.copy(center)
            .addScaledVector(r.side, a * (width / 2 - POST / 2 + 0.008))
            .addScaledVector(r.front, b * (depth / 2 - POST / 2 + 0.008));
          s.set(POST, height, POST);
          posts.current?.setMatrixAt(iPost++, m.compose(p, q, s));
        }
      }

      // Side grilles face out along ±side; strips run down their front edge.
      const project = projectsById.get(r.id);
      color.set(project?.color ?? '#4cf2ff');
      for (const a of [-1, 1]) {
        const faceQ = new Quaternion().setFromAxisAngle(up, yaw + (a * Math.PI) / 2);
        p.copy(center).addScaledVector(r.side, a * (width / 2 + 0.004));
        p.y = r.min.y + PLINTH_H + (height - PLINTH_H) * 0.52;
        s.set(depth * 0.72, (height - PLINTH_H) * 0.74, 1);
        sides.current?.setMatrixAt(iSide++, m.compose(p, faceQ, s));

        p.copy(center)
          .addScaledVector(r.side, a * (width / 2 + 0.006))
          .addScaledVector(r.front, depth / 2 - POST - STRIP_W);
        p.y = r.min.y + PLINTH_H + (height - PLINTH_H) * 0.5;
        s.set(STRIP_W, (height - PLINTH_H) * 0.8, 1);
        strips.current?.setMatrixAt(iStrip, m.compose(p, faceQ, s));
        strips.current?.setColorAt(iStrip++, color);
      }

      // Top vent, lying flat just above the roof.
      const topQ = new Quaternion()
        .setFromAxisAngle(up, yaw)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
      p.copy(center);
      p.y = r.max.y + 0.004;
      s.set(width * 0.7, depth * 0.6, 1);
      tops.current?.setMatrixAt(i, m.compose(p, topQ, s));

      // Plinth, a little wider than the body.
      p.copy(center);
      p.y = r.min.y + PLINTH_H / 2;
      s.set(width + 0.05, PLINTH_H, depth + 0.05);
      plinths.current?.setMatrixAt(i, m.compose(p, q, s));
    });
    for (const mesh of [posts, sides, tops, plinths, strips]) {
      if (!mesh.current) continue;
      mesh.current.instanceMatrix.needsUpdate = true;
      if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
      mesh.current.computeBoundingSphere();
    }
  }, [racks, projectsById]);

  const n = racks.length;
  if (n === 0) return null;
  return (
    <group>
      <instancedMesh ref={posts} args={[undefined, undefined, n * 4]}>
        <boxGeometry />
        <meshStandardMaterial color="#2a3242" metalness={0.85} roughness={0.32} />
      </instancedMesh>
      <instancedMesh ref={sides} args={[undefined, undefined, n * 2]}>
        <planeGeometry />
        <meshStandardMaterial
          map={grille}
          emissiveMap={grille}
          emissive="#3a7d99"
          emissiveIntensity={0.6}
          metalness={0.6}
          roughness={0.5}
        />
      </instancedMesh>
      <instancedMesh ref={tops} args={[undefined, undefined, n]}>
        <planeGeometry />
        <meshStandardMaterial map={grille} metalness={0.6} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={plinths} args={[undefined, undefined, n]}>
        <boxGeometry />
        <meshStandardMaterial color="#0b0e15" metalness={0.5} roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={strips} args={[undefined, undefined, n * 2]}>
        <planeGeometry />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
