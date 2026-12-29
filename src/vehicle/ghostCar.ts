import * as THREE from 'three';
import { carParts, type CarType } from './carModels';
import { LAYER_DETAIL } from './cockpit';

/** Translucent replay car. Drawn on the detail layer so it never shows up in the mirrors. */
export class GhostCar {
  readonly root = new THREE.Group();
  private body = new THREE.MeshBasicMaterial({ color: 0x7fe0ff, toneMapped: false, transparent: true, opacity: 0.38, depthWrite: false });
  private dark = new THREE.MeshBasicMaterial({ color: 0x1c6fa8, transparent: true, opacity: 0.38, depthWrite: false });
  private depth = new THREE.MeshBasicMaterial({ colorWrite: false });

  constructor(type: CarType) {
    const p = carParts(type);
    for (const [geo, mat] of [[p.paint, this.body], [p.glass, this.dark], [p.trim, this.dark], [p.wheelsBaked, this.dark]] as const) {
      // depth pre-pass keeps inner faces from stacking up
      const pre = new THREE.Mesh(geo, this.depth);
      pre.renderOrder = 10;
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 11;
      for (const o of [pre, m]) {
        o.layers.set(LAYER_DETAIL);
        this.root.add(o);
      }
    }
    this.root.visible = false;
  }

  place(x: number, z: number, heading: number, distToPlayer: number) {
    this.root.position.set(x, 0.02, z);
    this.root.rotation.y = heading;
    // fade out when overlapping the player's car
    const a = Math.max(0, Math.min(1, (distToPlayer - 2.5) / 4));
    this.root.visible = a > 0.02;
    this.body.opacity = this.dark.opacity = 0.55 * a;
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of [this.body, this.dark, this.depth]) m.dispose();
  }
}
