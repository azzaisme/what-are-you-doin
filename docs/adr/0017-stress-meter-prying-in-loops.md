# ADR 0017 — The stress meter pries a joint about the edge its pieces press on

Status: accepted (the Conductor's ruling (a), after the carried-beam finding) · Date: 2026-12-04

## Context

The stress meter (`src/sim/joints/stress.ts`) doesn't read Rapier's joint forces. Rapier's joints
and contacts fight over the same faces: a pinned beam end held into its stone read 18 kN pulling
down against 20 kN of contact pushing up. So the meter solves its own equilibrium for each group of
nailed pieces, with known contact impulses, and takes the least-complementary-energy split between
the connections, weighted by their stiffness. It folds into a connection the contacts near its nails
(within `NAIL.faceReach`), so that its faces' bearing is solved with it.

`split()` then turns each connection's force and moment into what its nails carry. A moment across
the nails tips the pieces onto the edge of their faces: the edge `M × d` points to, as far as both
pieces reach that way. The nails then pull out by the moment over that lever (prying:
T = along + |M| / reach).

**The finding (Epic 9, measured by Epic 5):** in Epic 9's gorge layout, a beaver carrying a beam broke
the nails. The layout:

- the pier beam nailed to the pier;
- the near span nailed into the rim's cap at its back end, and down into the pier beam at its tip,
  a lap 0.3 m long.

**The probes:**

| What was checked                                    | Result                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Is a carried beam amplified?                        | No: it bears less than the same beam lying there                                                                               |
| A plain span nailed onto stone at both ends         | Its ends read next to nothing; the stone carries it                                                                            |
| The lap's moment, empty-handed beaver 1.9 m out     | 288 N·m, near a hand calculation                                                                                               |
| The meter's prying edge                             | The span's tip, 0.038 m from the joint point: 7.1 kN of withdrawal, utilization 0.96, it broke                                 |
| Rapier's own contacts there                         | Bearing at the lap's _other_ edge, 0.26 m away (span-local x 1.301, impulses 2–4). The tip lifted 12 mm clear, with no impulse |
| The same lap with no nails at the cap end (no loop) | 0.12                                                                                                                           |

So the solve gave the lap's moment the opposite sign to the physics. In a statically indeterminate
loop (cap anchor → span → lap → pier beam → pier anchor), the least-energy split can't see how the
structure was strained as it was built: it was nailed while already resting under its own weight.
Joints to stone, in the probes, pivot on the right side.

## Decision

For a joint between two pieces of timber, the prying edge must be one its pieces actually press on.

- **The contacts.** The contacts folded into a connection in a step are kept (`bearings`), with their
  impulses.
- **When the solve's edge (`M × d`) has a contact:** nothing changes.
- **When it has none, but the pieces press on the opposite side of the nails:** the pieces pry
  about the furthest point they press at there. "Press" means 10 % or more of the strongest
  contact's impulse.
    - The lever is the distance to that point, up to `NAIL.faceReach`.
    - The moment's size stays what the solve gave; only the edge comes from the physics.
- **With no folded contacts:** the geometric rule stands as it was.
- **Joints into stone keep the geometric rule.** The probes measured them pivoting on the right side.
  Applied to them, the rule cracked the yard's underbuilt bridge at once:
    - the ute's front wheels knocked its anchored beams' ends for one tick;
    - the only contact that tick was behind the nails, 0.088 m away;
    - that read as 132 kN of withdrawal (utilization 16.6), an impact crack;
    - so the bridge broke after the 0.5 s floor, not after its 1.47–2.38 s of creaking.

## Alternatives

- **(b) The moment's sign from the joint's actual deformation** (its pieces' rotation from where
  they were nailed). More general, but it changes the solve itself. Parked.
- **(c) Leave it, and teach "don't nail a span down into an anchored pier beam."** Rejected: it would
  teach around a meter error.
- **Hysteresis on the edge across a few steps** (a wheel's one-tick knock ignored) was tried
  alongside. Once joints into stone were left out, nothing in the suite needed it: a run of one step
  passed the same. So it isn't there, untested.
- **The nails holding such a moment as a moment** (the meter's rule for a joint with no face to tip
  onto) was tried first. It read stricter than the faces do: the yard bridge's idle utilization 0.49
  against its 0.275 bound, creep and loose-load rows over their bounds. Rejected.

## Consequences

- **Epic 9's layout, every joint nailed 4:** holds a beaver carrying a beam out to 2.7 m. The lap
  reads 0.14; it broke before under an empty-handed beaver.
- **The gate:** a lap that really bears at its tip still breaks. That is a beam out past a
  cantilever, nailed onto its end, with a beaver walking out onto it (peak 1.09). So this isn't a
  weaker meter.
- **Unchanged:**
    - a plain span nailed at both ends onto stone (0.000);
    - the yard bridge, creep, loose-load and joints-sleep rows;
    - joints to stone.
- **A beam carried over each built crossing holds:**
    - D1's nailed culvert deck;
    - out on D2's crevasse cantilever;
    - the gorge's cantilevers and its lever.
    - Not the pier beam nailed once with loose spans: a beaver with a beam over the pier tips it, as
      before this change.
- Rows in `tests/unit/prying.test.ts`. The mutation (the old `split`) fails Epic 9's layout row.
