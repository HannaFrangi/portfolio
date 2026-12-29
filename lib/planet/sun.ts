import { dot, towards, unit, type V3 } from "./ground";

/**
 * What time it is on the planet: the same as on the visitor's own clock. The sun goes along with
 * them, so it's morning at every door in the morning, and night at every door at night.
 */
export const hourOf = (now: Date) => now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

/** How high the sun is, from 1 (overhead) through 0 (on the horizon) to -1. Up a little after 6, down a little before 7 in the evening. */
export const sunHeight = (hour: number) => 0.04 + 0.85 * Math.cos(((hour - 12.5) / 12) * Math.PI);

/** Where the sun is for someone standing at `d`: it comes up on one side of them and goes down on the other. */
export function sunOver(d: V3, hour: number): V3 {
  const high = sunHeight(hour), round = Math.sin(((hour - 12.5) / 12) * Math.PI), wide = Math.sqrt(1 - high * high);
  const north = towards(d, [0, 0, 1]), east = unit([d[1], -d[0], 0]);
  // It leans to the north, which is where the front doors face.
  const side = unit([east[0] * round + north[0] * 0.53, east[1] * round + north[1] * 0.53, north[2] * 0.53]);
  return dot(side, side) < 0.5 ? unit([d[0] * high + wide, d[1] * high, d[2] * high]) : [d[0] * high + side[0] * wide, d[1] * high + side[1] * wide, d[2] * high + side[2] * wide];
}
