import * as THREE from 'three';
import { LAYER_DETAIL, LAYER_EXTERIOR, LAYER_INTERIOR } from '../vehicle/cockpit';

// three.js reserves layers 1 and 2 for the left and right eye, so the car moves to free layers in VR.
export const VR_LAYER_EXTERIOR = 10;
export const VR_LAYER_INTERIOR = 11;

export function remapCarLayers(root: THREE.Object3D, toVr: boolean) {
  const map: [number, number][] = [[LAYER_EXTERIOR, VR_LAYER_EXTERIOR], [LAYER_INTERIOR, VR_LAYER_INTERIOR]];
  root.traverse((o) => {
    for (const [a, b] of map) {
      const [from, to] = toVr ? [a, b] : [b, a];
      if (o.layers.mask === 1 << from) o.layers.set(to);
    }
  });
}

export function vrCameraMask() {
  return (1 << 0) | (1 << LAYER_DETAIL) | (1 << VR_LAYER_INTERIOR);
}

const UP = new THREE.Vector3(0, 1, 0);
const FLIP = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
const tmpQ = new THREE.Quaternion();

/** Yaw of a -Z-forward orientation; positive turns left. */
export function yawOf(q: THREE.Quaternion): number {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
}

export function pitchOf(q: THREE.Quaternion): number {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.asin(Math.max(-1, Math.min(1, f.y)));
}

/** Transform that puts the given tracked head pose at the origin, facing -Z. */
export function recenterTransform(pos: THREE.Vector3, q: THREE.Quaternion, out: { position: THREE.Vector3; quaternion: THREE.Quaternion }) {
  out.quaternion.setFromAxisAngle(UP, -yawOf(q));
  out.position.copy(pos).applyQuaternion(out.quaternion).negate();
}

/** Place the rig at the seat. The car faces +Z, the rig faces -Z. */
export function placeRig(rig: THREE.Object3D, root: THREE.Object3D, body: THREE.Object3D, seat: THREE.Vector3, horizonLock: boolean) {
  const frame = horizonLock ? root : body;
  rig.position.copy(seat).applyMatrix4(frame.matrixWorld);
  frame.getWorldQuaternion(tmpQ);
  rig.quaternion.copy(tmpQ).multiply(FLIP);
  rig.updateMatrixWorld(true);
}

/** Head-locked comfort vignette. */
export function makeVignette(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float strength; varying vec3 vDir; void main(){ float a = acos(clamp(-normalize(vDir).z,-1.0,1.0)); float inner = mix(1.1, 0.42, strength); float k = smoothstep(inner, inner + 0.35, a) * min(1.0, strength * 2.5); gl_FragColor = vec4(0.0,0.0,0.0,k); }',
    side: THREE.BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), mat);
  m.renderOrder = 800;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

/** Calm, cheap backdrop for the menus. */
export function makeLobby(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1217);
  scene.fog = new THREE.Fog(0x0e1217, 4, 22);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x161c24 }));
  floor.position.y = -1.2;
  const grid = new THREE.GridHelper(40, 40, 0x2a3644, 0x1f2833);
  grid.position.y = -1.19;
  scene.add(floor, grid);
  return scene;
}

/** Simple low-poly controller. */
export function makeControllerModel(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.6, emissive: 0x30343a });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6, emissive: 0x101215 });
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.07, 4, 10), body);
  handle.rotation.x = Math.PI / 2 - 0.5;
  handle.position.z = 0.03;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.02, 16), dark);
  head.position.set(0, 0.025, -0.02);
  g.add(handle, head);
  return g;
}

/** Closes the gap between the cockpit floor and the doors, visible when looking down in VR. */
export function makeFloorFill(width: number, length: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, length - 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x121315 }));
  m.position.y = 0.335;
  m.layers.set(VR_LAYER_INTERIOR);
  return m;
}
