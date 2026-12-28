"use client";

import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { Bot, type RobotDrive } from "./bot";
import { motion } from "./kit";
import { Planet, ROAD_LAT } from "./world";

/** How the planet is turning. Scenes push `velocity` (radians a second); the globe does the rest. */
export type Spin = { angle: number; velocity: number };

/**
 * Stands something on the planet (radius 1) as seen by the viewer: `lon` runs clockwise from the
 * top, `lat` from the rim towards the viewer. Its front faces the viewer.
 */
export function standOn(lon: number, lat: number, turn = 0) {
  const up = new THREE.Vector3(Math.sin(lon) * Math.cos(lat), Math.cos(lon) * Math.cos(lat), Math.sin(lat));
  const front = new THREE.Vector3(0, 0, 1).addScaledVector(up, -up.z).normalize();
  const right = new THREE.Vector3().crossVectors(up, front);
  const quaternion = new THREE.Quaternion()
    .setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, front))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
  return { position: up, quaternion };
}

/** Strides (in radians) per radian the ground turns under the robot, so its feet don't slide. */
const STRIDE = 58;
const BOT_SCALE = 0.056;

/**
 * The planet with the robot out for a walk on top. The robot stays put and the world rolls under
 * it: turn the planet faster and it has to run, turn it back and it walks the other way.
 */
export function Globe({
  spin,
  walkAt = 0,
  walkLat = ROAD_LAT,
  shadows = false,
  wave,
  gaze,
  botRef,
  onBotClick,
  sleeping,
  children,
  ...props
}: {
  spin: RefObject<Spin>;
  /** Where on the skyline the robot walks: radians clockwise from the top. */
  walkAt?: number;
  /** Which edge of the road it keeps to: radians from the rim towards the viewer. */
  walkLat?: number;
  shadows?: boolean;
  /** 0..1: how much the robot wants to wave. Only does when it isn't walking. */
  wave?: () => number;
  gaze?: () => { x: number; y: number };
  botRef?: RefObject<THREE.Group | null>;
  onBotClick?: () => void;
  sleeping?: () => boolean;
} & ThreeElements["group"]) {
  const planet = useRef<THREE.Group>(null);
  const bot = useRef<THREE.Group>(null);
  const drive = useRef<RobotDrive>({ walking: 0, waving: 0, stride: 0, lookX: 0, lookY: 0, sleep: 0 });
  const facing = useRef(1);
  const spot = useMemo(() => standOn(walkAt, walkLat), [walkAt, walkLat]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const { angle, velocity } = roll(spin.current, dt);
    if (planet.current) planet.current.rotation.z = angle;

    const d = drive.current;
    // Legs can only go so fast; past that the robot is sprinting and the ground wins.
    const rate = THREE.MathUtils.clamp(velocity * STRIDE, -19, 19);
    const pace = Math.min(1, Math.abs(rate) / 2.2);
    const k = 1 - Math.exp(-dt * 6);
    d.stride = (d.stride ?? 0) + Math.abs(rate) * dt;
    d.walking += (pace * Math.min(1.35, 0.7 + Math.abs(rate) / 24) - d.walking) * k;
    const asleep = sleeping?.() ?? false;
    d.sleep = (d.sleep ?? 0) + ((asleep ? 1 : 0) - (d.sleep ?? 0)) * (1 - Math.exp(-dt * 3));
    d.waving += ((asleep ? 0 : (wave?.() ?? 0) * (1 - pace)) - d.waving) * (1 - Math.exp(-dt * 5));
    const look = gaze?.();
    // Turned side-on while walking, so the gaze has less far to go.
    d.lookX = (look?.x ?? 0) * (1 - pace * 0.6);
    d.lookY = look?.y ?? 0;

    if (Math.abs(rate) > 0.6) facing.current = Math.sign(rate);
    if (bot.current) {
      const turn = facing.current * 1.02 * pace;
      bot.current.rotation.y += (turn - bot.current.rotation.y) * k;
      bot.current.rotation.x = Math.min(0.22, Math.abs(rate) / 90) * pace;
    }
  });

  return (
    <group {...props}>
      <group ref={planet}>
        <Planet shadows={shadows} />
      </group>
      <group position={spot.position} quaternion={spot.quaternion}>
        <group ref={bot} scale={BOT_SCALE}>
          <group
            ref={botRef}
            onClick={
              onBotClick &&
              ((e) => {
                e.stopPropagation();
                onBotClick();
              })
            }
            onPointerOver={onBotClick && (() => void (document.body.style.cursor = "pointer"))}
            onPointerOut={onBotClick && (() => void (document.body.style.cursor = ""))}
          >
            <Bot drive={drive} shadows={shadows} />
          </group>
        </group>
      </group>
      {children}
    </group>
  );
}

/** Turns the planet by one frame. */
function roll(spin: Spin, dt: number) {
  spin.angle += spin.velocity * dt;
  return spin;
}

/** Eases a spin towards a cruising speed; motion.reduced holds it still. */
export function cruise(spin: Spin, target: number, dt: number, rate = 1.2) {
  if (motion.reduced) {
    spin.velocity = 0;
    return;
  }
  spin.velocity += (target - spin.velocity) * (1 - Math.exp(-dt * rate));
}
