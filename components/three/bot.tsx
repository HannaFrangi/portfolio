"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { motion, palette } from "./kit";
import { useBake, useModel } from "./world";

/** Mutable drive for the robot, written by the scene each frame. */
export type RobotDrive = {
  walking: number;
  waving: number;
  /** Radians of stride so far. Scenes that move the ground set it, so the feet never slide. */
  stride?: number;
  /** Optional gaze (-1..1); when set, the head tracks it instead of idling. */
  lookX?: number;
  lookY?: number;
  /** 0 awake, 1 asleep: head droops, eyes close, slow breathing. */
  sleep?: number;
};

const EYE = new THREE.Color(palette.accent).multiplyScalar(1.7);

/** Clones the model, puts its materials on and finds its joints. */
function assemble(scene: THREE.Object3D, bake: THREE.Texture, shadows: boolean) {
  const shell = new THREE.MeshPhysicalMaterial({ map: bake, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.35 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#12150d", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const bulb = new THREE.MeshStandardMaterial({ color: palette.accent, emissive: palette.accent, emissiveIntensity: 1, roughness: 0.3 });
  const model = scene.clone(true);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = (mesh.material as THREE.Material).name;
    mesh.material = name === "glass" ? glass : name === "bulb" ? bulb : shell;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
  });
  const get = (n: string) => model.getObjectByName(`${n}_joint`)!;
  const joint = { body: get("body"), head: get("head"), armL: get("arm_l"), armR: get("arm_r"), legL: get("leg_l"), legR: get("leg_r") };
  return { model, bulb, joint, rest: { head: joint.head.position.y, armL: joint.armL.position.y, armR: joint.armR.position.y } };
}

/** One frame of walking, waving, looking or sleeping. */
function pose({ joint, rest, bulb }: ReturnType<typeof assemble>, d: RobotDrive, t: number, dt: number) {
  const walking = motion.reduced ? 0 : d.walking;
  const { waving, sleep = 0 } = d;
  const phase = d.stride ?? t * 9;
  const step = Math.sin(phase) * walking;

  joint.legL.rotation.x = step * 0.62;
  joint.legR.rotation.x = -step * 0.62;
  // Weight shifts over the standing foot; the whole body dips between steps and breathes at rest.
  const bob = Math.abs(Math.cos(phase)) * 0.09 * walking + Math.sin(t * 1.7) * 0.012 * (1 - walking);
  const sway = Math.sin(phase) * 0.045 * walking;
  joint.body.position.y = bob;
  joint.body.rotation.z = sway;
  joint.head.position.y = rest.head + bob * 1.15;
  joint.armL.position.y = rest.armL + bob;
  joint.armR.position.y = rest.armR + bob;

  joint.armL.rotation.set(-step * 0.7, 0, -0.16 - Math.sin(t * 1.7) * 0.03);
  joint.armR.rotation.set(step * 0.7 * (1 - waving), 0, 0.16 + waving * (2.35 + Math.sin(t * 6.5) * 0.32));

  const head = joint.head.rotation;
  const k = motion.reduced ? 1 : 1 - Math.exp(-dt * 7);
  const lookX = d.lookX !== undefined ? d.lookX * 0.75 : Math.sin(t * 0.7) * 0.25 * (1 - walking);
  const lookY = d.lookY ?? 0;
  head.y += (lookX * (1 - sleep) - head.y) * k;
  head.x += (-lookY * 0.35 * (1 - sleep) + sleep * 0.42 - head.x) * k;
  head.z += (waving * 0.1 - sway - head.z) * k;
  bulb.emissiveIntensity = (0.7 + Math.max(0, Math.sin(t * 3)) * 1.1) * (1 - sleep * 0.9);
}

const IDLE: RobotDrive = { walking: 0, waving: 1 };

/**
 * The robot from the planet, modelled in Blender: walks, waves, blinks, looks where you point and
 * smiles with its eyes when it waves. Stands on y = 0, about 3 tall, facing +Z.
 */
export function Bot({ drive, shadows = false, ...props }: { drive?: { current: RobotDrive }; shadows?: boolean } & ThreeElements["group"]) {
  const { scene } = useModel("robot");
  const bake = useBake("robot");
  const open = useRef<THREE.Group>(null);
  const happy = useRef<THREE.Group>(null);
  const face = useRef<THREE.Group>(null);
  const rig = useMemo(() => assemble(scene, bake, shadows), [scene, bake, shadows]);
  const { model, joint } = rig;

  useFrame((state, delta) => {
    const t = motion.reduced ? 0 : state.clock.elapsedTime;
    const d = drive?.current ?? IDLE;
    pose(rig, d, t, Math.min(delta, 1 / 30));

    // Eyes: a blink every few seconds, sleepy lids, and a smile while waving.
    const sleep = d.sleep ?? 0;
    const beat = (t + 1.3) % 4.2;
    const blink = beat < 0.16 ? Math.abs(beat / 0.08 - 1) : 1;
    const smile = d.waving > 0.5 && sleep < 0.5;
    if (open.current) {
      open.current.visible = !smile;
      open.current.scale.y = Math.max(0.08, blink * (1 - sleep * 0.92));
    }
    if (happy.current) happy.current.visible = smile;
    if (face.current) face.current.position.set(joint.head.rotation.y * 0.07, 0.4 + (d.lookY ?? 0) * 0.03, 0);
  });

  return (
    <group {...props}>
      <primitive object={model} dispose={null} />
      <HeadMount joint={joint.head}>
        <group ref={face} position={[0, 0.4, 0]}>
          <group ref={open}>
            {[-0.17, 0.17].map((x) => (
              <mesh key={x} position={[x, 0, 0.489]}>
                <capsuleGeometry args={[0.055, 0.075, 6, 16]} />
                <meshBasicMaterial color={EYE} toneMapped={false} />
              </mesh>
            ))}
          </group>
          <group ref={happy} visible={false}>
            {[-0.17, 0.17].map((x) => (
              <mesh key={x} position={[x, -0.035, 0.489]}>
                <torusGeometry args={[0.075, 0.024, 10, 24, Math.PI]} />
                <meshBasicMaterial color={EYE} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
      </HeadMount>
    </group>
  );
}

/** Follows the head joint, so the eyes stay on the face. */
function HeadMount({ joint, children }: { joint: THREE.Object3D; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    g.current?.position.copy(joint.position);
    g.current?.quaternion.copy(joint.quaternion);
  });
  return <group ref={g}>{children}</group>;
}
