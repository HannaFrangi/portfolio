import * as THREE from "three";

export type BotLook = { shell: THREE.Material; glass: THREE.Material; bulb: THREE.Material; eyes: THREE.Material };
export type Pose = { stride: number; walking: number; waving: number; lookX?: number };

/**
 * The robot, as one moving figure: the visitor's own, and the ones inside the rooms. About 3 tall,
 * faces +Z, stands on y = 0. (The crowd on the road is drawn differently: see Robots in parts.ts.)
 */
export class Bot {
  group = new THREE.Group();
  private joint: Record<"body" | "head" | "arm_l" | "arm_r" | "leg_l" | "leg_r", THREE.Object3D>;
  private rest: { head: number; arm: number };
  private eyes: THREE.Group;
  private happy: THREE.Group;

  constructor(model: THREE.Object3D, look: BotLook, shadow: boolean) {
    const body = model.clone(true);
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      mesh.material = name === "glass" ? look.glass : name === "bulb" ? look.bulb : look.shell;
      mesh.castShadow = mesh.receiveShadow = shadow;
      mesh.frustumCulled = false;
    });
    const get = (n: string) => body.getObjectByName(`${n}_joint`)!;
    this.joint = { body: get("body"), head: get("head"), arm_l: get("arm_l"), arm_r: get("arm_r"), leg_l: get("leg_l"), leg_r: get("leg_r") };
    this.rest = { head: this.joint.head.position.y, arm: this.joint.arm_l.position.y };
    this.eyes = new THREE.Group();
    this.happy = new THREE.Group();
    for (const x of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.075, 5, 12), look.eyes);
      eye.position.x = x;
      this.eyes.add(eye);
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.024, 8, 18, Math.PI), look.eyes);
      smile.position.set(x, -0.035, 0);
      this.happy.add(smile);
    }
    this.eyes.position.set(0, 0.4, 0.489);
    this.happy.position.copy(this.eyes.position);
    this.joint.head.add(this.eyes, this.happy);
    this.group.add(body);
  }

  update(t: number, dt: number, { stride, walking, waving, lookX = 0 }: Pose) {
    const j = this.joint, step = Math.sin(stride) * walking;
    const bob = Math.abs(Math.cos(stride)) * 0.1 * walking + Math.sin(t * 1.7) * 0.014 * (1 - walking);
    const sway = Math.sin(stride) * 0.05 * walking;
    j.leg_l.rotation.x = step * 0.7;
    j.leg_r.rotation.x = -step * 0.7;
    j.body.position.y = bob;
    j.body.rotation.z = sway;
    j.head.position.y = this.rest.head + bob * 1.15;
    j.arm_l.position.y = j.arm_r.position.y = this.rest.arm + bob;
    j.arm_l.rotation.set(-step * 0.8, 0, -0.16 - Math.sin(t * 1.7) * 0.03);
    j.arm_r.rotation.set(step * 0.8 * (1 - waving), 0, 0.16 + waving * (2.35 + Math.sin(t * 7) * 0.32));
    const k = 1 - Math.exp(-dt * 7), idle = Math.sin(t * 0.7) * 0.3 * (1 - walking);
    j.head.rotation.y += (lookX + idle - j.head.rotation.y) * k;
    j.head.rotation.z = -sway + waving * 0.1;
    const beat = (((t + 1.3) % 4.2) + 4.2) % 4.2;
    this.eyes.visible = waving < 0.5;
    this.happy.visible = !this.eyes.visible;
    this.eyes.scale.y = beat < 0.16 ? Math.max(0.08, Math.abs(beat / 0.08 - 1)) : 1;
  }
}
