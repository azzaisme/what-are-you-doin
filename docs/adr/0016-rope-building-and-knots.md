# ADR 0016 — Rope building: a tie tool, massless knots, shared stiffness and a rope list beside the nails

Status: accepted for PR A (Epic 11, issue #176; the Conductor approved the knots, the shared clamp, the cap and protocol 7) · Date: 2026-12-04

The number is provisional. If another epic lands an ADR 0016 first, this one is renumbered at merge.

## Context

The owner wants players to build suspension and cable-stayed bridges. They carry an unlimited rope
tool, used like nails, up to a global cap that netcode sets. The showpiece is a new 14–18 m crossing
in a later Valley area, which timber alone cannot span. Today the widest gap timber crosses without a
pier is the 4.4 m crevasse: two 3.2 m beams cantilevered, nailed three each, tips meeting. With the
gorge's mid-pier the limit is about 8 m.

Here is what exists. `src/sim/joints/rope.ts` `RopeSystem` provides straight, tension-only elastic
lines (T = kx + cx'). Each is tied body-to-body or body-to-ground and applied as equal and opposite
impulses before each step. Each snaps at `ROPE.strength` (10 kN). k is clamped to what a 60 Hz step
can follow: k ≤ m_eff (ring/dt)², with `ROPE.ring` 0.5. The stress meter balances each body's
momentum, so rope pull is an external load on nailed joints (`rope.test.ts` checks this to 5 %).
Only the winch uses ropes, and it syncs its rope as JSON in the presence field `wr`. That field came
in with protocol 5 (#86), not 6. Protocol 6 was the celebration's `vic` block.

Nothing in the game needs a rope to tie onto a rope yet. A main cable that drapes and carries
hangers does.

## Decision

### 1. The tool, on each control scheme

The rope is an innate tool on its own button, like the hammer. There is no inventory and no
held prop. It has two actions:

- **Tap** sends `ACTION_ROPE` (7).
- **Hold 0.5 s** sends `ACTION_ROPE_ALT` (8).

The client times the hold and sends the matching edge action, so commands stay stateless edges.
`sanitizeCommand` admits both when `ACTION_MAX` goes to 8.

|                          | Keyboard and mouse                   | Gamepad                               | Touch                                               |
| ------------------------ | ------------------------------------ | ------------------------------------- | --------------------------------------------------- |
| Rope (tap / hold)        | **X** (remappable; second slot free) | **D-pad left** (free; added to `PAD`) | new **Rope** button beside Nail (long press = hold) |
| Let go of a carried rope | Drop (**Q**), with empty hands       | Drop (**B**), with empty hands        | Drop button, with empty hands                       |

The rope is last in the action lists (`ACTIONS`, `PAD_ACTIONS`): a key used twice keeps its first
use when bindings load, so a player who had already put X or D-pad left on another action keeps it,
and the rope's default gives way. The touch button takes the free slot left of Nail, so the buttons
below keep their places. Guests may send both rope actions (the host's guest allowlist).

Aiming uses the nail's view ray from the eye, with the same reach (2.6 m). A rope end can tie to
three kinds of target:

- **A piece:** a dynamic, enabled, grabbable piece (beam, plank, log, skid, the dolly). The issue's
  "post" has no prop today, so a post is a stood-up beam.
- **The ground:** any static anchor surface (`pw.isAnchor`: terrain, rock, stone, stumps, the pier).
- **A player rope:** at the point on it nearest the view ray, within 0.15 m. This ties a knot (§2).

The flow:

1. **Tie the first end:** tap while aiming at a target. The rope pays out from the beaver's hand,
   drawn slack and pulling nothing. The prompt shows the length paid out, which is the furthest the
   hand has been from the tie, up to `ROPE.maxLength` 25 m (as the winch's). Walking past that
   drops the rope ("the rope runs out") and frees it.
2. **Tie the second end:** tap ties it **tight**, with length = distance now. Hold ties it
   **slack**, with length = the length paid out. So walking out further and coming back gives a
   chosen sag, which is the issue's slack option.
3. **Cut a rope:** with nothing carried, hold while aiming at a player rope. The winch's and hazards'
   ropes cannot be cut.
4. **Let go:** Drop with empty hands lets go of a carried rope, which frees it. Holding a piece,
   Drop drops the piece first (a solo builder can carry the rope on, tie the piece on and pick up
   the next).

Prompts follow `hammerHint` (src/ui/rope-hud.ts). For example: "X to tie a rope · hold X to cut",
"Rope out 6.2 m · X to tie it tight · hold X: slack · Q to let go", and refusals such as "no rope:
out of rope" (the cap), "can’t tie: the rope won’t reach", "too close", "not your rope". Pad prompts
name the binding ("D-pad ← to tie a rope"). Touch uses the button's label: "Rope", "Tie" while one
is carried, "Cut" when only a hold would do anything. Guests get the prompt in their HUD row as one
packed number (what a tap does, what a hold does, the length out).

Rejected: a grabbable rope coil like the axe. It ties up the hands that carry timber, so a solo
builder could not hold a plank and tie it.

### 2. Knots: a massless node solved to equilibrium (measured)

Tying onto a rope at a point splits that rope into two segments at a **knot**. The original rope
keeps its id for the first segment and a new id is used for the second, with its unstretched length
split in proportion. The new rope's end ties to the knot. A main cable is therefore a chain of
straight segments between hanger clamps, which is the issue's third option, and each clamp is a
knot.

The question that needed measuring is what a knot is physically. I measured three options in a
scratch rig: a 16 m span between ground anchors 4 m up, a 2 m design sag, and hangers holding 36 kg
blocks, the middle one 126 kg (a beaver plus a carried beam). Each row ran 20 s to settle, then 3 s
were measured.

| 7 hangers                                          | towers carry / total weight                      | mid drop                              | settled drift | ms/step  |
| -------------------------------------------------- | ------------------------------------------------ | ------------------------------------- | ------------- | -------- |
| A: knot = 1 kg body                                | 1561 / 3355 N (−54 %), still swinging at 8.9 m/s | 5.6 m                                 | 5.3 m         | 0.19     |
| A: knot = 10 kg body                               | 4033 / 3355 N (+20 %)                            | 3.9 m                                 | 7 mm          | 0.07     |
| **B: massless node, Newton-solved**                | **3359 / 3355 N (+0.1 %)**                       | **0.94 m**                            | **0.0 mm**    | **0.13** |
| C: no rope-rope ties (stays from towers to blocks) | 3345 / 3355 N                                    | 4.3 m (blocks swing under the towers) | 0.2 mm        | 0.03     |

| 31 hangers (0.5 m segments) | towers carry / total weight  | settled drift         | ms/step                       |
| --------------------------- | ---------------------------- | --------------------- | ----------------------------- |
| A, 1 kg                     | 2035 / 11831 N (−83 %)       | 6.0 m (never settles) | 0.25                          |
| A, 10 kg                    | 5283 / 11831 N (−55 %)       | 5.0 m (never settles) | 0.17                          |
| **B**                       | **11808 / 11831 N (−0.2 %)** | **1.2 mm**            | 0.66 (dense solve; see below) |

Why:

- **A fails** because the stability clamp sees the knot's tiny mass. Every rope on a light knot is
  clamped soft (a 1 kg knot allows 900 N/m), so the cable stretches metres and rings. A heavy knot
  is a fake weight on the cable. Each knot would also need a pooled entity in the fixed entity
  table, adding snapshot bytes and voxel draws.
- **C** is fine for cable-stayed layouts, where the deck takes the stays' horizontal pull. It cannot
  drape a main cable, so it can't build a suspension bridge.
- **B wins.** A knot has no mass and no inertia. Before each step, the host solves knot positions to
  static equilibrium against the body ends' positions now: a few Newton iterations, warm-started
  from last step, about 2 on average. The solve includes the rope's own weight lumped at the knots
  (12 mm manila, about 0.1 kg/m), so a slack cable drapes under its own weight and a knot whose
  ropes are all slack has a defined position. Only the ropes touching bodies apply impulses, with
  their tension computed from that solve. The rest goes into the ground, so momentum balances and
  the stress meter's path is unchanged. A rope tied to a body uses the same clamped k in the solve
  as in its impulse. The first prototype mixed the two and the towers read +44 %.

Production solve: the knots are solved per connected group, with a dense symmetric solve for groups
of up to 32 knots (`ROPE.maxGroupKnots`). The 31-knot dense solve above is the costly case. A
designed bridge is two separate cables of about 8 knots each, so two 24×24 solves. The cost row
gets a test: at most 0.3 ms/step for the PR B layout. All of this lives in `rope.ts`. No other
file under `src/sim/joints/` changes.

Untying a knot: cutting or snapping a segment removes it. A knot left with one rope frees that rope
too ("the loose end falls"), which can cascade. A knot left with two ropes stays as a kink, which
is harmless.

### 3. Stability with many ropes (`ROPE.ring`)

The clamp is per rope, but a body feels the sum of every rope on it, so the effective ring is
`ring·√n`. With the damping included, the symplectic step goes unstable above about 1.35. I measured
a 24 kg plank held by N short, pre-stretched ropes to ground, at 5–10 s:

| N ropes on one plank   | 2       | 4       | 8       | 12          | 16           | 24          |
| ---------------------- | ------- | ------- | ------- | ----------- | ------------ | ----------- |
| per-rope clamp (today) | settles | settles | settles | **4.3 m/s** | **16.8 m/s** | **13 snap** |
| shared clamp           | settles | settles | settles | settles     | settles      | settles     |

**Decision:** the clamp is shared among the ropes on a body. Each rope's k at a body end is at most
m_eff (ring/dt)² / n, where n counts that body's ropes of every owner. Knots have no mass, so they
don't count. A chain through a knot only softens the springs in series.

This also touches the winch. When both winch ropes hook the same dolly, each gets half its old
stiffness. The winch and works-winch rows are re-measured in PR A. If a row moves, it is reported,
not loosened.

**Closed structures:** a deck nailed into a frame and also hung adds no stress members. Ropes stay
external forces on the stress graph. The case Epic 5 is investigating, a span nailed at both ends,
gets measured rows in PR B: the deck nailed at both rims vs at one rim, plus the meter's moment. I'll
message Epic 5 before touching `stress.ts`, `graph.ts` or `joints.ts`. None of them is planned.

### 4. Netcode: a rope list beside the nails, sharing their reserve

Player ropes sync like nails, entry by entry, with acknowledgements. They form a second list in the
nail-sync section, which reuses `NailSyncEncoder`'s listings, generations, tombstones and staleness.
`NAIL_SYNC_VERSION` goes from 2 to 3. There is no new presence key.

| Field                                                                                                                                  | Bytes  |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| u16 id                                                                                                                                 | 2      |
| u16 end a, u16 end b: entity index 0..0x7fff · 0x8000\|k knot k · 0xfff0\|slot carried in a player's hand · 0xffff ground              | 4      |
| i16×3 tie point at a: mm in a's frame (±32 m); for the ground, world in 4 mm units (±131 m, as the codec); unused for a knot or a hand | 6      |
| i16×3 tie point at b                                                                                                                   | 6      |
| u16 length, mm (65 m)                                                                                                                  | 2      |
| u8 strain 0..2 (as nails)                                                                                                              | 1      |
| **Record**                                                                                                                             | **21** |

Strain changes cost 3 B each and tombstones 2 B, as for nails. The section header grows by 6 B, for
three more u16 counts.

**Cap:** `ROPE.maxTotal` is 64 player rope segments, carried ropes included, and `ROPE.maxKnots` is 48. The winch's and hazards' ropes are outside the cap. They keep their own channels.

A designed 16 m suspension bridge uses about 34 segments: 2 cables × 8 segments, 14 hangers and 4
backstays. That leaves half the cap for duo improvisation.

**Budget, against measured headroom.** Today's worst case is 4043 B of 4096 B (4032 B with both
winch ropes hooked). Every entity is moving, 160 nails are unacknowledged, eight players are on, and
the longest entity wait is 2 snapshots, which is the limit. The hard limit holds by construction,
because the snapshot fills what is left. The row at risk is the entity wait.

So ropes take **no new reserve**. Their pending records share `NAIL_RESERVE` (520 B per snapshot)
with the nails, and the must-sends keep their order: tombstones, then strain changes. The worst case
for the entities is unchanged **in the measured case**: ropes nobody has acknowledged yet, whose
records ride in the reserve.

**The limit (#181's audit):** the rope must-sends sit outside `NAIL_RESERVE`, as the nails' do
(`mustBytes` is taken from the entities' budget before they are encoded, nail-sync.ts and
session.ts). Once guests have acknowledged the ropes, a strain change on every one at once (a load
swung onto a hung deck) owes 64 × 3 = 192 B in that snapshot, and a mass cut up to 2 B a tombstone.
That comes on top of the nails' own worst (160 × 3 = 480 B of strain changes), and out of what the
entities have. It is not measured: the headroom harness has no guest that acknowledges. In such a snapshot fewer entity poses fit,
so some entities could wait past the 2-snapshot bound. The byte limit itself still holds, by
construction.

A full rope resync is 64 × 21 = 1344 B: 3 snapshots, 0.15 s. Together with 160 nails it is about 7
snapshots.

**Headroom rows added in PR A:**

- 160 nails plus 64 ropes, none acknowledged, everything moving, eight players. Asserts ≤ 4096 B
  and a longest wait ≤ 2 snapshots.
- Time to a full rope resync on a fresh guest.
- Encode time below 1 ms.

**Protocol 7.** Old guests can't read the new section, so `NET_PROTOCOL` goes from 6 to 7. Two tests
pin 6: `works-winch.test.ts:957` and `net-headroom.test.ts:575`. I'm asking the Conductor for the
bump before PR A.

**Guests run no physics.** They draw each rope from its record and the snapshot poses. Sag comes
from the length vs the span. Knots are re-solved locally with the same solver, for display only, so
guests need no knot positions on the wire. A carried rope is a record whose end is `0xfff0|slot`, so
guests draw it to that player's hand. The HUD slot gains a rope aim code, as the nail's
`nail`/`nailAt` do.

### 5. Rendering and sound

`src/render/rope-lines.ts` draws every player rope in one dynamic mesh (two crossed ribbons a
piece, eight pieces a rope), from the wire records and the snapshot poses, the same on host and
guests:

- **Taut:** straight.
- **Slack:** a parabola in the vertical plane for a little slack (L = d + 8s²/3d), blending to a rope
  hanging doubled (s = L/2) as its ends meet.
- **Knots:** settled by the renderer with the host's own solver (`settleKnots`, shared with
  `RopeSystem`), warm from frame to frame: drawn 4 mm from where the host's physics put it in the
  row.
- **Carried:** from its tied end to the carrier's hands, hanging a little.

Strain level 1 (creak) starts at T ≥ 0.6·strength and level 2 (groan) at T ≥ 0.85·strength. Both
tint the line (the nails' amber and red) and creak where the rope is as its strain rises. A snap is
the rope event's sound ("Snap! A rope parted"). The winch keeps its own straight renderer.

## Tests

**New in PR A:**

- `rope.test.ts` rows, each with a mutation:
    - shared clamp: 24 ropes stable; the per-rope clamp fails;
    - knot equilibrium: towers carry the total weight within 1 %; a stale-k mutation reads +44 %;
    - knot split and length conservation;
    - cascade untie;
    - snap at strength;
    - slack tie: length = paid out;
    - group cap and knot cap.
- A new `rope-tool.test.ts`: tie, carry, tie tight or slack, cut and let go by real input on each
  scheme's binding; the refusals; the cap; rope pull loading a nailed joint.
- Rope sync rows in `nail-sync.test.ts` and `bridge-online.test.ts`, plus the headroom rows above.
- An e2e test in `smoke.spec.ts`: Timber Yard, X ties a beam to a stump, the prompt text, and a
  guest seeing the rope. Plus the touch layout in `accessibility.spec.ts`.
- Timber Yard proof (`rope-yard.test.ts`): a deck of two planks nailed under two outriggers, hung
  in the creek gap on six ropes tied by input (a 2.4 m plank can't span the 2.6 m between the
  abutments). A beaver carrying a beam walks onto it; the ropes carry what it adds in the band
  `breaking.test.ts` holds a beaver's weight to on nailed beams (measured 104 %), and nothing parts.
  (A single 0.2 m plank hung by its edges rolls over under a standing beaver, whose weight is a
  metre above the ties: decks want outriggers, or hangers from above as in PR B.)

**Existing tests that change or must be rerun:**

| File                                                                                        | Change                                       |
| ------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `net-headroom.test.ts`, `works-winch.test.ts`                                               | protocol pin 6 → 7                           |
| `nail-sync.test.ts`                                                                         | section version 3, new list                  |
| `bindings.test.ts`                                                                          | new action defaults                          |
| `joints.test.ts`                                                                            | `ACTION_MAX` in the sanitize rows            |
| `winch.test.ts`, `works-winch.test.ts`, `dolly.test.ts`                                     | shared clamp; rerun, report any moved figure |
| `rope.test.ts`                                                                              | existing rows must hold                      |
| `bridge-online.test.ts`, `net-robust.test.ts`, `victory-net.test.ts`, `celebration.test.ts` | rerun; they use `NET_PROTOCOL − 1`           |
| `smoke.spec.ts`, `accessibility.spec.ts`, `split-screen.spec.ts`                            | new button, prompts and outlines             |

## Content (PR B): the ravine and its rope bridge

**Where (agreed with the Conductor and Epic 9):**

- A 16 m ravine across the climb, rims at u 129.5 and 145.5. It is part of stage 6, not a new stage;
  the stage starts at u 125 and its objective says to rope-bridge the ravine. It is in `CHANNELS`,
  so terrain cutting, safe ground and lost-in-gap come with it. Its bed is 4 m down.
- The works moved to make room: the hall's near face is at t ≥ 9, the tanks moved, the pipe run went.
- The bridge's line is t 1.1, where the road (bending past u 140) meets the far rim. A rock pillar
  stands 2 m behind each rim, 2.9 m either side of the line: anchors for the cables, clear of the road.
- Feet-only ramps down each wall and a path over the bed (`ravine-ramps`, a detour): how a beaver
  walks a rope's end over before there is a bridge. The bucket can't be held on a ramp.
- The ravine's own pile: the sawmill's 4 spare beams and 15 spare planks, plus 3 planks of its own
  (`RAVINE_PLANKS`: 3 more entities, measured within the headroom).

**The designed bridge** (tests/unit/ravine-helpers.ts `ravineBridge`):

- a nailed cantilever from each rim, 1.2 m out, so the deck meets each rim flat;
- the walkway, two planks wide, lapped under the near tip and over the far one: six bays, each
  two planks nailed (4 nails each) to a cross plank under their near end. The cross plank hangs from
  its tips, 2.2 m apart, so a bay doesn't roll; the planks' far ends hang from the cable on the
  other side (crossed, so the two pull each other in, not apart);
- two main cables rock to rock, 1.8 m of sag, tied short by what the deck's weight stretches them,
  knotted over each joint. 54 nails, 36 ropes, 12 knots;
- built level on props; the props go; the hangers are taken up a little at a time until the deck is
  back where it was built (under its weight the cables swing in and stretch, and it sank about 1 m
  in the middle), as a builder shortens a rope that hangs low.

**What didn't work, and why:**

- _One plank wide:_ it rolled and slid a few cm under a walker, who walked off its 0.2 m. It is kept
  as a reported row.
- _A ladder_ (both lines nailed to cross planks shared at every joint) is **a known case: it tears
  while settling, and the meter is right.** Nailed at both ends onto shared crosses, the planks make
  one stiff 13.6 m beam (Rapier's joints are rigid), which has to follow the cables' uneven sag on
  stretchy hangers. Each joint carries that bending, up to 1.25 kN·m, through a lever of about 3 cm
  (the plank end's 5 cm on its cross plank), so it reads as 12–36 kN of pull. Epic 5 traced it
  (no folded contacts, so ADR 0017's prying rule doesn't apply) and the Conductor ruled no meter
  change. Measured on the same set-up:

    | Deck                                           | Nails        | Joints broken while settling                                         |
    | ---------------------------------------------- | ------------ | -------------------------------------------------------------------- |
    | Ladder, plank ends nailed at both ends         | 54 (38 torn) | 19                                                                   |
    | Ladder, plank ends nailed at the near end only | 34           | 2 (a cross nailed on one side of its middle, turning in the take-up) |
    | Tray (shipped)                                 | 54           | 0 (settled peak utilization 0.07)                                    |

    Real rope bridges lash their planks instead of nailing them into one beam. Here the rule is no
    nailed joint between bays and no nailed loop. For a ladder look, nail each plank at one end only
    and let the other rest (and nail each cross on both sides of its middle).

- _Narrow hangers at the planks' ends:_ the bays rolled. _Hangers to the same side:_ the two planks
  of a bay splayed apart.
- _Camber:_ superseded by taking the hangers up; it bent the deck against its nails.

**Measured (rows in tests/unit/ravine.test.ts, 10 cm tier):** see the PR. Solo by input crosses 5 of
5 with the bucket. **Duo** (two beavers 1.5 m apart, both on the bridge at once) stays a reported row:
the owner's call is **one beaver at a time**. It crossed 3 of 3 once the step-up (#180) and ADR 0017
landed (0 to 1 of 3 before, on the same layout), and 2 of 3 since the meter's prying rule only
lengthens the lever (#184: in one run a bay's 2 nails break and it drops). The main cables give
0.5–0.7 m under one beaver, so two walking close set the deck bouncing. In co-op, the first time a second beaver stands on a
rope-hung deck (a body nailed into a group a player's rope is tied to) while another is on one, the
hint "The rope bridge takes one beaver at a time: wait for the other to cross." is shown once a run
(LabSim's `ROPE_BRIDGE_TEXT`). Solo never shows it. What the feet are on comes from
`PhysicsWorld.feetOn`, the feet's ball, not `Rig.standing`'s ray: the ray drops through the 1 cm seam
between the walkway's two lines, so a beaver on the centre line read as on nothing.

## Consequences

- Rope-to-rope ties cost no entities, snapshot bytes or knot traffic. Guests re-solve the knots for
  display.
- The shared clamp makes heavily roped pieces softer, which is honest for a 60 Hz explicit step. A
  piece with many ropes stretches a little more instead of exploding. The double-hooked winch
  changes slightly.
- The worst-case net message is unchanged. Ropes and nails share one reserve, so a big rope resync
  slows nail streaming, and the reverse.
- The protocol goes to 7.
- Ropes stay straight between ties and never wrap. Cargo straps (#44) are out of scope.
