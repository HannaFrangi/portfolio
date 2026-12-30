# The planet reacts to you: plan

**Goal:** balls, robots, plants and furniture on the planet react when the visitor runs into them.
**Spec:** `docs/superpowers/specs/2026-12-30-planet-physics-design.md`
**How:** rules in `lib/planet` (plain numbers, tested without a browser), drawn by `components/planet/engine`.
Built inline on `development`, one stage at a time. Hanna tries stage 1 before stage 2 starts.

## Always true

- No score, goals or unlocks. No new buttons. No new dependencies. The halls are untouched.
- A walk to a place from the list always arrives, and never gets the visitor knocked over.
- Everything puts itself back.
- Reduced motion: still solid, no tumbling, shaking or flicker.

## Stage 1: balls and robots

- `lib/planet/walk.ts`: split `pushOut(d)` so `clear(d, high)` can say what was hit, and ignore things lower
  than `high`. Walking itself doesn't change.
- `lib/planet/bump.ts`: `Knock` (a shove, or a tumble that ends lying down and getting up), `poseOf`,
  `highOf`, and `bump()` for the visitor against robots and robots against each other.
- `lib/planet/balls.ts`: `Ball`, `newBalls()`, `rollBalls()`. Ordinary rolling and bouncing, plus the lap: out
  over the horizon, round the planet, and down onto the visitor's back.
- `lib/planet/stroll.ts`: runs both, owns the visitor's own `knock`, and says the new sounds.
- `components/planet/engine/balls.ts`, `outdoors.ts`, `bot.ts`, `camera.ts`, `sound.ts`: draw and play it.
- Tests in `e2e/planet-bump.spec.ts`:
  - a ball walked into rolls off and comes to rest
  - a ball sprinted into goes right round and hits the visitor in the back, standing still or still running
  - jumping lets it pass underneath
  - balls never end up inside a wall or under the ground, and lost ones come back
  - a robot sprinted into falls, gets up and goes back to the road
  - every place on the list is still reached, without the visitor being knocked over
  - going indoors with a ball in the air is safe

## Stage 2: trees, bushes, fences, lamps, rocks

- Hits on a tree shake it and drop leaves; bushes rustle; fences and lamps become solid and react; sprinting
  into a rock bonks the visitor back.
- Tests: routes still work with the new solid things, and nothing solid stands in a doorway or on the road.

## Stage 3: standing on things, bouncy mushrooms

- The top of a bench, log or rock counts as ground after a jump. Mushrooms launch the visitor.
- Tests: up onto each kind and down again, never stuck, never through a wall.

## Most likely to go wrong

- Slow phones take long steps (0.1 s): a fast ball must not pass through a wall between two of them.
- The visitor goes indoors or into the saucer while a ball is on its way.
- A ball ends up in the lake, where nobody can reach it.
- A robot lands in the lake, behind a building or far from the road.
- The visitor is hit while walking to a place by themselves.
