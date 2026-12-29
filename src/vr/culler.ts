import * as THREE from 'three';
import { LAYER_DETAIL } from '../vehicle/cockpit';

type Item = { o: THREE.Object3D; mask: number; x: number; z: number; r: number; detail: boolean };

/** Hides distant city tiles in VR. Works on layer masks so the world's own LOD keeps working. */
export class DistanceCuller {
  private items: Item[] = [];
  private lx = Infinity;
  private lz = Infinity;

  constructor(group: THREE.Object3D) {
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh || !m.frustumCulled) return;
      let s: THREE.Sphere | null;
      if (m.isInstancedMesh) {
        if (!m.boundingSphere) m.computeBoundingSphere();
        s = m.boundingSphere;
      } else {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        s = m.geometry.boundingSphere;
      }
      if (!s || !Number.isFinite(s.radius) || s.radius <= 0) return;
      const w = s.clone().applyMatrix4(m.matrixWorld);
      this.items.push({ o, mask: o.layers.mask, x: w.center.x, z: w.center.z, r: w.radius, detail: o.layers.mask === 1 << LAYER_DETAIL });
    });
  }

  update(x: number, z: number, far: number, detailFar: number) {
    if (Math.hypot(x - this.lx, z - this.lz) < 15) return;
    this.lx = x;
    this.lz = z;
    for (const it of this.items) {
      const d = Math.hypot(it.x - x, it.z - z) - it.r;
      it.o.layers.mask = d > (it.detail ? detailFar : far) ? 0 : it.mask;
    }
  }

  invalidate() {
    this.lx = Infinity;
  }

  restore() {
    for (const it of this.items) it.o.layers.mask = it.mask;
    this.invalidate();
  }
}
