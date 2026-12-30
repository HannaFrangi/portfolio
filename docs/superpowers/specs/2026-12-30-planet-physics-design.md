# The planet reacts to you

Approved by Hanna on 2026-12-30.

## Why

The planet looks alive but nothing on it reacts. Trees, benches, signs, logs and big rocks stop the
visitor dead; fences, lamps, bushes and the other robots can be walked straight through. The aim is a
planet that is fun to mess about on. The earlier quest version was dropped because it was boring.

## What it does

- **Balls.** A few lie around the road. Walking into one rolls it, sprinting into one launches it. Kicked
  hard enough, it goes all the way round the planet and hits the visitor in the back.
- **Robots.** Walk into one and it stumbles. Sprint into one and it flies, sits there dizzy, gets up and
  waves. A fast ball knocks them over too.
- **Trees and bushes.** A tree that is hit shakes and drops leaves or petals. Bushes rustle.
- **Fences, lamps, rocks.** Solid. Fences wobble, lamps flicker, and sprinting into a rock bonks the
  visitor backwards.
- **Jumping.** Benches, logs and rocks can be stood on. Mushrooms launch the visitor.
- **Sound.** Each kind of hit has its own, made on the spot like the others.

## Rules

- No score, goals or unlocks.
- Everything puts itself back: robots get up, lost balls return.
- Walking to a place from the list always arrives. Nothing can block a door or a route.
- The halls stay as they are.
- Phones get all of it with no new buttons.
- With reduced motion on: things are still solid, without the shaking, tumbling and flicker.
- No slower to draw than now in any way that can be noticed (last measured at 8 ms a frame at 4K walking).

## Approaches

1. **Our own small physics (picked).** Plain numbers in `lib/planet`, next to the walking rules, drawn by
   `components/planet/engine`. The tests can run it without a browser, nothing extra is downloaded, and
   gravity towards the middle of a planet is the normal case. Costs: we write the bounces ourselves, and
   things are round to the physics, not their exact shape.
2. **A physics engine (Rapier).** Exact shapes and stacking, but a large extra download on the home page,
   and gravity on a ball-shaped planet has to be added by hand anyway.
3. **Only animations when something is touched.** Cheapest, but no ball, and the ball is the point.

## Order

Balls and robots first, so Hanna can try them. Then trees, bushes, fences, lamps and rocks. Then jumping
onto things and mushrooms.

## Left to the builder

Sizes, speeds, how many balls, where they lie, and what the sounds are.
