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
    - **It only ever lengthens the lever** (amended, #184). Where the contact behind the nails is
      nearer than the geometric edge ahead, the geometric lever stands. See the amendment below.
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
  passed the same. So it isn't there, untested. See the follow-up on the edge flickering below.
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
- Rows in `tests/unit/prying.test.ts`.
    - The mutation (the old `split`) fails Epic 9's layout row.
    - The gate row bounds how soon the lap gives way (the beaver under 1.6 m out; measured 1.37).
      A meter reading timber-to-timber withdrawal at 0.75 or 0.5 of itself has it give way at 1.86
      or 2.56 m, and fails it.

## Known limits and follow-ups

- **The edge flickers** (the Conductor's audit of #182). In the carried-beam-over-crossings row the
  rule fired 3,484 times in 3,307 separate runs: almost always for one step.
    - At one joint (the audit's "c1") the lever swung from 0.042 to 0.556 m on alternate steps:
      6.4 kN, over the nails' 6 kN, then 0.39 kN.
    - 2,965 of the firings shortened the lever rather than lengthened it. That is the mechanism of
      the yard bridge's spike (see Decision, joints into stone), here on timber.
    - Smoothing it is not free. Holding the long lever would hide an overloaded lap, and holding the
      short one is the spike. So it is a follow-up with a row of its own, not part of this change.
    - **The shortening half is closed** (the amendment below). What is left of #184 is the
      lengthening half: an edge that swings to the long side for a step.
- **The 10 % threshold (`BEARING_SHARE`) is untuned.** 0, 0.05, 0.2 and 0.5 all pass the suite.
  An absolute floor (an impulse below which a contact never counts as pressing) is worth trying
  with the follow-up above.
- **Not this rule's case: Epic 11's ladder deck** (plank ends nailed at both ends onto shared
  crosses, on a rope bridge). It tears because the deck acts as one rigid continuous beam fighting
  the cables' sag, with no contacts at the joints, so this rule never engages. The meter reads it
  correctly. It is recorded as a known case in Epic 11's rope ADR (ADR 0016); the tray deck ships.

## Amendment (#184): lengthen only

**The finding (Epic 10's crevasse playthrough, measured by Epic 5).** A layout of D2 tore its lap
under its builder alone, as the lap was being nailed:

- beam-9 a cantilever off the near rim, tipped down 0.2 m to its tip;
- beam-10 lapped 0.66 m onto that tip, rising to the far rim and nailed into it.

The two beams form a V and touch only at beam-10's end, just behind its nails. The solve's edge (the
tip side) had no contact, so the rule took the contact behind, 0.116 m away, as the lever. The
geometric lever was 0.556 m. Withdrawal read 4.2 kN instead of about 0.95, and the lap tore at 1.38
with 2 nails in. With the rule off, it held.

**The change.** The rule may lengthen the lever, never shorten it:
`reach = max(geometric, min(faceReach, far))`. The case it is for is a lever too short on the wrong
side (the gorge lap: 0.038 → 0.26 m). Shortening a long lever to one contact was never the intent:
it is the yard bridge's spike, and 2,965 of the audit's 3,484 flicker firings.

**Measured.**

- The row in `tests/unit/prying.test.ts`: the crevasse lap placed as it was, by setup, and nailed as
  it was. It holds at 0.37. With the shortening, it tears at 2.18, at both cell sizes.
- Epic 10's layouts on the playthrough: layout 4's lap no longer tears as it is nailed; layout 5's
  lap holds, and its stone anchor gives way near the far rim, as on the meter before ADR 0017.
- Unchanged: the gate row (the rule fires 0 times there), `UNDERBUILT_CREAK` (stone), Epic 9's
  layout (a lengthening), the full suite.
