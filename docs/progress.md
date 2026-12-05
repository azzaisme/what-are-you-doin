# Progress log

## The ravine and its rope bridge (2026-12-04, Epic 11, #176, PR B)

Stage 6 now starts at u 125 with a 16 m ravine across the road (rims at u 129.5 and 145.5), too wide
for timber: the objective says to rope-bridge it, then bridge the crevasse. Rock pillars behind each
rim anchor the cables; feet-only ramps down each wall and over the bed carry a rope's end across
before there is a bridge; its pile is the sawmill's spares and 3 planks of its own (163 entities,
within the headroom). The works' hall and tanks moved to make room.

- **The designed bridge** (ADR 0016): nailed cantilevers from each rim; a walkway two planks wide in
  six independent bays, each nailed to a cross plank hung from its tips, its far ends on crossed
  hangers; two main cables rock to rock; the hangers taken up after the props go.
- **Measured, by input:** solo with the bucket 5 of 5 (deck at most 0.40 m below the rim, at most
  4.85 kN of tension, nothing breaks); duo 2 of 3 as a reported row; timber alone and one cable cut
  both fail, as they should; Epic 5's meter peaks at 0.64 crossing it.
- **One beaver at a time (the owner's call):** in co-op, the first time a second beaver steps onto
  the rope deck while another is on it, a hint says "The rope bridge takes one beaver at a time: wait
  for the other to cross." It shows once a run, and never solo.
- **Known case:** nailing the walkway into one ladder tears it while settling (38 of 54 nails): the
  meter is right, and the bays stay lashed apart.

## Release playthroughs: the whole Valley by input, every crossing built and nailed (2026-12-04, Epic 10, #105a)

`tests/unit/playthrough.test.ts` plays the Valley solo from the spawn to the flower in one simulation,
with the hazards on, by input alone. Every crossing is now built by input; nothing is placed.

- **The culvert:** two long beams on its headwall seats (as before).
- **The gorge** (`gorgeByInput`, valley-play.ts), alone from the near rim, a chain of three beams, each
  nailed:
    - a cantilever 2.55 m out, nailed to the rock with 4 nails half a metre apart;
    - the pier beam, laid from its tip with its end 0.3 m onto the tip, nailed into the tip (3) and to
      the pier (4);
    - a beam from the pier beam's far end onto the far rim, nailed into the pier beam (3).
    - Measured on the way there: 3 nails close together let the cantilever go under a beaver carrying
      a beam at its tip; without the pier nails, the pier beam turns off the tip when the far beam is
      laid. Nailed, the river's surge (#179) has nothing loose to sweep.
- **The Works** by its winch, as Epic 9's own solo route plays it. Its actor and steps moved, unchanged,
  from works-winch.test.ts into `tests/unit/works-play.ts`, which both tests use.
- **The crevasse** (`crevasseTwoCantilevers`), as Epic 5 designed it (#54 D2), alone:
    - beam-9 off the near rim, its tip at the middle, 4 nails half a metre apart;
    - beam-10 carried round over the crevasse's boulders (t 10) to the far bank, taken again by its
      far end, and laid off the far rim, its tip meeting beam-9's (5 cm apart), 4 nails;
    - the bucket walks over them at a walk with no creak or break (the test asserts it). The bucket goes
      up onto the near cantilever's back end on the controller's step-up (#180).
    - Measured on the way there: a single cantilever with a beam lapped onto its tip tore at its
      anchor or its lap under a beaver with the bucket, in every layout tried, with or without #182's
      meter, once the surge (#179) had shifted the run's timeline.
- **Setting the bucket down:** every set-down now eases into its stop over the last 1.2 m and waits for
  the bucket to hang still (under 10 degrees, turning slower than 0.3 rad/s, 3 s at most, logged if
  reached). Stopped dead and set down half a second later, it swung to 39-41 degrees: just under the
  spill angle before the surge, just over it after, at the Mountain Approach flag.
- **One run:** 919 s of game time, no falls, 8.7 L poured on the flower; the same at 5 and 10 cm. By
  stage: Timber Yard 34 s, Shallow Creek 91 s, Forest Road 209 s, Gorge 219 s, Old Industrial Works
  74 s (the crate stair took 57 s), Mountain Approach 248 s (0.04 L lost; at its flag the bucket was
  still swinging after the 3 s wait), Flower Summit 43 s. Each stage's ceiling is 1.25 times its
  measured time.

## The gorge rebuilt alone after a surge, and the mountain fog moved up for the ravine (2026-12-04, Epic 9, #88 follow-ups)

- **A lone beaver can now rebuild the gorge after a surge, all by input.** This lifts #179's known limit, now that Epic 5's fix for how nailed laps pry (#182, ADR 0017) is in. In the one-nail layout that lost both its spans:
    - The beaver fetches the near span from the washup and lays it from the near cap 0.25 m onto the pier beam's end.
    - It nails it down, 4 nails into the cap at its back end and 4 into the pier beam at its tip, then walks out onto the pier beam and adds 3 nails into the pier.
    - Back on the bank it fetches the far span, carries it out over the near span and lays it: 0.37 m onto the pier beam's far end and 0.43 m onto the far cap.
    - All 12 nails held under the beaver carrying the 36 kg span, and the bucket was carried over with no falls.
- **What does the holding:** the near span's own nails.
    - With them left out (that run also left out the pier nails), the near span and pier beam ended in the gorge, the pier beam's one nail given. It likely gave before the far span was even fetched, as the beaver walked out on the lone span.
    - With the near span nailed but no extra pier nails, it still held (9 nails). The pier nails add margin, as Epic 5 recommends.
    - The nails need a fairly steep view (within about 35° of square). From 0.85 m behind the near span's back end every blow glanced off, so the beaver stands 0.45 m behind it. The tip nails are driven from 0.9 m short of the tip (0.69–0.85 m from each spot), because nearer, the lone span's tip end sinks under the beaver.
- **The mountain fog starts at u 149 now (it was 138)**, past the far bank of Epic 11's planned ravine (about u 129.5–145.5), so a fog bank never hides the rope tie-offs.
    - The fog walk test starts at u 149.5 and still walks to u 166 by the edge posts. Its in-fog check point moved from u 150 to 156.
    - The first icy pitch (u 150–162) is still under the fog, as before.
    - The browser weather spec's fog stop moved from u 148 to 149.5, just inside the zone. At 148 its two full-fog tests waited for fog that never came, and timed out.
- **Tests:** `tests/unit/gorge-surge.test.ts`'s rebuild row now does the whole rebuild by input, with nothing laid as set-up but the bridge before the surge. (For the carry, the set-up also sets the bucket down on the road short of the near rim and puts the beaver back behind it, as every carry row does.) `valley-weather.test.ts` follows the fog's new start. Both pass in both tiers.

## The rope tool: tie, walk out, tie tight or slack; knots; ropes on the wire (2026-12-04, Epic 11, #176, NET_PROTOCOL 7)

Players carry rope as they carry nails: **X** (D-pad left, a Rope button on touch) ties a rope's first end to a piece, anchor ground or a player rope, and it pays out as the beaver walks. A tap ties the other end tight, and a hold ties it slack at the length paid out. A hold on a player rope cuts it. With empty hands, Drop lets go of a carried rope. Design: `docs/adr/0016-rope-building-and-knots.md`.

- **Knots** are massless points solved to equilibrium each step (Newton per group), carrying the rope's own weight. Tying onto a rope splits it there, so a main cable is a chain of segments between hanger knots. A 16 m cable with seven hangers and 126 kg at midspan: the towers carry 3365 N of 3371 N and it settles still. Small knot bodies were measured too: the stiffness limit saw their mass, and the cables stretched metres and never settled.
- **Many ropes on one piece:** the 60 Hz stiffness limit is now shared among a body's ropes. Each rope held to the limit on its own, a plank with 12 or more short ropes rang apart (4–17 m/s; 24 ropes snapped 13). Shared, it is still with 2 to 24. Two ropes on one body (both winches on the dolly) now stretch twice as far: 37.3 mm instead of 18.9 mm, with 583 N held instead of 586 N of 589 N. The winch, works-winch and dolly rows log the same figures as before.
- **On the wire:** player ropes are a second list in the nail section (21-byte records, acknowledged one by one, sharing the nails' reserve). Worst case with 64 ropes and 160 nails, everything moving, eight players: **4032 B**, longest wait 2 snapshots. A late joiner has every rope and nail after 7 snapshots (350 ms). Guests draw the ropes and settle the knots themselves; in the row a knot is drawn 4 mm from where the host's physics put it.
- **Timber Yard:** a deck of two planks under two outriggers, hung in the creek gap on six ropes tied by input. A beaver carrying a beam walks onto it, and the ropes take what it adds (104 %, in `breaking.test.ts`'s band). A single plank hung by its edges rolled over under a standing beaver.

## The gorge surges: the works' outfall sweeps loose timber off the crossing (2026-12-04, Epic 9, #88)

The last missing piece of #88, river flow changes: the gorge now has a hazard of its own. The owner
ruled that the surge sweeps any unheld piece that isn't nailed, and that nailed pieces hold.

- **How it plays:**
    - Leave a loose piece resting over the gorge for 3 s and, a few seconds later, the works' outfall
      (the waterfall in the far wall) rumbles: "the gorge is about to surge. Nail the timber down,
      or get it off the gap!" Spray builds at the outfall.
    - 8 s later the surge comes: for 4 s, water runs down the gorge past the crossing and bears
      timber up and downstream. Spray is thrown up over the crossing.
    - Loose timber over the gap goes. Nailed timber stays. Beavers aren't pushed, and neither is the
      bucket or anything held.
    - A bridge nailed into the ground throughout (the rims' caps or the pier) brings no surge at all,
      so it doesn't spend the hazards' turn. A loose piece on it, or a loose beam jammed in it, does
      bring one: the loose piece goes, the jammed beam holds, and the nailed work holds.
    - What it sweeps into the gorge is left on the near bank, downstream of the road, so a surge
      costs time, never the run. Pieces nailed together are washed up together, still nailed.
    - It takes its turn with the other hazards: none in the first 20 s, one hazard at a time, a quiet
      spell after each, at most twice a run, and not once the bucket is over.
- **Measured at the gorge** (bridges laid and nailed as set-up, as Epic 5's tests lay them; the beaver walks up by input; the surge comes by itself):

| bridge                                                                                   | what the surge did                                                                                                            | nails' peak load (1 = break) |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| a lone loose beam on the pier                                                            | swept, left on the near bank                                                                                                  | –                            |
| Epic 5's cantilevers, 3 nails each, the pier beam loose between their tips               | all held                                                                                                                      | 0.22 (0.08 before)           |
| the same with 2 nails each                                                               | all held                                                                                                                      | 0.38 (0.12 before)           |
| the same with no nails                                                                   | all three swept, left on the near bank                                                                                        | –                            |
| the lever: a span nailed into the loose pier beam, the other span loose                  | all swept (the pier beam isn't fastened to anything); no nail gave to the push (the 4.6 m fall into the gorge can break them) | –                            |
| Epic 5's cantilevers all nailed, the pier beam nailed to the pier (#175)                 | no surge for it alone; with a loose plank laid on it, the plank was swept and all the bridge held (≤ 3 mm)                    | 0.17                         |
| the lever all nailed: the pier beam to the pier, both spans into it                      | no surge for it alone; with a loose plank on it, the plank was swept and all the lever held (≤ 11 mm)                         | 0.24                         |
| the pier beam nailed once, the spans loose 0.3 m onto its ends (the layout that crosses) | both spans swept and washed up; the pier beam stayed                                                                          | –                            |

- **A loose beam jammed between nailed work counts as held** (the Conductor's ruling: nails hold
  first). In Epic 5's layout the pier beam is wedged between the two cantilevers' tips, and the
  wedge holds it far harder than its weight does. Pushing hard enough to free it costs the nails:
    - at 9 m/s² the 2-nail cantilevers reach 1.02 of their break;
    - at 15 the 3-nail ones reach 0.84, and 2-nail ones break and are swept away.
      The push is 5 m/s² downstream with 6.5 m/s² of lift, which sweeps every free loose piece.
- **Fixed on the way, for the creek's flood too:** moving a piece with the physics' `place()`
  unfastens its nails (that's how recovery works). The first surge washup tore the lever's nailed
  pair apart that way, and the creek flood's washup had always done the same, quietly un-nailing any
  bridge a player had nailed across the creek. Both washups now move a nailed group together, as it
  lies (`src/sim/washup.ts`).
    - Each lot (a piece alone, or a nailed group) goes to the first spot where it clears whatever is
      already put down or lying there, so nothing lands inside anything else. A group sits with its
      lowest point where a lone piece's would be. The gorge has two rows of four spots.
    - A pair nailed one on the other and a lone beam, washed up together: the lone beam went to the
      second row, clear of the pair. One tick on and 2 s on, nothing sank into anything. (Placed
      without the clearance check, the lone beam started 0.115 m inside the pair.)
    - The flood now leaves alone anything held and any group nailed into the ground, as the surge
      does. Loose, unheld pieces wash up as before.
    - Played by input in the Timber Yard: a beaver walks out onto the bridge's two beams and nails a
      plank across them, two nails into each. The flood takes all three and leaves them on the bank,
      still nailed, the beams 0.206 m apart (0.207 before).
    - With one nail per beam, one nail broke while the bridge tumbled in the current, before the
      washup. That's the flood's force, not the washup.
- **Rebuilt after a surge, by input:** after the one-nail layout lost both spans, a beaver fetched
  both from the washup and laid the near one from the cap 0.28 m onto the pier beam's end, all by
  input. The far span was then laid as set-up, and the bucket was carried over by input with no
  falls.
- **Known limit: a solo beaver can't yet rebuild the one-nail layout after a surge.**
    - With only the near span back, the pier beam tips on its narrow pier as the beaver walks out
      (it fell at u 83), and standing still to nail broke the pier beam's single nail.
    - Nailing the near span down first, at its back end into the cap and its tip into the pier beam,
      lets an empty-handed beaver walk out. But a third nail at each end was refused (2 each), and
      carrying the 36 kg far span out along it broke the nails, 5 down to 0.
    - The solo gorge's far span was already out of reach (#54), so this doesn't newly block a solo
      run. The Conductor has sent the "carrying timber over your own bridge breaks it" finding to
      Epic 5 to investigate.
    - A two-player rebuild isn't cheap here: the lone span tips before a second beaver can get out
      onto the pier beam to help.
- **Online:** the surge's phase rides in the hazard state the host already sends. An older host
  sends none, which reads as no surge, so the protocol stays at 6. A guest saw tell, push, recede,
  gone.
- **Code:** a new module, `src/sim/hazard-surge.ts`. Small hooks in the director (`hazards.ts`), the
  Valley's hazard data, the rumble (`game-audio.ts`), and the spray (`particles.ts`, `main.ts`).
- **Tests** (`tests/unit/gorge-surge.test.ts`, 15 rows; the beaver walks by input; the surge comes
  by itself):
    - level data;
    - the lone beam swept and washed up;
    - the jammed pier beam held with 3 and with 2 nails, the nails at or under 0.5;
    - the no-nail layout swept;
    - the lever, loose and all nailed; layout (1) all nailed; the one-nail layout's spans swept;
    - the washup moving a nailed group together, clear of what is put down there, and nothing sunk
      into anything one tick and 2 s on;
    - a tilted group washed up by its lowest point;
    - the rebuild after a surge (above);
    - nothing comes with nothing over the gap, and none in the quiet start;
    - determinism;
    - online.
- **Mutations, each failing its rows:**
    - no push (the three swept rows fail);
    - nailed groups moved with `place()` (the lever's nails go; and in the flood row, the plank's);
    - the phase not sent to guests;
    - the trigger not needing a piece over the gap;
    - the surge ignoring the director's budget;
    - the washup without its clearance check (a lot put down 0.115 m into another);
    - a group placed by its lowest middle (its lowest point 0.07 m under the floor);
    - the trigger counting nailed-down bridges (a surge came for one).

## The water cameras share the sun's shadows (2026-12-04, Epic 10, #24)

The engine Water script renders the scene again from a reflection camera and, on High, from a refraction camera. PlayCanvas gave each of them its own sun shadow cascades, fitted to that camera, so the cascades were drawn two or three times a frame. `src/render/water-shadows.ts` now drops the water cameras from the shadow passes and has them sample the cascades of the camera they mirror. They render before that camera, so they sample its shadow map from the frame before.

- It relies on engine internals (`renderer.culler.collectDirectionalShadowLights` and its `cameraDirShadowLights` map, `Light.getRenderData`, and the Water instance's camera fields). It is pinned to PlayCanvas 2.24.x. On another minor version, or with an internal missing, it logs once and keeps the engine default. **An engine upgrade must re-verify the hook** (ADR 0003, addendum). A unit test fails on a new minor version until that is done.
- Sharing is off with more than one view. The shadow map, its palette and cascade distances belong to the light, which draws them again for each player's camera, so the water would sample whichever view drew last. In split screen the water reflects the sky and has no refraction anyway, and the quality setting no longer turns the planar water back on there (`applyWater` now respects split screen; that was a bug before this change).
- For a frame that begins with the light having no shadow map (a cascade count, resolution or shadow type change destroys it), the water cameras draw their own, as in the engine default, rather than sample the blank map the engine's culler makes in its place. The hook reads the map before the culler's collect, which makes it again.
- The hook installs once at a time, and `dispose()` removes it.
- `?planarShadows=engine` is kept as a debugging escape hatch: it switches sharing off.

**Measured** (base 9871c47 against this branch, Valley, 1280×720, SwiftShader; frame times are software GL, so only the ratio means anything):

| Spot       | Draws: before → after | Water cameras' shadow draws before | Frame median (ms): before → after |
| ---------- | --------------------- | ---------------------------------- | --------------------------------- |
| High start | 2,320 → 1,166         | 1,154 (15.0 M triangles)           | 3,040 → 1,936                     |
| High gorge | 1,557 → 785           | 772 (13.9 M)                       | 2,170 → 1,297                     |
| High works | 1,410 → 680           | 730 (10.3 M)                       | 1,996 → 1,344                     |
| Low start  | 1,083 → 762           | 323 (3.4 M)                        | 1,141 → 935                       |
| Low gorge  | 620 → 439             | 181 (3.0 M)                        | 787 → 685                         |
| Low works  | 616 → 403             | 213 (1.6 M)                        | 641 → 573                         |

The water cameras' own draws and the main camera's draws are unchanged; the main camera's shadow draws are unchanged or up to 2 more (Low start 323 → 325).

**Pixel gate** (`scripts/verify-pixels-24.json`, 10 frames, including a two-player split-screen Valley): 7 frames are byte-exact. One of them is the split-screen frame, which says nothing about sharing: in split screen the water has no planar cameras. Three differ, all on the water's reflection: lab-0 by 17 pixels (at most 2 levels), lab-1 by 160 pixels (at most 4) and valley-0 by 2 pixels (at most 2). None of those pixels is outside the water: captured with the water hidden (`--no-water`), the two builds match exactly. Crops are in `docs/screenshots/water-shadows/`. A rejected prototype that gave the water cameras no shadows at all changed tens of thousands of pixels, some outside the water.

**Tests:** `tests/unit/water-shadows.test.ts` covers the mapping, the fallbacks and the real engine's internals. A browser test (smoke.spec.ts, "the water cameras draw no shadow pass") counts shadow passes per camera on the real renderer: 15 for each water camera with sharing off, 0 with it on, and 15 for the main camera; with sharing on, the water cameras get the main camera's shadow render data. In two-player split screen, after the quality is set to High, the water still reflects the sky; with the planar reflection forced on, the reflection camera draws its own 15 passes and keeps its own shadow data, beside 15 for each player's camera. After a shadow resolution change in one view, the water cameras draw their own 3 passes in the next frame and none in the frame after.

## Steam desktop packaging evaluated: an Electron wrapper, if the owner wants Steam (2026-12-04, Epic 10, #106)

**Docs only.** `docs/adr/0015-steam-desktop-packaging.md` (status: proposed) compares Electron, Tauri and NW.js for a Steam build of the unchanged web game. It recommends Electron: one bundled Chromium on Windows, macOS and SteamOS, the engine our browser tests run, where Tauri would put the game on WebKitGTK on the Deck.

- The build is served from a custom protocol, because the voxel worker is a module worker and Chromium won't run those from `file://`.
- Input goes through the Gamepad API and a Steam Input default configuration.
- Online play is unchanged: desktop and itch.io players can meet.
- Steamworks comes second: the overlay is fragile from Electron, while Steam lobbies and relays would fix ADR 0012's NAT gap.

**Measured:** only the web build's size, 15 MB (5.4 MB gzipped), which Electron grows to over 100 MB per platform. **Not measured:** any desktop or Steam Deck frame time; the ADR lists the Deck measurement to do first. **For the owner:** whether to go to Steam at all ($100 Steam Direct fee per app, recoupable).

## The Works after its audit: steps the bucket can't climb, and the hook at the skid's end (2026-12-04, Epic 9, #86)

The independent audit of the works winch found one real hole, and I fixed it. It also found two
easy player mistakes and two weak spots in the tests.

- **The hole: the bucket could go up the operator's steps without the winch.**
    - The old steps' risers were 0.27 m, under the 0.32 m a beaver steps up without hopping.
    - The auditor sprinted at them holding the full bucket and reached the upper yard in 370 ticks
      with 2.24 L, and the flag counted it.
    - **Fix:** two treads instead of three. Every riser is now **0.469 m**: from the yard onto the
      first tread, from tread to tread, and from the last tread onto the coping. Each one needs a
      hop, and no beaver hops with the bucket.
    - **New guard test:** 84 runs holding the bucket. They come at the steps from −30° to +30°,
      weaving (none, mild, strong), sprinting or walking, with and without jump presses. The
      highest any of them got was **0.039 m** over the yard floor. None even got onto the first
      tread, whose top is at 0.595 m.
    - With the old step heights put back, the guard fails on its first run: the beaver got to
      0.93 m holding the bucket.
    - An empty-handed beaver still hops up the steps. A bucket let go over either tread still tips
      off, empty.
- **Hooking the skid in its middle:** the hauled skid used to lean at 57°, steeper than a beaver
  climbs (50°), with no way to fix it short of restarting.
    - The hook now always goes in at the skid's nearer end, wherever you aim along it.
    - Aimed at the middle by input, it goes in 1.4 m out at the wall-side end, and the ramp comes to
      rest at 33.9°, the same as a hook at the end.
    - With that rule taken out, the middle-hooked skid never gets its end over the wall.
- **Two test gaps:**
    - _A beaver carrying one winch's hook grabs at another winch:_ the grab must go to the hook
      they carry. In the Valley the two winches are further apart than a hook's 25 m rope reaches,
      so this can't happen there. The test uses a copy of the Valley with a second winch set down in
      the lower yard. The other winch hands out no second hook and isn't cranked. With the routing
      broken, the test fails.
    - _Restart level puts the hook back down:_ hooked and half cranked, then restarted, the hook
      lies lowered again, no rope is out, and the skid is back where it lay. A beaver takes the
      hook there again by input.
    - The auditor's other surviving mutation was in `Winch.reset()`. Nothing ever called it: a
      restart builds the winches afresh. I removed it. Breaking the restart's own path fails the new
      test.
- **Things the audit measured that players should know:**
    - Two beavers gripping the skid together _can_ drag it: 3.5 m in 3 s. One can't.
    - The ramp's angle is only the same every time when the skid is hooked at its wall-side end.
      After a far-end hook or an early pawl lift, re-hooking the wall-side end and cranking again
      gives 34°.
    - Both are the auditor's numbers. I didn't add tests for them.
- **The pace, measured again by input** (the old crate stair took 2,386 ticks):
    - Alone: 3,704 ticks (1.55×; was 3,767). The steps take 431 ticks instead of 490.
    - As a pair: 3,246 ticks (1.36×).
    - Cranking: 290 ticks either way.
- **Merged epics-part-3 at 4e1fa80 (#167):**
    - #167's new "set down on one crate stack, it can't be taken from the other" test now builds
      its own crate stacks, because the Valley has no crates any more. Its checks are unchanged.
      With the ground check switched off in lab-sim, it fails ("taken from the other stack").
    - The friction census is recounted: six crates fewer, and the skid, the hoist's seven pieces
      and two steps more.

## The Works: a winch hauls a loading skid up the wall as a ramp (2026-12-03, Epic 9, #86)

The Old Industrial Works now has its own tool: a hoist on a frame over the retaining wall's lip. The
owner picked this as the area's only way up for the bucket, so the six crates are gone.

- **How it plays:**
    - A loading skid lies in the lower yard: 130 kg, 3.2 × 1.2 m. One beaver can't drag it: pulled by
      one grip for 3 s, it moved 0.000 m.
    - The hoist's hook lies lowered in the lower yard, by the skid. Take it there and hook the skid's
      end. Up on the wall, crank: the end rides up the wall's face.
    - The hoist cranks to a stop, with the skid's end just over the lip. Lift the pawl (Q): the rope
      runs free and the skid rests on the coping on its own, a 34° ramp. In 5 s at rest it moved less
      than 1 cm.
    - Beavers carry the bucket up the ramp. The character climbs slopes up to 50°.
    - The ratchet holds while you stop cranking and walk away. At the stop, cranking on winds in
      nothing more.
- **The operator's way up:** three iron steps beside the hoist's lane, each a hop of 0.45 m.
    - An empty-handed beaver hops up them.
    - No beaver can hop while carrying the bucket, so it can't go up them.
    - Their treads slope out at 35°. A bucket let go over any tread tips off it, upside down on the
      yard floor and empty, so the old "set it down and lift it from the top" trick is gone.
- **What I tried first, measured:**
    - A low drum set back from the edge: the skid's end jammed under the coping's 0.1 m overhang at
      the gearing's full 3.9 kN.
    - Leaving the skid hanging on the rope: it swayed under a walking beaver, who drifted off its side.
    - A skid 0.7 m wide was too narrow for a beaver 0.6 m across.
    - The faster crank with no stop: how far the end overshot the lip varied, and the ramp rested
      anywhere from 35° to 42°. At 42° a beaver with the bucket couldn't get up in time. The stop
      makes it 34° every time.
- **The pace (the owner's ruling):** the first version took about 3× as long as the crates had, so
  the hook now starts lowered (no climb up first to fetch it), and the hoist cranks at 1.0 m/s
  instead of the hand winch's 0.25. Times, by input, from the stage start, carrying the bucket to the
  flag:

| route                                                                 | ticks, first version   | ticks now   | litres at the flag |
| --------------------------------------------------------------------- | ---------------------- | ----------- | ------------------ |
| the old crate stair, alone (before the crates went: the fairness bar) | 2,386                  |             | 9.90               |
| the winch, alone                                                      | 7,445 (1,168 cranking) | 3,767 (290) | 10.00              |
| the winch, as a pair (one below, one cranking, at the same time)      | 6,525                  | 3,244       | 10.00              |

- **Now 1.58× the crate time alone and 1.36× as a pair.** Alone, the ticks go on carrying the bucket
  over to the Works and setting it down (1,066), hooking (410), the steps (490), cranking with the
  walk to the crank (525), down the ramp and picking it up (387), up the ramp (566), and to the flag
  (323). The tests set ceilings 25% over: 4,700 and 4,050 ticks, and 360 for the crank itself.
- **Code:**
    - Levels can now have several winches (`LevelDef.winches`). The Valley has the Timber Yard's and
      the works hoist. A beaver carries one hook at a time.
    - A winch can have a taller drum (`drumHeight`), a hook lying lowered at the start (`hookRest`),
      its own crank speed (`windSpeed`) and a stop (`minLength`).
    - **Online (NET_PROTOCOL 5):** the host sends every winch's rope, as a list in the level's order,
      whenever one changes. A lowered hook goes as its own short form. Guests draw both ropes. A
      guest of protocol 4 isn't seated. The host's state stays inside the room's 4 KiB with both
      ropes out, each hooked into the dolly (the widest index on the wire): 4,043 UTF-8 bytes at the
      very worst (every entity moving, 160 nails, eight players).
    - Played online by input both ways round, a guest cranking or a guest hooking: 290 ticks of
      cranking either way. The guest sees the works hook lying lowered, then hooked into the skid
      while the yard rope stays on its drum, then back on the drum once the pawl is lifted.
- **Don't stand on the skid while it's hauled:** a beaver standing on it rides up with it, and its
  weight pins the skid's end under the coping's lip. Stepping off frees it.
- **Tests** (`tests/unit/works-winch.test.ts`, the players' routes as per-tick scripts, so a pair
  acts at the same time):
    - the skid's weight;
    - the haul by input, its peak tension (1,718 N), the ratchet, the stop and the ramp at rest;
    - the hook lowered at the start (none at the drum meanwhile);
    - the bucket refused by the hook;
    - the steps both ways, by input;
    - the solo and pair routes;
    - determinism.
- **Changed tests:**
    - `valley-water-flags`: its Works test now carries the bucket up the ramp (all 10 L reach the
      flag).
    - Its objective test now checks the new text and no mention of crates.
    - Its crate-stack handover test now adds its two crate stacks in its set-up, because the Valley
      no longer places crates.
    - The friction census: the six crates (0.7) gone; the skid, the hoist's seven pieces and the
      three steps (0.8) added.
- **Mutations, each failing its row:**
    - only the first winch built;
    - only the first rope sent to guests;
    - the default low drum;
    - a 25 kg skid;
    - flat treads;
    - the hook not lowered;
    - no stop;
    - the hand winch's slow crank.
- **render-units (Epic 10):** its Valley walk failed once on this branch, 6 units over the start
  count against its 5. It isn't the skid: the base without this change fails the same walk 3 times
  in 4 on this machine (+6, +6, +3, +7), and the skid holds no dynamic units at either end of the
  walk. Left to #165, which reworks that test.

## Regions holding only particles are not meshed (2026-12-04, Epic 10, #161)

**What changed.** `VoxelWorld` keeps, per chunk, how many of its dyn cells the particles win (`Chunk.splitCount`, updated where `resolve()` adds a cell to `splitCells` or takes one out). `VoxelService.meshDirty` skips meshing a dirty 1.6 m region whose chunks hold no other dyn cell (`regionHasUnsplit`): the particle unit draws those cells, so the region's mesh would be empty. A region the renderer never had is skipped; one it has gets an empty unit without meshing, and is hidden and freed as before.

**Measured.** The Valley at High, 640 × 360, SwiftShader, settled (about 90 s after the page is ready), two 30 s windows each (40 voxel frames), a7f13fc against this change, with uncommitted timers in the world lane's worker. Per voxel frame:

|                          | Regions meshed | Region meshing (ms) | World worker frame (ms) |
| ------------------------ | -------------: | ------------------: | ----------------------: |
| Start, a7f13fc           |     13.2, 13.5 |          3.89, 3.83 |              24.6, 22.1 |
| Start, this change       |       5.3, 5.3 |          2.76, 2.64 |              22.4, 21.3 |
| Snow squall, a7f13fc     |     60.4, 60.5 |           10.3, 9.6 |              23.4, 21.7 |
| Snow squall, this change |       2.0, 2.1 |            1.9, 1.7 |              16.4, 15.8 |

Triangles and dynamic units are the same in each pair. The frame times are from software rendering in this container: the ratio is what they show.

- **Pixels:** byte for byte, shadows off and on, in all 9 frames of `scripts/verify-pixels-161.json`: the #109 scenes and a windy Valley frame in first person among the leaves (1,581 particle pixels against a build without particles).
- **The counts stay right:** `VoxelWorld.checkSplit()` recomputes the split cells and every chunk's count from scratch. `tests/unit/particle-unit.test.ts` checks them after every frame through a stand tree felled, regrown and leaning under leaves, the bucket swinging through them and then removed, a long gap between voxel frames (Voxels: Off and on again), and the Valley's tiles let go and built again under 800 leaves. A level reset makes a new worker service (`voxel-worker.ts`, `init`), so its counts start at zero.
- **Not done, measured:** the particle unit re-meshes every particle region each time. Re-meshing only the regions whose particles changed would mesh 8.1 of 30.9 regions a frame at the start (1.35 of 5.47 ms) and 59.9 of 60 in the snow squall (9.16 of 9.17 ms): a saving where leaves lie still, none in wind.

## Epic 5: the character's own step-up, the same at every walking speed (2026-12-04, #54)

Rapier's autostep alone lifted nothing at a stroll: on a level floor, a 0.19 m step was climbed
only from moveZ 0.6 up, and 0.25 m or more at no speed. `PhysicsWorld.moveCharacter` now steps up
itself (`stepUp`): the capsule is swept up, on and down onto the step's top, which must be a face it
can stand on under its middle; its feet go up in one tick (the camera smooths it) and are held at the
top while it walks on over the edge.

- **The limits:** `CHARACTER.stepHeight` 0.32 m empty-handed, `CHARACTER.stepHeightBucket` 0.26 m
  with the bucket (LabSim passes it), at every walking speed from a quarter of a walk up.
- **Rapier's autostep stays on**, set each tick to the tick's limit (running with the bucket, 0.07 m
  under it): without it, the controller stops dead against a dynamic body met at a slant (the ute, a
  staked log) instead of sliding along it.
- **A step taken away while it is stepped onto** (gone, or moved 5 cm) ends the step: the beaver
  comes down at once (it had hung 0.17 m up for 42 ticks). Its feet go up no higher than the sweep
  up cleared (a low roof). "Nailed" timber is any in at least one joint: two beams nailed only to
  each other are footing, as a span nailed into a pier beam is.
- **Rules from the suite:** no step-up below a quarter of a walk (a beaver shuffling into place to
  nail popped onto a loose plank's 3 cm edge and down 220 times, and the yard gate's beam was nailed
  with a 5.5 cm gap); no ground snap while the feet are held at a step's top (they sank 4.8 cm); and
  onto ground, stone and nailed timber only (stepped onto cleanly, the gorge's three loose beams
  carried the bucket 2 of 5 at 0.7 m; loose pieces are left to the controller as before).

**The highest step walked up** (`step-up.test.ts`, a floor built 5 m over the yard):

|                         | before          | now                     |
| ----------------------- | --------------- | ----------------------- |
| empty-handed, moveZ 0.3 | none (not 0.10) | **0.32**                |
| empty-handed, sprinting | 0.39            | 0.39 (reported)         |
| the bucket, moveZ 0.5   | 0.16            | **0.26**                |
| the bucket, moveZ 1.0   | 0.24            | **0.26**                |
| the bucket, sprinting   | 0.39            | **0.26** (0.27 refused) |

Rapier's autostep at the bucket's limit itself let a sprint carry it up 0.33 m, onto a beam's end
over the road by the gorge's cap (0.317 m), which the level means to refuse; 0.07 m under, 0.26.
That margin applies only faster than a walk: at a walk it changed the yard's bucket throw, the
goose's worst peck and the gorge's other layouts. Empty-handed it stays at the limit: 0.07 m under, the forestry gate's and the solo stringer's runs
changed. The gorge's beam end, nailed onto the cap: the bucket sprinting is refused, empty-handed a
walk gets on.

**The crevasse cantilever with the bucket** (`crevasse-step.test.ts`, by input): built alone, the
bucket walked onto it at moveZ 0.5 from two builder starts: the step met 0.178 m both times, on it,
0.00 L lost. Epic 10's steeper build (0.204 m as met) is a follow-up, once its `crevasseByInput`
merges.

## Epic 5: the gorge's loose-timber shortcuts closed (2026-12-04, #54)

Measuring whether one beaver could build the gorge turned up a crossing with no nails, which #167's
controls and audits had missed: three loose beams, one across the pier and one from each rim resting
on its ends. The pier is narrower now. (It took no nails for a while; the owner reversed that, see
below: it takes nails like any stone.)

### The level (`GORGE`, `src/levels/valley.ts`)

- **The pier is 0.3 m wide along the road** (`pierHalfU` 0.15; it was 1.2 m), still 2.6 m across.
  Each rim is 3.85 m from it: more than a beam reaches, and beyond a jump (nothing to land on).
- **The pier and its cap take nails** like any stone. The owner's ruling ("It's a bridge building
  game"): no surface refuses nails just to steer the build; the coming surge (#88) washes away what
  isn't nailed. `StaticPiece.anchor`, added to refuse them, is removed (nothing else used it).

### Measured (`foot-crossings.test.ts`, the five variations, the bucket carried by input)

**The three loose beams** (outer tips 0.2–0.7 m onto the pier beam's ends; 0.7 is the most a beam can
overlap and still bear on its cap), crossings out of 5 per overlap:

| Pier (along the road) | 0.2     | 0.3     | 0.4                   | 0.5     | 0.6     | 0.7     |
| --------------------- | ------- | ------- | --------------------- | ------- | ------- | ------- |
| 1.2 m (before)        | 5/5     |         | over (1 run, as laid) |         |         |         |
| 0.8 m                 | 0/5     | 0/5     | 5/5                   |         |         |         |
| 0.6 m                 | 0/5     | 0/5     | 0/5                   | 0/5     | 4/5     | 2/5     |
| **0.3 m**             | **0/5** | **0/5** | **0/5**               | **0/5** | **0/5** | **0/5** |

(The far span's weight on the other end steadies a loose pier beam; only a narrow pier closes every
overlap.)

**At 0.3 m, asserted:**

| Build                                                                                          | Nails | Over                                                        |
| ---------------------------------------------------------------------------------------------- | ----- | ----------------------------------------------------------- |
| three loose beams, 0.6 and 0.7 m onto the pier beam                                            | 0     | 0/5 each                                                    |
| a loose pier beam, one span resting on its end                                                 | 0     | it tips off under the span's weight alone, 5/5              |
| a nail into the pier beam over the pier, by input from on it                                   | 1     | offered ("F to nail"), driven, holds (0.04 cm in 3 s on it) |
| **the pier beam nailed to the pier once**, the spans loose, 0.3 m onto its ends                | 1     | **5/5**                                                     |
| **the cantilevers** (3 + 3 into the rim caps), the pier beam loose                             | 6     | **5/5**                                                     |
| **the lever:** the near span nailed down into the pier beam, 0.6 m onto it, the far span loose | 3     | **5/5**                                                     |
| the lever's control: the same, no nails                                                        | 0     | 0/5                                                         |

**Reported, not judged:** the near span nailed into the pier beam at 0.3 m onto it, 0/5; both spans
nailed, 4/5 at 0.3 m and 3/5 at 0.6 m; the pier beam nailed to the pier once, the spans 0.6 m onto
its ends 4/5, 0.7 m 1/5.

- **Three layouts:** the cantilevers (the designed lesson; they set the nail worst case); the lever, a
  span nailed into the pier beam so that the two balance on the pier with the span's far end on its
  rim; and the pier beam nailed to the pier, the spans resting on its ends. Each fails without its
  nails. Closed: the three loose beams.
- **Mutations:** with the pier refusing nails again (`anchor: false`), the nail-holds test fails ("no
  nail: can't nail into that"), and so does the one-nail row; with the pier back at 1.2 m, the stack crosses 4/5 at 0.6 and 0.7 m, and a lone span no longer tips the pier beam.
- **Nails:** the worst case is unchanged, **46** of 160 (the gorge's cantilevers 6). The lever takes 3,
  the pier beam nailed to the pier 1.

### A beaver alone at the gorge

- **Getting about (asserted, the same five variations as before):** never onto the 0.3 m pier by a
  sprint jump (first touch 3.48–3.56 m out, 0/5); along the near cantilever onto a pier beam laid on
  the pier, 5/5; from the pier beam to the far rim by a jump only from over the pier (2 of the 5
  starts; from 0.4 or 1.2 m off it the loose beam tips under the beaver first).
- **Building it (measured, by input from the stage start; not a test):**
    1. **The near cantilever:** a beam from the pile, held 1.0 m from its end, carried out over the
       near rim and lowered onto its cap while still held (lowering draws it 0.45 m in, so it is pushed
       0.4 m further first), then nailed 3 times into the cap within 5 ticks, inside a new joint's
       0.25 s settling: 2.4 m out, and it holds.
    2. **The pier beam:** carried out along the cantilever and lowered across the pier. It rests on the
       pier and on the cantilever's tip (0.19–0.25 m onto it), and the beaver doesn't fall. Nailed down
       into the cantilever's tip (2 nails, beam to beam), it then carries the beaver out to its far end.
    3. **The far span: blocked** in all five tries (the far beam held 0.4 to 1.2 m from its end). To rest
       on both the pier beam's end and the far cap, the beam's back end must come down where the beaver
       stands, and lowering draws it 0.45–0.5 m towards the beaver, whose body pushes it 0.09–0.16 m
       sideways off the 0.2 m pier beam; let go, it falls in.
- So one beaver can build the near half of the gorge alone, but not, by any way tried, the far span.

### Tests changed

- **`foot-crossings`:** the getting-about test, restated for the 0.3 m pier as measured (above); new:
  the lever and its control and the stack (asserted) with the reported rows, the lone span tipping
  the pier beam, and the refused nail (by input).
- **`valley-water-flags`:**
    - the gorge can't be jumped without a bridge any more (as the crevasse);
    - the hand-over across a span checks the near span (the far one is its mirror; no beaver holds the
      bucket standing on the 0.3 m pier);
    - the set-down test places its beavers on the pier and the far rim by setup (no jump gets there).

## A big celebration at the goal: the orbit, the petals, the beavers' cheer and a stats card (2026-12-04, Epic 10, #105b, NET_PROTOCOL 6)

When the flower drinks (or any level's goal is reached), the run is celebrated. Everything is timed
from game time since the goal (`src/sim/celebration.ts`), so split-screen views and online guests
play the same moment.

- **At once:** a longer fanfare (synthesised like every sound) and a burst of petals from the goal.
- **From half a second:** every beaver raises its arms and hops, for ten seconds. Animation only
  (the drawn body and its arms): play and physics are untouched, and the snapshots carry it.
- **From one second:** each view leaves first person for a slow orbit of the goal (8° a second, six
  seconds; in split screen each view from its own side). Leaves and petals shower down from round
  the goal until five seconds. At most 200 particles in all.
- **At three seconds, the card** (`src/ui/victory.ts`): the time, the water the flower had, falls,
  bucket rescues, nails driven and stages, then "Everyone helped": a line for each player who
  played, in player order, by P-number (the game has no player names yet). Never ranked. Keep
  exploring, Play again (the host restarts; a guest waits for the host) or Choose level (which, like
  Keep exploring, closes the card for that goal).
- **Skipping:** any key, click or pad button after the first second goes straight to the card. The
  press only skips: it doesn't also jump, grab or ragdoll in the game.
- **While the card is open** it has the keyboard, mouse, pad and touch: the game gets no input (keys,
  the touch stick and look held as it opened let go; a key held from the skip repeats into the card
  and presses nothing), Tab and the focus stay inside it, and solo play goes on (it doesn't pause or open the
  settings menu, though it releases the mouse). On a level without journey stages it has no Stages
  row.
- **Your own beaver** is drawn whole during the orbit, not as first-person arms.
- **Reduced motion** (the camera feel setting off, which a device set to reduce motion starts
  with): no orbit and no petals; the card still comes.
- **Online:** the host's state carries the goal tick and the run's summary (`vic`, a short list of
  integers, each field bounded; at its largest with eight players the worst-case state is still
  inside 4 KiB). A guest who joins after the goal gets the card at once.

The flower is part of the summit's static voxels, so it doesn't change shape; the petals are its
bloom.

**What it costs** (software GL, the Valley's summit, measured in `tests/e2e/victory.spec.ts`
once the near world has settled): the mean frame goes from 314.6 to 327.6 ms (+4 %) during the
orbit and petals, and draw calls from 256 to 414. The orbit alone (particles off) is 256 to 309: it
looks at the summit from round about, so other ground comes into view. The petals add the rest
(about 105): voxel particles are drawn in the dynamic chunks they fall through, not in one unit.
With reduced motion nothing is added (256 draw calls, 321.5 then 325.5 ms).

## Particles in a render unit of their own, and out of the ground (2026-12-03, Epic 10, #161)

**What changed.** Two commits, each revertable on its own.

- **The particle unit (9f136ff).** `VoxelWorld.resolve()` keeps the cells the particles win (`splitCells`, object 990). The 1.6 m dynamic regions leave those cells out of their meshes but keep them solid, so the faces between a particle and its neighbour are culled as in one mesh. One unit with a fixed key (`PARTICLE_UNIT_KEY`) meshes exactly those cells, region by region (the same blocks, so the same faces), and its box is the regions they are in, sent with every mesh. Code: `src/voxels/world.ts`, `src/voxels/mesher.ts` (`CellSplit`), `src/workers/voxel-service.ts` (`meshParticles`), `src/render/voxel-renderer.ts`.
- **Particles stay out of the ground (63fd208).** `rasterizePoints` drops a point inside a static cell, and the ground draws that cell. Each particle that came to stand in a ground cell, or left one, used to take the cell from the ground and re-mesh the ground's unit. The visible change: a leaf or snow cell sunk into the ground is not drawn.
- **Voxels: Off** is unchanged: the smooth renderer draws its own particles, and the particle unit sits under the lattice's root with the other units, so it is hidden with them.

**Measured.** The Valley at High, 640 × 360, SwiftShader, one 30 s window once the scene has settled (near tiles stable for 6 s, then 8 s more: about 90 s after the page is ready; 40 voxel frames each); "snow" is the squall zone at full strength (`weather(3)`), the windiest scene. e35914f against each commit:

|                              | Units made / s | Dynamic units | Upload KB / voxel frame (static) | Triangles |
| ---------------------------- | -------------: | ------------: | -------------------------------: | --------: |
| Start, e35914f               |           0.59 |            98 |                            3,312 | 4,422,733 |
| Start, the particle unit     |              0 |            55 |                    3,144 (2,782) | 4,422,732 |
| Start, out of the ground too |              0 |            55 |                        350 (0.2) | 4,428,453 |
| Snow, e35914f                |           4.45 |           123 |                              603 | 5,373,071 |
| Snow, the particle unit      |              0 |            34 |                        621 (375) | 5,373,071 |
| Snow, out of the ground too  |              0 |            34 |                          248 (0) | 5,374,789 |

- The particle unit: 31 KB a voxel frame and about 620 triangles at the start, its box 32 × 3.2 × 40 m (median; largest 33.6 × 4.8 × 40); 52 KB and about 1,044 triangles in snow, 19.2 × 17.6 × 20.8 m (largest 22.4 × 17.6 × 20.8). One unit, not chunked.
- Particles over the ground changed a static cell 1.2 times a second at the start and 0.24 in snow before the second commit; 0 after. The triangles it adds are the ground faces under those particles, drawn now.
- `tests/e2e/render-units.spec.ts`: the idle yard made 0.16 units a second and the idling ute 0.16-0.17 (3 runs; 0.16 with the particle unit alone), against 6.84 and 7.82 at e35914f; the guard is now under 1. The Valley walk came back to its start count in 8 of 8 runs (made 150, freed 150), against 4 to 9 over before; under load the windsock alone moved the total by 2 (it spans 4 to 7 units depending on the tick a snapshot lands on), so the walk now compares the units held without live props (`LIVE_PROPS`, read with the `dynamicUnitOwners` hook) and they must come back exactly: 33 to 33 in 3 idle runs, 3 with 4 CPU burners and 2 alongside vitest. With the particles put back in the regions it fails (71 to 79, the particle-only units 39 to 47).
- Not done: a region holding only particles is still meshed when it changes, and the empty result dropped (its faces are in the particle unit).

**Pixels** (`scripts/verify-pixels.mjs`, `scripts/verify-pixels-109.json`, 8 frames):

- **The particle unit**, against e35914f: shadows off, 0 pixels differ in all 8 frames. Shadows on, valley-0 55 pixels (largest by 21) and yard-0 11 (by 3), all in pixels the sun's shadow changes in either build: the particle unit's box is a shadow caster's box of its own (`--shadows … --max-fraction 0.001` passes).
- **Out of the ground**, against the particle unit: shadows off, yard-0 9 pixels and yard-1 137; the rest 0. Most change by 1 level (8 of 9 in yard-0, 135 of 137 in yard-1); 3 change visibly (by 72, 76 and 71), the particles sunk into the ground now drawn as ground. All but one are pixels the particles draw (a capture with no particles is the mask: `compare <unit> <ground> --order <no particles>`); the one more is 1 level in one channel, 1 pixel from a particle. `docs/screenshots/render-units/particles-in-ground-yard-1.png` and `…-yard-0.png`: before, after, and a map (yellow: particle pixels; red: changed, on a particle; blue: changed elsewhere). Shadows on: 1 and 2 pixels, in shadow pixels.
- Both commits' builds, captured twice without shadows, are identical to themselves.

## Release checks: nothing piles up over long sessions, and the grid holds in the Valley and split screen (2026-12-03, Epic 10, #105)

What has to pass before a release now has a map: `docs/releasing.md`, "Release checks", lists
each check with its test. New ones:

**Ten minutes, four players, nothing piles up** (`tests/unit/soak.test.ts`), in the yard and in the
Valley: walking, sprinting, jumping, grabbing and throwing by their commands every tick.

- Physics bodies (the game's and Rapier's), colliders and entities stay exactly what they were.
- The JS heap after a forced collection: +0.8 % (yard) and +0.6 % (Valley) from minutes 1–2 to the
  last two, against a 10 % limit that catches a leak of about 6 KB a second.
- The yard is also hosted, with a guest that acknowledges. In ten minutes 12,000 snapshots reached
  it, and the host's history stayed bounded: the snapshot times kept for measuring lag, the listings
  kept for acknowledgements (the entities' and the nails'), the acks and the recent messages.
- The game's messages and the hazards' outcomes grow only with what happens (about 15 and 0.2 a
  minute here, each held under 60): they are read by position and kept whole on purpose.
- The playtest log keeps at most 4000 entries, however long the session.
- Each bound fails when what keeps it is taken out (the host's lag window never pruned, the
  acknowledgement listings never dropped, the nails' listings never dropped, the log's cap removed,
  a hazard outcome every tick), and
  so do a planted heap leak and a collider that's never removed.

**The same in the browser** (`tests/e2e/release-checks.spec.ts`): ten minutes in the yard, two
players in split screen. Voxel objects, bodies and entities stay the same
(35, 23 and 142 at e37cf71). Render units went 70 to 62 with none waiting out their
2 s (at most 142 on the way), and the heap went 101.5 to 98.9 MB (the median of minutes 3-4
against 8-9).

- This soak found the render-unit leak fixed in #161 (units kept wherever anything had ever moved).
- It catches a leak above about 100 KB a second (a planted 240 KB/s one fails it); the unit soak
  above is the fine one.

**The 10 cm grid, where it hadn't been checked:** every vertex on the grid in the Valley as it
streams in at all six stage starts, and in split screen in two, three and four views with the
players moving. With meshes 3 cm off the grid in split screen, 346,560 vertices fail.

`npm test` is 1482 tests in 162 files and takes 25 m 24 s here, against 24 m 45 s before
this change: the unit soak adds under a minute.

## Nails on the wire one by one: settled nails cost nothing, and a level may have 160 (2026-12-03, Epic 10, NET_PROTOCOL 4)

Epic 5's Valley crossings need more nails than the network allowed. Until now the host sent its
whole nail graph whenever it changed, and the room kept it in every update: about 14.5 bytes a nail,
all the time, which capped a level at 64 nails. A full Valley run at proper builds needs about 66–82
(the culvert 34, the creek 8–12, the gorge 16, the crevasse 8–12), and structures stay built through
checkpoints.

**Now each nail is sent like a moving piece** (`src/net/nail-sync.ts`, protocol 4):

- A nail is listed until every guest has acknowledged it in its current state (where it is, and
  how hard it's working). **A settled structure costs nothing:** with 160 nails and two guests, the
  nail bytes went 1645, 449, then 0 from the third update on.
- **A break or a strain change reaches every guest that has the nail the next update**, ahead of
  everything else, even while another guest is still catching up (that one gets the nail later,
  with its strain). A whole structure collapsing at once (34 nails gone, the 120 around it groaning,
  in one tick) took 435 bytes, and the update stayed inside the room's 4 KiB with every piece
  moving (4042 bytes).
- **A late joiner gets its nails nearest first**, from a share of each update kept for nails (520
  bytes) while the pieces catch up too: 152 nails in 4 updates (40, 80, 121, 152) with every piece
  moving. Until then it only misses some nail heads: guests run no physics, and nothing else on a
  guest uses nails.
- **Whatever a guest does, what's sent stays bounded.** A guest that acknowledges nothing for 20 s
  (a frozen tab, a page that left, a peer that never answers) is dropped, and starts again from
  nothing when it's back (the host tells it). 20 s is a round trip, so a slow but healthy connection
  is never dropped: at 1.5–1.8 s each way with a tenth of updates lost, a guest went 60 s without a
  reset and never lacked a nail. The host remembers 20 s of its lists to match acknowledgements
  against, so at 3.5–3.8 s each way, with a joint replaced every 2 s for 3 minutes, every
  acknowledgement still counted: no reset, at most 16 gone nails waiting, and nothing listed once it
  settled. Gone nails wait only for the guests still known, never more than
  256 of them, so nail ids stay below 576 and can't run out. With a peer that never acknowledges and
  1,600 nails made and broken, 256 waited (the cap) and the pieces kept at least 2,228 bytes of each
  update (before this, 27).
- **No ghost nails.** A guest the host loses for a moment keeps what it had and is sent the breaks it
  missed. A guest whose host went missing asks for everything again, and a new page under an old
  name is told apart. While a guest is starting again, gone nails wait for it too (it may pick up
  nails sent to another guest meanwhile), for 20 s at most: a guest that hasn't confirmed by then is
  made to start again, and nothing more waits for it until it has.
- **Restarting the level while online** used to stall guests until the restarted game's clock
  passed where it had been (they dropped every update as old). A restart is now a new run: guests
  start their updates and nails again at once, even after two restarts a moment apart.
- **The worst case still fits:** 160 nails no guest ever acknowledges, every piece moving, the
  longest messages and eight players: 4039 of 4096 bytes, and no piece waits more than 2 updates.
  Under the most must-sends there can be (256 gone nails and a strain change on all 160 at once), the
  audit measured a piece waiting 4.
- Ids are reused once every guest knows a nail is gone: after 70,000 nails made and broken, the
  highest id was 47.
- **The limit is now 160 nails** (`NAIL.maxTotal`). The Valley's whole simulation step with 160
  nails settled (44 planks and beams laid by the spawn and nailed down by the hammer): 1.2–1.45 ms,
  against 0.8–1.05 ms with the same pieces loose (+0.2 to +0.6 ms over four runs). Physics and
  joints alone, 40 planks with four nails each: 0.37–0.48 ms against 0.08–0.11 ms.
- An older version's game is refused, as before.

The first version was audited and failed on two of these: a guest that never acknowledged made gone
nails pile up until the pieces had no room left, and a guest the host lost for a moment could keep
nails that had broken. The re-audit failed the fix on two more: a guest the host lost for a moment
after it had once started again ended with no nails at all, and a 3 s limit dropped slow but healthy
guests over and over. Each new test fails with what it guards taken out (among them
acks ignored, gone nails freed early, a quiet guest never dropped, no cap on gone nails, a strain
owed only when every guest has the nail, a restart not starting a new run, a guest starting again on
any change of its generation, a 3 s limit, and an acknowledgement from before a restart counted).
The third audit passed, with two follow-ups made since: the host kept only 6.4 s of lists to match
acknowledgements against (a guest further away than that had every nail listed again and again),
and the wait for a guest starting again renewed itself instead of ending (25 mutations in all).

## The Valley in fewer draws: whole tile columns (2026-12-03, Epic 10, #109)

**What changed.** A static render unit on the near lattices is now a whole tile column: 6.4 m across and 51.2 m tall, from 12.8 m below the origin. Every level lies inside that, so a tile is one unit, at most three draws (one per surface class). Before, it was 3.2 m tall, three to four units a tile in the Valley. The far lattice's units are 25.6 m columns of the same height (they were 12.8 m tall). Code: `src/voxels/dirty.ts` (`STATIC_REGION`, `SLAB`, `collectDirty`), `src/workers/voxel-service.ts` (meshing a column, split-out slabs, unit bounds), `src/voxels/mesher.ts` (`skip`), `src/render/voxel-renderer.ts` (`setBounds`).

- **The same faces.** Units are meshed as 1.6 m cubes from their corner, and the column's base, its height and the slab are multiples of that, so the faces are exactly those of the old 3.2 m units; only how they are grouped into draws changed.
- **Hot slabs.** A moving object sinking into the ground changes which static faces show, so its unit is re-meshed and re-uploaded. A whole column costs more to re-mesh than a 3.2 m unit, so the first time that happens in a 3.2 m slab of a column, the slab is split out into a unit of its own and stays split until its tile is let go; later changes re-mesh only the slab, and the column skips the slab's cells.
- **Bounds.** A column's box spans only its 3.2 m bands with faces (12.8 m on the far lattice), as the old units did together, so culling and the shadow cascades fit to the same heights.

**Measured.**

- Browser (`tests/e2e/smoke.spec.ts`, the Valley at the start, settled, 57 tiles built, 1280 × 720, SwiftShader), on feec62f and this change: **1,845 draw calls and 550 drawables before; 1,213, 1,214 and 1,234 draw calls and 335–339 drawables after** (three runs), about a third fewer. The test's ceilings are the highest run plus 2% (1,259 and 346). Triangles drawn: 1,311,430 before; 1,310,938, 1,310,986 and 1,310,998 after (the same faces; moving objects vary between runs).
- **The first sink costs more, once.** The first time an object sinks into a slab, its whole column is re-meshed without the slab and the slab is meshed on its own, so that one frame uploads more than a 3.2 m unit did: up to about 1.8 times, in the audit of this change (the Valley, 2,853 KB before against 5,177 KB on that frame). Every later change in that slab re-meshes only the slab.
- **Bounds reach the renderer.** The same browser test checks, for every static unit in the Valley (near and far), that the box the renderer culls and fits shadows to covers what the unit draws and reaches at most one band (3.2 m near, 12.8 m far) beyond it each way. Without `setBounds` every column keeps its whole 51.2 m box, and the test fails (a box 11.9 m beyond what its unit draws).
- Node (`node scripts/bench-units.ts`, 5 cm): the forest at High radius 131 tiles in 131 units and 186 meshes (Low: 65, 65, 91); the works at High 119, 119, 204 (Low: 57, 57, 112); a plank dragged through the ground re-meshes 1.70 static units a frame; the far lattice 100 units and 156 meshes for the whole map.
- `tests/unit/render-units.test.ts`: the same faces as the 3.2 m units in under half the meshes (forest, Low radius); a slab an object sinks into is split out once and then only it re-meshes; a split-out slab goes with its tile; the far lattice's columns; every column's box spans exactly its bands with faces (the shadow casters' boxes).

**Pixels, a repeatable gate** (`scripts/verify-pixels.mjs` with `scripts/verify-pixels-109.json`: the River Lab from 3 views, the Timber Yard from 2, the Valley from 2 and first person in the yard; frozen, 480 × 270, SwiftShader; feec62f against this change):

- **Shadows off, byte for byte:** 6 of 8 frames are identical. The other two differ in 1 pixel each (yard-0 by 5 levels, yard-fp-0 by 3), and in both that pixel changes when the base itself draws the same meshes in another order (`--sort none`): a depth tie at a triangle edge between faces that are the same, now in one mesh instead of two. `compare … --order <base captured with --sort none>` passes with 0 pixels unexplained.
- **Shadows on, bounded:** at most 120 of 129,600 pixels differ (lab-2, largest by 20 levels; lab-1: 47), every one of them a pixel the sun's shadow changes in either build (`--shadows <base no-shadows> <head no-shadows> --max-fraction 0.001`): the cascades are fitted to the units' boxes, which are now grouped differently. The 0.1% bound is fitted to the worst frame observed (120 px, 0.093%), not derived from anything.
- Each build captured twice is identical to itself.

```
node scripts/verify-pixels.mjs capture <base> b-ns scripts/verify-pixels-109.json --no-shadows
node scripts/verify-pixels.mjs capture <head> h-ns scripts/verify-pixels-109.json --no-shadows
node scripts/verify-pixels.mjs capture <base> b-ns-uns scripts/verify-pixels-109.json --no-shadows --sort none
node scripts/verify-pixels.mjs capture <base> b scripts/verify-pixels-109.json
node scripts/verify-pixels.mjs capture <head> h scripts/verify-pixels-109.json
node scripts/verify-pixels.mjs compare b-ns h-ns --order b-ns-uns
node scripts/verify-pixels.mjs compare b h --shadows b-ns h-ns --max-fraction 0.001
```

**The measuring tour for real hardware: `?bench`.** It is a tool, not a gate: these numbers mean something only on the device being measured (frame times in a headless software renderer are not representative). To run it on a phone, open the game with `?bench` added to the address (for the Valley: `?level=valley&bench`; `&benchS=10` measures 10 s a spot instead of 6) and leave the phone alone. It visits the start and each journey stage's restart point (the Valley's seven areas), waits at each until the near world stops streaming, then measures draw calls, frame time (average and 95th percentile), main-thread mesh upload per voxel frame, triangles and near tiles. The results appear in a box on the page with a Copy button (and in the console). `tests/unit/bench-tour.test.ts` and a browser test check that the tour visits its spots and shows its results.

## Ice on the mountain road (2026-12-03, Epic 9, #86)

The Mountain Approach's two climbing pitches now have ice on the road: two patches, u 150–162 and
u 179–188. They stop more than 5 m short of the crevasse's channel at Epic 5's wider width, and the
bench between the pitches is clear. A beaver on the ice has little grip: starting, stopping and
turning all slide, and on the slope the ice pulls it downhill. A plank laid over the ice is ordinary
footing. The first step on ice shows a hint once per run: "Ice on the road: you slide on it. Lay
planks over it for a grip."

- **How it works:** the ice is the beavers' grip only. The level says where the ice is
  (`LevelDef.iceAt`), and the character step reads it. A beaver standing on a prop (a plank) or off
  the patches walks as before. 42 thin slabs show it: they are drawn and built into the voxel and
  smooth worlds, and nothing collides with them.
- **A change from the approved design, approved by the Conductor:** the design gave the ice its own
  low-friction collider. Measured, that made timber slide on the ice: a plank laid on it slid 3.2 m.
  Nails into the ice were refused, and timber jittered up to 24 m at the slab seams. So timber, the
  bucket and the ute are not affected. No route or test drives the ute over the pitches.
- **Measured, by input, at 10 cm** (`tests/unit/valley-ice.test.ts`; each with and without the ice):

| case                                                                   | with ice                         | without      |
| ---------------------------------------------------------------------- | -------------------------------- | ------------ |
| climbing pitch 1 (u 146 to 164)                                        | 635 ticks (10.6 s)               | 534 ticks    |
| climbing pitch 2 (u 176 to 192)                                        | 590 ticks                        | 491 ticks    |
| the bucket carried alone up pitch 2 and poured on the flower (stage 6) | 1,019 ticks, the run is won      | 926 ticks    |
| the bucket carried alone from the stage start to the flag, no planks   | 1,591 ticks, the stage counts    | 1,476 ticks  |
| standing still on the steepest part (u 156)                            | 0.82 m back in 2 s, then 0.6 m/s | 0.003 m      |
| standing on a plank laid over the ice                                  | 0.003 m in 2 s                   |              |
| timber set down on the icy slope, 6 s                                  | 14 and 16 mm                     | 14 and 16 mm |

- **Known edge:** whether a beaver stands on a plank is decided under the middle of its feet. A
  beaver standing with its middle off the plank's edge (0.15 m off the centre of a narrow plank)
  slips as on the ice. Lay two planks side by side for a wide footing.
- **Fair to a lone player:** the ice is a cost, not a wall. With no planks laid, the carry is about
  8% slower and still counts. The tests set ceilings with a margin: 800 ticks for the climb and
  2,000 for the carry; 740 for pitch 2 and 1,280 for stage 6.
- **Tests also check:**
    - the slabs' tops sit 2–4 cm above the road;
    - no ice piece collides;
    - the slabs are in the static voxel world at 5 cm and 10 cm and in what Voxels: Off draws;
    - the same commands give the same beaver tick by tick;
    - online, a guest on the ice slides as far as a solo player (0.817 m both), and the guest's
      snapshots show its beaver within 2.6 mm of the host's.
- **Mutations, each failing its rows:**
    - normal grip on the ice fails the climb, the slide and the fair carry;
    - letting a plank over the ice slip too fails the plank row.
- **Existing walkers:** two crevasse tests in `valley-water-flags` walk the bucket up pitch 1 one
  metre at a time, stopping at each. On the ice a stopped beaver slides back, so they failed. Over
  the ice they now walk on without stopping, through a shared helper (`walkUpRoad`). Their asserts
  are unchanged. Every other Valley test passes as before, the friction census included.

## The grid overlay per lattice, and the size thresholds retuned (2026-11-26, Epic 10, #108)

- **Grid lines** (debug panel, Grid lines) now draw each lattice's own cells: 1 cm on the bucket, the ragdoll's head and limbs and your first-person limbs, the base size on the world, twice it on the ute, the far lattice's own size in the Valley. Before, every surface showed the base lattice. Each lattice's materials carry its inverse cell size and its root's frame (shift and yaw), so the lines on your limbs move with them between voxel frames (`VoxelClient.lockBody`).
- **The size thresholds** were checked against every asset the game has, and none moved: the ragdoll's body is the only one near a boundary (its box holds 85,680 1 cm cells against the 80,000 budget), and stays on the base lattice. The long plank (3.8 m), the beams and the windsock are base; the axe, the sawmill, the stand markers, the road barrier, the closure sign and the goose pin their lattice; the dolly (0.54 × 0.60 × 0.64 m) is base.

**Tests:**

- `tests/unit/cell-tier.test.ts`: every asset in the game, by name, with its lattice. A new asset, or a moved threshold that moves one, fails it until placed on purpose (checked: a fine budget of 90,000 fails it on the ragdoll's body). It guards real assets only, so a second test holds the rule itself: a synthetic box just under and just over each of the four thresholds (fine: 0.6 m and 80,000 cells; coarse: 3 m long and 1 m thick). Moving any one of them (to 0.65 m, 82,000, 3.1 m or 0.7 m) fails it.
- `tests/e2e/smoke.spec.ts`, "the grid overlay draws every lattice at its own cell size, in its own frame": every lattice's materials carry 1 / its cell; the cells are 1 cm, 1 cm, the base and twice it in the River Lab; in first person, while turning, every material's frame equals its lattice's root, and your limbs' root was seen moved. Mutation-checked: without the frame update in `setRootTransform` it fails (frame 0 against a moved root), and with the global cell size on every lattice it fails (20 against 100).

**Pixels with grid lines off** (`scripts/verify-pixels.mjs`, `scripts/verify-pixels-107.json`, frozen frames, 480 × 270, SwiftShader): this change against its base, 9b6071a, each captured twice: 0 of 129,600 pixels differ in all 10 scenes (base against base and head against head also 0). With grid lines on, the bucket shows 1 cm lines where it showed the 5 cm world grid.

## Built structures stay through every recovery (2026-12-03, Epic 9, #89)

The owner's ruling for #89: what players build stays where it was built when the game puts something
back. That already held; now tests hold it.

- **The bucket going back to the stage start** and **a beaver fished out and put back on the bank**
  move only the bucket or the beaver. Props and nails are untouched.
- **Reset props** (the menu's explicit reset) puts every prop back at its spawn. Each piece's nails
  come out first: the joints take the nails out of any body that is moved (`JointSystem`'s
  `onRelocate`), so no piece is dragged back still nailed to the others. The physics' safety net
  moves lost bodies the same way.
- A nailed piece doesn't fall out of the world: moved 11 m below the ground in a test, its nail
  pulled it straight back within the step.
- **Tests** (`tests/unit/valley-structures-persist.test.ts`): two beams crossed on the forest road and
  nailed by input (F).
    - The bucket tossed into the crevasse by input and brought back: both beams within 1 mm and
      1e-3 of their rotation, the same connections, nails and strain.
    - A beaver walking off the culvert's edge by input and fished out: the same.
    - Online: a guest sees the same nails as the host, built, and none after the host's Reset props.
    - Reset props: both beams back at their spawns, no nails, and none of their joints left in the
      physics world.
    - Mutations, each failing its test: the bucket recovery also respawning props; the fall
      recovery respawning props; the joints no longer taking nails out of a moved body.

## Far bodies already cost nothing: a guard instead of a freeze (2026-12-03, Epic 9, #89)

#89 asks to bound the active bodies across the long Valley map: bodies far from every player should
sleep or freeze. Measured first (Valley at 10 cm, Node on the dev container; bridges placed at the
culvert, gorge and crevasse, 8 beams; the player at the summit):

| case                                                    | awake bodies   | sim ms/tick          | physics ms/tick |
| ------------------------------------------------------- | -------------- | -------------------- | --------------- |
| idle, 600 ticks                                         | 1 on average   | 1.03                 | 0.57            |
| hazards on, 60 s                                        | 1 on average   | 1.12 (one 8 ms peak) | 0.61            |
| every enabled body forced awake every tick (38 of them) | 38             | 1.76                 | 1.28            |
| a freeze prototype, hazards on, 60 s                    | 1.4 on average | 1.25                 | 0.68            |

- Rapier's own sleep already puts far bodies to sleep once they rest. The game's systems leave
  sleeping bodies alone (the wind acts only on what moves or is carried). Of the Valley's 104 dynamic
  bodies, 65 are disabled until used anyway (standing trees, the road closure's pieces).
- **The freeze is deferred.** A prototype froze resting bodies more than 40 m from every player,
  kept the flood and the joints' settling off them, thawed them on contact or when a player came
  within 30 m, and capped awake bodies at 24. It was slower than no freeze (1.25 against 1.12 ms per
  tick: 62 freezes and 34 thaws in a minute, for nothing), and it would have changed outcomes (a
  frozen bridge ignoring the flood). Revisit if phone profiling shows physics over budget.
- **The guard** (`tests/unit/valley-awake-guard.test.ts`): the same late run, hazards on, a minute.
  Awake bodies average at most 1.5 (measured 1.00, the same in every run: the sim is deterministic),
  and the median tick's physics stays under 5 ms (measured 0.55 to 0.58; the median, not the mean,
  so a loaded machine's stalls can't fail it). Two mutations fail it:
  wind acting on sleeping and resting bodies (2.14 awake on average), and a hook waking every body
  each tick (38.0).
- The all-awake figure above is recorded here, not asserted.

## Voxels: Off, plain smooth meshes (2026-11-26, Epic 10, #24)

A setting, **Settings > Video > Voxels** (on by default, saved; `?voxels=off` for one visit), switches live between the voxel lanes and plain smooth meshes. It is a render choice only: the simulation, physics and co-op are the same, and a host and a guest can each have it on or off.

- **Geometry** (`src/smooth/`): the same source the voxelizer works from. Analytic volumes (box, ellipsoid, cylinder, cone) are tessellated; custom volumes (the hollow bucket, the vest) are polygonized from their own `sample()` with marching tetrahedra; the ground is a heightfield of the level's height. Colours and surface classes come from each volume's material field, so the three voxel materials draw it.
- **Recording** (`src/smooth/recorder.ts`): what a level builds (ground, volumes, single cells such as reeds and flowers, stand trees) is captured as it is built, and a worker (`src/workers/smooth-worker.ts`) builds it once into 16 m chunk units, one unit per stand tree and stump, and shared part meshes.
- **Renderer** (`src/render/smooth-renderer.ts`): static units are uploaded once; stand trees and stumps show by each tree's state, read from the same marker channels the voxel lane reads; objects are one entity a part, posed every frame from the snapshot ring; in first person your beaver gives way to your limbs. Particles stay (some are gameplay tells, such as a tree about to fall).

**Measured** (`voxbench.mjs`, a local script: settled scene, 30 frames, SwiftShader 640 × 360, High, Xeon at 2.1 GHz with 4 cores, load about 1.3, at 12ef171 plus this change, one run each):

| Level       | Draw calls on → off | Frame median (ms) on → off |  Triangles on → off | Voxel worker (ms) on → off | Smooth build (ms) | Heap (MB) on → off |
| ----------- | ------------------: | -------------------------: | ------------------: | -------------------------: | ----------------: | -----------------: |
| River Lab   |         3,153 → 822 |                1,308 → 394 | 1,509,930 → 141,840 |                   39.4 → 0 |             1,690 |          170 → 167 |
| Timber Yard |       3,668 → 1,113 |                1,454 → 410 | 2,068,466 → 182,540 |                   35.1 → 0 |             2,408 |          206 → 210 |
| Valley      |       4,074 → 2,279 |                2,243 → 699 | 4,432,614 → 785,356 |                   29.6 → 0 |             4,419 |          418 → 253 |

Frame times are software rendering, so they show the ratio, not phone frame rates.

- **The bucket's water** is the one part whose shape `evaluate()` sets from the animation channels (its surface rises with the litres). The asset says so (`VoxelAsset.partFill`): the smooth build meshes it full, and the renderer scales it from its floor to the level for the litres now. Its surface stays flat (the voxel water's slosh tilt is not shown with voxels off).
- **A failed build** (the worker reports an error or throws, or its meshes do not load) is logged once, and the voxel lattices come back with the setting On, instead of an empty screen.
- **The debug triangle stat** counts the smooth meshes drawn when voxels are off.

**Measured** (`voxbench.mjs`, a local script: settled scene, 30 frames, SwiftShader 640 × 360, High, Xeon at 2.1 GHz with 4 cores, load about 1.3, at 12ef171 plus this change before the audit fixes, one run each):

| Level       | Draw calls on → off | Frame median (ms) on → off |  Triangles on → off | Voxel worker (ms) on → off | Smooth build (ms) | Heap (MB) on → off |
| ----------- | ------------------: | -------------------------: | ------------------: | -------------------------: | ----------------: | -----------------: |
| River Lab   |         3,153 → 822 |                1,308 → 394 | 1,509,930 → 141,840 |                   39.4 → 0 |             1,690 |          170 → 167 |
| Timber Yard |       3,668 → 1,113 |                1,454 → 410 | 2,068,466 → 182,540 |                   35.1 → 0 |             2,408 |          206 → 210 |
| Valley      |       4,074 → 2,279 |                2,243 → 699 | 4,432,614 → 785,356 |                   29.6 → 0 |             4,419 |          418 → 253 |

Frame times are software rendering, so they show the ratio, not phone frame rates.

**Tests:**

- `tests/unit/voxels-off.test.ts`: the setting and its URL override; primitives closed and wound outward; the bucket polygonized watertight and still hollow; every vertex colour and class of two boxes of known, different values (a constant magenta colour, or every value in one class, fails it); the recorder; a level's units, every object part with triangles, the water meshed from its floor to its full level; and every part of every asset sampled after differing animation channels: the bucket's water is the only part `evaluate()` reshapes, and it is declared (dropping the declaration, or meshing it at the empty level, fails it).
- `tests/e2e/smoke.spec.ts`, eight browser tests: the yard switched off live and back; the River Lab and the Valley off with no console errors; the bucket's water drawn, its surface where 10 L and 4 L put it, none when empty; a build that fails keeps the voxels on screen; the falling tree leans as a smooth tree and sheds its needles; co-op with the host on and the guest off, and the reverse. Every one that turns voxels off checks the smooth world is all there (`smoothCoverage`): static units with triangles, a part shown for every object the sim shows (stand trees are static units; your own avatar is hidden in first person), every part shown within its asset's reach of the sim's pose for the object (plus 0.5 m), and, where the scene makes particles, every one drawn. The falling-tree test also checks, in the frame its needles are seen, that every particle is drawn (12 triangles each).

Mutation check of those browser tests (each mutant built and the eight run):

| Mutant (`src/render/smooth-renderer.ts`) | yard live | River Lab | Valley | water | build fails | falling tree | co-op host on, guest off | co-op host off, guest on | Failed |
| ---------------------------------------- | --------- | --------- | ------ | ----- | ----------- | ------------ | ------------------------ | ------------------------ | -----: |
| static units dropped                     | ✘         | ✘         | ✘      | ✓     | ✓           | ✘            | ✘                        | ✘                        | 6 of 8 |
| no object parts                          | ✘         | ✘         | ✘      | ✘     | ✓           | ✘            | ✘                        | ✘                        | 7 of 8 |
| no particles                             | ✘         | ✓         | ✘      | ✓     | ✓           | ✘            | ✘                        | ✘                        | 5 of 8 |
| water not scaled to its litres           | ✓         | ✓         | ✓      | ✘     | ✓           | ✓            | ✓                        | ✓                        | 1 of 8 |

Two more, after the re-audit (each built and the eight run):

| Mutant (`src/render/smooth-renderer.ts`)          | yard live | River Lab | Valley | water | build fails | falling tree | co-op host on, guest off | co-op host off, guest on | Failed |
| ------------------------------------------------- | --------- | --------- | ------ | ----- | ----------- | ------------ | ------------------------ | ------------------------ | -----: |
| particle meshes never shown                       | ✘         | ✓         | ✘      | ✓     | ✓           | ✘            | ✘                        | ✘                        | 5 of 8 |
| object parts never placed (`setPosition` removed) | ✘         | ✘         | ✘      | ✘     | ✓           | ✓            | ✘                        | ✘                        | 6 of 8 |

The falling-tree test passes the second: its checks count the tree's parts and the particles, not where the parts are; six other tests catch it.

The tests that pass a mutant do not look at what it removes: the River Lab makes no particles at the start, the water test looks at the water only, and the failed build never builds a smooth world.

## A bucket that falls into the crevasse comes back (2026-12-03, Epic 9, #152)

The #87 audit found that a bucket falling into the crevasse on the mountain road stayed there for
good. Now it comes back to the Mountain Approach start, with the stage's 3 L spare, like a bucket
that falls in the creek.

- **Why it stayed:** the Valley had one height for "fell in", just above the creek's water
  (−0.30 m). The culvert's and the gorge's beds (−0.9 to −1.05 m) are below it, so a bucket there
  was already recovered. The crevasse's bed, 9.5 m below the road, sits right at that height
  (−0.20 to −0.35 m), so a bucket lying there mostly never counted. #87's boulder rule, which drops
  the bucket where a beaver stands on a boulder, made it more likely.
- **The rule now:** a free bucket that lies inside any crossing's gap, more than 0.5 m below the
  lower of its two rims, for 1.5 s is lost. It goes back the usual way: "The bucket fell in. A
  spare bucket (3 L) is waiting at the Mountain Approach start."
    - The gaps come from the level's own list of crossings (where each runs and how wide it is), and
      the rims are read from the ground either side. A retuned crossing, like the culvert Epic 5 is
      reworking, needs no change here.
    - A bucket on a bridge or the gorge's pier is above that line, so it stays. On a detour piece the
      gap rule doesn't fire either; #87's own rule sends it back after about 20 ticks.
- **A fall right through the floor:** a hard fall into the narrow crevasse can pass through its
  floor (found while testing online: a guest's toss went 9.5 m down, through the bed and below the
  physics' −6 m safety line). The physics then put it back at its very first spawn, the Timber Yard's
  stump, silently: no toast, no spare, the wrong stage. Now, on a journey, a bucket the physics puts
  back goes to the stage start like any lost bucket, with the toast and the spare.
    - A bucket someone is holding never counts.
- **Tests** (`tests/unit/valley-gap-recovery.test.ts`, by input; set-up places players, the
  bucket, bridges and the ute):
    - At the culvert, the gorge and the crevasse, a beaver carries the bucket to the edge and tosses
      it in. It goes down into the bed, comes back 1.5 to 3 s later to that stage's start, and the
      toast names that stage's spare.
    - With the gap check taken out, the same toss at the crevasse leaves the bucket in the bed for
      10 s with no recovery. Put back to the old rule in the level, that test fails.
    - The line itself, checked straight from the level's rule across each gap: lost 0.6 m below the
      lower rim, not lost 0.3 m below, and never on the rims. Epic 5's culvert headwalls, with tops
      0.25 m below the road, are above it. With the line moved to 0.2 m, this check fails.
    - Never recovered:
        - a bucket on either rim, 0.6 m from the edge, at all three crossings;
        - a bucket resting on a two-beam bridge over the crevasse;
        - a bucket set on the gorge's stone pier, on its cap (the centre and two corners), still up on
          it afterwards. (The first version set it at the terrain height there, inside the pier, so it
          fell through and proved nothing; the audit caught it. Counting anything over the pier as lost
          now fails this test.)
        - a bucket in the ute's tray, with the ute parked on a four-beam deck over the culvert.
    - Online, by input: a guest tosses the bucket into the crevasse; the host recovers it, the guest
      gets the spare-bucket toast, and its snapshots show the bucket back at the Mountain Approach
      start. Without the fell-through routing (or on the old rules) it fails.
    - The fell-through path itself: a bucket the physics puts back on a journey goes to the stage
      start with the toast and the spare. Without the routing, it fails.

## Epic 8: polish: the barrier hand-over, and the goose and the closure one at a time (2026-12-03)

- **Two carrying the barrier, one lets go mid-corner.** Two players carried it back down the road,
  and at the turn one let go while the other walked forward out to the side. The other held on
  10 times in 10 (idle 0 to 9 ticks first), but the margin was thin. The lone holder's hand-speed
  cap (#150) switched on at that moment all at once. The grip was then stretched past its break
  distance for 18 ticks, of the 24 (0.4 s) that let go, with a peak of 1.72 m. That's worse than
  with no cap at all (12 to 14 ticks, 1.43 m).
    - **Now the cap eases back in** over 0.3 s (`SWING_EASE_S`) when a shared hold becomes a lone
      one. Measured again: 14 ticks at most, peak 1.47 to 1.48 m, 10 times in 10. The margin
      is now 10 ticks.
    - **The original corner sweep** (one player, forward round the corner) still holds 10 times in
      10, at 0.23 to 0.25 m. The snag through the fence posts still lets go 10 times in 10.
    - **The test asserts** 10 in 10 held and clear, and the longest stretch at 14 ticks plus an
      allowance of 2. Mutation check: with the cap all at once again (no ease-in), it's 18, and the
      test fails. A release that let go every holder's grip fails it too.
- **The goose and the road closure, one at a time:** tested by input in the Valley with just
  those two hazards.
    - While the goose is after the bucket, walking through the closure's tell window brings no
      closure. Once the goose is home and the quiet spell is out, it comes.
    - While the closure is on, carrying the bucket up to the goose brings no honk.
    - Mutation checks: with either one left out of the director's "busy", the test fails.
- **The playtest summary's order:** checked; "how the hazards ended" is already in play order (each
  hazard where it first ended). No change.
- **Code:** `src/sim/physics/world.ts` (`SWING_EASE_S`, a rig's `swingBlend`: a few lines in the
  hand's clamp). Tests in `tests/unit/road-closure.test.ts`.
- **Unit tests:** 1314 pass (138 files, both voxel sizes), on `epics-part-3` b668833.

## Epic 8: the goose (2026-11-27, #78)

A goose lives on the bank by the bucket's stump, in the Timber Yard and in the Valley's yard. Carry
the bucket near it and it honks, rears up, and comes for the bucket.

- **Where:** its patch is on the near bank, 4.3 m from the bucket's stump. It never goes more than
  12 m from there, and never onto the bridge or into the water. In the Valley it stays on its bank
  too (tested: walking off along the water with it after you, it never goes over the edge).
- **When:** someone carrying the bucket comes within 5 m of its patch. It goes through the shared
  budget: not in the first 20 s, one hazard at a time, at most twice a run, a minute apart.
    - **By design, it comes almost every run:** the bucket's stump is 4.3 m from the patch, inside
      those 5 m. So picking the bucket up for the first time after the quiet start brings the goose
      nearly every time. The budget caps it at twice a run, a minute apart.
- **The tell:** a honk (a new sound: two nasal blasts, the second lower) and a toast: "HONK! The
  goose has seen your bucket. Put it down, dodge, or get someone to distract it!" It rears up (neck
  tall, wings spread, beak opening and shutting) and stands still for 2 s. Only then does it come,
  at 3.2 m/s: faster than a walk (2.2), slower than a beaver running with the bucket. Measured by
  input, that's 3.8–4.2 m/s alone and 3.6–4.1 m/s for two carrying it together.
- **The peck:** reaching the bucket in someone's hands, it knocks it out of them with a small shove.
  The bucket's own water physics decides what spills: in the test it kept 7.5 L of 10. Then it
  waddles home. Water and time, never the run.
    - The shove never sends the bucket out over the water (then it just drops), and the bearer
      isn't touched. Tested: side-on at the bank's edge, holding the bucket towards the goose's
      patch, the goose comes at it from the yard side, so its push points at the creek. The bucket
      drops where it was, on the bank. Mutation check: without that clamp it goes into the creek
      and is fished out to the stump, 4.35 m off, and the test fails.
    - The worst case is tested: the bearer stands on the very edge of the bank with the creek
      behind and the goose coming from the yard. After the peck they haven't moved, nobody fell
      in, and the bucket stayed on the bank.
- **Lead time, measured by input:** walking straight at it with the bucket, the peck came 2.50 s
  after the honk. It can't come sooner than 2 s: it doesn't move during the tell.
- **Ways to deal with it, each tested by input:**
    - put the bucket down: it loses interest, honks once and goes home;
    - run off with it: it gives up at the edge of its patch (or after 8 s). Tested alone and with
      two carrying it, running 4.14 and 4.20 m/s against its 3.2;
    - get someone else to run at it: it turns on them for 4 s, harmlessly, while the bucket gets
      away, then goes home.
- **It's after the bucket, not a person:** carrying it together, if the one it's after lets go,
  it goes for the other. Tested by input: two carry it up, it comes for one, that one lets go, and
  it turns on the other and pecks the bucket loose (not "the bucket put down"). Mutation check:
  without the switch it gives up there, and the test fails.
- **No timer on the player:** it's over when the goose is back on its patch.
- **The playtest log** says how each goose ended: pecked the bucket loose, the bucket put down,
  outrun, or distracted. Each is tested in its scenario.
- **Online, tested:** a guest carrying the bucket is chased and pecked just the same (the host
  runs the goose), and the guest gets the toasts (so the honks) and sees the goose where the host
  has it. During the tell, the guest's goose rears up as the host's does: its neck and wings
  channels match the host's to the codec's step (1/500). Mutation check: with the goose's
  animation channels set to 0, the test fails.
- **It has no physics body:** the sim walks it over the ground, so it can't shove props about or be
  launched.
- **Code:** `src/sim/hazard-goose.ts`, `src/assets/goose.ts` (a grey-brown goose with a black neck
  and head and a white chin strap, from the existing palette), the honk in `synth.ts`, the patch in
  `timber-yard.ts` and `valley.ts`, and a few lines in the director, lab-sim and lab-entities. No
  new HazardNet fields.
- **Network budget (NET_PROTOCOL 3):** the goose is now a real entity in the worst-case test
  (`net-headroom.test.ts`), in place of the stand-in it had. Every one of the Valley's 142 entities
  moving, the longest messages, 64 nails and eight players: 4043 of 4096 UTF-8 bytes, and 4045
  with the winch's rope hooked into the dolly (#144). Every entity is listed, none waiting more
  than 2 snapshots.
- **Brought up to date:** the goose's four commits were put on `epics-part-3` (5c77c82) one by
  one; the old copy of the playtest-log commit they sat on was left out, since #145 has it. Each
  conflict kept both sides:
    - `hazards.ts`: the reset clears the outcomes and the handbrake's chocked flag (#145), and resets
      the goose;
    - `game-audio.ts`: the honks are in the per-kind sound table (#145) under `hazard`, beside the
      closure's clunk (now with CLOSURE_SHUT) and the tree;
    - `audio.test.ts`: both the closure's three clunks and the goose's four honks are checked;
    - `docs/playtest.md`: the closure's new endings (#147) and the goose's;
    - `docs/progress.md`: this section on top; the old playlog copy dropped.
- **Tests:** `tests/unit/goose.test.ts` (12 tests, at both voxel sizes), the honk in
  `audio.test.ts`, and the budget in `net-headroom.test.ts`.
- **The yard's browser tests count it:** the goose is a voxel object in the Timber Yard, one more
  than before in each count.
    - The level-1 test, once the game runs, now waits for 34: the 32, the goose and your own beaver
      body. Paused at its seek the frames still show 32.
    - Split screen with two beavers: 35; back to one, 34. Online, the guest's frame: 35.
- **Unit tests:** 1288 pass (134 files, both voxel sizes), on `epics-part-3` 9f61dbf.

## Epic 5, D2: the gorge and the crevasse need nailed cantilevers (2026-12-03, #54)

Loose beams no longer get the bucket over the Valley's crossings on foot, as D1 did for the ute at the
culvert. One rule holds across the level: a loose 3.2 m beam can't reach. The way over is a cantilever
from the rim, nailed down at its back end. Loose, it tips in; nailed, it carries a beaver with the
bucket. The creek is unchanged: it is the Timber Yard's loose-beam lesson, and the ute's route.

### The level (`src/levels/valley.ts`; `CHANNELS`, `GORGE` and `CREVASSE` are the single source)

- **The crevasse: 4.4 m (hw 2.2), with a sharp 0.1 m lip.**
    - A beaver's sprint jump (no bucket) first touches 4.04–4.11 m past the edge, so it clears 0 of 6.
      This is asserted as a guard.
    - The crossing is two cantilevers, one from each rim, 2.2 m out, nailed 3 each, tips meeting.
    - From the near cantilever's tip, a beaver jumps to the far rim (5 of 5, landing 1.00–1.25 m past
      the edge) to lay the far one.
    - The near-side-only build (a cantilever plus a 2.4 m plank) didn't carry at any width that stops
      the jump.
- **The gorge: 3.4 m from each rim to the pier (hw 4.0)**, so a beam laid rim to pier is 0.1 m short
  at each end, as at the culvert.
    - The crossing is a beam across the pier, loose (the pier's 1.2 m holds it), reaching 1.0 m out
      over each span. A cantilever 2.4 m out from each rim meets it, nailed 3 each at its back end.
    - The rim caps are 2.0 m deep, so a cantilever's whole back end rests on stone. A beaver holding
      the bucket can't jump, and can't step up onto a beam end hanging over the ground.
    - At hw 3.4, loose beams laid rim to pier (0.2 m bearing) still carried the bucket, 5 of 5. That
      control is why the gorge is 4.0.
- **Scenery keeps clear of the old widths** (`clearHw`), so the trees and rocks stand where they did.
- **The crevasse's boulder detour (#87) follows the new width.** Six boulders, derived from
  `CREVASSE`, fill it, with the outer two against its walls, and the path's bends move 1 m out.

### Measured (`foot-crossings.test.ts`, by input; the timber laid and nailed by setup through `hammerAt`)

| Crossing | Build                                     | Bucket over (5 fixed variations) |
| -------- | ----------------------------------------- | -------------------------------- |
| crevasse | cantilevers nailed 3 + 3                  | **5/5**                          |
| crevasse | loose                                     | 0/5                              |
| crevasse | near cantilever loose (control)           | 0/5                              |
| gorge    | cantilevers nailed 3 + 3, pier beam loose | **5/5**                          |
| gorge    | cantilevers loose                         | 0/5                              |
| gorge    | loose beams rim to pier (the old way)     | 0/5                              |

- **Deflection:** a beaver with the bucket 1.9 m out on the gorge's 2.4 m cantilever: down 6.1 mm, it
  holds. The nails must go at the back end: 3 nails just behind the edge let it go.
- **Getting about the gorge alone (no bucket, no timber carried), 5/5 each:**
    - rim → pier by a sprint jump;
    - along the nailed near cantilever, then a walking hop to the pier;
    - along the pier beam, then a jump to the far rim.
    - These test only moving about. Whether one beaver can also carry the pier beam and the far
      cantilever over is not measured. The far cantilever's nails go in at its back end, so its builder
      stands on the far rim.
- **The crevasse can be built alone from the near side** (the audit of #167 measured it): a beaver
  carried a beam out along the nailed near cantilever and laid it on the far rim 5/5, then crossed
  with the bucket 3/5. That build is 3 nails.
- **A beaver who falls into the crevasse** comes back by the checkpoint path, at its last safe footing
  behind the rim. The bucket's recovery is #154's.

### A free cantilever sleeps (found by #89's awake guard, on e79c3c8)

The guard (a late Valley run, bridges built, 60 s) read 3.94 awake bodies on average against its 1.5.
Two causes, each fixed in its own commit:

- **The crevasse's cantilevers never slept** (`stress.ts`). Each time one fell asleep, Rapier zeroed
  its velocity (about 3.5 mm/s), and the stress meter read that change as a load: 7.7 N on the
  36.5 kg beam, over the 2 % steadiness margin. So it was marked unsettled, woken, and so on, every
  half second. Now a connection whose pieces all fell asleep in the step takes no new reading: they
  keep what they last carried, as they do in every step they sleep through, and what next loads them
  wakes them first.
    - A lone cantilever is asleep 2.95 s after its prop comes away, the meeting pair 2.32 s. Neither
      wakes in the next 10 s.
    - Real loads wake it: a beaver walking on (by input) on the tick of the first touch, the bucket
      dropped on on the tick it lands, a plank knocked into its side 1 tick after.
    - Every other row is unchanged, old code against new on the same tree: creep, breaking, joints,
      joints-sleep, bridge-gate (#151) and the D1 and D2 rows. The one number that moved: the gorge
      cantilever's deflection, 6.4 to 6.1 mm.
    - A bridge asleep before the load: bridge-gate's new row (proper and underbuilt left until every
      nailed piece sleeps, at least two steps after building, then the loaded ute) gives the same
      results with the old code and the new: proper asleep after 0.50 s, across at peak 0.04;
      underbuilt asleep after 2.12 s, peak 4.21, creak@512, break@609, break@644, in the creek.
      joints-sleep's log dropped on a sleeping bridge is unchanged too (peak 0.130).
    - Without the change, the cantilever tests fail and the guard reads 1.94.
    - Making the moment's margin scale with the piece's length was tried first; it isn't needed (the
      tests pass without it), and it would loosen every joint's steadiness, so it was left out.
- **The gorge's beam pile rocked** (level). Laid on the hillside, three of its four beams rocked on
  the terrain's 0.2 m collision cells (0.3 rad/s) and crept 2.6 cm in 20 s, the whole run, in every
  game (before #54 too: beam-8, left there, was the guard's 1.00). It now rests on two timber
  bearers, one under each end, level: the beams are asleep from 0.53 s and don't move. The pile is
  where it was, its beams 1 cm higher.

With both, the guard reads 0.00.

### Nails

The required worst case for #54's three crossings is **46** of the level's 160 (#164): the culvert's
nailed deck 34, the crevasse 6, the gorge 6. The culvert's loose 15-plank deck takes 8 instead. With
the creek's bridge to the gate's plan (12), a full Valley run takes 58 at most. (Epic 10's 66–82 was
estimated before these designs: it took the gorge at 16 and the crevasse at 8–12.)

### Found by #167's audit, fixed

- **The snapped trestle floated in the widened gorge** (left at its place for the old width), and a
  loose beam laid from the pier at t 0.8 rested on it and carried a beaver with the bucket over the far
  span. It now hangs nearly upright against the far wall, its top just under the rim, set out from
  `GORGE.hw`. Hung slantwise from the rim, as before, it still caught one.
    - A guard: a loose beam laid from the pier over either span, at seven places across the pier
      (t -1.2 to 1.2), falls in, every one (its middle ends near the gorge's floor, y 0.2-0.6).
- **The crevasse's four hi-vis posts** stood inside the widened crevasse, on its floor. They are set
  out from its edges now (0.7 m back, as they were).
- **The set-down rule had lost its only test** (a bucket nobody holds can't be taken across a gap,
  `HANDOVER_TEXT`). No crossing leaves a resting bucket within reach from across since #54 (the
  culvert's headwall seats, 2.4 m apart, put it 2.91 m from the eye). The test is at the works' two
  crate stacks now: set down on one, within reach of a beaver on the other, nothing to stand on
  between: refused, with the hint. With the rule switched off, it fails.

### Tests changed for the new widths (no assert loosened; each new number measured)

- **`valley-awake-guard`** (#89): the gorge takes three names (a beam on the pier, two cantilevers),
  not four. A new row: the gorge's pile asleep within 1 s at the start, and no creep in 20 s.
- **`friction-optin`:** 0.8 +2, the pile's bearers.

- **`valley.test`:** a beam now spans only the culvert's headwalls. Over the gorge's spans and the
  crevasse, a beam laid centred falls in.
- **`valley-water-flags`:**
    - `bridge()` builds the gorge and the crevasse as above.
    - The crevasse jump row asserts the beaver alone doesn't get over. It hits the far wall 4.15 of
      4.42 m out.
    - The crevasse throw aims 3 m past the far rim, where it aimed before. 4 m past is now the spring
      butt, where a bucket can't be picked up again.
    - Pick-up spots skip ground over a gap.
    - The gorge's hand-over and set-down tests: at 3.4 m the stable edges are beyond the 1.9 m reach,
      and the bucket at an edge is out of reach from across. Those preconditions are now asserted as
      measured, and the refusals still are.
- **`valley-detours`:** the crevasse's rims and far banks come from `CREVASSE`, and the ute starts
  where #87 started it. The built-crevasse control walks along the bridge before turning for the flag.
  The mid-air bounce starts at the fourth boulder, about as far from the far edge as #87's first was,
  and keeps #87's bound.
- **`valley-weather`:** the crevasse's squall spot is derived from `CREVASSE`, 1.5 m short of its
  edge, so it stays in the snow.
- **D1 fix:** the culvert's 17 planks are stacked down the road from the dump's beams. Up the road,
  a beam carried off the dump swung through them, and four rain carries changed.

## Epic 5, D1: the culvert needs a deck for the ute (2026-12-03, #54)

The forest road's culvert used to be crossed on loose beams. Now the loaded ute needs a deck built
over the old culvert's headwalls. The rule, as the owner gave it: the crossing counts when the
loaded ute's rear axle, driven by input, reaches the far bank. A break after that is reported, not
failed.

### The level (`src/levels/valley.ts`, all in `DITCH`)

- **The ditch at the road is 3.4 m wide (hw 1.7).** A 3.2 m beam laid along the road on a wheel line
  is 0.1 m short of a bank at each end. This is asserted.
- **Four concrete headwall seats** stand at the road's edges, 0.88–1.38 m off its centre line.
  Each is 0.4 m deep under a beam's end, and a beam plus a plank on it is flush with the road.
  Beams can only seat outside the ute's wheels (track ±0.68, tyres 0.12 wide), so the wheels need
  planks across the beams.
- **Concrete kerbs cap each bank between the headwalls.** They are flush with the road and square
  at the ditch's face. The terrain's own edge is only as sharp as its 0.2 m collision cells, and that
  soft edge stalled the ute where the deck ended.
- **A concrete cill along each kerb's foot** (`cill` 0.05, `culvertCills`), at the kerb's height and
  square to the road, with its face 1.65 m from the culvert's middle on the road's line. A deck on the
  headwalls (square to the road, as the beams lie) ends 3–5 cm short of it all across. The end planks
  butt against it.
    - Why: after the merge of #143 (9f61dbf), the loose 15-plank deck stalled "as laid". A trace
      showed the front wheels shoving the last plank out through the skewed 0.04–0.16 m gap to the
      ditch's face: it went 2.18 m, onto the far bank. The rear (driven) wheels dropped into the hole
      it left, and the chassis came to rest on the deck's end at 1.61 m. #143 moved nothing near the
      deck (sinking or removing the culvert's fallen trunk changed nothing), so the deck had been on a
      knife edge.
    - The gap between the cills (3.3 m) is still wider than a beam is long (3.2 m). This is asserted.
- **The bridge runs straight along the route,** square to the banks. The road bends about 8°
  there, and its width absorbs that.
- **17 planks are stacked at the log dump** with its three beams (`CULVERT_PLANKS`, entities 600+,
  after the dolly, so every earlier snapshot slot stays put).
- **Scenery still keeps clear of the ditch's old width** (`clearHw` 1.2). The forest's trees and rocks
  come from one random stream, so widening the ditch had moved every one of them, and two
  road-closure tests with them. They now stand where they stood (layout hash unchanged).

### Measured (`culvert.test.ts`, 10 cm cells)

- **Set up by hand, and said so in the test:** the timber laid, nailed by aimed hammer blows, the ute
  8 m short of the culvert with two short logs in its bed (113 kg).
- **By input:** boarding the ute and driving it. A beaver nails a beam into a headwall from the kerb
  behind it.
- **The driver** steers with bridge-gate's `boardAndDrive` law (4 × offset + 3 × heading error).
- **The five variations** were fixed before any run: the timber laid 0–2 cm off, throttle 0.35 to
  0.5, waits of 0–1.5 s. Two more were added with the cill, before any run of it: laid 4 cm off the
  line either way.

    With the cill, over the 7 variations:

    | Build                                  | Nails | Across                |
    | -------------------------------------- | ----- | --------------------- |
    | two loose beams on the wheel lines     | 0     | 0/7 (3 in the ditch)  |
    | the bare beam pair on the headwalls    | 8     | 0/7 (1 in the ditch)  |
    | loose deck, 13 planks                  | 8     | 5/7 (reported; ±4 cm) |
    | loose deck, 15 planks                  | 8     | **7/7**               |
    | nailed deck, 13 planks                 | 34    | **7/7**               |
    | nailed deck, 15 planks                 | 38    | 7/7                   |
    | loose 15, first (heading-only) driver  | 8     | 7/7 (reported)        |
    | nailed 13, first (heading-only) driver | 34    | 7/7 (reported)        |
    - **Asserted:** loose beams and the bare pair never get across. The two cheapest decks (nailed 13,
      loose 15) always do.
    - **The cause is asserted too:** in every asserted run, each end plank's outer edge stays at the
      cill's face (1.65 m, 1 cm for the contact) and its middle on the beams. The loose 15's end
      planks moved out at most 0.037 m and across at most 0.042 m. With the cill taken out, this
      assert fails first: the last plank's edge goes to 3.78 m.
    - Before the cill (after #143): loose 15 got across 4/5 and loose 13 4/5; the nailed decks 5/5.
    - **Supply:** 17 planks, the loose deck plus 2 spare, so either deck can be built (stacked down the
      road from the beams, since D2).
    - **The first driver** also gets across every time once the level is fixed. Before the kerbs and the
      square bridge line, the nailed decks stalled once in five: a wheel dropped where the deck ended
      short of a soft, skewed bank.

- **A bucket** resting on a headwall or on the deck is never taken for lost (Epic 9's crossing floors).
- **Network** (on e79c3c8, NET_PROTOCOL 4): with all 159 entities moving and 160 nails (the cap) that
  no guest acknowledges, the host state is 4042 UTF-8 bytes and no entity waits more than 2 snapshots
  (`net-headroom`).

### Findings

- **The level's nail cap (`NAIL.maxTotal`).** It was 64 when D1 was built, and the nailed deck took
  34 of it. (The 66–82 for a full run, in Epic 10's section, was estimated before D2's designs; as
  built, a full run is 58: see D2's Nails.)
    - Ruled: Epic 10 made nail marks ack-listed and raised the cap to 160 (#164). D1 landed after it.
- **The wheels are raycasts:** a wheel over a gap between planks loses its support. Decks must be
  closely boarded. With 8 spaced planks the ute dragged on its chassis.
- **Fixed in passing:** the headwall boxes had their u and t axes swapped (a piece's local x runs
  along t in the route frame).

### Tests changed

- `valley-gap-recovery` (#154): its culvert control laid four 3.2 m beams loose over the ditch for
  the ute. They no longer reach and fell in, so the bucket was recovered. It now lays D1's deck by
  setup (`culvertDeck`: two beams on the headwall seats, 15 planks across): the bucket in the parked
  ute's tray is never recovered. With no planks laid, the test fails (the ute ends below the rim).
- `friction-optin`: the Valley's collider census, pinned. 0.7 goes up by 17 (the culvert's planks)
  and 0.8 by 11 (the static pieces: 4 headwall seats, 2 kerbs, 2 cills, and 3 more boulders in the
  wider crevasse). Counted piece by piece against d7c43bd.
- `valley.test`: the culvert's beams go on its headwalls.
- `valley-water-flags`: the culvert's foot crossing moves onto the headwalls.
    - Along the 3.4 m span, the middle beaver walks 1 m along the beams before handing the bucket
      on, and each beaver turns to face the one it hands to.
    - The online test puts the two beavers on the headwalls, 2.4 m apart. From the rims, 3.4 m apart,
      the guest can't reach the bucket at all, so the rule would never be what refuses it.

## Epic 5, chunk C: the gate (2026-11-27, #53)

The epic's gate, as #53 states it: a properly built bridge holds a loaded ute, an underbuilt one
fails every time, there are two plausible layouts, and the joint graph is right online with 1 to 4
clients. This chunk is tests only: no game code changed.

### What is tested, and how

- **By input:** the ute is boarded (look at the driver's door, grab) and driven. Online, guests
  drive the nails (aim, F) and a guest drives the ute.
- **Placed by setup, and said so in the tests:** the beams laid on the seats, the ute on the bank,
  its load (two halves of a bucked log, 113 kg, in the bed), and where each beaver stands.
- **The proper bridge** is the gate's own nail plan from part 2: four nails across each near end,
  two across each far end (12 in all).

### Measured (actual, 10 cm cells; both cell sizes pass)

- **The loaded ute (854 kg) on the proper yard bridge** (`bridge-gate.test.ts`): across in 6.3 s,
  peak utilization 0.04 (creak at 0.55), all 4 joints holding, both halves still in the bed.
- **Five variations, fixed before any run** (beams laid ±1–2 cm across and along, throttle 0.35
  to 0.5, setting off 0 to 1.5 s after building). Every one is run on every bridge, then judged:

    | Variation                        | Throttle | Proper (12 nails) | Two nails per end (reported) | Underbuilt: creak to break, outcome |
    | -------------------------------- | -------- | ----------------- | ---------------------------- | ----------------------------------- |
    | as laid                          | 0.35     | peak 0.04, across | peak 0.47, across            | 1.65 s, the ute in the creek        |
    | 2 cm east                        | 0.35     | peak 0.11, across | peak 0.09, across            | 1.65 s, the ute in the creek        |
    | 2 cm west, 2 cm nearer, 0.5 s on | 0.40     | peak 0.04, across | peak 0.19, across            | 2.38 s, the ute in the creek        |
    | 2 cm further out                 | 0.45     | peak 0.03, across | peak 0.09, across            | 1.47 s, the ute in the creek        |
    | 1 cm east, 1 cm nearer, 1.5 s on | 0.50     | peak 0.02, across | peak 0.15, across            | 1.47 s, the ute in the creek        |
    - **Asserted:** the proper bridge is crossed with no creak and nothing broken; the underbuilt one
      creaks first, breaks after the warning, and the ute goes into the creek.
    - **A precondition, not an outcome:** in every run the ute's front axle got past the near
      abutment's face, onto the span. A stall at the entry would count as neither a pass nor a fail.

- **A second layout, short timber on a pier:** planks (2.4 m, too short for the 2.6 m gap), two per
  wheel line, butted on a stone pier placed in mid-creek, each nailed to the pier and its bank
  (8 joints, 16 nails).
    - With the pier: the loaded ute crosses, peak 0.26, no creak.
    - Without it: the same planks, propped while nailed to their banks, creak and give way under
      it, and it does not get across.
- **Online, for 1 to 4 clients** (`bridge-online.test.ts`): every update a guest receives is
  checked against the host's own nail marks put through the wire's encode and decode. That allows
  only the codec's quantisation: nail heads in millimetres in their piece's frame (int16), entity
  indices and strain levels (0–2) exact.
    - **The proper bridge:** guests drive all 8 nails by input, and a guest drives the loaded ute
      across. With 3 or more clients, a guest joins late and gets the whole graph with its first
      update. Compared: 303, 496 and 806 updates for 2, 3 and 4 clients, every one equal.
    - **The underbuilt bridge:** both beams give way under the loaded ute. Guests are shown strain
      up to 2 (groaning) first, and every update stays equal, so the breaks reach every guest in
      the same update as the host.
    - **Mutation checks:** guests not applying the host's strain fails 3 of these tests; guests
      keeping only their first nail graph fails 6.
- **In the browser** (`smoke.spec.ts`): a nail the host drives shows on the guest as one nail head.

### Found on the way

- **The approach:** the underbuilt beams tip on the bank's lip and lift their back ends 22 cm.
    - From the old 3.2 m run-up, a loaded ute meets that step at 1.0 m/s and cannot climb it (an
      empty one, at 1.15 m/s, can). So the runs start 6 m back.
    - Throttle 0.3 is not used for the same reason. Throttles are chosen from the approach alone, the
      same for every bridge.
- **Two nails per beam end** (the earlier tests' "proper") creaked at 0.90 under a loaded ute at
  throttle 0.3 from the 6 m run-up. It held, but with less margin than the gate's plan, so it is
  kept as a reported row. Two of its 8 nails glance off as laid.
- **Nailing by input from a bank:** the hammer drives only within 35 degrees of straight down from
  the eye, so a beaver stands on the abutment beside the beam, not on the bank behind it.
  `placePlayer` casts from just above the terrain, which over the creek is the creek bed, below the
  abutment; the tests stand them on its top by hand.

## Split screen for up to four players on one screen (2026-11-23, Epic 10, #22)

Local co-op used to stop at two players. Now up to four can share one screen. It's still one
world and one simulation, with a view per player.

### What changed for players

- **Plug in up to four controllers.** Each new pad that presses a button joins as the next player
  (P2, P3, P4), and the screen splits:
    - two players: top and bottom;
    - three players: player 1 across the top, players 2 and 3 side by side below;
    - four players: quarters.
- **Each view has its own crosshair, prompt and coloured P-label**, placed inside that view.
  Thin lines divide the views.
- **Unplugging a pad** removes that player's view and body. Players after them move up one place,
  so the screen never shows a gap. If player 1's pad leaves, player 1 stays (they still have the
  keyboard and mouse).
- A fifth pad is ignored. Online guests stay at one view, as before.

### Tests (actual)

| Test                                                                                                                                                                                                                                                                                                                                                                        | Result         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `tests/unit/local-players.test.ts`: four pads join; a fifth is refused; a middle pad leaving moves the rest up; player 1 leaving keeps the others in place; rejoin                                                                                                                                                                                                          | pass           |
| `tests/e2e/split-screen.spec.ts`: four views are each lit and each different; four crosshairs at the quarter centres; P1–P4 each inside their quarter; players 2, 3 and 4 each walk on their own commands while the others stay put; the three-view layout; back to one view with the extra bodies gone (the voxel objects back to the count with one player) and no errors | pass (2.1 min) |
| Existing two-player co-op and split-screen nail-outline tests                                                                                                                                                                                                                                                                                                               | pass           |

### Cost per extra view (measured in this container)

The yard at low quality, 1280×720, after 12 s at each count. The container draws with a software
GPU (SwiftShader), so its frame times aren't real-hardware numbers. Draw calls are the fair
comparison.

| Views | Draw calls | Avg frame (software GPU) |
| ----- | ---------- | ------------------------ |
| 1     | 2007       | 1269 ms                  |
| 2     | 2624       | 1316 ms                  |
| 3     | 3666       | 1396 ms                  |
| 4     | 4745       | 1490 ms                  |

Each extra view adds about 600–1100 draw calls, because each view culls and draws the scene
again. Going back to one view returned to 2029 draw calls.

**Where it goes: the sun's shadows.** The engine draws the sun's shadow map again for every camera.
A second run, averaging 5 samples at each count, with the sun's shadows switched on and off:

| Views | Yard, shadows on | Yard, shadows off | Valley, shadows on | Valley, shadows off |
| ----- | ---------------- | ----------------- | ------------------ | ------------------- |
| 1     | 1991             | 727               | 1529               | 825                 |
| 2     | 2443             | 1052              | 1362               | 988                 |
| 3     | 3286             | 1343              | 1539               | 1165                |
| 4     | 4137             | 1612              | 1530               | 1178                |

On the yard, about two thirds of the draw calls are shadows. Four views without them (1612) cost
less than one view with them (1991). The Valley's shadow count barely grows with views; its
shadowed ground near the camera is already merged into few pieces. Four views on a real phone GPU
are untested.

**What changed for it: fewer shadow cascades at three and four views.** One or two views keep
each preset's shadows exactly as before.

- **Low:** three views draw one cascade instead of two; four views draw no sun shadows.
- **High:** three and four views draw two cascades instead of three.
- There is no cap on the number of views.

Yard, Low, draw calls (averaged over 5 samples):

| Views | 2 cascades | 1 cascade | Off  | Now               |
| ----- | ---------- | --------- | ---- | ----------------- |
| 1     | 1991       | 1515      | 727  | 1991 (2 cascades) |
| 2     | 2443       | 1840      | 1052 | 2443 (2 cascades) |
| 3     | 3286       | 2525      | 1343 | 2525 (1 cascade)  |
| 4     | 4137       | 3188      | 1612 | 1612 (off)        |

Four views with one cascade still cost 1.6 times one view, so four views on Low go without.

Cutting each view's draw calls (#109) pays again for every view: shadows are drawn per camera.
No phone GPU was measured.

Tests:

- `tests/unit/split-shadows.test.ts`: one and two views keep each preset unchanged; three and four
  views on each preset.
- The four-view browser test reads the sun's settings at 1, 2, 4, 3 and back to 1 views on Low.

## Foot detours over three Valley crossings, and the bucket still has to go over the bridge (2026-11-27, Epic 9, #87)

Three narrow paths now go round the Valley's crossings, for beavers on foot:

- **Stepping stones** across Shallow Creek, upstream of the old bridge: four stones rising towards
  the far bank.
- **A fallen trunk** over the culvert, resting on both rims.
- **Three boulders** wedged side by side in the crevasse.

Each path leaves the road and comes back to it. They are graded like the side paths: the banks'
cross-fall is at most 0.11 m over a beaver's width, at the trunk path's corner. No tree or rock
stands on them. They keep clear of the logging and lookout tracks (the detours are on the other
side of the road), the road closure's barrier (u 22) and its sign (u 10.5). The trees, rocks and
flowers elsewhere are exactly where they were.

**The bucket can't go over a detour.** The detours' pieces are tagged in the level ("stepping
stones", "fallen trunk", "boulders"):

- A beaver standing on one can't hold the bucket. A grab is refused, and a carried bucket drops
  where they stand. The first time, the toast says "The bucket's too awkward for the stepping
  stones: build the crossing to get it over." The usual let-go sound plays.
- Nobody can take hold of a bucket lying on a piece, from a piece or from the bank. If it's left
  there for a third of a second, it goes back to the stage start like a bucket that fell in ("The
  bucket can't be carried on the boulders. A spare bucket (3 L) is waiting at the Mountain Approach
  start.").
    - This second half was added after measuring. With only the first half, a beaver on the
      crevasse's near rim could set the bucket on the first boulder, and a beaver on the far rim
      picked it up (2.7 m from their eye, inside the 2.6 m reach to the bucket's near side). The same
      hand-over across the bare road crossings fails: the far beaver can't reach.
- **What counts as standing on a piece is what the beaver's feet touch**, the whole 0.3 m-radius
  foot, not the point under its middle. The first version checked the middle point (plus 0.1 m),
  and the audit found the hole: a beaver walking the fallen trunk 0.4 to 0.45 m off its middle
  line, or the boulders 0.5 to 0.55 m off theirs, stood on the piece by the rim of its foot and
  carried the bucket over, and the stage counted it. Now a short downward sweep of the foot finds
  the piece. A new test walks each detour (stones, trunk, boulders) with the bucket at every 5 cm
  from 0.75 m one side of the line to 0.75 m the other. At every offset where the beaver stays on,
  the bucket is dropped and no stage completes. Put back to the middle-point check, the trunk and
  boulder sweeps fail.
- A plank laid flat over the stones is building. A beaver standing on it holds the bucket (their
  feet are on the plank, above the stone), and a bucket set on it isn't "on the stones".
    - The audit caught a weak test here: the plank had been set on its 10 cm edge, and a bucket on
      it slid off, so the old test only passed by grabbing it mid-slide. The test now lays the
      plank flat. A bucket set on it is still there 150 ticks (2.5 s) later, and a beaver standing
      on the plank picks it up after a slow look.
- The stage objectives say so: "the stepping stones are feet only", "the fallen trunk is feet
  only", "the boulders are feet only".
- **Objectives shortened to fit at 160 % text size.** On an 844×390 phone with the debug panel
  open, the longer objectives ran into the settings chip. Now "Bridge the crevasse on the road",
  "Stack crates up the wall: set the bucket on one, lift it from the top" and "Water the flower:
  hold the bucket in the stone ring and pour (R)". Shallow Creek's says what to carry where again:
  "Bridge the creek, bucket to the flag (the stepping stones are feet only)". A new browser test
  visits all 7 Valley stages and checks each real objective at 160 % on 5 screen shapes, panel open
  and closed. It moves between stages by teleporting the beaver and setting a full bucket down at
  each flag, so it checks the layout, not the play. Before the change it failed at stages 5, 6 and
  7 at 844×390.

**Tests** (`tests/unit/valley-detours.test.ts`, all by input; set-up places players, the bucket and
a built bridge). Each of these fails to get the bucket over:

- carried onto the stepping stones: it was held on a stone for at most 1 tick, then dropped and
  went back to the start;
- carried with a running jump onto the stones (the jump is refused while holding the bucket);
- alone: set down on a stone from the bank, then reached for from the bank, and from a stone;
- passed from a beaver on the bank to one on a stone;
- set on a boulder from the near rim, then reached for from the far rim;
- two carriers: the one who steps onto a stone lets go, and the one left on the bank drops it on the
  next step;
- dragged along the fallen trunk;
- driven at in the ute: at each detour, the ute never got onto the far bank;
- online: a guest on a stone can't take it from the host. The guest is told it holds nothing, sees
  the toast, and its snapshots show the bucket within 0.3 m of where the host has it.

Each detour's "goes back" toast names its own stage and spare: "A spare (empty) one is waiting at
the Shallow Creek start" at the creek, "A spare bucket (3 L) is waiting at the Forest Road start" at
the culvert, and the Mountain Approach's 3 L at the crevasse. Only a bucket that rests on a piece
counts: one flying up the boulders, clipping the first and flying on, touched them for under a third
of a second and landed on the far rim with no respawn (tested).

These work alongside the rules that keep the bucket off the bare crossings (#132): no jumping
holding it or grabbing it in mid-air, taking it only with ground between you and it (and, hand to
hand, standing within 1.9 m), and the taps past a crossing shut until its stage.

- In each grab the rules run in this order: mid-air, then the detour pieces, then the ground to the
  bucket, then hand to hand. A pass that more than one would refuse says the specific thing ("too
  awkward for the stepping stones").
- A plank laid from the bank onto the stones is building for both: handed to a beaver standing on
  it, the bucket passes (tested), and a beaver on a plank over the stones picks it up off the plank.
- The crevasse detour can't be used to fetch a thrown bucket and refill it at the spring butt: the
  butt is shut until the Mountain Approach is done.

The rest:

- **Control:** the same hand-over over the built crevasse crossing works (the beaver on the beams
  takes it), and the flag counts it.
- **Walks:** a beaver walks each detour end to end with no falls, and so does a guest over the
  stepping stones, with host and guest agreeing within 0.3 m.
- **Timber, measured:** a plank (2.4 m) and a beam (3.2 m) can each be carried over all three
  detours by one beaver. So a crossing can be built from either side. Only the bucket is held back.
- Valley planks stay 2.4 m, and the bucket's throw is unchanged.
- **Area colours:** areas 2 and 4 (their flags and route signs) used the test materials
  (`M.TestOrange`, `M.TestBlue`). They are now leaf gold and the bucket's water blue (the gorge,
  with its waterfall). The ute's red was tried for area 4 first, but it sat next to area 5's brick
  (35 apart in RGB). Tests check the area colours use no test material, are all different, and
  that next-door areas are more than 60 apart (the closest pair now is hi-vis and leaf gold, 65).
- **Known issue, for a follow-up:** a bucket that falls into the crevasse bed stays there, with
  no recovery to the stage start. The base game does the same, but the boulder rule (a bucket
  dropped where the beaver stands on a boulder) makes it more likely to happen.
- npm test 1264/1264 (5 cm and 10 cm), with `epics-part-3` 5c77c82 merged in. That merge brought #144's friction census, whose Valley pin is updated for the detours (measured: the detours alone change 0.5 by −3, 0.6 by −12, 0.8 by +4 and 0.9 by −1 colliders; the rest is the winch and dolly).

## Epic 8: the barrier holds when you drag it forward round a corner (2026-11-27, #77)

Dragging the road closure's barrier forward round a corner, with it trailing behind you, used to
lose the grip about half the time, on tick phase alone. The hold point is a fixed reach ahead of
your eyes, so turning swung it round at once. The 5.6 m barrier lagged up to 2.19 m behind it,
right on the grip's limits (1.25 m for 0.4 s). That read as random to a player.

- **Now the barrier is heavy to swing round.** Carried by one player, the hand follows a turn of
  the view at most 1.5 m/s (`BARRIER_HAND_SPEED`). That is the same clamp the bucket already
  uses (GRAB.handSpeed), as a new per-prop option, `BodyOptions.handSpeed`. Walking isn't slowed:
  the hand keeps up with your eyes. Carried by two, it is unchanged.
- **Which props count as heavy: the barrier only, by that flag.** A rule by mass would also catch
  the short logs (56.5 kg, made to be carried alone) and the logs (113 kg, carried balanced or
  shared), and change how they handle. They keep their tests unchanged.
    - The masses, for reference: barrier 45 kg, beam 36.5, crate 25, plank 24, dolly 26.1, short
      log 56.5, log 113.
- **Measured, by input,** with 0 to 9 idle ticks before the grab:
    - **Forward round the corner** (back down the road, then forward out to the side): held 10
      times in 10, peak error 0.23 to 0.25 m. Before: 3 in 10, at 2.15 to 2.19 m.
    - **A snag still lets go:** walk on through a gap between two old fence posts (a beaver fits,
      the barrier doesn't). The barrier catches, and the grip goes 10 times in 10; the barrier
      stays on its side of the line.
- **Mutation checks:**
    - No hand speed on the barrier: the corner is back to 3 in 10, and the test fails.
    - A capped prop never letting go: the snag holds at 4.9 m, and the test fails.
- **Unchanged:** the existing grab, plank, bridge, co-op and dolly/towing tests (the full unit
  run below).
- **Code:** `src/sim/physics/world.ts` (`handSpeed`, a few lines in the hand's clamp),
  `src/sim/lab-physics.ts` (the barrier's option), `src/assets/road-closure.ts`
  (`BARRIER_HAND_SPEED`).
- **Unit tests:** 1188 pass (130 files, both voxel sizes), on `epics-part-3` 0d46af3.

## Epic 8: the road closure's last two stalls, and the log's wording (2026-11-26, #77 #70)

Three follow-ups from the #145 audit.

- **"Never came" is not "turned back".** The closure ends when nobody has been in the closed
  stretch for 10 s. If someone was in it and went back, the log says "turned back". If nobody ever
  got that far (whoever brought it on stayed on the crossing), it now says "never came".
- **Standing just inside the closed stretch no longer holds every other hazard forever.** Someone
  in the stretch, not past it, holds the closure at most 60 s after anyone in it last got 0.5 m
  further along the route. Then it is over: "stopped in the closure". The barrier still stands and
  the sign stays closed.
    - It runs from the last progress, not from the tell, so a slow walk round the track is never
      cut off. The audit found that, timed from the tell, a walk with the stick at 0.3 (70.7 s) was
      cut at 60 s.
    - Not while anyone has hold of the barrier: shifting it is the way round being taken.
    - Why 60 s: walking the track from the tell to the road beyond took 21.3 s (measured in the
      track test, which now asserts it's under 30 s). 60 s is about three times that.
- **The playtest summary test** used a made-up weather line ("Forest Road rain: came and
  cleared"). The real one is "Forest Road: came and cleared". A new test runs the Valley's own
  Forest Road rain, short, feeds its outcome into the log the way `main.ts` does, and checks the
  summary line.
- **Tests, by input:**
    - never came: bring it on and stand on the crossing; over 10 s after the tell;
    - stopped in the closure: stand just inside the stretch; over 60 s after their last 0.5 m
      along (the tick read from the sim), to 0.1 s, the barrier still across the road;
    - hold the barrier for 63 s after stopping: still on; let go: over at once;
    - walk the track with the stick at 0.3: it takes over 60 s from the tell, and ends as "took the
      track on foot".
- **Mutation checks:** each change undone fails its test. Those were: "turned back" for everyone;
  no 60 s cap; the cap ignoring a hand on the barrier; a different weather wording; and the cap
  timed from the tell (the slow walk is cut at 60.0 s).
- **Code:** `src/sim/hazard-road.ts` (CLOSURE.stopS and progressM, why it ended), `docs/playtest.md`.
- **Unit tests:** 1184 pass (130 files, both voxel sizes), on `epics-part-3` f9a63c2.

## Epic 5, chunk B: the structure overlay, the rope, the winch and the log dolly (2026-11-26, #51 #52)

No puzzle may need exactly two people (#52). Before this, a whole log (113 kg) needed two beavers,
so a lost or broken stringer, or the Valley's sawn ones, could not be made alone. Now one beaver
can do it with either solo aid: the hand winch, or the log dolly.

### How to play it

- **The winch** (in the Yard, north of the sawmill's infeed; in the Valley where the Yard is):
    - Grab at its drum with empty hands to take the rope's hook.
    - Walk it out (up to 25 m) and grab a piece: the hook goes in where you look.
    - Back at the drum, grab to crank. Grab again, or walk away, to stop. The ratchet holds what has
      been wound in. `Q` at the drum, hands empty, lets the rope run back (holding something, `Q`
      drops that). If the piece it is hooked into leaves the world (the sawmill takes it), the
      rope comes free and the winch says so.
    - The hook never goes into the bucket: it crosses only over what is built (#132).
- **The log dolly** (in the Yard, south of the log pile):
    - Take a log's end, lift it (the far end stays on the ground) and swing it over the dolly's
      cradle. Lower it in and let go.
    - Take the dolly by its stop, behind the log, and walk: it rolls, the stop pushes the log, its
      far end drags. Pulled the other way, only the cradle's grip holds the log.
    - Looking up or down neither lifts it nor draws it in.
- **`F4`** (or the debug panel's _Structure loads_), on the host: a cross on every joint coloured
  by its strain band, its force as a line, and the contacts the stress meter reads (folded into a
  joint, or free).

### What was built

- **Structure overlay (#51):** `src/debug/structure-overlay.ts`, drawn by `main.ts`. Off, the
  stress meter records nothing. On, it records the contacts as it reads them: a loose piece's
  contacts are scaled to its own momentum, so a log lying across a bridge presses with its weight.
  Recording changes nothing the simulation does (tested).
- **Ropes (#52, and for Epic 8's #75):** `src/sim/joints/rope.ts`.
    - A taut-only spring between two body points, or a body and the ground: T = k·stretch + c·rate.
    - k = min(EA / L, m·(ring / dt)²): a 12 mm natural-fibre rope, EA 110 kN.
    - It snaps past 10 kN. A rope tied to a body that leaves the world (gone, or disabled: the
      sawmill taking a hooked log) is dropped, and a disabled body can't be tied.
    - API: `tie(a, la, b, lb, length?, owner?)` returns an id. Also `get`, `ropes()`, `size`,
      `setLength`, `tension`, `span`, `cut`, `events(owner?)` and `ends(rope)`. `GROUND` is the other
      end for a fixed point.
    - Events (`snap`, or `loose` when a body left the world) carry their rope's owner.
      `events(owner)` returns only that owner's and leaves the others queued, so the winch reports
      only its own ropes and Epic 8's hazard ropes (#75) get theirs.
    - It runs as the first step hook, and wakes sleeping bodies before it pulls.
- **The winch:** `src/sim/winch.ts`, with static scenery in `src/levels/winch.ts`.
    - It winds at 0.25 m/s. Its gearing gives the crank 6 × a beaver's 650 N grip: 3.9 kN, under the
      rope's 10 kN.
    - Past that, winding stalls and the ratchet clicks, so cranking alone never snaps the rope.
    - The rope is drawn on host and guests (`src/render/winch-rope.ts`). It goes on the wire as `wr`,
      a few numbers, sent only when it changes.
    - The Yard's winch is at (5.5, 11.8), its axle north–south, so the rope runs east along a clear
      stretch north of the sign post.
- **The log dolly:** `src/assets/dolly.ts`, with its body built by `addDolly` in
  `src/sim/lab-physics.ts`.
    - **Shape:** a timber cradle 0.6 × 0.64 m on four 6 cm steel ball casters, with side chocks
      (7 cm to spare either side of a log) and a stop. One rigid part, no animation channels.
    - **Casters:** they keep their own 0.03 friction, using Rapier's Min combine rule. This is opt-in
      per shape (`slides`). Every other collider still averages, as before.
    - **Towing:** the dolly is `towed`, and it is the only body that is. A grip on it holds the hand
      level at 1 m ahead (`TOW_REACH`). It pulls horizontally only, with no wrist, the same 650 N cap
      and the same letting go.
- **Grab law, one case changed (`grabForce`):** a body heavier than one beaver's grip (over 66 kg)
  used to get a flat 650 N straight up, with no spring.
    - So a beaver lifting one end of a log (about 555 N) tipped it up and over and lost it.
    - Now the vertical spring caps the lift at what it takes to hold the grip where it should be, and
      what the cap leaves over pulls along.
    - Bodies under 66 kg are unchanged. One beaver still cannot lift the whole log.
- **A lever:** not needed. A beaver lifts a log's end itself, and swinging the end (the far end
  pivots, it does not slide) puts it on the dolly. No lever piece was added.

### Measured (actual)

All by input, 10 cm cells, from the tests' own lines.

- **Winch** (`winch.test.ts`):
    - **Haul:** a 113 kg log hooked 8 m off was wound in 7.13 m in 29.1 s. Peak tension 1700 N. Its
      fastest speed was 0.69 m/s (the crank winds at 0.25 m/s). It lifted at most 9.8 cm off the
      ground (over a low mound).
    - **Against a staked log:** tension up to 4340 N (the gearing's 3.9 kN, overshooting by up to
      12 % within a tick), 62 ratchet clicks, and the rope held.
    - **Overloaded:** pulled the other way, harder each second, the rope parted at 9964 N. No last
      yank as it parts: on that tick the log's velocity changes by 0.05–0.14 m/s more than the
      outward pull explains (the ground), against 0.43–0.46 m/s on the tick before (the rope's
      pull); a one-tick yank added there measures 0.47 and fails the test. After, the log moves
      back towards the drum at 0.00 m/s.
    - **A rider:** a beaver standing on the hauled log moved 0.00 m while the log wound 2.87 m, and
      dropped to the ground.
- **Dolly** (`dolly.test.ts`):
    - **Loaded by input:** the log's end was lifted at least 46 cm while swung, and lies centred in
      the cradle.
    - **Pushed 10 m:** 10.00 m in 9.9 s, the grip held throughout. Pull mean 517 N, peak 650 N. The
      dolly came at most 2.8 cm off the ground, and the log stayed in the cradle.
    - **A rider:** a beaver standing on the log moved 0.91 m while it went 2.78 m. Left behind.
    - **Looked up at:** the dolly rose 0.78 cm.
    - **Against a staked log:** the pull stops at exactly 650 N and the dolly moves 0.9 cm. Stepping
      aside, the grip lets go after 2.53 s.
    - **With the winch:** the rope's mean tension was 1041 N for the bare log and 555 N on the dolly,
      47 % less.
- **One beaver replaces a lost stringer** (`solo-beam.test.ts`). The start is placed: beam-0
  laid across the creek (settled onto both seats), beam-1 gone, a log on the ground by the guide
  with the dolly, hazards off (as in the sawmill's gate: a bridge brings the flood). Then, all by
  input:
    1. the saw is set to beams at its lever;
    2. the log is loaded onto the dolly and pushed into the guide (1.5 s);
    3. the sawn 3.2 m beam is shouldered off the rack, carried out onto the near abutment, squared
       up (it turns with you), lowered to the seats and let go, with no falls.
    - **Where it lies:** its ends at x −0.85 and −0.88 (its line −0.88), 0.26 m from beam-0. It
      bears 0.35 m onto the near seat and 0.25 m onto the far. It rests on both: its middle at
      0.629 m against the 0.625 m of lying on them, its ends 10.9 cm apart in height (the far seat
      stands 10.0 cm higher).
    - **Asserted:** both ends on its line, each bearing at least 0.2 m past its seat's face, and
      both beams resting on both seats (middle within 3 cm, tilt within 3 cm of the seats').
- **The Valley's stringers:** the Valley's sawmill, beams, dolly and winch are the Yard's own
  (`yardPieces`, `yardProps`, `YARD_FORESTRY`, moved to where the Yard lies). A sawn beam is the
  same body. So the Yard test covers them.
- **Min friction stays opt-in** (`friction-optin.test.ts`):
    - In every level, every collider averages its friction except the dolly's 4 casters.
    - Each level's colliders are checked against committed values: a histogram of (friction,
      rule), and an FNV hash of the whole ordered list, so any change fails.
    - Those values are `epics-5-10`'s at 085dd00 (measured there), except for the winch's 4
      colliders and the dolly's 8.
    - No body but the dolly is towed. The bucket is not.
- **The grab law's heavy case** (`grab-heavy.test.ts`), against a frozen copy of the old law:
    - identical for 20,000 random grips of bodies under 66 kg;
    - over it, the same full lift with the grip below its hold point;
    - in the case that tipped logs over (the grip a little above its hold point, saturated by
      the pull along), the old law gave 650 N up and nothing along; now it lifts only what the
      spring asks, and pulls along with the rest of the cap;
    - never more than the cap, over 5,000 random heavy grips.

### Costs

- **Snapshot:** the dolly is one entity, 15 bytes; the winch is scenery, 0. A rope on the drum
  costs nothing on the wire.
- **The Valley's worst-case host state**, in UTF-8 bytes, of the room's 4096:
    - **On v2** (before #141), with every entity visible and long events: 4026 → 4046 with the
      dolly; 4090 once the road closure (#131) was in. A hooked rope adds up to 26 bytes, which
      made 4116, over the limit. That is why this chunk waited for #141.
    - **On v3 (#141 merged in), `net-headroom.test.ts`'s worst case:** all 142 entities moving
      (the dolly among them, and a stand-in for the goose), 64 nails, the longest messages, eight
      players, none acknowledging.
        - Without the rope: 4045 bytes, the longest wait 2 snapshots.
        - With the winch's real rope out, hooked into the dolly (the last entity) at a corner of
          its stop (`wr` `[2,140,30,53,-32]`, on the wire in every update): **4043 bytes**, every
          entity still listed, the longest wait 2 snapshots.
        - Both are asserted. v3 fits the snapshot to what the rest of the state leaves, so the
          rope costs some of the snapshot's room, not the room's limit.
- **Bundle:** chunk B adds 13.4 KB to the main chunk (6.242 → 6.255 MB minified) and 2.3 KB to the
  voxel service. The overlay's module is 827 B minified; with its drawing and recording, about
  2 KB (estimated).

### Known limits

- The rope is straight (no sag) and passes through things. It pulls only along the line between
  its ends.
- The cradle carries the log by friction (about 470 N against the dragging end's 390 N), and the
  stop catches it if it slips. Pushed from behind it rides 13–14 cm short of the stop.
- Steering a pushed log is like reversing a trailer. The test steers for the log's middle, or down
  the guide's line, and loads on level ground (a 10 cm mound east of the mill made the swing miss).

## Online play: room to grow in the host's updates (2026-11-26, Epic 10, #20)

The host sends its world to the other players about 20 times a second. On claude.ai that update has
to fit in 4 KiB (the room's limit per player). In the Valley it had nearly run out, which would have
stopped the goose (Epic 8) and the road closure (#131) being added.

### What changed

- **Each update lists only what the guests don't have yet** (network version 3). Before, every
  visible piece went in every update.
    - Every guest tells the host which update it last got (it always did, for the round-trip
      time). A piece is in every update until each guest has got an update with it where it is now:
      the players, and anyone watching a full game or waiting to rejoin. Then it stops, until it
      moves.
    - So nothing depends on which updates arrive: a guest missing updates (on a slow host only one
      in 20 may get through) or joining late gets each piece in the first update that reaches it.
- **It can't go over the limit**, counted in UTF-8 bytes (it isn't known whether the room counts
  characters or bytes, and bytes is the larger count). When a lot moves at once, the pieces that
  have waited longest go first, nearest to a player among equals. The rest wait one update; none
  waits longer than two (0.1 s).
- **A piece shown again waits for its new place.** One that was hidden (picked up, out of range)
  and moved meanwhile isn't drawn where it last was.
- **A player on another version is told so.** A guest of this version facing a host of the last one
  now sees "That game runs another version", instead of an empty world.

### Measured (the Valley)

|                                                                                                                                                          | Before (version 2)                                                           | Now                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Normal play: the host walking, seven guests seated                                                                                                       | 2050 bytes                                                                   | median 615, at most 703                                                                                                      |
| Worst case: every piece visible and moving, the longest message (with emoji), 64 nails, every player aiming a nail, seven guests seated and one watching | 4018 with the long plank; about 4094 with a goose and the road closure added | 4045 UTF-8 bytes (4018 characters), with the road closure (#131) in and a stand-in for the goose: under 4096 by construction |
| Longest wait for a piece in that worst case                                                                                                              | none (all sent)                                                              | 2 updates (0.1 s)                                                                                                            |
| Host's time to build an update (141 pieces moving)                                                                                                       | not measured                                                                 | 0.1 to 0.4 ms on average, depending on the machine's load                                                                    |

### Tests

- `tests/unit/net-headroom.test.ts`:
    - the worst case and the longest wait; the same with messages written entirely in 3-byte
      characters;
    - normal play with real guests;
    - the time to build an update;
    - a piece that stops while updates are lost is right in the first update after the gap;
    - an acknowledgement of an older place doesn't count for the new one;
    - a guest that gets one update in k, for every k from 2 to 40, has every piece in the first
      that arrives, and within a budget after as many as the budget takes;
    - nothing is drawn before its place arrives, and a piece shown again waits for its new one;
    - someone who joins a full game to watch, and a guest waiting to rejoin, draw the whole world;
    - acknowledgements arriving 3 to 40 updates late still confirm, so normal play shrinks;
    - the stalest go first; version 2 against 3.
- Each fails without what it guards (checked):
    - no budget: 5321 bytes in the worst case;
    - no stalest-first: 41 of the 141 pieces were never sent;
    - confirming a piece without the guest's acknowledgement: the stopped piece was 0.6 m out;
    - counting an older acknowledgement;
    - drawing a piece shown again at its old place;
    - counting characters, not bytes: 4762 bytes;
    - sending only to the guests playing: someone watching a full game drew 4 of the 49 pieces;
    - remembering only the last update's list: acknowledgements arriving late never confirmed
      anything, and every piece kept being sent.
- `tests/unit/event-text.test.ts`: every message the game can show fits the 120 characters an update
  carries (the longest are the siren at 111 and the handbrake at 114), assuming nothing put into a
  message is longer than 20 characters (the longest stage name is exactly 20).
- Browser: every online co-op test (local, peer to peer, the bad network rejoin, the flood reaching
  a guest, the Valley) and the online embed test.

## Epic 8: the playtest log says how each hazard ended (2026-11-23, #70)

The playtest log's summary used to count floods and gusts only. Now it says what each hazard met
was, and how it ended, so the facilitator can check the testers' explanations against what the
game saw.

- **New counts:** road closures, alongside the floods, gusts, handbrake pranks and falling trees.
- **"How the hazards ended":** one line per hazard met, grouped, with repeats counted, for example
  "handbrake: chocked (2×); someone got in".
    - **Falling tree:** fell towards the ute, cut from the ute's side (fell away from it), the ute
      moved out of reach, or left standing.
    - **Handbrake:** someone got in, chocked, or rolled until it caught.
    - **Road closure:** took the track on foot, squeezed past on foot (or some of each), drove the
      ute round the track (or got it round another way), barrier shifted off the road, or turned
      back; plus "left the ute on the closed road" when they did.
    - **Weather:** came and cleared, by area.
- **Where the account comes from:** the hazard director keeps it as each hazard ends. It's on the
  host only and never sent, so it adds nothing to the network. A guest's log has the toasts, as
  before. A run's reset clears it.
- **Tested from real play, by input:** each account is checked in the scenario that brings it
  about:
    - the falling tree: cut with the ute in reach, cut from its side, the ute driven out of reach,
      left standing;
    - the handbrake: rolled, got in, chocked;
    - the road closure: walked the track, drove the track, squeezed past (three ways), dragged the
      barrier off;
    - the weather: a test shower.
- **Code:** `src/sim/hazards.ts` (`outcomes`), a few lines in `hazard-tree.ts` and
  `hazard-road.ts`, the Valley's track test in `valley.ts`, `main.ts` (fed into the log), and
  `src/playtest/telemetry.ts`.
- **The goose's outcomes** (pecked, put down, outrun, distracted) came with the goose (#78): see its section.
- **Road closure fixes (from the #131 audit), in this PR:**
    - **A closure the driver brought on ended on the spot.** With the ute still behind the closed
      stretch at the tell (it always is: the tell lands 2.5 s out), "everyone is past" was true at
      once. So it was over on its first tick and freed the director. It also said "the barrier is
      back across the road" along with the tell (two clunks). This came in with #131. Now the
      ute test checks the closure holds from the tell until the ute is past, with one toast.
        - Mutation check: with the old rule back, it fails (over at the tell, both toasts).
    - **Who holds it:** the players on foot, and the ute if someone drives it, that are in the
      closed stretch (past `from`) or beyond. A player who stays behind across the creek, or goes
      back there, no longer holds it, and with it every other hazard. If nobody holds it for 10 s
      (all turned back), it is over too. The barrier still stands, and the sign stays closed.
        - Tested by input: one player walks back into the yard, and it ends 10 s after they leave
          the stretch ("turned back"). Another stays in the yard while the other walks the track,
          and it ends when that one is past.
        - Mutation check: with walkers counted wherever they are, both fail.
    - **An empty ute brings nobody:** an empty ute rolling at the junction no longer brings the
      tell. An empty ute only moves when shoved or when the handbrake prank lets it go, so this test
      plays the closure's own step with the same roll at 8 m/s, empty and driven. The driven roll
      brings the tell; the empty one doesn't.
        - Mutation check: without the check, the empty roll brings it.
    - **The account:** an empty ute left on the closed road adds "left the ute on the closed road".
      "Got the ute round another way" now needs the ute past the barrier, not just in the stretch.
- **Why the road closure's drag tests changed in #131 (measured).**
    - They used to walk forward with the barrier trailing behind, round the corner from "back down
      the road" to "out to the side". That walk is a coin flip. The grip's error peaks at 2.13–2.19 m, within one tick of its 0.4 s
      break time. Waiting 0 to 9 idle ticks before the grab loses the grip 5 to 7 times in 10.
      That held with or without the creek bridge, and with or without #136's under-foot
      restore. The old tests passed on a lucky tick alignment, and #136's merge moved it.
    - The tests now pull the barrier facing it, stepping back, as a player hauling something
      heavy would. That kept the grip 20 times in 20 over the same sweep, with the error at
      most 1.04 m, under the 1.25 m break distance. They still drive it by input, and the
      assertions are unchanged.
    - Walking forward round a corner with it still loses the grip about half the time, on
      tick phase alone. That is a follow-up, not changed here.
- **Every event kind has a sound** (`eventSounds` is now keyed on every kind, so a new one won't
  type-check without one).
    - Played from the toast: a step, the goal, a recovery, a hint, the hazards' toasts.
    - The ute's toasts: a recovery dings and its rule knocks. Getting in or out already sounds the
      door.
    - Water notices slosh, and wood notices (the pine falls, logs bucked or delivered) knock.
    - Creaks, snaps and falls into the creek are played where they happen (the nail markers, the
      splash), so they aren't doubled.
- **Unit tests:** 1040 pass (110 files, both voxel sizes), on `epics-5-10` 225a26c.

## Objects on different lattices resolve by priority (2026-11-22, Epic 10, #107)

Objects drawn on different lattices (1 cm fine, the 5–10 cm base, the coarse 10–20 cm) used to draw
through one another: the bucket's handle disappeared inside the beaver's 5 cm paw. Now they resolve
by priority across lattices, as they always did within one (ADR 0011, amended).

- **How:** each lattice's worker tests, at its own cell size, every object of another lattice that
  outranks one of its own objects nearby. It tests only the cells those objects hold, at their
  centres, inside one box per part: where that part's bounds meet the bounds of the parts it
  outranks. Where it wins, the cell is left empty there and the winner's own lattice draws it.
- **Priority** is the objects' own: priority, then lower id. The bucket (4) wins over the beaver (3)
  and planks (1); the beaver over the ute (2) and the ragdoll (2). Your own first-person limbs win
  ties against other lattices' objects, so another player's beaver never cuts holes in them. With
  one lattice for everything (`?tiers=off`) there are no masks and the lower id wins ties, as before
  #107.
- **Mask work** is counted in units: one per cell of this lattice's that a mask scans (only the
  outranked objects whose bounds meet its box, chunks outside the box skipped), 4 per centre
  sample, 1,000 per chunk whose cells it changes (the resolve; meshing gets cheaper, hidden cells
  have no faces). On the calibration machine (Xeon, 2.1 GHz) a unit took 0.036–0.054 µs across the
  scenes measured; samples are most of it (about 0.2 µs each, the beaver's custom parts).
- **Budget, by quality preset:**
    - High: `max(MASK_BUDGET 50,000, 4 × the lattice's own cells)`, capped at `MASK_CAP_HIGH`
      150,000 units (about 8 ms of worker time on that machine).
    - Low: a fixed 50,000 units (`MASK_BUDGET_LOW`, about 2.7 ms), never raised. 1 cm lattices
      exist at both presets, phones included.
    - Highest priority first. A mask is estimated by what it did last frame if it ran, else by the
      scan it certainly needs. One that would overrun what is left is skipped that frame (its
      object intersects as before) and counted (`maskSkipped`). Hysteresis: one that ran last
      frame, and at High the first served, may use it all, any other new one 80 %.
    - The budget is enforced on the work as it is done: a mask whose scan, samples or changed
      chunks would go over it is abandoned, cleared, and waits 20 voxel frames before it is tried
      again. So a frame's mask work never exceeds the budget; clearing masks that drop out is
      counted apart.
    - Mask parts posed out of bounds are counted (`maskRejected`).
- **The trade-off** (2026-11-26): a whole beaver deep in the 1 cm ragdoll costs more than the cap
  (on the real fine lane about 11 ms touching its head, 23 ms with the head inside it), so at High,
  as at Low, such deep whole-beaver overlaps on the fine lane intersect as before #107. Frame cost
  matters more, and only the debug stress scene and pile-ups make them. The cases #107 is about,
  the 1 cm bucket in a 5 cm paw and the like, cost a few thousand units and are kept.
- **Audits:** the first version sampled every cell of the boxes within a fixed 12,000, so the
  beaver over the 1 cm ragdoll head toggled at the threshold (re-audit, 2026-11-23). The second
  had no absolute cap and charged cells that did not track the time (audit of 6843c88,
  2026-11-26). The cost model, the cap and the enforced budget above answer both.
- **The static world** is not part of this: it stays on the base lattice, where moving objects
  already win over it.
- **Known gap (your own held object):** your first-person limbs are moved as one piece every render
  frame (`lockBody`), and the holes a mask cuts in them move with them. The held bucket, on the
  fine lattice, stays at its voxel-frame pose. Between voxel frames the cut and the bucket separate
  by how far the camera moved since that frame, so a sliver can open at the handle. That is new
  with #107 (before it the handle simply drew inside the paw). In a real carry (a physics grab)
  your paws hold the bucket's outside and the mask hides no cells, so it does not show there. Not
  fixed here: the fix is to lock the held object together with the limbs.
- **Debug panel:** "lattices N" after the overlap counts: cells another lattice's object takes now.
  `__riverLab.latticeHidden()` gives them per object. `?masks=off` turns it off, for comparisons.

### Measured

`node scripts/bench-lattice.ts` (High) and `BENCH_PRESET=low node scripts/bench-lattice.ts` (Low):
one lattice's worker, the other objects placed as listed in the script, everything moving 2 mm a
frame. The 1 cm scenes draw the real fine lane (main.ts: the bucket, the stress objects and the
ragdoll's head and limbs; your limbs have their own lane). Masks off (as before) and on run side by
side, framed alternately; median over 200 frames, on the container's CPU (Xeon, 2.1 GHz), idle.
"Work" is the mask work a frame, in units (its peak over the run in brackets).

| Lattice: its object; the others                                              | Masks off (ms) | High: on (ms) | Masks (skipped) |         Work (peak) / limit | Hidden |  Low: on (ms) | Masks (skipped) |
| ---------------------------------------------------------------------------- | -------------: | ------------: | --------------: | --------------------------: | -----: | ------------: | --------------: |
| 1 cm: the bucket, alone                                                      |          10.66 | 10.83 (+0.18) |           0 (0) |              0 (0) / 50,000 |      0 | 11.64 (-0.03) |           0 (0) |
| 1 cm: the bucket, the beaver and the held plank touching it                  |          11.59 | 11.46 (-0.12) |           1 (0) |    16,026 (20,090) / 50,000 |    510 | 12.74 (-0.16) |           1 (0) |
| 5 cm beaver, the 1 cm bucket in it                                           |           3.27 |  3.49 (+0.21) |           1 (0) |     7,421 (10,944) / 50,000 |    162 |  3.87 (+0.31) |           1 (0) |
| 1 cm your limbs carrying the bucket, three avatars 0.55 m away (a real grab) |          13.49 | 13.70 (+0.21) |           1 (0) |   29,866 (29,875) / 116,188 |      0 | 14.41 (+0.00) |           1 (0) |
| 1 cm: the ragdoll standing, the beaver touching its head from above          |          31.98 | 31.96 (-0.02) |           0 (1) |   7,497 (149,940) / 150,000 |      0 | 32.79 (-0.17) |           0 (1) |
| 1 cm: the ragdoll standing, the beaver deep inside it                        |          29.45 | 29.77 (+0.32) |           0 (1) |   7,497 (149,940) / 150,000 |      0 | 31.26 (-0.18) |           0 (1) |
| 1 cm: the ragdoll standing, three avatars 0.5 m away                         |          29.31 | 33.16 (+3.86) |           3 (0) | 100,375 (112,820) / 150,000 |  9,825 | 33.55 (+0.86) |           1 (2) |
| 1 cm: the ragdoll, the beaver and four avatars in it                         |          31.35 | 32.51 (+1.16) |           0 (5) |  37,485 (149,944) / 150,000 |      0 | 30.98 (+0.59) |           0 (5) |
| 1 cm: pile-up, the beaver and eight avatars deep in the ragdoll              |          30.93 | 32.04 (+1.11) |           0 (9) |  67,474 (149,944) / 150,000 |      0 | 31.37 (-0.14) |           0 (9) |
| 1 cm: the ragdoll at rest, its 5 cm body at the joints                       |          31.99 | 31.65 (-0.34) |           0 (0) |             0 (0) / 150,000 |      0 | 30.48 (-0.89) |           0 (0) |

- **The worst scene measured** is three players 0.5 m from the ragdoll (3 masks at High, 9,825
  cells hidden, peak work 112,820 of 150,000). Its cost, as measured ranges: High +3.52 and +3.86 ms
  in two idle runs here, +3.02 to +3.81 ms in the re-audit's runs at load 6–7; Low +0.86 and
  +1.12 ms idle, +1.14 to +2.17 ms under that load. The guarantee is the budget itself: at most
  150,000 units at High and 50,000 (about 2.7 ms on this machine) at Low, a frame. The deep overlaps
  skip (tried, stopped by the budget, then waiting 20 frames: at most +1.2 ms here). Peak work stayed
  under the limit in every scene (at most 149,944 of 150,000 at High, 49,940 of 50,000 at Low).
  With forced clears, `maskCells` can exceed the limit for a frame (175,940 against 150,000 in the
  re-audit's 5-player jump): clearing masks that drop out is counted but is outside the budget.
- **Off the main thread:** this is voxel-worker time. In the browser (scripted River Lab, High,
  8 masks hiding 45,271 cells, SwiftShader at 640 × 360, measured before the cap), the main thread's
  mesh upload per voxel frame went from 2.6 to 2.8 ms (median; p95 4.2 to 5.0 ms), and the slowest
  worker's frame from 49 to 67 ms.
- **Local co-op, split screen** (the same scene with `setPlayers(2)`, 90 frames, one run each, with
  the cap): High, 3 masks hiding 23 cells, the slowest worker 40.7 ms against 42.9 off, the upload
  2.6 ms against 2.8, the frame 1,129 against 1,150 ms; Low, 2 masks, 43.3 ms against 44.0. No
  page errors.
- The ragdoll at rest: its 5 cm body does not touch its 1 cm head or limbs, so it costs nothing.

Pixels (`node scripts/verify-pixels.mjs`, scenes in `scripts/verify-pixels-107.json`; frozen
frames, 480 × 270, SwiftShader, High, waiting until the camera has held still for 5 frames before
it captures). Measured on this head against its epics-5-10 base (8f7d418); two captures of each
build match exactly in all ten scenes.

- **Unchanged, 0 of 129,600 pixels differ in each:**
    - the River Lab at t = 4 from three views (no masks);
    - the Timber Yard from two views (no masks);
    - the Valley from two views (no masks);
    - first person beside the yard's bucket, from two spots (no masks: since #139 your empty-handed
      arms hang, and no longer touch the bucket there).
- **The scripted River Lab, the bucket in the paw** (t = 4; orbit camera at (5.2, 0.9, -3.5)
  looking at (4.6, 0.55, -4.15); latticeMasks 3, latticeHidden 24): 754 pixels differ.
    - 464 differ by more than one level, all inside a 29 × 25 pixel box at the paw and handle:
      the intended change.
    - The other 290 each differ by one level out of 255. The bloom samples the whole screen, so it
      picks up the changed paw.
    - Before the cap the same frame had 8 masks hiding 45,272 cells (deep overlaps in the scripted
      props' pile at the origin). Its image is identical to this one (0 pixels): those hidden cells
      were all behind the winners' surfaces.

### Tests

- Unit (`tests/unit/lattice-priority.test.ts`, at 5 and 10 cm):
    - the winner hides exactly the beaver cells whose centres lie inside a bucket part, computed
      from the bucket's own volumes, and nothing else;
    - a lower-priority object on another lattice changes nothing (same hash);
    - the coarse and fine lattices give way to the base one by priority;
    - cells come back when the winner leaves, and match a fresh build;
    - your own limbs win ties against other lattices' objects, and with one lattice for everything
      the lower id wins, as before #107;
    - the budget is served highest priority first, and nothing is hidden when nothing fits;
    - `maskLimit` is reported by lattices that can mask, also with no mask that frame, and is 0 on
      one that cannot (so the pipeline's sum is the masking lattices' budgets);
    - a mask part posed out of bounds is counted that frame only;
    - `masks` off, and one lattice for everything, have no masks.
- Unit, at 1 cm:
    - your limbs carrying the bucket from a real physics grab (as `hands.test` grabs it): the mask
      hides exactly your cells inside the bucket (none: the paws hold its outside);
    - the beaver swept down into the ragdoll on the real fine lane: a frame's mask work never
      exceeds its limit, abandoned attempts included;
    - a mask the budget stops is cleared and waits 20 frames before it is tried again;
    - a pile-up of the ragdoll, the beaver, eight players and the stress objects stays under the cap;
    - Low: a fixed budget, the bucket against the beaver still masks, deep overlaps skip;
    - hysteresis between masks does not toggle at the limit.
- Browser:
    - in the scripted River Lab the beaver's paw gives cells to the bucket at three times, and the
      bucket keeps all its own;
    - with `?tiers=off` nothing is masked;
    - `maskRejected` is 0 wherever `rejected` is checked.

### Found on the way

- With `?props=scripted` the River Lab leaves the spare planks, beams, logs, crates and the ragdoll
  piled at the origin, in the river, where they show above the water. To be fixed with #110.

## Epic 8: the road closure sign swap (2026-11-23, #77)

The Valley's forest road can now be closed on you. Come up from Shallow Creek and the sign at the
old logging track's mouth clunks over to "ROAD CLOSED / DETOUR →", with a barrier across the road
beyond it. Drive round by the track, or shift the barrier; on foot you can also squeeze past.

- **Where:** the forest road between the logging track's two ends (Epic 9's side path, from u = 11
  to 35.5). The sign stands at the track's mouth (u = 9). The barrier, 5.6 m of striped board on
  trestles, stands across the road and its verges at u = 22, 1.2 m past each edge.
- **The old fence line:** the barrier stands in a post-and-rail fence across the valley floor.
    - The posts are evenly spaced, 1.1 m apart. The rail, at 1.5 m, is above a beaver's head, so a
      beaver fits between two posts and the ute doesn't.
    - There's a gap where the logging track crosses, and the log dump is part of the line.
    - Where something else already stops the ute (a pine, the dump, the terraces), there is no
      post. Each of the 15 posts holds the ute somewhere. A test takes each one out in turn and
      drives the ute at the line where it stood (the same scan as below): every time, it gets
      through.
- **What the fence holds, and what it doesn't:** it holds the valley floor. Driven at the line by
  input every 0.2 m, straight and at an angle (330 drives, out to 24.6 m from the road on both
  sides), the ute never gets past it; the only way through is the logging track.
- **The valley sides are not a wall.** Driven up them from the floor (27 tries: 5 places, 3
  angles, each side), the ute climbs as far as 26.1 m out, which took 24.5 s.
    - Then driven along the side, up the route, for 20 s more, it never got past the line in any
      try.
    - So it is at best a long way round. The logging track takes 11.2 s from its mouth to the road
      beyond. The test checks that any way round by the side takes longer than that.
- **When:** a player on foot is in the tell's window: 2.5 s from the junction at a run
  (4.2 m/s), 1.5 m deep, on the creek crossing. Anyone on foot in the window counts, standing or
  facing either way. Or the ute, coming up the road, gets close enough that,
  flat out from the speed it's going, it could reach the junction in 3 s.
    - That reckoning assumes 5 m/s² of acceleration, more than the ute makes. Measured by input,
      its peak along the road is 3.6–3.7 m/s², and the test asserts it stays under 4. The #131
      audit measured 4.6 m/s² coming off the creek's bridge another way, which 5 still covers.
    - One already closer when it could not start gets no closure at all rather than a late one.
    - Once a run, through the shared budget: not in the first 20 s, one hazard at a time, and not
      during the weather or the quiet spell after it (each tested: the test fails if either
      check is removed).
    - Tested on the full Valley too: crossing the creek on a finished bridge brings the flood
      first and no closure; after the flood and its quiet spell the next one in the window gets
      it; while it runs, the forest road's rain waits.
- **Lead time, measured by input:** at a run 3.03 s before the junction, at a walk 5.65 s.
    - **The ute, on the real layout:** driven flat out from the yard's side over the creek, on two
      beams nailed under its wheels, then up the road past the checkpoint flag. From 12 m before
      the creek, the tell came 4.18 s before the junction; from 16 m before, 4.08 s. The fastest it
      went on that stretch is 7.6 and 7.8 m/s.
    - **Extra test, not the real layout and not by input:** the same closure, moved up the forest
      road beyond the culvert, with the ute set going at its top speed of 10 m/s (the test sets
      that speed), then driven on by input: 3.10 s at 9.1 m/s.
- **The tell:** a clunk (a latch click, then a metal thunk) and a toast: "Road closed ahead: drive
  round by the old logging track, or shift the barrier. On foot, you can squeeze past."
    - The sign's board (2.4 × 1.2 m) swings half round over 1.2 s. Its closed face says "ROAD
      CLOSED" and "DETOUR" in black 5 cm letters on cream, with a big hi-vis orange arrow towards the track
      in a striped border.
    - The arrow points right: going up the road, the track leaves to the right (the approved
      design said ←).
    - Every pixel falls on whole voxel cells. At the 10 cm quality setting the letters can't be
      drawn (they'd be noise), so the board shows its stripes and the arrow.
    - The open face is the area's route sign ("2", straight on), in orange.
- **The barrier is pinned:** its movement is locked until someone takes hold of it. Tested: the ute
  driven into it at full throttle for 3 s stops; the barrier moves under 0.1 m, nothing goes over
  15 m/s, nothing breaks. Any player's grab frees it (a guest's too: tested through real sessions),
  and it is then a 45 kg prop.
- **Ways round, each tested by input:**
    - walk the logging track and rejoin the road beyond;
    - drive the ute round the track;
    - drag the barrier off the road: one player, by its end, straight back down the road first,
      since it stands in the fence line, then out to the side;
    - two players carry it off together;
    - on foot, squeeze round either end or between two fence posts, then on up the road.
- **No timer:** the closure ends when the barrier is clear of the road (every corner more than 1 m
  past the edge), or when every player, and the ute if someone is driving it, is past it.
    - **An empty ute doesn't hold it**, wherever it was left. Before this was fixed (found in the
      #131 audit), a ute parked on the closed stretch kept the closure going for the rest of the
      run, and with it every other hazard and the weather.
    - **Tested by input:** park the ute on the closed road at u 15 and get out, then walk round by
      the track. The closure ends, and the next weather comes after its quiet spell. Put the old
      rule back and the test fails.
- **The sign never lies:** it shows "closed" exactly while the barrier stands on the road.
    - Cleared, it clunks back to "the road goes on" (once).
    - Dragged back onto the road, it clunks closed again, with a toast ("The barrier is back across
      the road"). Tested.
    - If everyone took the track and left the barrier, it stays closed.
    - A run's reset puts the barrier away and the sign back. (There is no checkpoint reset in the
      game: a lost bucket comes back at the stage's start, and the closure stays as it is.)
- **Online, tested:** the guest gets the toast (and so the clunk), the sign's swing on its channel,
  and the barrier where the host has it.
- **Network budget:** the Valley's worst-case host state (8 players, every entity visible, long
  events) is now 4041 of the room's 4096 bytes. That leaves little room for more entities.
- **In the browser:** a test brings the closure on in the Valley and photographs the sign and the
  barrier (`test-results/road-closure-*.png`).
- **Code:**
    - `src/sim/hazard-road.ts`: the closure;
    - `src/assets/road-closure.ts`: the barrier and the sign;
    - `valley.ts`: the Valley's spec, the barrier's place and the fence;
    - the barrier in the prop list and its body;
    - the clunk in `synth.ts`;
    - a few lines in the director: the closure's step, and the weather's quiet spell starting when
      it ends.
    - No new HazardNet fields.
- **Also in this PR (the #127 audit's follow-ups):** the falling-tree browser test steps the sim by
  ticks instead of waiting in real time, and now checks the lean and that the static tree is gone
  in every worker lane.
- **Tests:** `tests/unit/road-closure.test.ts` has 20 tests. All but two use the Valley with
  only the closure among its hazards, so the flood the test's bridge brings doesn't get in first.
  New since the #131 audit: the empty ute left on the closed road, and every fence post counting.
  Unit tests: 896 pass at both voxel sizes, with `epics-5-10` 8f7d418 merged in.

## Valley flags want water in the bucket: the empty-bucket throw is closed (2026-11-23, Epic 9)

An existing cheat: the Valley could be finished without building a single bridge.

- An empty bucket thrown from the near bank lands across Shallow Creek, the culvert, the gorge (in
  one throw, pier and all) and the crevasse.
- The stage flags counted any bucket resting at them, and the works tank and the mountain spring
  refill it later.

- **The fix:** every flag past the Timber Yard now wants at least 1 L of water in the bucket.
    - A thrown bucket lands with its water gone: 0.02 L at most, measured with 0–3.4 L in it. A
      full one falls short into the creek.
    - Carried over a built crossing, it keeps nearly all of its 10 L.
    - At the flag, a bucket that's too dry gets the message "it needs at least 1 L of water. Carry
      it over the crossing, don't throw it." (shortened from "…of water in it." so it fits the 120
      characters an online update carries, with room for the amount)
- **Spare buckets:** a bucket lost at the Forest Road, Gorge or Mountain Approach comes back with
  3 L in it ("A spare bucket (3 L) is waiting…"). There's no water near those stage starts, and an
  empty spare would have meant a walk back to the yard.
    - Spares at the other stages stay empty: they have water nearby.
    - Thrown, a 3 L spare also lands nearly empty, so it doesn't reopen the cheat.
- **Beavers can jump three of the crossings; the bucket can't.** Measured by input, with no bridge,
  sprinting along the road: a beaver jumps the culvert, the gorge (onto the old pier and on) and the
  crevasse, with no falls. At the gorge the ground gaps are 2.3 m, but the stone caps on the rims
  and the pier leave only about 2.15 m between cap and pier. Only Shallow Creek (4.3 m) is too wide.
  That's fine: it's the bucket that needs the bridge. Four small rules make sure it does:
    - **No jumping while holding the bucket.** Any beaver holding it, a co-carrier too. A press of
      jump gets a small dip (as if bracing) and, the first time, "Too heavy to jump with the bucket:
      build the crossing to get it over." Before the rule, sprint-jumping with the full bucket got it
      over each of the three, landing with 0.05 to 1.09 L: enough for the crevasse's 1 L flag.
    - **No taking hold of it in mid-air.** A beaver who jumps empty-handed and grabs it on the way
      up or down is refused (the same toast). Before, grabbed on the first airborne tick, it went
      over the culvert and the crevasse.
    - **Taken only with ground between you and it.** Any grab of the bucket, lying somewhere or in
      another beaver's hands, needs something to stand on all along the line from the grabber's
      feet to the bucket: the ground, a prop or a built span, checked every 15 cm (and 15 cm either
      side), down to 0.5 m under the lower end, and not within 0.3 m of either end, where what
      stands or rests there is held up already. A step down to a crate, or off the top of a wall, is
      ground; a crossing's gap metres deep is not. Hand to hand, the feet must also be within 1.9 m.
        - Measured where beavers stand still at the very edges: the gorge's rim cap at u 82.41 and
          the pier at 84.14 are 1.73 m apart, as are the pier at 85.86 and the far cap at 87.59.
          Closeness alone didn't stop a hand-over there: the bucket went rim → pier → far rim, 10 L,
          the Gorge done with no bridge.
        - Nor did a check on hand-overs alone: set down at the near rim, it was taken from the pier
          (2.3 m away), set down at the pier's far edge and taken from the far rim: the Gorge done
          with 9.95 L. A resting bucket can be reached from 2.6 m.
        - Now both are refused ("Can't take the bucket across a gap or from far off: stand close,
          or build the crossing."). The tests, each by input, and what each does:
            - **hand to hand, rim → pier and pier → far rim:** the beavers are placed at the
              measured stable edges (found by stepping out 3 cm at a time and standing still), not
              jumped there;
            - **set down and reached across:** the beavers get onto the pier and the far rim by real
              jumps and walk up near the edges (on the pier under u 84.5, its edge at 84.14; on the
              far rim under u 88, its edge at 87.59). The bucket is set down at the near rim by
              input; on the pier it is placed there;
            - **two crate stacks** 1.5 m apart, the beavers placed on top: within the reach, with
              the yard floor 1 m down between them;
            - at the culvert and the crevasse, a bucket placed at a rim's edge is about 3 m from the
              far edge: out of reach.
        - Still fine: side by side; picking it up at each crossing's rim edge; on a built bridge
          (set down on the beams, picked up from the far rim beside them); reaching down beside a
          crate stack; along a built span (rim → a beaver on the beams → far rim).
        - With the ground check switched off, the gorge tests and the crate test fail.
        - The hand-over check (feet within 1.9 m, ground between the feet) is defensive: in the
          Valley the reach check (ground between the grabber and the bucket) refuses first, and no
          test fails with the hand-over check alone switched off.
    - **The water past a crossing stays shut until its stage.** The works tank (3 m past the Gorge
      flag) opens at the Old Industrial Works stage, and the mountain spring butt (0.8 m past the
      crevasse's flag) at Flower Summit. A dry bucket thrown over the gorge or the crevasse can't be
      refilled across before the flag ("The works water tank is shut until the Gorge stage is done.").
      It follows the stage, so a reset or a checkpoint sets it right.
    - So the 1 L flags rely on the bucket not getting over unbuilt: it can't be jumped with, handed
      across, reached for across a gap, grabbed in mid-air, or refilled across. Each is tested by
      input, a guest too.
- **The Old Industrial Works flag wants 1 L too, and the stage is fair for it.** The works tank is
  below the retaining wall, and a bucket jumped or thrown up the wall arrives dry. The way up keeps
  the water: set the bucket on a crate against the wall, climb a 1-then-2 crate stair without it,
  hop onto the wall's coping (0.66 m: a jump clears about 0.9 m), reach down for the bucket and
  carry it to the flag. A test plays it alone by input (the crates placed), and the bucket arrives
  with all 10 L. The stage's objective now says so: "Stack crates to climb the wall: set the bucket
  on one and lift it up from the top".
- **Tests** (`tests/unit/valley-water-flags.test.ts`, by input; the bridges are placed):
    - at Shallow Creek, the culvert, the gorge and the crevasse, the bucket thrown over lands across
      with under 1 L, and a second beaver carrying it to the flag doesn't complete the stage;
    - the 3 L spare carried over the built culvert and gorge crossings, and a full bucket over the
      crevasse, each complete their stage, with no falls.
- **Weather follow-ups from the #128 audit:**
    - The fog's sky now has one dome per local view, each round its own camera and drawn in that
      view only. In split screen, player 2 can be far from player 1, and a dome round player 1's
      camera would have stood inside player 2's fog. A browser test puts the two views about
      130 m apart at full fog and checks each dome sits on its own camera.
    - The debug weather hook never starts a zone over the gorge mist. The mist is atmosphere, so no
      hazard is running, but weather is (tested).
    - The six-height rain carry has a dry control: the same carry alone holds at −0.8 and −1.2 in
      the dry, so it is the wet grip that loses it in the rain.
- **Also fixed: a weak check in the Valley's crossing test.** It looked for each crossing's rim
  30 cm back from where the ground drops below the fall line. The crevasse's bed is at the fall line
  itself, so the "rim" it found was 2 m up the crevasse wall, not on the bench at 9.3 m, and its beam
  had been resting inside the crevasse. It now finds the gap as ground well below the rims. A
  beam laid there rests on the bench.

## Epic 5, part 2: joints strain, creak and break (2026-11-23, #49 #50)

Nailed joints now carry measured loads and can fail. A joint that is working hard creaks, one close
to its limit groans, and an overloaded one cracks and lets go, never without a creak first. The
limits are an 8 mm spike in C24 softwood, taken from EN 1995-1-1.

### How to play it

- Build as before (F to nail). **Seat beams on both banks:** the stone seats carry the ute. Nailed
  at both ends with two nails each, the yard bridge carries the ute at an eighth of what its
  nails hold.
- **Nails hold pieces in place; the seats and faces carry the weight.** A beam that rests on both
  seats and is nailed at its near end only holds too (the right physics: its nails carry next to
  nothing). A beam that sticks out over the creek with nothing under its far end is held up by its
  nails alone, and breaks under the ute.
- **Spread your nails.** Two nails in a row resist a beam swinging round by their couple alone: a
  gust on a beam spiked at one end puts about 3.75 kN on each. Four nails, spread along and across
  the end, hold it.
- **Warnings:** listen and look. A joint under strain creaks and its nail heads turn amber. Close to
  breaking, it groans and the heads turn red. Every break comes at least 0.5 s after a creak, even
  a hard blow's ("Crack! A nailed joint gave way").
- **Holding a load near the limit wears a joint down** (fatigue), and given time it lets go.

### What was built

- **Strength (#49, `src/sim/joints/graph.ts`), EN 1995-1-1, characteristic values:**
    - shear per nail 4.0 kN: 8.2.2 (8.6 f), f_h,k = 15.4 MPa, M_y,Rk = 40.1 N m, 3.6 kN, plus the
      rope effect;
    - withdrawal per nail 2.0 kN: 8.3.2, f_ax,k = 20e-6 rho_k^2 = 2.45 MPa over 100 mm;
    - the two combined as squares: 8.3.3 (8.28);
    - no partial factor: the game breaks at the characteristic value. A design would allow
      kmod / gamma_M = 0.69 of it.
- **Measuring loads (`stress.ts`):**
    - Rapier reports no joint forces, so after every step the meter takes each nailed piece's change
      of momentum, less gravity, damping and the contacts that are not its own;
    - the contact at a joint's own faces, within 0.6 m of its nails, is part of the joint. Rapier's
      joint and contact fight over the same faces: a seated beam end read 18 kN of joint pulling
      against 20 kN of contact pushing. Only their sum is the joint's;
    - a loose piece lying on a nailed one (a log, a plank, the bucket) presses with what its own
      momentum says, not with Rapier's reported impulse. That impulse also holds Rapier's
      penetration correction, which moves nothing. The nailed deck's quiver keeps that correction
      busy: a still 1109 N log read about 1450 N, and the anchors carried 22.6 % too much. Each
      loose piece touching a jointed one has its reported contact impulses scaled to
      m dv - m g dt, along their sum. They are only ever scaled down, so an impact, which moves the
      piece, reads as reported;
    - where that does not pin down each joint's share, the share is the elastic one (Menabrea:
      least sum F^2/2k), using the same stiffnesses the joints' springs have;
    - each joint's force and moment split into: bearing on its faces (the timber carries it);
      withdrawal, including prying (T = along + |M| / reach, the reach being as far as both pieces'
      faces go that way); shear, less the faces' friction (0.5 of the bearing, timber on timber or
      stone); and the nails' own turn about their axis.
- **The joints (`joints.ts`):** each is a six-way spring, not a pin:
    - along every axis, the nails' slip modulus, K_ser = rho_m^1.5 d^0.8 / 30 = 1.5 kN/mm per nail
      (EN 1995-1-1 7.1). As rigid pins, two anchors on one beam fought over its length, and the beam
      jittered at 0.1 rad/s;
    - turning about the nails, their couple: K_ser x sum(lever^2 + r^2), lever 4 cm, r from the group's
      centre;
    - tipping across the nails, the faces' bedding: E_90,mean x I / t for C24 (370 MPa, a 20 x 15 cm
      face, 10 cm deep) = 2.1e5 N m/rad;
    - **the anchor cap (a simulation limit, not timber):** a joint into stone is held to what a 60 Hz
      step can follow, omega dt <= 2 on the piece's inertia about each axis. A beam's bedding about
      its own long axis (0.19 kg m2) rang at 1000 rad/s, and an idle beam nailed at one end rolled
      4 degrees onto its edge and back, reading 0.99 of its nails' strength. Its stone seat's contact
      holds that roll. Timber to timber is not capped: there the joint stands in for the faces
      (nailed timber gives up its contact, which fought the joint and shook a finished deck apart),
      so it keeps the full EN 1995 values.
- **Breaking (`breaking.ts`):**
    - load against capacity smoothed over 0.1 s;
    - creak at 55 %, groan at 80 %;
    - break past capacity, or on a blow of 2.5 x capacity two steps running, which cracks the joint:
      either way only BREAK.tell = 0.5 s after it creaked;
    - fatigue above half of capacity takes up to 60 % off its strength;
    - a new joint settles 0.25 s before it is rated.
- **Solver iterations for nailed pieces (`NAIL.solverIterations`):** each nailed piece gets 24
  more of Rapier's solver iterations than the world's 4. With the world's 4, the stiff timber
  springs on a 24 kg plank's roll never converged: an idle 8-plank deck kept quivering (up to 1.3
  rad/s), never slept and cost 1.16 ms a step, and under a 113 kg crate it walked the crate 5.4 cm
  in 10 s. Now both sleep within 3 s (0.23 and 0.20 ms a step). The springs are unchanged: timber is
  still uncapped. The cost is paid only while a deck is awake (below).
- **Pieces that sleep:** a still structure sleeps once its joints' loads are steady, and keeps what
  they carried. Steady means each joint's load is within 2 % of the piece's weight of its 0.25 s
  mean, and that mean has not moved by as much within the last 2 s (Rapier's time to sleep). Without
  that second check, a load growing slowly lagged its mean by less than the margin, and the piece
  slept through it. A piece that is not steady is woken every step, which restarts Rapier's sleep
  timer. A woken piece is read from its first step awake.
- **A beaver's weight (`world.ts`):** a kinematic character pressed on what it stood on only by the
  controller's push, about 0.8 of its weight, in fits, on every plank under its 0.6 m feet, and
  carried things weighed nothing. Now what is straight under its centre gets exactly its weight
  (60 kg, the same as it pushes with) plus its share of what it carries, and the controller's push
  is taken back: down and turning, and sideways too. A loose piece keeps the sideways push only
  when the controller walked into its side (contact normal under 45 degrees from level): a shove.
  Stepping onto a loose beam's end (contact normals 0.83 to 0.92 up) had walked the 36 kg beam 10 cm
  along at a stroll. A nailed piece gets none of the controller's shove: pressed against a nailed
  plank's edge, it read 1.5 kN on its nail.
- **Sounds (Epic 8's `sfx`):** creaks and snaps come from what every device sees (the strain levels
  and the nails' disappearance), rate-limited per joint.
- **Online:** guests get the same messages and sounds; a broken joint's nails disappear for them.

### Test results (actual, both voxel sizes; `breaking`, `joints-sleep`, `joints`, `yard-bridge`, `loose-loads`, `creep`)

| Test                                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cantilever off a stone block on four spikes, tip load 0 / 200 / 400 N                                          | Force 358 / 558 / 758 N (statics 358 / 558 / 758); withdrawal 1331 / 3073 / 4815 N (statics 1432 / 3232 / 5032, band 0.9 to 1.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A beam hung on one spike into a stone pier, 300 N                                                              | Across the spike 658 N (statics 658), withdrawal 485 N (statics 500), no moment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| One spike: self weight; tip loads for 0.85 and 1.15 of its withdrawal                                          | 0.71 of capacity; held at 0.85; creaked at 0.35 s, broke at 0.85 s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Fatigue on a steady load, u = 0.6 / 0.75 / 0.9                                                                 | Broke at 13.02 / 5.40 / 2.03 s (the law: 12.74 / 5.28 / 1.99 s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Cantilever on two spikes at u 0.71; at u 0.42                                                                  | First creak 0.7 s, broke at 7.0 s; no fatigue after 30 s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A blow past 2.5 x capacity, two steps running                                                                  | Creaks, breaks exactly 0.5 s later, under no load                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Proper yard bridge under the ute** (both ends, two nails each)                                               | Peak **0.12** of capacity; no creak                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Four beavers on a nailed deck patch                                                                            | The beams hold it up by 2354 N more (their weight 2354 N); peak 0.00                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Underbuilt:** beams laid off the lip short of the far seat, four nails each                                  | Peak 3.17; creak at tick 218, breaks at 318 and 329 (first break 1.67 s after the creak); the ute drops into the creek                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Settling: nailed at the near end, the far end propped 2 mm, the prop taken away                                | Peak 0.002, no creak                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Cantilever at rest                                                                                             | Turns 0.0000 rad/s step to step; Rapier reports under 0.001 rad/s (below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The faces' radius at 0.5 / 0.6 / 0.8 m                                                                         | Identical: withdrawal 3073 N, proper bridge peak 0.12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A sleeping bridge, then the ute; the reference kept awake every step                                           | Wakes; peak 0.12, the same as the bridge kept awake (0.12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A beaver onto a sleeping beam                                                                                  | Wakes; the joints hold 1304 N, the beams and the beaver (1304 N)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A beaver standing still on a beam for 8 s                                                                      | Never asleep; the joints hold 1304 N, give or take 0 N, once something else wakes it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A load growing slowly on one spike, applied without waking it                                                  | Never asleep (0 steps); creak at 0.4 s, break at 4.6 s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A log dropped 1.5 m onto a sleeping bridge                                                                     | Peak 0.130 asleep first, 0.135 kept awake every step; a reading that skipped a woken piece's first three steps read 0.023 (the test fails on it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Joint springs                                                                                                  | Timber to timber: the EN 1995 values as they stand. Stone anchors: no stiffer than omega dt = 2 (the stiffest at 2.000)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Gate, by input:** beams, an 11-plank nailed deck, both ends anchored, the ute driven from where it is parked | 4 anchors, 22 deck joints, every nail the builder set out to drive (34: four across each near end, two across each far end, two per plank. On beam 1's far end two tries are refused before the third goes in, a few cm along: the first because the beam lies 5.6 cm off its seat's flat there, past the nail's 5 cm, the second because it is too close to the nail already in (same spot); the builder moves the spot, as a player would); planks within 0.2 cm of the deck plane, 4.2 cm of their spots, all on the first try; floods moved the crossing **0.5 and 0.0 cm**; standing empty a minute: peak **0.000**, no creak; every step from the finished deck to the far bank, no nailed plank sank into a beam or lifted off it by more than 1.2 mm; the ute reached the far bank |
| The same deck, plank nails pulled                                                                              | The ute shoves its planks up to 93.5 cm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Online, host and 3 guests, the underbuilt bridge                                                               | Guests see strain level 2, the creak and the break; their nails go                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Knock-on:** a beam hung on a pier by two spikes, 2 kN hanging from it; spike A worn out by earlier strain    | A breaks at 0.80 s; B, at 0.44 until then, is thrown far past its strength (34.8 at the swing), creaks at 0.83 s and breaks at 1.33 s. With A not worn: A holds at 0.57, B stays at 0.44, no break, no warning from B in 8 s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Debris:** the underbuilt bridge after it gives way                                                           | The beams stop 1.02 and 3.30 s after the first break, the ute 0.93 s; nothing faster than 4.72 m/s (falling into the creek); no speed clamps                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **The extra solver iterations, guarded:** an 8-plank deck idle, then under a 113 kg crate                      | Idle, asleep after 1.37 s; under the crate, asleep after 3.62 s, the crate moving 0.51 cm in 10 s. With `NAIL.solverIterations` at 0, neither sleeps and the crate moves 3.61 cm: the test fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

- Unit tests: 808 pass (96 files, both voxel sizes). Browser tests: listed in the pull request.
- Other epics' tests changed, each for a measured reason:
    - Epic 7's bucket throw is thrown at 0.26, 0.28 and 0.30, and every one lands in the goal,
      empty. A single aim at 0.3 had landed by the goal's far edge, and once, with the player 5 mm
      further on after walking over the yard's beams with their weight on them, bounced out;
    - Epic 8's flood rebuild aims at where the washed-up beam's end really is (it lies 4.6 degrees
      off square, 11 cm off its centre line at the grip);
    - Epic 6's forestry follow-up walks its original way again. The waypoint round the yard's beams
      that an earlier version of this work added is gone: the controller no longer shoves a loose
      beam a beaver steps onto. The yard's beams now move 5.6 and 0.1 mm on that walk (10.3 cm
      before the fix);
    - the gate's builder spreads four nails across each beam's near end and two across each far
      end. When its shuffle stalls at the bank's edge with a plank held short, it steps up onto
      the deck firmly, as a player does. At its 30 to 60 % creep the controller slid back off the
      first plank's rounded edge, so the player let go 15 cm short, and the third plank landed on
      its edge. Before: plank 3 landed on its edge twice and went down on the third try. After:
      every plank lands on the first try, within 0.2 cm of the deck plane. The assertions are
      unchanged.

### Loose loads on the bridge (`loose-loads.test.ts`, found building the #51 overlay)

The yard bridge, nailed at both ends, with one deck plank, or a deck of eight, nailed across it
mid-span. Each load lies on it. The four anchors' upward force is averaged over a second, against
the weight of everything on them:

| Load                     | One deck plank            | Eight deck planks         |
| ------------------------ | ------------------------- | ------------------------- |
| Nothing                  | 949 N of 951 N (-0.2 %)   | 2598 N of 2599 N (-0.0 %) |
| The log (1109 N)         | 2056 N of 2061 N (-0.2 %) | 3703 N of 3709 N (-0.2 %) |
| A loose plank (235 N)    | 1182 N of 1187 N (-0.4 %) | 2834 N of 2835 N (-0.0 %) |
| The bucket, full (113 N) | 1063 N of 1064 N (-0.1 %) | 2712 N of 2712 N (-0.0 %) |

- Rapier's reported contact impulse holds its penetration correction too, which moves nothing.
  While the deck quivered, that read a still log at 1.3 x its weight, and the anchors carried
  23 % too much (the audit: 1366 N against 1109 N on an 8-plank deck). Converged, a still load
  reads true as reported. A moving one does not: on the one-plank deck the log rolls 76 cm along
  the beams' 6 % slope, and read as reported the anchors carry 20.0 % too much. So the meter
  scales each loose piece's contacts to its own momentum, m dv - m g dt, along their sum, never
  up. Without that, the test fails.
- A round log cannot rest on this deck: the beams sit 11 mm apart in height, and the deck rises
  6 % along the bridge, so a log rolls off it. The resting heavy load in the sleep measurements
  is a 113 kg crate.
- A log dropped 1.5 m onto mid-span peaks at 0.031 utilization and 400 N of joint force, scaled
  or not: the rescale hides no impact.

### Friction creep, measured in play (`creep.test.ts`)

Rapier's friction does not quite stick under a steady sideways load. A beam nailed at its near end
only, pushed sideways at its middle with 400 N held for 3 s, swung 55 mm, about what the nails'
spring alone allows (57 mm), though its far seat's friction (486 N m) should have held the push's
476 N m. On a properly built bridge it does not show:

- four beavers standing on the decked bridge for 60 s: no piece moved more than 0.2 mm;
- then the ute over it ten times (all ten reached the far bank): no piece moved more than 0.2 mm.

### Performance

- An idle finished deck sleeps: 0.23 ms a step for an 8-plank yard deck (it was 1.16 ms, awake
  all the time).
- Kept awake, an 8-plank deck costs 2.24 ms a step with the extra iterations, against 1.44 ms
  without.
- The Valley's worst case, measured: all 12 of its beams and 13 planks nailed into rafts, 21
  joints, everything kept awake: 2.92 ms a step (2.80 ms without the extra iterations; 1.14 ms with
  nothing nailed). Within a 16.7 ms frame.

### #115's claims, measured again

- **Joint stiffness:** #115 had a fixed 200 kN m/rad per nail for every turn. A turn flat about
  the nails is now their couple (K_ser x sum(lever^2 + r^2)), so one nail is nearly a pivot. At
  20 N, one nail timber to timber turns 27.88 mrad (M/k 28.61), four 1.73 (1.74); into stone, 50 N,
  61.16 (59.26) and 2.45 (2.47). Under loads that turn them well over (one nail at 100 N: 122.1
  mrad; four at 400 N: 19.6 mrad), four nails are 25.0 x as stiff as one, as simulated (their
  couples: 24.0 x).
- **A nailed beam under a 400 N shove for a second:** #115 said under 1 cm. Nailed at both ends
  (by input, from both banks), the beams move 0.1 mm. Nailed at one end only, a beam swings on its
  two nails' couple: with the far seat made frictionless, 83.0 and 88.2 mm under a held shove,
  against the spring statics' 87.0 and 86.7 mm. The 17.7 mm this log gave before was an
  unconverged solve, which made the joint act stiffer than it is; #115's 1 cm came from its stiff
  turn spring.
- **The nailed crossing:** the ute reaches the far bank; the beams drift 2 mm and 2 mm (#115: 2 and
  3 mm).
- **Nailed against loose:** a 400 N shove after the crossing moves loose beams 201 mm and nailed
  ones 0.1 mm (#115: 0.2 mm). In the gate, the same deck with its plank nails pulled shoves its
  planks up to 93.5 cm (#115: 361 cm) and the ute does not get over; nailed, 0.0 cm.
- **Each beam has two ground anchors**, one into each bank, and the gate's ute reaches the far bank:
  both still hold.

### Known limits

- Rapier's friction creeps under a steady sideways load (above). In play it moved nothing more than
  0.2 mm; a beam nailed at one end only and pushed hard does swing on its nails.
- A round log rolls on the bridge's 6 % slope, as it would.
- Pieces are rigid: a joint's warning is the creak, the nail colour and the message, not a bend.
- The one-way tipping spring (faces that push but do not pull) was tried and dropped: it ratcheted
  shut on vibration, and the settling it was for is the nails being pried, which they are.

## Input and accessibility: text size everywhere, less motion, menus never grab (2026-11-23, Epic 10, #21)

This finishes the input and accessibility list (#21). Remapping (#98) and the sound sliders (Epic 8)
came earlier.

### What changed for players

- **Text & menu size reaches every panel.** The online panel, the level chooser, player 2's
  split-screen prompt and the P1/P2 labels didn't follow the setting before.
- **At 160 % on a phone, nothing is cut off.** The settings menu lays out by its own width, which
  large text narrows, not the screen's:
    - long key names (Right Shift, Wheel down) wrap instead of ending in "…";
    - a button's note goes under the button instead of pushing the panel sideways;
    - player 2's prompt spans the screen instead of squeezing into a tall column that ran off the
      bottom;
    - the HUD keeps clear of the debug panel on a tablet (its width didn't allow for large text, so
      its text ran under the panel).
- **Less motion:**
    - A device set to reduce motion (the system's accessibility setting) starts with **Camera bob &
      kick** off. Turning it back on is saved as your choice, and stays your choice if the system
      setting changes later. Before, a choice that matched the device's default wasn't stored, so it
      flipped when the system setting changed. **Reset all settings** clears that choice, so the
      bob follows the device again.
    - With the switch off, or the system setting on, toasts stop sliding and fading, and the menu's
      buttons stop animating.
- **Clicking never grabs by accident**, and a fix found while testing it:
    - A click on a menu, a panel, the dock or Resume never grabs the timber under the crosshair (it
      didn't before either; now it is tested).
    - Every click in first person with the mouse taken used to throw an uncaught error behind the
      scenes. The engine's orbit controls stayed on the canvas and asked for pointer capture, which
      the browser refuses while the mouse is locked. Fixed.
- **The online panel stops eating clicks.** It refreshes every second (round trips, relay status)
  and used to rebuild its buttons each time, so a click could land on a button that was just
  replaced. It now changes only what changed.

### Tests (actual, `tests/e2e/accessibility.spec.ts`)

| Test                                            | Result                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Text size 160 %, 390 × 844 and 1280 × 720       | Every visible text (HUD, dock, every Settings section, credits, online panel, level chooser, split screen with player 2's prompt and both labels) has an effective zoom of 1.6 and is on screen; nothing is cut off or scrolls sideways (except the row of section tabs, which scrolls by design); P1's label is in the top half, P2's in the bottom; the HUD and dock don't overlap |
| A device set to reduce motion                   | Camera bob off, UI transitions 0 s; a 2 m walk on flat ground from the spawn (distance walked checked, no fall) has bob and kick exactly 0; switched on, the same walk bobs over 5 mm, and that's saved across a reload; Reset all saves nothing of it, and the bob then follows the system setting both ways                                                                        |
| Less motion by the switch alone                 | Without the system setting the toasts and menu buttons animate; switched off, `body.reduced-motion` alone brings them to 0 s                                                                                                                                                                                                                                                         |
| Text size 160 %, every screen shape             | On a small and a large phone, a tablet, a desktop and a phone held sideways, with the debug panel open and closed: the HUD, the debug panel, the settings chip and the debug chip are on screen and never overlap                                                                                                                                                                    |
| Touch controls on a phone (#97)                 | Dragging the on-screen stick walks the beaver over 1 m; the Jump button lifts it over 20 cm                                                                                                                                                                                                                                                                                          |
| The online panel while nothing changes          | Over 3.5 s (three refreshes) no change at all to the panel, and its Close button is the same element                                                                                                                                                                                                                                                                                 |
| Field of view                                   | The camera's field of view follows the slider live (52° → 60°)                                                                                                                                                                                                                                                                                                                       |
| Menu clicks with the bucket under the crosshair | The click that takes the mouse, clicks on the menu over the crosshair, its tabs, the backdrop, the online panel, the level chooser and Resume grab nothing (the bucket stays the target throughout); then a click on the game grabs it                                                                                                                                               |

- Unit tests (`tests/unit/device-defaults.test.ts`):
    - a reduce-motion device's defaults, and the player's own choice saved and restored against them;
    - the choice survives the system setting changing, in both directions, while other settings are
      saved;
    - if never touched, it follows the device.
- Effective zoom is read with `Element.currentCSSZoom`, so a panel left out of the setting fails the
  test.

### Known limits

- **The developer's debug panel** (F3) isn't scaled. It's left out of the test on purpose.
- **Touch controls aren't remappable** (from #98).

## The tutorial's long plank, and a better plank throw (2026-11-23)

Owner: "the planks need to be about 1.5 longer so that they can easily clear the tutorial level
(and throwing them should be a bit more effective)". Then the owner decided, through the conductor:
**the longer plank is for the tutorial only.** Everywhere else planks stay 2.4 m, so the beams are
still needed at the Timber Yard and Valley crossings. **The better throw is for every plank.**

### What changed

- **The tutorial's long plank:** a new prop, `long-plank`, 3.8 × 0.2 × 0.1 m of the same wood
  (38 kg).
    - Only the tutorial places it, and the level designer has no tool for it.
    - It is its own entity, so a guest draws and simulates the same 3.8 m plank as the host.
    - The standard plank (`plank`, `extra-plank-N`, the sawmill's planks) stays 2.4 m and 24 kg.
- **Carried balanced, so laying it is easy:**
    - Wherever you grab the long plank, your grip slides onto its long axis, 1.3 m behind its
      middle (centred if it lies across you).
    - It is shouldered like a beam (braced), so it stays level, and it is held low in front of you
      whatever you look at.
    - Its middle rides 2.2 m ahead of where you stand, so the whole plank is ahead of you.
    - When you let go, it passes through players for half a second, so it never lands on you.
- **The window: let go with your toes 0.4 to 1.0 m short of the edge.**
    - Measured by input (`tests/unit/tutorial.test.ts`): grabbed by its near end, a quarter along or
      its middle; looking anywhere from level to 1.2 rad down (in steps of 0.2); walking slowly or
      at full speed (W).
    - Let go with your toes 0.4, 0.7 or 1.0 m short of the lip, every case lies level with at
      least 0.33, 0.63 and 0.48 m on a bank, and you walk over it.
    - The ditch is 2.3 m from lip to lip; a 2.4 m plank has 5 cm on each bank at best.
- **Why not right at the edge:** with the whole plank ahead of you, its near end is past the lip
  when your toes are at the lip, so it cannot rest on the near bank. That holds for any length.
- **Mistakes are cheap:**
    - Let go with your toes at the lip, and it hangs off the near lip, propped. You take it again
      and lay it (tested: then 0.65 and 0.85 m).
    - Dropped into the ditch (for example carried across you), it is out of reach from the bank.
      After 1.5 s it comes back where it started, with a toast: "carry it toward the ditch and let
      go a step before the edge" (tested: then laid with 0.72 and 0.78 m).
- **Thrown** from 2.25 m back from the lip, it lands 0.72 m and 0.78 m on the banks (2.1 to 2.4 m back
  all span it).
- **Why 3.8 m, not 3.6 m:** before the balanced carry, a 3.6 m plank held by its middle and let go
  at the lip lay only 0.38 m on the far bank. You carry a plank at arm's length, so its middle was
  only about 0.9 m past your toes.
- **The tutorial:** the plank used to lie through the bin's south wall (found by the new spawn
  check). The long plank now lies at (-0.75, -6.85), still pointing across the ditch, its far end
  10 cm short of the edge. Pushing a plank over the ditch never worked: it tips in before its front
  end reaches the far bank. The step now says: "Lay the plank across the ditch: carry it toward the
  ditch and let go a step before the edge, then walk over."
- **Throwing a plank (every plank):** planks get their own throw (`src/sim/lab-physics.ts`).
    - They leave your hands at 2.9 m/s. The 24 kg plank used to leave at 1.9 m/s, capped by the
      general 45 N s; the new cap is 70 N s for it and 110 N s for the long plank.
    - They let go clean: no spin from the grip and no sideways swing in your hands, so they fly
      flat along your view.
    - Only the plank's own velocity changes, and it keeps the way you were moving (running or
      strafing), like anything else you throw. The thrower's own motion is untouched.
    - `GRAB.throwSpeed` and `GRAB.maxThrowImpulse` are as they were, so every other throw is
      unchanged.
- **Unchanged:** the Timber Yard and Valley layouts, the sawmill, the ute and Epic 5's bridge (all
  2.4 m planks). The sawmill's rack check now reads the plank size from `PLANK_HALF` instead of a
  copy of it (the same numbers).

### Measured, by input (`tests/unit/throw.test.ts`, flat ground, from the thrower's feet to where the piece's centre first touches down)

| Throw                      | Before (epics-5-10) | Now     | Change |
| -------------------------- | ------------------- | ------- | ------ |
| 2.4 m plank, looking 0 rad | 1.72 m              | 2.27 m  | +32%   |
| 2.4 m plank, 0.3 rad       | 1.77 m              | 2.50 m  | +41%   |
| 2.4 m plank, 0.6 rad       | 1.68 m              | 2.48 m  | +48%   |
| 2.4 m plank, at a sprint   | 4.33 m              | 5.29 m  | +22%   |
| Long plank, 0.3 rad        | –                   | 2.38 m  |        |
| Empty bucket, 0.3 rad      | 8.738 m             | 8.738 m | none   |
| Beam, 0.3 rad              | 1.372 m             | 1.372 m | none   |
| Crate, 0.3 rad             | 1.769 m             | 1.769 m | none   |

- At rest, the sprint throw ends 5.72 m out (was 4.55 m) and the bucket 12.19 m out (unchanged).
- **Straighter:** thrown while turning at 2 rad/s, the plank used to turn 0.51 rad in the air and
  land 0.97 m off the line you looked along. Now it turns 0.00 rad and lands 0.02 m off it.
- **Shallow Creek:** a thrown 2.4 m plank lands about 2.5 m out standing and 5.3 m at a sprint.
  Either way it is shorter than the creek's 2.6 m gap, so it cannot land across it; bridging still
  needs the beams.
- **What a thrown plank hits:** a crate where it comes down is knocked at up to 1.3 m/s and never
  leaves the ground. The bouncy ball is knocked at up to 6.0 m/s and hops at most 0.11 m. A
  direct throw sends either at up to 9 m/s.

### Tests (actual)

- New:
    - `tests/unit/throw.test.ts`: the distances above; the bucket, a beam and a crate thrown
      exactly as before (each checked to be in the hands when thrown); a plank thrown while
      strafing keeps the thrower's sideways speed (2.20 m/s both); what a thrown plank hits, over
      its whole flight.
    - `tests/unit/planks.test.ts`: sizes and masses; every plank in every level starts clear of
      everything (with its own length); only the tutorial places the long plank; the sawmill's
      outfeed spots are clear; and online, a guest has the long plank with the host's id and slot,
      a 3.8 m asset, and the host's pose while the host carries it.
    - Tutorial tests, by input: the window sweep above (3 grabs × 3 distances × 7 pitches × 2
      speeds), the two misses and their recovery, and the throw.
    - A browser test: grab the long plank by its near end, walk it (W) to a step before the ditch
      (toes 0.4–1.0 m short), let go, check it lies 0.3 m or more past each lip, walk over. It
      waits on sim ticks, not wall time, and takes about 1.4 min. Its screenshot
      (`test-results/tutorial-plank-span.png`) shows the plank across the ditch beyond the beaver.
- The tutorial's placed-plank test now uses the long plank (the tutorial has no standard plank). No
  existing expected values changed.

## Credits and licences (2026-11-23, Epic 10, #104)

The game now says what it is made with, and ships the licence notices its parts ask for.

- **In the game:** Settings → Game → **Credits & licences…** opens a dialog with three sections:
    - **The game's own work:** the code, levels, voxel models and animation; every sound
      (synthesised in code, no recordings); and the text, which uses your device's fonts.
    - **Made with:**

        | Package           | Licence    | What it does                                         |
        | ----------------- | ---------- | ---------------------------------------------------- |
        | PlayCanvas Engine | MIT        | the 3D engine, and its camera, sky and water scripts |
        | Rapier            | Apache-2.0 | physics                                              |
        | Trystero          | MIT        | connects players peer to peer                        |
        | noble-secp256k1   | MIT        | signs the matchmaking messages (used by Trystero)    |

    - **Online services:** public Nostr relays help players find each other, and a TURN relay is
      used if one is configured.
- **Full licence texts:** the build writes `third-party-licenses.txt` beside the game (19 KB),
  with every bundled package's name, version, licence and licence text, read from the installed
  packages. The dialog links to it. Minifying drops the notices from the code, and MIT and
  Apache-2.0 ask for them to travel with it.
- **Kept honest:** a unit test fails if a production dependency is added without a credit, or if
  its licence differs from the one credited. Type-only packages (`@types/webxr`, `@webgpu/types`)
  put no code in the build and are left out. Vite, a development package, is included: its small
  module-preload helper is bundled. Only Vite's own MIT notice is shipped, not the licences of the
  tools Vite bundles into itself.
- **Tests:**
    - unit (`tests/unit/credits.test.ts`): the credits match the production packages and their
      licences, and each licence text is in the file;
    - browser, inside the itch embed: the dialog lists all five, the licence file loads from
      its relative URL with the Apache and MIT texts, and Esc closes the credits but not the menu.
- **Not decided here:** the game's own licence. The repository has none; that's the owner's
  choice.

## The game in itch's embed: checked in the browser (2026-11-23, Epic 10, #103)

itch.io shows the game in a cross-origin iframe on its own page. New browser tests play it that way
on every pull request into `main`, and three things changed for players.

### What changed for players

- **Full screen from inside the game:** Settings → Game → **Full screen**. Handy on phones, where
  itch's own button is small. It's only offered where the page around the game allows full screen.
  A test checks it's hidden when the embed forbids it.
- **Switching tabs in a solo game:** the game stops at the menu (paused). You come back to it
  waiting instead of mid-fall. The sound pauses too (it did before).
- **Online, the host switches tabs:** a page in the background draws no frames, so the host's game
  may stop for everyone. Guests are now told: "The host's game is in the background: it may stop
  until they come back". Then "The host is back".

### What happens when the host stays hidden for minutes

Browsers throttle a hidden page's timers. After 5 minutes, chained timers run about once a minute.

- **Peer to peer (itch.io):** Trystero drops a peer only when its WebRTC connection fails or closes,
  and the browser keeps that connection alive itself, whatever the page's timers do. Our channel has
  no timeout of its own, so guests stay in the game however long the host is away. If the browser
  discards the hidden tab (phones do) or the network drops, the connection closes. Guests then see
  "reconnecting" and leave after 20 s.
  Shown in `tests/unit/hidden-host.test.ts` with Trystero replaced by an in-memory stand-in on fake
  timers: the host sends nothing for 15 minutes, the guest receives nothing and stays; then the
  connection closes and the guest leaves after 20 s.
- **The local test transport (`?net=local`)** used to forget a page silent for 10 s, which would
  have dropped a throttled host. A page now says when it is hidden, and is then kept for 10 minutes.
  Tested on fake timers: a silent visible page goes after 10 s, a silent hidden one stays 9 minutes
  and goes after 10.

### What the embed tests check (`tests/e2e/embed.spec.ts`, actual results)

The setup:

- A stand-in itch page on `itch.test` frames the game on `game.test` (routed to the build).
- The iframe grants `autoplay; fullscreen *; gamepad`: the features the game uses, as itch's embed
  is understood to grant them. This was **not** checked against the live itch.io page, because this
  environment can't reach itch.io. Full screen is also tested with an embed that forbids it.
- Chrome blocks sound until a gesture. This Chrome does so by default; the `--autoplay-policy=user-gesture-required` flag is a safeguard for browsers whose default allows autoplay, so the asserts don't depend on it.
- The browser's own audio state is recorded by a script that runs at page load, before any test
  code.

| Check                                       | Result                                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before any click                            | No user activation at load; an AudioContext made then is suspended; no pointer lock; canvas 640 × 360                                                         |
| The bucket under the crosshair, first click | Pointer lock taken, the game's AudioContext running, the bucket **not** grabbed (still the target)                                                            |
| Esc (a real key press)                      | The menu opens and the mouse is released (here by the game's own Esc handling: headless Chrome passes Esc to the page); Resume takes it back, nothing grabbed |
| The page resizes the frame                  | Canvas 960 × 540, HUD inside                                                                                                                                  |
| itch's full screen button                   | Canvas 1280 × 720, the menu opens (the mouse was released); back to 960 × 540                                                                                 |
| Settings → Full screen                      | The game itself goes full screen and back; the switch shows On, then Off                                                                                      |
| An embed without full screen                | No Full screen switch in Settings                                                                                                                             |
| Tab hidden / shown                          | Sound suspended / running; the solo game paused at the menu                                                                                                   |
| Online, host hidden / shown                 | The guest's status and toast say the host is in the background, then back                                                                                     |
| Online, guest's tab closes                  | The host holds player 2 (`dropped` is `[1]`)                                                                                                                  |
| Online, host's tab closes                   | The guest shows "reconnecting", then after 20 s "The host left the game"                                                                                      |

- Three embed tests, and one for the credits (below), pass locally with no console errors or
  warnings.
- Unit test (`tests/unit/host-away.test.ts`): the host's away flag reaches the guest and clears.
- `docs/releasing.md` lists the embed checks.

### Known limits

- **Headless Chrome never hides a tab.** The test hides the page the way the browser announces it
  (the visibility state and a `visibilitychange` event). What a real background tab does to frames
  isn't reproduced: none are drawn, and when the page is back the game catches up at most 4 ticks
  (the rest are skipped).
- **The test pages are plain `http`.** itch serves the game over `https`. Features that need a
  secure context, such as peer-to-peer online play, aren't covered by these tests. The online
  embed test uses the local test transport.
- **Not yet tried on the real itch.io page** in Safari, Firefox or on a phone.

## Weather along the Valley, and its flood (2026-11-22, Epic 9, towards #88)

Each Valley area past the creek now gets its own weather once per run. It comes a seeded 4–22 s
after the first player gets there. The hazard director runs the weather that is a hazard, so it
takes turns with the flood, the gust and the handbrake prank: only one hazard at a time, with a
15 s quiet spell after each. Each hazard has a way to beat it, and a test plays it out by input.

- **Rain on the Forest Road: wet timber slips.** While it rains, a player under it grips with
  less force. It scales with the rain's strength: at full rain a grip gives about 400 N instead
  of 650 N.
    - Alone, a beaver carrying a heavy beam from the log dump up the road lost it after 1.43 m.
      The same carry in the dry held all 12 m.
    - Two beavers carrying it together held it all the way in the rain.
    - Carrying it lower alone is no reliable answer. Of ten heights tried (view pitch −0.25 to
      −1.2), only −1.0 held all the way; the others slipped within 1.6 m. So the toast only says
      what works: "Wet timber slips: carry heavy pieces together". A test checks that, of six of
      those heights, at most one holds.
    - A guest's carry slips the same way: the host decides everyone's grip.
    - The river also rises 0.35 m in the rain, but that is only scenery: it reaches no bridge.
- **A fog bank on the mountain road.** At full strength the view closes in to the near world's
  edge: 24 m on Low, 30 m on High (its own end).
    - The fog fully covers the near world's edge on both presets (opacity at the edge 1.0), so
      the coarse far ground behind it never shows through.
    - It only hangs over its own area. The summit and its flower stay clear.
    - **The sky turns the fog colour too.** At full fog the far world had shown as fog-coloured
      outlines against a blue sky. Now a dome round the camera, far beyond the fog's end, is
      fogged out like the far world and fades in as the fog closes in. A browser test measures the
      colour where the far landmarks stand at full fog on Low: ΔE under 3 (it was about 18).
    - Played: in the fog, a beaver walked the 27.5 m stretch by input, steering only by the edge
      posts it could pick out (fog under 0.9). It never strayed more than 0.80 m from the road's
      middle, with no falls.
    - When it lifts, the view is back to the level's own.
- **Mist over the gorge: atmosphere, not a hazard.** It closes the view in like the fog, but
  there is nothing to beat. So it comes whatever else is going on, holds nothing up, and says
  nothing.
- **A snow squall at the crevasse.** A crosswind (up to 1000 N) pushes carried planks across the
  road, like a weaker version of the Timber Yard's gust. All three cases start with the plank
  picked up by input:
    - carried at chest height alone, it was torn away (692 N against a 650 N grip);
    - carried low, the push was 200 N, and it held;
    - carried by two players, it held at 1000 N (two grips hold 1300 N).
- **The Timber Yard's flood now happens at Shallow Creek too.** It is the same flood on the same
  crossing, turned with the yard.
    - Played: the flood washes both beams off and leaves them downstream on the near bank. A
      beaver fetches them, rebuilds and carries the bucket to the far flag, all by input.
    - The flood can leave a beam lying askew (13° in the test), so the player squares it up
      before laying it, as a player would.
    - **Fixed:** the Valley's water area covers the whole map, and the Timber Yard's ground
      (0.4 m) is lower than the flood's peak (0.6 m). So the flood had been floating loose props
      in the yard, with the water drawn over it. Now the flood's lift and current keep to the
      creek's channel, and the drawn surface stops just under the banks.
    - In a test, nine props lying in the yard didn't move during a flood.
    - It is just as strong: the bridge floated off at the same tick (1175) as before.
- **One at a time (tested):**
    - a bridge finished in the rain waits for it and the quiet spell;
    - rain waits out a flood;
    - the aimed gust never comes during weather;
    - the fog and the handbrake prank each wait for the other.
- **Online:** guests get the weather's area and strength from the host (tested through real host
  and guest sessions).
    - An older host sends neither, and that reads as no weather.
    - The Timber Yard sends nothing new.
- **On screen:** rain and snow fall round the camera as voxel particles (at most 90 cells). Mist
  and fog are drawn with the fog alone.
- **Seen in a real browser** (`docs/screenshots/epic9/weather-*.jpg`): each area at full
  strength, at Low and High.
    - The screenshots switch each weather on with a debug hook (`__riverLab.weather(n)`), which
      waits for the same moment any hazard would. It refuses in the grace period, during another
      hazard, in its quiet spell and over other weather (tested). The browser test seeks past the
      grace period first, which steps the simulation without drawing.
    - They come from a committed browser test, `tests/e2e/weather.spec.ts`
      (`WEATHER_SHOTS=1`).
- **Known visuals:**
    - The fog fades in with the frame time, which is capped. At normal frame rates it is most of
      the way in about 4 s; in software rendering it takes much longer.
    - At the flood's peak, a beam floating off the caps sits about 0.2 m above the drawn water.
    - The rain's rise lifts the drawn water everywhere, so the gorge's waterfall foam sits a
      little under the surface while it rains.
- **Timber Yard unchanged:** all its hazard tests pass untouched.

## Epic 8: a tree falls towards the ute (2026-11-22, #74)

The logging stand can now fight back. Take a bite out of a stand tree with the ute parked close
by, and the pine leans towards the ute.

- **When:** a player bites or chops a stand tree while the ute stands within 5.5 m of it (trunk to
  the ute's nearer end). Only a fresh bite or blow sets it off: a tree cut a little during the quiet
  start, or left half cut, says nothing until someone cuts it again.
- **The tell:** at that bite, a crack (a snap and a low creak) and a toast: "The pine is leaning
  towards the ute! Move the ute, or cut from its side so it falls away." Then the whole tree leans
  over towards the ute, to 0.2 rad (about 11°, its top moving about 1.4 m) over the tell, with a
  shake, and sheds needles on that side every half second with a creak each time. It stays leaning
  until it falls, and stands back up if the ute is moved out of reach or the hazard is given up.
  The voxel worker takes the static tree away while the tree's marker draws it tilted, from its
  channels in the snapshots, so a guest sees it too. Tested on the host and the guest (the drawn
  crown moves towards the ute and further over time), in the worker (taken away, put back), and
  in a browser test with a screenshot of the lean.
- **Time to react: 7 s.** The tree can't fall sooner, however fast it is chewed: it hangs on its
  last fibres, and the next bite after the tell fells it. Measured by input: from the crack, a
  player at the tree walks to the ute, gets in and drives it out of reach in 5.0 s. The other 2 s
  are for reading the toast.
- **What happens:** while the ute is in reach, the tree's weight shifts towards the ute: its own
  lean is replaced by a lean of 0.035 rad towards the ute.
    - Cut from the far side, it comes down on the ute (tested: within 10°, on tree 1 and on the
      leaning trees 0, 2 and 5).
    - Cut square to the ute, it is pulled round towards it (tested: about 63° from the ute, at
      least 20° nearer than the same cut with no hazard).
- **Counterplay, true of every tree in the stand, each tested by player input:**
    - **Cut from the ute's side:** the cut's push (0.07) beats the lean, whatever the tree's own
      lean, so it falls straight away from the ute. Tested on all six trees, the leaning ones too:
      more than 160° from the ute.
    - **Move the ute:** at the crack, walk to the ute, drive it out of reach, walk back and finish
      the tree. It falls as the same cut does with no hazard (tested: within 5°).
    - **A rope** waits for ropes.
- **Budget, tested so that removing each check fails a test:**
    - not in the first 20 s;
    - not within 60 s of the last one ending, even once the 15 s quiet spell is over (a cut 20 s
      after gives nothing; the second cracks on the first bite after the 60 s);
    - at most two (a third tree cut after another 60 s gives nothing);
    - none while another hazard runs (a tree cut during the flood's warning brings nothing).
- **Online, tested:** the guest gets the toast (and so the crack, which plays from it), sees the
  tree lean over towards the ute and the trunk come down on it, all in the host's snapshots. A
  guest who joins mid-tell sees the lean but missed the toast.
- **The creak at 70% cut** names no direction while the hazard pulls the tree, because the ute
  could still move ("The pine creaks: stand clear!").
- **Playtest log:** the summary counts falling trees, and the script says what to watch for.
- **Code:** `src/sim/hazard-tree.ts`, with three small hooks in the forestry (an extra lean on a
  fall, a hold on it, the lean on the marker), four more marker channels, the leaning tree drawn
  by the stand marker (`src/assets/forestry.ts`) while the worker leaves it out of the static layer,
  the needles in `src/fx/wood-fx.ts`, a few lines in the director, and a `placeUte` test hook.

## Epic 5, part 1: nails and the joint graph (2026-11-22)

You can now nail timber together, or nail it down to stone and ground. In the Timber Yard you can
build a real bridge, beams plus a nailed plank deck, and drive the ute over it.

### How to play it

- **Nail:** look at a plank, beam, log or crate and press **F** (**LB** on a pad, **Nail** on touch;
  F and LB can be rebound in the controls settings like any other action).
    - The nail goes in along your view. It must pass through the piece and bite into what is behind
      it: more timber, or stone / ground (an anchor). Trees are not anchors (they can be felled).
    - Look at it square on: within about 35° of straight into the face. Stand close and look down.
    - The prompt says what a blow would do: "F to nail", or why not ("gap too wide: close them up
      first", "hold it still", "nail it square on", "too thick to nail through here", "already
      nailed here", "can't nail into that", "nothing behind it to nail into").
    - A green outline marks where the nail would go (red when it would not hold). In split screen,
      each player sees their own.
    - A nail head shows as one dark cell on the piece.
- **Solo:** you can nail a piece you are holding. You let go once it is nailed.
- **Build the yard bridge:**
    1. Shoulder both beams onto the stone seats, about 1.1 m apart.
    2. Nail each beam's near end down.
    3. Carry planks from the two stacks (a new one stands by the bridge) and lay them across both
       beams, a plank's width apart. Nail each plank to both beams.
    4. Walk out on your deck and nail the beams' far ends.
    5. Finish the deck and drive the ute over. A stone lip and an earth ramp at each bank bring the
       road up to the bridge.

### What was built

- **Joint graph (#47, `src/sim/joints/graph.ts`):** each connection stores the two bodies, the
  anchor point on each, the type (nail or ground anchor), stiffness, strength, fatigue, and its
  nail heads.
    - One connection per pair of pieces. Another nail at a new spot reinforces it (strength and
      stiffness grow with nails, up to 4); a nail at the same spot is refused.
    - Ground is not one place: nails into stone more than 0.5 m apart make separate anchors, so a
      beam can be anchored at both ends.
    - The graph knows which pieces hang together and whether that group is anchored.
- **Joints flex by their stiffness:**
    - each joint holds its anchor points together rigidly;
    - its bending springs back with 200 kN m/rad per nail (× 0.8 timber to timber, × 1 into
      stone), so one nail flexes four times as much as four. (Since part 2: the EN 1995 slip
      modulus and bedding, see "#115's claims, measured again" there.)
- **Hammer (#48, `src/sim/joints/joints.ts`):** the prompt and the blow run the same test:
    - a 30 cm nail from where you look;
    - it must pass through the piece and bite at least 4 cm into the next;
    - the gap between them may be at most 5 cm (no fastening across thin air);
    - within 35° of square on;
    - the pieces must not be sliding against each other;
    - no kinematic bodies, no ute, no non-timber, no trees.
    - A nailed timber-to-timber pair stops colliding (they were touching already). A piece put
      somewhere by hand (reset props, recovery, falling out of the world) comes loose first.
- **Timber Yard (level tweak):**
    - the stone seats under the beams run up to a stone lip, flush with the top of beams laid on
      them;
    - a packed-earth ramp leads up to each lip;
    - seven more planks are stacked by the bridge for a deck.
    - The bucket-throw and beam playthroughs still pass. The Valley's copy of the yard has the lips
      and ramps but not the extra planks: the Valley crossings come in #54.
- **Online:** guests can nail (the host checks it like any other command). The host sends the
  nails to guests whenever they change (10 bytes a nail, at most 64), and each player's hammer
  prompt rides with the HUD.

### Test results (actual, `tests/unit/joints.test.ts` and `yard-bridge.test.ts`, both voxel sizes)

| Test                                                                                                                               | Result                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Gate, inputs only:** walk to each beam and stack, lay and nail beams and an 11-plank deck, drive the ute from where it is parked | 4 anchors, 22 deck joints, 28 nails; planks landed within 0.1 cm of the deck plane and 2.9 cm of their spots (pass: 2 cm, 5 cm); two floods during the build moved it at most 0.2 cm; the ute crossed the start line 1.5 cm off the bridge's line and reached the far bank, never lower than 0.28 m above the yard |
| The same deck, nails pulled just before the ute sets off                                                                           | Planks shoved up to **361 cm** (the same at the 5 cm and 10 cm voxel sizes: the simulation does not depend on them), the ute does not reach the far bank; nailed, they moved **0.1 cm** (pass: under 3 cm vs over 10 cm)                                                                                           |
| Timber to timber (0.8 stiffness): 300 N at a plank's tip                                                                           | One nail turns 5.06 mrad (load / stiffness predicts 5.16), four nails 1.23 (1.29)                                                                                                                                                                                                                                  |
| Placed setup: beams nailed to both abutments, ute driven across                                                                    | Reaches the far bank; beams moved **2 mm and 3 mm**                                                                                                                                                                                                                                                                |
| 400 N sideways for 1 s after a crossing                                                                                            | Loose beams move **201 mm**, nailed ones **0.2 mm**                                                                                                                                                                                                                                                                |
| Joint stiffness: 300 N sideways at a beam's tip                                                                                    | One nail turns 4.18 mrad (load / stiffness predicts 4.27), four nails 1.05 (1.07); twice the load, about twice the turn                                                                                                                                                                                            |
| Square on                                                                                                                          | 33° holds, 37° is refused                                                                                                                                                                                                                                                                                          |
| Refusals                                                                                                                           | Gap, too thick, not timber, sliding, nothing behind, kinematic, ute, stone that isn't timber, tree, joint full, 64-nail limit                                                                                                                                                                                      |
| Plank nailed to stone and shoved / plank nailed across another and lifted                                                          | Holds / the bottom one comes up with it                                                                                                                                                                                                                                                                            |
| The nailed crossing, run twice                                                                                                     | Identical result                                                                                                                                                                                                                                                                                                   |
| A guest nails online (host + 2 guests)                                                                                             | Host fastens it; both guests get the nail                                                                                                                                                                                                                                                                          |

- Browser test: in the Timber Yard, look at a beam, F nails it and the nail head draws; a second F
  at the same spot is refused.
- Unit tests: 672 pass (both voxel sizes). Browser: the yard, ute, hammer, split screen and all online co-op tests
  pass.

### Audit fixes (second review)

- **Trees are never anchors:** standing trunks and felled stumps in the logging stand were nailable
  stone. Now none of the 90 scenery tree colliders, 6 stand trunks or stumps take an anchor; a
  plank against a stand tree is refused.
- **The gate is inputs only:** no teleports. The player walks to every piece and to the ute, gets in
  by pressing grab at the driver's door, and drives it from where it is parked. The yard is too
  small to swing a ute round (it needs about 4.6 m), so the driver does a three-point turn, backs up
  the bridge's line, then drives over. A plank that lands off its spot now fails the test.
- **Split screen:** each player's nail outline shows in their own half only. Each camera draws its
  own layer, and the browser test checks the pixels: the outline's green appears in player 2's
  half and none in player 1's, with both looking at the same beam.
    - Found on the way: drawn on a layer after the shared Immediate one, lines covered the whole
      screen in split screen, so an outline showed in the wrong half. The per-view layers now sit
      before it.
- **A sawn plank nails down:** the saw cuts the yard's log, and the player takes a plank off the rack,
  carries it and nails it into the ground, by input (see below).
- **Online 8-player steady test** is back at full walking speed, turning: worst guest pose 4.15 cm
  (limit 5 cm).
- **The flood and the gusts (after Epic 8):** the gate now plays through both, by input only.
    - Laying the second beam finishes the crossing and brings the flood. The player waits it out
      in the yard, and before each trip onto the crossing checks that the next flood cannot come
      before they are back.
    - Both floods come during the build (sirens at 42 s and 165 s). The nailed crossing moved at
      most 0.2 cm; nothing was washed away. Loose beams are taken by the same flood (Epic 8's test).
    - When a gust comes for a carried plank, the player holds it low (it catches a fifth of the
      push near the ground), stepping back off the crossing first (over the creek nothing is
      under it). Three gusts came; no plank was lost.
- **Epic 4's bare-beam test now nails the beams:** with the lips, a centred beam leaves a 0.3 m gap
  to the lip at each end, and wheels climbing out of it shove loose bare beams aside. Nailed at
  both ends, two bare beams carry the ute. The yard's bridge is a nailed plank deck anyway. Driving
  onto a beam nailed down nowhere now says so: "Loose beams shift under the ute: nail each beam
  down at both ends to drive across." (conductor-approved design change)
- **A sawn plank, from the log to the nail:** the yard's log goes into the saw, the saw cuts it, and
  the player takes a plank off the rack, carries it to open ground and nails it down, by input.
- **Joint stiffness held to 10%:** one nail turns 5.06 mrad (5.16 predicted) timber to timber, 4.18
  (4.27) into stone; four nails turn about a quarter as much (4.1 times less).
- **Beaver-sized players:** after Epic 9 the eye is 1.22 m up, not 1.86 m. The 35° square-on rule
  stays, so you stand closer to nail; the input tests now step up to each spot. Epic 6's gate test
  needed player 0 parked off player 1's path (they shove each other).

### Found on the way

- **The Epic 4 bridge test's driver steered the wrong way:** its position correction had the
  wrong sign. Fixed. (With the lips added later in this epic, loose bare beams no longer carry the
  ute across: that test now nails them down at both ends; see the audit fixes above.)
- **Two bare 20 cm beams were a marginal road for 24 cm tyres:** a few centimetres decided whether
  the ute got over. That is why the yard bridge is now a plank deck with lips and ramps.

### Next

Stress and calibrated breaking (#49), creaks and safe joint removal (#50).

## Epic 8: the logging sounds and the Valley's waterfall (2026-11-22, #82, #80)

The Timber Yard's logging now sounds as it looks. Before, the sounds existed but nothing played them.

- **Chewing and the axe:** a chop at every bite or blow on a tree (`chop`).
- **The tree comes down:** a heavy, low thud when the felled tree's crown breaks off.
- **The sawmill:** its motor (`saw`, a loop) runs while the blade cuts, rising a little in pitch
  through the cut, and fades out when the planks or the beam come out.
- **Online:** every device works these out from the same snapshots as the chips, needles and
  sawdust, so guests hear them too. Nothing new is sent.
- **Tested:** in the wood-effects test, ten bites give ten chops and the crown gives one thud.
  While a log is sawn the motor is held on every frame (over 60), its pitch rising, and it stops
  being held once the sawmill stops.
- **The Valley's waterfall (#80):** the outfall's water falling into the gorge now roars from
  where it falls. It is the creek's sound, deeper and louder, heard out to about 60 m. The level
  declares where (`valleyLevel.sounds.waterfalls`), from the same numbers as the waterfall piece:
  tested to be within 1 cm of it.
- **Still waiting:** the joint creaks (Epic 5) and the bucket slosh and pour (Epic 7), whose
  mechanics aren't in yet. Their calls are in `docs/sound.md`.

## Epic 7, part 1: the bucket holds real water (2026-11-22)

The bucket now carries water the game keeps track of. Carry it steadily and it stays full. Jerk it, drop it or tip it and water slops out. In the Valley you win by pouring water on the flower, not by setting the bucket down beside it.

### How to play it

- **The HUD** shows the bucket's water under the objective, for example `Bucket ▮▮▮▮▮▮▮▮▮▯ 9.4 L`. On the flower stage it also shows what the flower has had.
- **Carry it gently.** Walking, stopping and turning are fine. A sprint that you stop dead slops some out. So does a drop, a hard hit or a big tilt.
- **Set it down:** click (E, RT, Grab) to let go and the bucket is lowered to the ground first, so it keeps its water. Q (B, Drop) drops it from your hands and it splashes.
- **Pour:** while holding the bucket, press R (Y on a pad, the Pour button on touch). (The River Lab's pad carry-plank toggle moved from Y to d-pad right.) The bucket tips forward, mouth towards where you look. Press again to stop. Letting go also stops it.
- **Refill:** hold or stand the bucket under a water tank's tap. The Timber Yard's tank stands in the south-west corner of the yard; in the Valley there are tanks at the works and on the summit road. It fills at 4 L/s, and says so once when the bucket is full (or a second after you take it away).
    - Each butt holds a fixed amount: the yard's 40 L, the Valley works tank 30 L, the mountain spring butt 20 L.
    - While the level's goal is still open, a butt always keeps at least a bucketful (topping itself up), so the run can't become unwinnable. After the goal it can run dry.
    - Losing the bucket or resetting the props refills every butt.
    - The creek is not a refill point.
- **Timber Yard:** the goal is now the bucket at the flag **with water in it** (at least 0.25 L). An empty bucket gets "The bucket made it, but it is empty", and the level stays open.
- **The Valley:** stages 1–6 are unchanged. Stage 7, Flower Summit, says "Water the flower: hold the bucket inside the ring of stones and pour (R)".
    - At least 0.25 L has to land inside the ring.
    - The stage completes once the pour stops, and says how much the flower drank, with praise for more.
    - The win fires once.
- **A lost bucket:** the spare comes back empty. Its water went into the creek. In the yard the spare reappears on its stump: carry it to the tank to fill it. In the Valley the spares at the works and on the summit road wait under those tanks' taps.

### What was built

- **Volume and slosh (#61, #62), `src/sim/water.ts`:**
    - Litres are kept between 0 and 10 and stepped at 60 Hz.
    - The surface is one plane, driven by a damped oscillator. The force on it is gravity minus the bucket's acceleration. The model uses the bucket's own first slosh frequency, 1.9 Hz when full.
    - Water spills over the low point of the rim when the tilted surface holds less than the bucket has.
    - Hard impacts splash some out.
    - Spinning the bucket dishes the surface. The water picks up the spin slowly.
    - Every input is checked, so there is no NaN and never negative water.
- **In the level, `src/sim/bucket-water.ts`:**
    - Runs on the host, from the bucket's physics body.
    - The water's weight goes onto the bucket (11.5 kg full), updated in 0.5 L steps.
    - Refills come from the level's water sources.
    - Water poured within the flower's radius counts for the flower.
    - It keeps a ledger: bucket + butts + spilled + lost + flower always equals the starting total plus any top-ups, which are recorded. That is how "no duplicate refill" is checked.
- **Pour (#63):** a new action, `ACTION_POUR`. Guests may send it, because it is on the guest whitelist. A wrist torque tips the held bucket 115° forward.
- **Flower goal (#64):** the Valley's last stage has a `flower` target. Tipping the bucket over inside the ring also counts. Water poured after the win still reaches the flower, without a second win.
- **Setting down:** letting go of the bucket lowers it at 1.2 m/s until what is below holds it, then releases it.
- **Online:**
    - Litres and the surface slope ride in the bucket's snapshot animation channels, so every device draws the same water.
    - The host state carries `wat: [litres, flower litres]` for the HUD.
- **Visible water and droplets (#65):**
    - The 1 cm water in the bucket follows the volume and tilts with the surface.
    - When water leaves, blue voxel droplets fall from the rim. When it fills, a stream falls from the tap.
    - The droplets are drawn from a fixed pool of particles and are decoration only. They never decide the volume.
- **Water tanks:** a timber barrel with hoops up on a slim post, over everyone's heads, with a pipe down to an orange tap (`src/levels/water-butt.ts`). The post and the barrel are solid; the pipe and tap are not. The yard's tank stands in its south-west corner, away from the paths to the bridge, the logging stand and the sawmill.
- **Pouring tips the bucket all the way:** the pour turns the bucket's mouth forward and down whichever way it faces, with the wrist sized for turning about the hand.
- **Steadier bucket handling:** a hanging bucket's hand now moves at most 1.5 m/s relative to your eye.
- **Remappable pour (with Epic 10's bindings):** pour is an action in Settings' controls, `pour` in `src/input/bindings.ts`, by default R and the pad's Y. The pad's plank toggle defaults to d-pad right, so Y is free for pour. Binding R to something else takes it off pour, and the prompts and the help line show whatever pour is bound to.
- **Water sounds (with Epic 8's `sfx`):** while water leaves the bucket, the `pour` loop plays at the rim (`sfx.hold`), with a `slosh` as a spill starts (then at most every 0.6 s) and a big splash for a gush. Filling under a tap plays the same loop, rising in pitch as the bucket fills. Each device plays them from the bucket's litres in the snapshots, so guests hear them too.
- **Racing the flood:** with Epic 8's hazards on, finishing the Timber Yard's bridge sets off the flood. Both played yard deliveries (the yard's own, and the sixth bucket after five losses) still cross with the water ahead of the flood, and their tests now check that the siren went off.
    - So a flick of the view swings the bucket round instead of whipping it.
    - Before this, looking up quickly after picking it up flung out 7 of the 10 litres.

### Test results (actual)

| Test                                                               | Result                                                                                                                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Still bucket, 60 s                                                 | 10.00 L, surface level                                                                                                                                                                 |
| Two laps of the yard carrying it (walk, stop, 180° turns in 0.5 s) | **10.00 L** kept                                                                                                                                                                       |
| Timber Yard by the bridge, inputs only                             | 10.00 L over the bridge, 10.00 L after setting it down at the flag                                                                                                                     |
| Tipped 60° and held                                                | keeps exactly what fits under the rim                                                                                                                                                  |
| Dropped at 4 m/s / swung into a wall at 4 m/s                      | 0.63 L / 1.14 L splashed out                                                                                                                                                           |
| In the ute's bed: gentle drive / full throttle then a hard stop    | 10.00 L / 9.27 L                                                                                                                                                                       |
| Pouring                                                            | below 9 L in 0.7 s; empty within 1 s whichever way the bucket faces in the hand (0, 90, 180°)                                                                                          |
| Pour it out and hold it under the yard tap (commands only)         | fills at 4 L/s to exactly 10 L, announced once, then takes nothing more                                                                                                                |
| Five pour-and-refill rounds at the yard butt                       | four from its 40 L, then a recorded top-up: never dry while the goal is open                                                                                                           |
| The Valley's works tank and summit-road butt (commands only)       | each refills an emptied bucket held under its tap to 10 L                                                                                                                              |
| Set down (click) / dropped (Q)                                     | 10.00 L / 0.00 L kept (a beaver's drop lands it on its side)                                                                                                                           |
| Lose five buckets in the creek                                     | each spare is back on the stump, the tank is full again; the sixth is picked up, filled at the tank, carried over the bridge and set down by the flag (commands only): the yard is won |
| Walk into the yard tank's post                                     | stopped against it                                                                                                                                                                     |
| Valley flower, played: carried up the summit road and poured       | arrived with 9.86 L; one win; the same bucket, refilled at the summit tank and poured again, adds water, no second win                                                                 |
| Garbage input (NaN, infinities) for 600 ticks                      | every value finite, volume within 0–10 L                                                                                                                                               |
| Online: a guest picks up and pours the bucket                      | the host drains it; the guest's HUD and own snapshots show the host's litres                                                                                                           |
| Droplets during a 3 s spill and a fill                             | within the particle pool's limit; all gone within a second after it stops                                                                                                              |

- Unit tests: 606 runs pass (every test runs at both the 5 cm and the 10 cm voxel size). The played tests are in `tests/unit/water-play.test.ts`.
- Browser tests pass: the Timber Yard objective and delivery, the Valley stages, online co-op in the Valley (the guest's HUD shows the host's litres), and UI boxes don't overlap.

### Changed on purpose

- **The bucket-throw shortcut in the yard no longer wins.**
    - A full bucket weighs 11.5 kg, too heavy to throw across.
    - If you pour it out and throw the empty one over, it lands at the flag and the level says it is empty.
    - The test now checks exactly that.

### Known limits

- **Q drops the bucket from your hands**: with the beaver's grip it lands on its side and empties (measured 0.00 L left). Click to set it down instead.
- **Hurrying spills.** Carried at a full walk down the yard's bank to the bridge, a full bucket lost about 2.5 L in a test; at half pace, none.
- **Tuned by feel.** The water's damping is set well above real water's so a swinging carry doesn't build up waves. Owner playtesting should set how forgiving it is: the thresholds are in `WATER` in `src/sim/water.ts`.
- **Not tried on a real phone.** The Pour touch button only appears while you hold the bucket.

## Epic 6 follow-ups: beams by hand, felled logs lie still, a determinism check (2026-11-22)

### What changed in the game

- **Sawdust only while the blade is in the wood.** The sawmill kept puffing sawdust after a cut
  while it waited to put the pieces out (when every sawn plank already lies about, it waits until
  some are used). Now the sawdust stops when the cut is done; a test fills the plank pool and checks
  that no sawdust comes while the sawmill waits.
- **A felled log stops where it lands, and still moves when pushed.** A round log on flat
  ground has nothing in the physics to stop it rolling, so a felled log could roll on sideways for
  many seconds after it landed. Now, while it settles from its fall and whenever it lies slow
  (turning slower than 0.5 rad/s and moving slower than 0.3 m/s), it gets strong spin damping:
  bark on the ground. Moved faster than that (shoved, walked into, dropped, thrown) it rolls and
  tumbles as freely as before, then settles again. Carrying is unchanged: a held log has the
  grab's own damping, and letting go restores the log's.
    - **Settling** (a test fells every tree from four sides, 24 fellings, the chewer walking out of
      the way): 22 lie still within 3.6 s of the trunk starting to fall, the fall included. The
      other two lie partly on sloping ground at the stand's edges and creep slowly down it.
      21 of the 24 lie within 0.1 m of the line the toast predicted; the worst is 0.57 m (the
      hard-leaning tree, whose top lands on the bank north of the stand).
    - **Not sticky** (a test against the same log with the lying damping switched off): a 2 m/s
      shove rolls it 5.84 m (5.97 m undamped), and a beaver running into it moves it 0.93 m
      (1.01 m undamped).

### What the tests now prove

- **Beams by player input only:**
    - A beaver walks to the sawmill and pulls its lever: the mill is set to beams.
    - Two beavers fell two trees and carry each whole log into the guide; each comes out as one
      beam (`beam-12`, `beam-13`) and no planks.
    - One beaver shoulders the two sawn beams across the creek as the bridge's stringers. The yard's
      own beams are never touched. (A beaver carries a beam lower than the old person did: low
      enough to catch the creek's warning sign by the bridge, so the route goes north just west
      of it.)
    - The other decks them with three planks from the yard's stack, and a player walks over to the
      far bank without falling in.
- **Determinism of sawing and regrowth:**
    - Every command of a two-beaver run is recorded: fell tree 2, carry the log in, saw it into three
      planks, wait for the stump to regrow.
    - The recording is played into a fresh game with nothing steering it. At five points (felled,
      taken, half sawn, planks out, regrown) the sawmill's state and counts, every tree's state and
      cut, and every object's pose, visibility and animation match exactly.
    - The test also replays the recording with ten ticks of one player's input changed, and checks
      that the result differs, so the comparison does catch a difference.
- **Logs lie flat, back to the 0.2 tolerance:**
    - The old 0.3 allowance was there because the test looked 2 s after the fall, while the log
      could still be sliding its foot off the stump.
    - The tests now wait until the log is still (the chewer walking out of its way first), then
      check that it lies within 0.2 of flat and that its foot is on the ground, not up on the
      stump. This is checked for the chewing test and for all eight sides of the fall-direction
      test. No log was left resting on its stump, so no "kick off the stump" was needed.
    - Worst measured: 0.073 (about 4°), the hard-leaning tree whose top rests on the bank; the
      other seven are at most 0.03. Every foot lies on the ground, within 3 mm.

## Epic 8, part 2: the handbrake prank, and sound for the other epics (2026-11-22)

- **The handbrake prank (#75):**
    - **When:** the ute is left parked on a slope (3.5° or more) with nobody in it for 6 s.
    - **The tell:** a ratchet clicks, and a toast says "Get in and hold the brake, or chock a
      downhill wheel".
    - **What happens:** 2.5 s later the handbrake lets go and the ute rolls, for up to 20 s or until
      someone takes the driver's seat. Tested by driving the ute up the far bank's road (about 10°),
      braking, getting out: it rolls more than 3 m back down towards the creek.
    - **Counterplay, each tested:**
        - park on the flat (the yard: nothing happens);
        - get in at the warning: look at the door and grab, as a player does (the ute stays within
          0.5 m);
        - chock a downhill wheel: the cube against the front wheel, or a beam on its edge across the
          front tyres, holds it (asserted under 5 cm in 5 s with the handbrake off; measured 0 mm),
          against more than 3 m unchocked. A plank lying flat (0.1 m) is a step the wheel climbs: no
          chock. Chocks are a rule, not physics: the wheels are rays that would roll over a prop, so
          the game checks for one standing at least 0.13 m high from under a tyre's centre to 0.4 m
          past its downhill face (out to the bumper), and while it stands there the brake stays on.
          Pull the chock out during the prank and the ute rolls (tested: more than 3 m in 4 s).
    - **Fixed on the way (an Epic 4 bug):** a parked ute with its handbrake on crept down a slope,
      2.5 cm a second on the far bank's road, because the wheel brake is a capped friction impulse
      that gravity wins back a little of every tick. Now a parked ute that is nearly still and
      standing on its wheels on fixed ground is held where it stands, gravity off while it holds,
      until something moves it faster than 0.1 m/s. Any sideways push lets go of it for half a
      second, so players can still shove a parked ute against its brake as before. Tested: parked
      on that slope for 30 s it moves under 2 cm (measured 0 mm); two beavers pushing it on the flat
      move it (measured 4.9 m in 3 s) and it holds again when they stop; a slow steady push of
      3.5 m/s² still moves it (measured 5 cm in 2 s, where a lock that swallowed it gave 0). The ute's driving, braking, deck and platform tests pass unchanged;
      on a deck or beam that can move it rides along as before.
    - **Recovery:** if it ends up in the creek, the ute's usual recovery applies.
    - **Budget, tested:** one hazard at a time (no flood or gust during a prank, and no prank during
      a flood or a gust, each then waiting out the 15 s quiet), at most 2 pranks, 60 s apart.
    - **Online, tested:** the guest gets the toast and the brake phase, and sees the ute roll in the
      host's snapshots (within 5 cm of the host's).
    - #75 can close except for tying it off (there are no ropes yet).
- **Sound for the other epics (`docs/sound.md`):**
    - **New sounds:** a sawmill motor (`saw`, a loop), `chop`, `slosh`, pouring water (`pour`, a loop)
      and the handbrake's `ratchet`.
    - **New call:** `sfx.hold(key, name, position)` keeps a loop playing for as long as a feature
      calls it each frame, such as a sawmill running or water pouring. A quarter of a second after
      the calls stop it fades out (under a second), then it is stopped and removed (tested).
    - Epic 5 (creaks, breaks), Epic 6 (sawmill, chopping) and Epic 7 (slosh, pour) each have a line
      to copy.
- **Playtest kit:** the log's summary also counts handbrake pranks (tested with a real prank fed in
  as the game feeds it), and the script says what to watch for and how the prank works.
- **Tests:** unit tests pass at both voxel sizes, on top of `epics-5-10` (67cdc30, with Epic 9
  part 2). New:
    - the prank: driven onto the slope and parked, a braked ute holding for 30 s, the flat yard,
      getting in at the warning, the cube and the beam chocks, the flat plank that isn't one, the budget, one hazard at a time
      both ways round, and online;
    - `sfx.hold`'s fade, stop and removal;
    - the playtest log counting a real prank.

## Side paths in the Valley (2026-11-22, Epic 9, towards #87)

Two tracks now leave the Forest Road. Neither goes near a crossing: the Epic 5 session is
reworking those into built bridges. Detours around the crossings themselves (the rest of #87) wait
for the owner's call.

- **The old logging track** leaves the road at 11 m past the creek crossing and rejoins it at
  35.5 m, before the culvert.
    - It is a 32.7 m loop through the forest on the far side of the log dump.
    - It is wide enough for the ute, and clear of trees and scenery.
    - It gives a road closure (an Epic 8 hazard) somewhere to send you.
- **The lookout track** climbs 1.8 m over 18.7 m, from just past the culvert flag to the foot of
  the fire lookout. It stops short of the lookout's legs.
- **How they're made** (`src/levels/side-paths.ts`, with the paths listed in `valley.ts`
  `SIDE_PATHS`):
    - the ground is graded level across each track, following its centre line's own height;
    - the valley-side terraces are left off them;
    - they are painted as a dirt track with a few dry tufts;
    - trees and flowers are kept off.
- **Tests** (`tests/unit/side-paths.test.ts`):
    - walking each centre line in 25 cm steps, no step rises more than 10 cm (the beaver steps
      up 32 cm);
    - level across, measured square to each stretch of track: within 6 cm over 1.2 m, and at
      most half the ground's own cross-fall there (nil along the stretches, 0.4 at worst where
      two stretches meet). The test fails with the grading off;
    - a beaver walks each track end to end by input, at walking speed, never further than 30 cm
      from its edge;
    - in the Valley sim, a player drives the ute round the logging loop end to end, every wheel
      within the track. The ground there is gentle enough to drive without the grading; what this
      shows is that the ute fits and nothing is in its way;
    - the logging track starts and ends on the road, and the lookout track ends at the lookout's
      foot, clear of its legs;
    - no tree within 2 m, and no static piece, on either track.
- Also new, for the route signs:
    - each sign's arrow is checked against the road as it is painted, found from the ground's
      surface material rather than the road formula. The works' sign is the exception: its
      concrete road can't be told from the concrete yard by surface alone.
    - a left arrow is read back from the voxels too.
- Unit tests: 516 pass (merged with Epics 6, 8, 9 part 1 and 10, and the controls remapping).

## Valley performance: what costs what, and Low builds less (2026-11-22, Epic 9, owner question)

The owner asked: could the Valley load only the current area, with a cut between areas? The
world already culls by chunk, but there is no occlusion culling. Measured first.

### What the Valley draws (one-off, in the browser)

Measured by hand in the container's software renderer, with the Inspector's devtools hook
(`globalThis.__playcanvasApps`): teleport to the spot, wait for the tiles to stop streaming, then
read `app.stats.drawCalls.total` with each lattice's root on or off. Draw calls are counted the
same way on any GPU; frame times there are not representative.

- **The near world** (the 5 cm tiles around you) is most of the cost: 1,500–1,900 draw calls at
  36 m.
- **The far lattice** (the whole map at 40 cm) is about 700 meshes and 0.72 M triangles wherever
  you are.
    - Hiding all of it saves 20–500 draw calls. The most is at the yard looking up the valley
      (28%); the least is at the summit.
- **An area cut on the far lattice** (draw only the current area and its neighbours) saves 10–25%
  of draw calls.
    - It would also hide the distant landmarks, the summit flower above all. Seeing your goal on
      the far ridge from the start is in the design doc.

So a cut between areas buys little, and it costs the view.

### What changed

The near world's radius is the lever, so it now follows the quality preset
(`src/levels/view-distance.ts`).

- **High:** 36 m, as before.
- **Low:** 24 m. The fog starts at 18 m instead of 30 m. It is light there (linear to 260 m, a few
  percent at 24 m), so on Low the coarse far lattice can be seen beyond 24 m: that is the trade.
- **The far lattice is not affected**, so the landmarks and the summit flower show on Low as on
  High. A test builds the far lattice at 40 cm, gives it the Low radius, and finds the lookout,
  the mast and the flower in it. The flower's stem and leaf were thickened so every part survives
  40 cm cells.

The bench (`tests/unit/view-distance.test.ts`, "bench"; reproducible, run with `npm test`) settles
the near world at a fixed camera on each preset. Meshes are what the renderer draws, one per
surface class of each static unit (draw calls for one camera pass, before culling):

| Bench, 5 cm voxels     | 36 m (High)    | 24 m (Low)    |
| ---------------------- | -------------- | ------------- |
| Tiles (forest / works) | 131 / 119      | 65 / 57       |
| Static cells           | 12.8 M / 8.0 M | 6.1 M / 3.0 M |
| Meshes                 | 430 / 387      | 203 / 181     |
| Triangles              | 5.0 M / 2.8 M  | 2.2 M / 0.9 M |

At 10 cm voxels: meshes 422 / 389 → 197 / 182, triangles 1.5 M / 1.1 M → 0.7 M / 0.4 M.

Measured once by hand in the browser (method above), the JS heap went from 525 / 343 MB to
317 / 173 MB, and drawn calls from 1,920 / 1,520 to 1,323 / 974.

- **Switching preset takes effect at once.** The radius goes to the voxel worker with each frame.
- **Tiles behind you** are kept up to 1.35 × the radius (was radius + 12.8 m). High is about the
  same (48.6 m). On Low, tiles really are let go.

### Not done, and why

- **Occlusion culling:** the Valley's sides and the gorge walls hide a lot, but terrain-based
  occlusion is real work for a smaller win than the radius.
- **Phones still start on High:** every device does. Making Low the default on phones is an easy
  next step if the owner wants it.

### Tests

- The bench above, asserting Low builds under 60% of High's tiles, meshes and triangles.
- The radius wiring, end to end:
    - the preset gives the radius and fog start;
    - the voxel client sends the radius with each frame to the near world lane only (not the far
      lattice or object lanes);
    - the real worker module, driven frame by frame, builds out to 24 m on Low and past it on High.
- A Valley test: after switching to Low no tile is left beyond 1.35 × 24 m, and the ground under
  you is always built.

## Remappable controls (2026-11-22, Epic 10)

You can now choose your own keys, mouse buttons and gamepad buttons. Settings has two new
sections: **Keys** and **Pad**.

### How to use it

- Open Settings (Esc, the ⚙ button, or Start on a pad), go to **Keys** or **Pad**.
- Each action has two slots. Press a slot, then the key, mouse button, wheel turn or pad button you
  want there.
    - **Esc** cancels (Start on a pad). **Backspace** or **Delete** empties the slot.
    - A key does one thing: put W on Jump and it comes off Move forward. The menu says so ("W was
      Move forward: that is now unbound there").
- **Reset keys to defaults** and **Reset gamepad buttons to defaults** put each set back.
  **Reset all settings** (Interface) resets them too.
- Saved per browser (only what you changed), so a later change to the defaults still reaches you.
- The control hints and prompts follow your keys: the hint reads "F jump" with jump on F, and the
  prompt reads "E to grab …" with grab on E.

### What can be remapped

- **Keys:** move (4 directions), run, jump, grab / release / use, throw, drop, ragdoll, carry
  plank, and hold further / closer.
- **Pad:** the same, except moving and looking, which stay on the sticks. Their speed and
  inversion are settings.
- **Not remappable**, so you can always get back to the menu: Esc, Start, F3 (debug panel) and Tab.
- A key bound to an action wins over the game's own hotkeys (V, P, C, L, H): bind V to jump and V
  jumps. The hint then stops offering "V orbit".
- Keys are by position on the keyboard (`KeyboardEvent.code`), so the defaults sit in the same
  place on AZERTY or Dvorak keyboards.

### Tests (actual)

- Unit (`tests/unit/bindings.test.ts`, both voxel sizes):
    - every default key and button does exactly one thing;
    - rebinding takes a key off its old action and names it;
    - Esc, F3, Tab and Start can't be bound;
    - saving stores only changes and loads back exactly;
    - junk, unknown actions, prototype keys and duplicate keys in storage are cleaned up;
    - a remapped pad button does the action and its old button no longer does.
- Browser test, rebinding in Settings:
    - Jump goes to F, and W goes onto Jump (taken off Move forward, and the menu says so);
    - Esc cancels a capture, Backspace clears a slot;
    - a pad press puts X on the pad's Jump (taken off the ragdoll).
    - In the game, F jumps and Space no longer does. The hint reads "F jump".
    - After a reload both are still there, and Reset puts the keys back.
- Unit (`tests/unit/prompts.test.ts`): prompts read as before with the defaults. They name a rebound
  key or button the moment it changes ("R to grab the bucket", "RB to grab", "ZASD"). The axe
  prompt says the rebound grab and drop ("F to chop the pine · X to put the axe down"). A hotkey's
  hint disappears while its key is bound to an action.
- Browser test, continued: V bound to Jump jumps and stays in first person, and the hint drops
  "V orbit". Reset keys, Reset gamepad buttons and Reset all settings each clear what they cover.
- UI layout test: now also at 360 × 740. With the Keys section open, nothing in it sticks out of
  the dialog, and the current section tab is fully in view (also after switching to Interface and
  back to Game).
- The settings, UI-layout, first-person, Timber Yard, ute, split-screen and logging browser tests
  pass.

### Known limits

- **On a phone the six Settings sections don't all fit:** the section row scrolls sideways and
  keeps the current section in view.
- **Touch controls aren't remappable.** The on-screen buttons stay where they are.
- **A pad joins with A**, whatever A is bound to (the joining press is not also an action).
- **Analogue triggers count from part way down** (40 %). Bound to an action, they press it like a
  button.

## Epic 8: the world fights back, sound, and a playtest kit (2026-11-22)

The Timber Yard is now a complete slice: the creek floods when you finish the bridge, the wind
goes for the plank you carry, everything makes a sound, and there is a script and an in-game log
for running the playtest gate.

### The hazards (#18, #71–#73)

The world answers your progress on purpose. The hazard director runs inside the host's
simulation, so it is deterministic, and guests see exactly what the host sees.

- **A seed per game:** the host picks one each visit (`?seed=` replays one) and sends it to guests.
- **What it varies:** the siren's delay (3–5 s), how long a carry takes to bring a gust (1.5–2.5 s),
  and the gust's direction (straight across the creek, or slanting up- or downstream).
- **Tested:** the same seed and inputs give the same floods, gusts and world. Four different seeds
  gave four different sets of hazards.

- **The creek floods when the bridge is finished (#72):**
    - **When:** the bridge is finished, meaning two pieces lie across the gap, still and let go (or
      one piece left across for 20 s). The siren comes 4–6 s later.
    - **The tell:** a siren, a rumble, and the new banded gauge post by the crossing going under.
      The toast says what to do.
    - **What happens:** the water rises from −0.45 m to 0.60 m, just over the capstones, over 18 s.
      It stays up for 14 s and falls over 12 s. Floodwater floats timber and runs downstream at 1.3 m/s.
    - **Nothing is lost for good:** whatever it carried off is left on the near bank downstream when
      the water is down.
    - **Normal play isn't punished:** the bridge-building playthrough walks back to the stump for
      the bucket and carries it over at a normal walk, with no sprint. It crosses 14 s after the
      bridge is finished (14.1 s, with the beaver body), with the water still at −0.11 m, 0.61 m below
      the capstones. The test asserts at least 0.5 m.
    - **Counterplay, all tested:**
        - carry the bucket across before the water rises;
        - stand on the beams, one player on each;
        - hold the beams.
          Left alone, both beams wash away.
    - **Still winnable after a washout (tested with player inputs only):** walk to both beams on
      the bank downstream, carry them back, lay the bridge again and walk the bucket over.
- **A gust goes for the plank you carry (#73):**
    - **When:** after 1.5–2.5 s (from the seed) of carrying a plank within 4 m of the creek. It goes
      only for planks, never the bucket, a crate or a shouldered beam.
    - **The tell:** the windsock swings round and stands out, a stream of leaves blows past, a
      warning gust sounds, and a toast warns.
    - **What happens:** 2.2 s later, a 2 s gust pushes the plank towards the creek with 1,050 N, more
      than one grip (650 N). It tears the plank out of your hands, and it lands in the creek
      by the bank.
    - **Counterplay, all tested:**
        - hold it low (look down): it catches only about half the gust, measured 563 N, and you
          keep it;
        - carry it with a friend: two grips give 1,300 N;
        - put it down: things lying still are left alone.
- **Budget (#71), each rule tested over long runs:**
    - one hazard at a time, and 15 s of quiet after each;
    - nothing in the first 20 s of a run, and nothing after the goal;
    - at most 2 floods, the second at least 75 s after the first ends, and none once the bucket is
      across (six minutes of rebuilding brought exactly two);
    - at most 3 gusts, 40 s apart (four minutes of carrying brought exactly three), and only while
      3 or more planks are still out of the creek.
- **Screenshots:** the crossing with the bridge just laid
  (`docs/screenshots/epic8/01-flood-before.jpg`), and the same view at the flood's peak, with the
  loose beams afloat (`02-flood-peak.jpg`).
- **Online:** the host sends the water level, the hazard phases and the seed with its state.
  Guests run no hazards of their own.
    - **Unit tests, through real host and guest sessions:**
        - a flood reaches the guest: the seed, the siren toast, the phases, and the water height,
          within 2 mm of the host's;
        - a gust reaches the guest: its phase, target and direction.
    - **The guest's windsock:** a guest never runs its own simulation, so its windsock comes from the
      host's snapshots. During the gust warning it points within 0.02 rad of the host's, downwind
      into the gust (tested).
    - **Browser test, two pages over the local transport:** the host finishes the bridge, and on
      the guest's screen the river rises, the siren toast shows and the siren plays.

### Sound (#19, #79–#82)

- **Every sound is made in code:** 33 of them, generated when the game starts. They are original,
  so there is nothing to license or credit, and nothing to download.
- **Starts on your first click, tap or key:** browsers and the itch.io embed only allow sound
  after one. Before that, the game doesn't even create the audio system, so the console stays clean.
- **What you hear:**
    - **Impacts:** wooden knocks, the bucket's clank, heavy thuds, louder for harder hits.
    - **Water:** splashes, small and big, including you falling in.
    - **Your hands and feet:** grabs, throws and footsteps.
    - **The ute:** its engine follows the speed, and the doors clunk as you get in and out.
    - **Ambience:** the creek (louder in flood), wind that follows the gusts, and birds.
    - **Hazard tells:** the siren and the flood's rumble, the warning gust and the gust.
    - **Progress:** a ding for each step and a fanfare at the goal.
- **Sound tab in Settings:** Volume, Effects and Ambience, saved like the other settings.
  `?sound=off` mutes for one visit. Music and Voice sliders come when there is music or voice to
  play, so #79 stays open for those.
- **For Epic 5 (bridges):** `sfx.creak(position, strain)` and `sfx.snap(position)` in
  `src/audio/sfx.ts`. Creaks are louder and deeper as strain goes up, and calls before the sound has
  started do nothing.
- **Not done:** music and beaver chatter (#83). The settings have no music or voice slider until
  there is something to play.

### The playtest kit (#70)

- **`docs/playtest.md`** is the script for the gate: the words to say, what not to say, what to
  watch for, the questions to ask afterwards, a pass/fail table, and a template for recording the
  results here.
- **Settings → Game → Playtest log…** records the session on the device:
    - every event (falls, recoveries, stages, the goal, each hazard and what it did, the ute);
    - grabs, restarts, menu visits and who joins;
    - every 5 s, where the players and the bucket are, what they hold and the water level.
- **The summary at the top answers the gate's questions:** how long, finished or not, how many
  falls, and floods and gusts met. Add notes as you watch, then copy or save it as a file. The
  previous session's log is kept too.
- **Not done:** the playtests themselves (solo, a team of two, an unfamiliar tester). They need
  people, so #70 stays open.

### Tests

- Unit tests: 382 pass (was 326), at both voxel sizes. New: `hazards.test.ts` (flood, gust,
  budget, seed, online, rebuild after a washout), `audio.test.ts` and `playtest.test.ts`.
- New browser tests:
    - a finished bridge in the Timber Yard brings the flood and its siren, the drawn river rises
      with it, the sound starts only after a key press, and the playtest log records it;
    - over the local transport, the host's flood reaches the guest: its river, toast and siren.

## Route signs and distant landmarks in the Valley (2026-11-22, Epic 9, #16)

### Route signs

Each area from the Forest Road on starts with a route sign beside the road.

- **What it shows:** the area's number in big pixel digits and an arrow for the way on, on a band
  of the area's colour.
    - The arrow bears left or right where the road bends ahead.
    - The sign faces players coming up the road.
    - They replace the plain coloured signposts.
- **Readable at both voxel sizes:** one glyph pixel is 10 cm. The board stands square to the world
  grid, snapped to 10 cm lines, so every pixel is whole cells at 5 cm and at 10 cm.
- **The code:** `src/levels/route-signs.ts`. Other levels can use it.

### Distant landmarks

Each area now has a silhouette you can head for.

- **New:**
    - **Forest Road:** a fire lookout on the ridge. It is a timber cabin with a hi-vis band, on 11 m
      braced legs, and it stands over the pines. You can see it from the Timber Yard.
    - **Mountain Approach:** an 18 m radio mast, banded orange and white, with a dish and a hut.
- **Already there:** the gorge's waterfall, the works' chimney and crane, and the summit flower.
- **Far away:** every part is at least 42 cm thick, so it still shows in the coarse 40 cm far lattice.
- **Trees** are kept off both landmarks.

### Tests

- `tests/unit/route-signs.test.ts`:
    - voxelizes a sign facing each of the four ways, at 5 and 10 cm, and reads the digit and arrow
      back cell by cell;
    - checks the board's height and that the posts reach the ground;
    - for each of the Valley's five signs, checks it reads its area's number, its arrow points
      where the road bends, and it faces down the route and towards the road.
- `tests/unit/landmarks.test.ts`:
    - voxelizes every part of the lookout and the mast at the far lattice's 40 cm, and each writes
      cells;
    - checks no tree stands within 4.5 m of either;
    - checks the sight line from the bucket stump to the lookout cabin clears the ground and every
      tree's crown.
- Unit tests: 342 pass.
- The Valley's streaming tests pass with the new pieces, including "a tile builds the same whether
  its neighbours are built or not".

## The beavers are back (2026-11-22, Epic 9, #90)

The tall people that stood in for the beavers are gone. Players, online avatars and the River
Lab's walking co-worker are beaver engineers again.

### What changed

- **The switch:** `PLAYER_BODY` in `src/assets/player-body.ts` is `'beaver'` again. The person body
  is still in the code and still passes every test, should you want it back.
- **Things sit in the beaver's paws, out in front, where a person carried them.** When the people
  came in they learned to carry things at arm's length, with both hands on the grip. The beaver now
  does the same.
    - Its arms are longer: 50 cm instead of 34. They hang to its knees.
    - To reach out, it leans in: its shoulders come forward up to 45 cm.
    - A held thing is carried 0.76 m from the eye looking ahead, 0.90 m looking a little down and
      1.08 m looking well down. A person held things 0.9–1.05 m away.
    - The arms aim from where the leaning shoulders are, so the paws land on the grip.
    - In first person, the "ready" pose (paws up in the corners) is only for empty paws. While you
      hold something, your paws are where everyone else sees them: on it.
- **A sustained yank tears things out of its paws.** The beaver's reach is shorter (0.95 m with
  the lean, a person's is 1.04 m). The grab lets go when what you hold stays more than 1.25 m from
  your paws for 0.4 s (0.75 s for a person), or at once beyond 2.2 m, as before.
    - A violent flick stretches it past 1.25 m for about 0.5 s, so it drops the plank again (the
      original test, unchanged).
    - A sudden turn stretches it for under 0.1 s, and carrying while walking stays under 0.45 m:
      both keep hold.
- **Your first-person limbs** still have their own 1 cm lane that follows the camera every frame.

### Measured (`tests/unit/hands.test.ts`, now run for the beaver)

- Plank looking straight, a little down and well down, the crate and the bucket: both paw tips
  are within 4 cm of the grip's height and 3 cm of its depth, one either side of it. That holds in
  your own view and as others see you. The test's limits are 10 cm and 8 cm.

### What playing feels like now

- **The Timber Yard bridge** plays as before: stop 0.35–0.6 m back from the bank, look down, let
  go. The playthrough test is unchanged, with one exception.
    - Getting onto the laid beams can take about 5 s, with either body. Their near ends rest 10 cm
      past the edge of the abutment's stone cap. That leaves a 10 cm ledge, narrower than the
      character controller's 12 cm minimum step width, so the cap (10 cm up) and the beams (20 cm
      up) can't be stepped one after the other, and you crawl up.
    - Measured: laid 10 cm further out, the slow part drops from 5.4 s to 0.9 s. Epic 5's approach
      ramps can remove it.
    - The test's walk allows for it (1,800 ticks instead of 900).
- **Throwing the bucket over the creek** works from the near abutment, as before.
- **Planks gripped off centre** tip about your paws, more the further out you grip them, while they
  hang free.
    - A 2.4 m plank held by its end hangs 2.2 m below your paws, further than a 1.4 m beaver can
      lift it. So its far end comes to rest on the ground (at 35°; held 0.45 m out it hangs free
      at 41°).
    - The test checks it rests on the ground and never sinks in. A person holds it clear, as before.
- **The ute:** look less far down at the door to get in (your eye is 1.22 m up, not 1.86 m). The
  seats were already set for a sitting beaver.

### Tests

- Unit tests pass with the beaver, and with the person.
- The flick, the G-plank distance (0.6 m), the bucket throw and the beam-laying stand-off are
  back to their original numbers.
- Two animation checks now compute what the arms should do from the body's reach, instead of the
  old fixed 0.26 m and "exactly level".
- The balance test lifts the plank as each body carries it. Its end case allows resting on the
  ground, and checks nothing sinks into it.
- Browser tests: see the PR.

## Epic 6: logging and the sawmill (2026-11-22)

East of the Timber Yard there is now a logging stand: six pines with an orange band round the
trunk. You can bring them down, carry the logs to a working sawmill and saw them into planks or
beams. The Valley has the same stand and sawmill where the yard is.

### How to play it

- **Chew a pine:** look at a banded trunk with empty hands and click (or E, RT, touch grab). Ten
  bites fell it (a bite every 0.3 s; two beavers chewing go twice as fast).
- **Chop with the axe:** the axe lies by the sawmill's infeed. Holding it, click a banded trunk:
  four blows fell it. Q (B on a pad) puts the axe down.
- **Read the lean, stand clear:** a tree falls away from the side you cut it from, pulled towards
  the way it leans by its weight. One tree in the stand leans so hard it falls its own way whatever
  you do. At 70 % it creaks and the toast says where it will fall ("It will fall to the
  north-east: stand clear!").
- **Move the log:** the felled trunk is a 113 kg log. Two beavers lift it together, one either side
  of its middle. Alone, chop it with the axe three times to buck it into two short logs (57 kg):
  one beaver carries those.
- **Saw it:** lay a log (or a short log) still, lengthways, in the sawmill's guide (the low rails on
  its east side) and let go. After half a second the sawmill takes it, the blade turns for 4 s and
  the pieces come out on the rack on the west side.
- **Planks or a beam:** grab the lever on the sawmill's north post to switch. Planks: three from a
  log, one from a short log. Beam: one 3.2 m beam from a whole log (a short log still makes a
  plank). They are ordinary planks and beams: build with them.
- **The lamp on the motor:** green ready, orange sawing, red stopped.

### What was built

- **Cut state (#55):** each stand tree has a cut (0–100 %) that bites and blows add to, drawn as a
  pale band of exposed wood round the trunk that widens as the cut deepens, and shown in the prompt
  ("Click to chew the pine · cut 40%").
- **Falling timber (#56):**
    - When the cut completes, the trunk above a 0.3 m stump becomes a physical log, once, exactly
      where it stood, starting from its lean plus a small push away from the cut.
    - Its weight biases the fall: stand trees lean (drawn leaning, up to about 6°) and the lean
      adds to the push.
    - The crown rides it and breaks off in a burst of needles as it lands.
    - The voxel tree leaves the static world and a stump with rings stays (the voxel worker reads
      the tree's state from the snapshots, so a guest's world shows the same).
    - Stand trees have no foliage collision: the needles never block a grab, stop a player or catch
      a falling trunk.
- **Sawmill (#57):**
    - Feed interlock: a log is taken only when it lies still, lengthways and unheld in the guide;
      once taken it leaves the physics world, so it can never be grabbed or sawn again. A second
      log waits in the guide until the first is done.
    - Safety interlocks: the blade stops while anyone stands at it ("Safety stop"), and pieces only
      come out where the rack is clear of bodies and players; otherwise the machine waits
      ("Outfeed blocked").
    - Planks or a beam, chosen with a lever.
    - Moving voxel parts: the turning blade, the lamp, a progress bar and the lever. The old
      decorative saw bench is gone.
- **Wood effects (#58):** chips at every bite and blow, needles when a crown breaks off or a stump
  regrows, sawdust while the blade runs. Pooled voxel particles worked out on each device; nothing
  extra is sent.
- **Resources and solo play (#59):**
    - A stump regrows into a full tree 45 s after felling, once its log has gone and nobody is
      standing there.
    - The yard's own logs come back to the log pile 20 s after being sawn.
    - Felled logs, short logs and sawn pieces lost in the creek go back to their pools.
    - Solo: fell with the axe, buck the log, carry the halves.
- **Simple tools:** the axe (quicker than chewing, and the only way to buck a log).
- **Online:** guests chew, chop, carry and saw through the same commands; prompts, the cut, felled
  trees and the sawmill's state reach them in the host's snapshots. A Valley snapshot grew from 734
  to 927 bytes (1,896 base64 characters with every pooled piece out at once; the budget is 4,096).

### Test results (actual)

`tests/unit/forestry-gate.test.ts` (4 tests) plays through player commands only: no prop is put
anywhere by hand and nobody is teleported. Both voxel sizes:

| Test                        | What happens, all by input                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gate: two beavers**       | walk to tree 2, chew it down together; walk round the log, take it either side of its middle, carry it into the guide (never lower than 0.45 m above where it lay; the test asks for 0.3 m); 3 planks; one shoulders the yard's two beams across the creek, the other carries each plank out along the beams and lays it across them over the gap; a player walks over them to the far bank, no fall; the stump has regrown since its log was sawn |
| **Gate: solo**              | walk to the axe and pick it up, chop tree 4 down (4 blows), buck the log (3 blows), drop the axe, carry the west half into the guide: 1 plank                                                                                                                                                                                                                                                                                                      |
| Determinism                 | the same interleaved two-player bites and walks, run twice: every entity identical                                                                                                                                                                                                                                                                                                                                                                 |
| **Online (host and guest)** | over the real host/guest sessions: the guest walks to the axe, picks it up, chops tree 2 down and hears "Timber!"; host and guest carry the log into the guide; the guest's snapshots show the saw running (progress to over 90 %) and the 3 planks; the guest's own voxel world, fed from its snapshots, shows a stump where tree 2 stood and tree 1 still standing; the guest bucks a log on the pile and sees the two halves                    |

`tests/unit/forestry.test.ts` (20 tests) checks the parts. Some of these put a log in the guide or
a player beside a tree directly, to test one thing at a time:

| Test                            | Result                                                                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stand layout                    | 3 m apart, clear of the scenery's crowns, a falling trunk stays inside the play area's walls                                                                                         |
| Chew an upright tree            | 10 bites; chewed from the west it falls east; the log lies along the fall                                                                                                            |
| Fall direction from eight sides | worst 1.4° from the prediction (the push plus the lean)                                                                                                                              |
| Weight                          | tree 0 (leans 0.11 rad north) chewed from the west falls north-east as predicted (58° from the push); chewed from the north it still falls north; an upright tree falls exactly away |
| Same cuts twice                 | identical log position                                                                                                                                                               |
| Two beavers chewing             | 5 bites each, under 2.6 s                                                                                                                                                            |
| Pressing every tick             | still one bite per 0.3 s                                                                                                                                                             |
| Axe                             | 4 blows fell a tree, 3 blows buck a log into two halves under 60 kg                                                                                                                  |
| Sawmill                         | a log in the guide gives 3 planks, once; 600 ticks later still 3; the pile's log comes back                                                                                          |
| Lever                           | grabbing it sets beams: a log gives one beam (beam-12), a short log still a plank; grab again: planks                                                                                |
| Two logs                        | the second waits and is sawn after the first                                                                                                                                         |
| A plank, a log across the guide | not taken                                                                                                                                                                            |
| Player at the blade             | saw stops (progress +<2 % in 2 s), carries on when they leave                                                                                                                        |
| Rack blocked                    | no planks, the machine waits; clear it and all 3 come out                                                                                                                            |
| Regrowth                        | no regrowth while the log still lies by the stump (regrowth after sawing: the gate test)                                                                                             |
| Lost log                        | a felled log in the creek returns to its pool                                                                                                                                        |
| Voxel worker                    | felled: every tree cell gone, stump drawn, ground untouched; regrown: identical to the start                                                                                         |
| Effects                         | 10 bites → 10 chip bursts; 1 needle burst; sawdust while sawing                                                                                                                      |
| The Valley                      | a stand tree falls there by chewing; the sawmill is there and its lever works                                                                                                        |
| Guest chewing                   | a guest's grab presses chew a tree down on the host; its snapshots show the tree felled                                                                                              |

- Unit tests: 374 pass (48 files, both voxel sizes).
- Browser test: in the Timber Yard, chew tree 2 down with injected clicks, then grab the sawmill's
  lever to set beams (screenshots in `test-results/logging-*.png`).
- Cost of a felling in the voxel worker (one-off, off the main thread): 83 ms to clear the tree and
  draw the stump at 5 cm, 134 ms to regrow it (18 and 22 ms at 10 cm).

### Known limits

- **One beaver cannot drag a whole log:** pulled by one end it tips up on the other instead of
  sliding. Buck it with the axe.
- **A log's foot can land on its own stump** and lie there tilted (up to about 15°).
- **The yard's creek (2.6 m) is wider than a plank (2.4 m):** planks deck the beams there (or make
  beams at the sawmill: a sawn beam spans it).
- **Pools can fill up:** with 15 sawn planks (or 4 sawn beams) lying about the sawmill waits, and
  with six felled logs lying about no more trees fall until one is sawn. The toasts say so.
- **A felling or a regrowth costs one slow voxel frame** (above) while the tree is re-drawn.
- **Far away in the Valley** (the coarse far lattice), felled stand trees still show standing.
- **No sawmill or chopping sounds yet** (they come with the shared sound effects).
- **Not tried on a real phone or pad.**

## Online: 8 players, reconnect, bad-network testing (2026-11-22, Epic 10)

Online games now take up to **8 players** (was 4). A guest whose connection drops, or who reloads the
page, gets their own player back. And there is now a way to test online play on a bad network on
purpose.

### What changed for players

- **8 players:** the host plus seven guests. Players appear in two rows of four beside the host, and
  never on top of someone already standing there (two players placed into each other used to stick
  together).
- **A full game:** you can still pick it from the list ("Watch abcd · 8/8 · full"). You watch the
  game and get the first place that frees up.
- **Dropping out:** if a guest's connection drops or they reload, the host keeps their player where
  it stood for **60 seconds**. Their player lets go of anything they were carrying (so a partner on
  the other end of a beam is not stuck) and gets out of the ute. The host sees "Player 3 lost their
  connection: keeping their place for a minute", then "Player 3 is back".
- **Coming back:** the same browser tab rejoins by itself after a reload and gets the same player.
  Nobody else can take a held place, and nobody can take the place of a player who is still
  connected.
- **The host going quiet:** guests see "Lost the host: reconnecting…" and wait up to 20 s before
  giving up. When the host stops hosting on purpose, guests leave straight away.
- **Round trip:** the Online panel shows each guest's round trip on the host, and your own on a
  guest.
- **Another version:** a game hosted by another version of the game (protocol 2 is this one) is
  listed as "another version of the game: reload both pages to play together", and can't be joined.
  The host never seats a guest of another version. The host also sends its world's entity layout
  (a short hash of the entity list): a guest whose build lists other entities applies none of the
  host's snapshots and leaves with the same message, so two builds can't garble each other's world.

### Testing on a bad network

- `?netsim=latency,jitter,loss` delays and drops everything this page sends. For example,
  `?net=local&netsim=150,100,0.1` gives 150–250 ms one way, with 10 % of updates lost.
- The same shim runs in unit tests on a virtual clock (`src/net/netsim.ts`).

### Test results (actual)

Unit tests, 100–300 ms one way with 10 % loss (`tests/unit/net-robust.test.ts`, both voxel sizes):

| Test                                                                                              | Result                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Join and walk; three one-frame jump presses                                                       | Exactly 3 jumps on the host                                                                                                |
| Host and guest lift the 113 kg log together                                                       | Both hold it, it rises over 0.4 m; the guest's one release press lets go                                                   |
| Garbage input (NaN, 1e300, strings, reset requests)                                               | Every position stays finite, no reset or drop test runs, lag reads "unknown"                                               |
| A guest drops, reloads, comes back                                                                | Same player, within 0.3 m of where it stood; a newcomer meanwhile got a different place                                    |
| A guest drops while carrying the bucket                                                           | The bucket is let go at once; the place frees after the grace period                                                       |
| 8 players walking and turning (after Epic 5's audit: full speed round a 1.5 m circle on the flat) | All 8 move; what each guest draws (every player, the bucket) matches the host to 4.15 cm, worst of 567 checks (bound 5 cm) |
| A jump across 20 Hz snapshots (its own test since Epic 5's audit)                                 | 4.37 cm with every update (bound 5.96 cm), 8.36 cm with one update lost (bound 12.1 cm)                                    |
| A host that goes quiet, then comes back                                                           | "Reconnecting", then reconnected and receiving again; gone for good, the guest gives up after 20 s                         |
| A guest of a build with other entities                                                            | Applies no snapshot and says it's another version                                                                          |
| Largest host state: the Valley, 8 players, every entity drawn, long events                        | 2,841 bytes (the room allows 4,096)                                                                                        |

Across a jump's take-off or landing, the guest draws the straight line between 20 Hz snapshots:
that is the jump row's error, against its derived bound dv·T/4 + g·T²/8 + 4 mm. The codec itself is
good to 4 mm. (This entry first said 2.8 cm for walking and jumping together; Epic 5's audit split
them.)

Host cost per tick with everyone walking (`node scripts/bench-net-host.ts`, Node on this container's
CPU; the budget is 16.7 ms). The host's published state peaked at 1,875–1,896 bytes in the Valley at 8 (two runs).

| Level       | 1 player           | 4 players          | 8 players          | Snapshot at 8 |
| ----------- | ------------------ | ------------------ | ------------------ | ------------- |
| Timber Yard | 0.47 ms (p95 0.86) | 1.16 ms (p95 1.51) | 1.69 ms (p95 2.56) | 695 bytes     |
| The Valley  | 1.28 ms (p95 1.67) | 1.83 ms (p95 2.59) | 2.67 ms (p95 3.40) | 1,040 bytes   |

- Browser test: host and guest on `?netsim=150,100,0.1`. The round trip reads at least 250 ms.
  Player 2 walks 1.5 m off, the guest reloads, the host holds player 2 (`dropped` is `[1]`), and the
  reloaded page gets player 2 back within 0.5 m of where it stood (a fresh join appears beside the
  host). The four online browser tests, split screen, the Timber
  Yard and the ute tests pass.
- Unit tests: 354 pass.

### Known limits

- **Not tried with 8 real devices.** Eight beaver bodies on a phone guest are not measured, and the
  peer-to-peer mesh (each guest connects to every other player in the room) is not measured at 8.
- **The rejoin token is visible to the room.** Someone in the same private game could copy it and
  take a dropped player's place. That's low stakes for a co-op game with private codes.
- **A host reload ends the game**, because the world lives on the host. Guests see "The host left
  the game" after 20 s.

## Epic 4: the ute drives (2026-11-22)

You can now drive the ute in the Timber Yard and the Valley. A friend can ride along.

### How to play it

- **Get in:** look at the ute and click (or E, RT, touch grab).
    - From its right side you take the driver's seat (right-hand drive).
    - From its left side you take the passenger seat. If your seat is taken, you get the other one.
- **Drive:**
    - W/S throttle (throttle against the motion brakes first), A/D steer, Space brake.
    - On a pad: the left stick drives and steers, A brakes.
- **Get out:** click or E again. You step out beside your door.
- **Recover:** Q (B on a pad, drop on touch) puts the ute back where it last stood level on firm ground.
- **Parked:** with nobody driving, the handbrake holds it.

### What was built

- **Vehicle (#41):**
    - A dynamic chassis on four raycast wheels (Rapier's `DynamicRayCastVehicleController`).
    - Rear-wheel drive, top speed 10 m/s (4 m/s reversing). Steering lock eases off with speed.
    - About 760 kg, with the ballast low.
    - It never sleeps, because nothing would wake it when the ground under its wheel rays moves.
- **Collision shape:** follows the voxel model: lower body, hood and cab.
- **Cargo bed (#44):** an open bed with a floor, sides and a tailgate, so loads ride in it.
- **Seats (#42, #43):**
    - Driver on the right, passenger on the left, each eye under the cab roof.
    - Your view turns with the ute.
    - The host sends each player's seat to guests, so their prompts and view follow it too.
- **Gate (#45), wheels load what holds them up:**
    - Rapier pushes only the chassis.
    - Each tick, the opposite of each wheel's suspension impulse goes into the dynamic body that wheel stands on, at the contact point.
    - Tyre friction is shared between those bodies by wheel load.
- **Recovery (#46):**
    - Tipped over and still for 1.5 s, it rights itself where it lies.
    - The driver's drop puts it back at its last safe spot.
    - Out of the world, it goes back to its spawn.
    - Reset props also resets it.

### Test results (actual, `tests/unit/ute.test.ts`, both voxel sizes)

| Test                                                                    | Result                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parked on a free platform                                               | All 4 wheels on it; reaction / weight = **1.000**; the platform stays pressed onto the ground                                                                                                                                         |
| Accelerating on a free platform on ice                                  | The platform is pushed backwards (momentum is shared)                                                                                                                                                                                 |
| A loose deck over a gap                                                 | Carries the ute and stays on its supports                                                                                                                                                                                             |
| Two loose 20 cm beams over the Timber Yard creek (before Epic 5's lips) | Both took its weight out to mid-gap (over 0.3 × weight) and stayed across. Now, with the lips: loose, they are shoved aside and the ute stops at mid-gap (z -1.99); nailed at both ends, it reaches the far bank and they move 2–3 mm |
| Top speed and braking                                                   | 8.5 m/s after 6 s; stops in 1.2 s                                                                                                                                                                                                     |
| A ~30 kg crate in the bed, after a 3 s run and a hard stop              | Still in the bed: it slid forward to the cab end under braking                                                                                                                                                                        |
| Rolled onto its roof                                                    | Back on its wheels in 1.05 s                                                                                                                                                                                                          |
| Dropped nose-down in the creek, driver presses drop                     | Back at its safe spot, upright, driver still seated                                                                                                                                                                                   |

- Browser test: get in, drive with the keyboard, get out, in the Timber Yard.
- Unit tests: 326 pass.

### Known limits

- **Crossing loose 20 cm beams all the way:** past mid-gap, the tyres' sideways push walks an unfastened beam out from under a wheel. Fastening comes in Epic 5. (Done there: nailed at both ends, two bare beams carry the ute across, and driving onto loose ones says to nail them.)
- **The cab is a solid box:** the seat view is placed inside it. Passengers can't walk inside the cab.
- **Not tried on a real phone or pad.** Driving with touch and pads is covered by the prompts and command mapping, not by a hands-on test.

## Your limbs stay with the camera (2026-11-22, owner report from a phone)

Owner: "The biggest problem is the player character being out of sync with the player camera."

- **Cause:** your first-person limbs are voxelized in a worker and only reach the screen when every
  lane has finished the voxel frame. The camera moves every render frame. On a phone, and in the
  Valley while the base lane builds tiles (up to 500–700 ms a frame in the container), the limbs
  fell behind the camera. The old fix sampled them up to 250 ms ahead, which can't cover a longer
  wait or a turn of the look.
- **Fix:** the limbs get a 1 cm lane of their own (`voxels-self`). Every render frame that lane is
  moved as one rigid piece, from the pose the limbs were built at to where you are now with your
  look's yaw (`VoxelClient.lockBody`, `bodyLockOffset`). Their animation (walk, reach) still
  updates with voxel frames. The look-ahead sampling is gone.
- **Tests:** a unit test that a limb point built at one pose lands where it should at the pose now;
  302 unit tests pass; the grid, first-person, Timber Yard, Valley and split-screen browser tests
  pass.

## Beams are shouldered: level 1's bridge can be built (2026-11-22, owner request)

Owner asked whether the Timber Yard is finishable. Played through with player inputs only, it
was, but only by throwing the bucket over: no beam could be laid across. Held by its end, a 36 kg
3.2 m beam needs 565 N m to stay level and the wrist gives 70, so it hung straight down; toppling it,
carrying it by the middle or sliding it out all fell short of the far abutment.

- **Fix:** beams are braced on the shoulder: their wrist strength is `GRAB.braceTorque` (700 N m,
  per body via `BodyOptions.wristTorque`). Take a beam by its end, turn to the creek (it turns with
  you), stop 0.35–0.6 m back from the bank, look down to lower it and let go: it lies across on both
  abutments. Planks keep the hand wrist and still tip when held off balance.
- **Tests:** two new input-only playthroughs of the yard: building the bridge with both beams and
  carrying the bucket across to the flag, and the bucket-throw shortcut. 300 unit tests pass.

## The Valley: the rest of the levels as one big map (2026-11-22, owner request)

Owner: "Let's do the rest of the levels (one big map). Make sure it works for multiplayer and
single player", with the world map (seven numbered areas).

- **One 224 × 224 m map** (`src/levels/valley.ts`), on the Levels menu as "The Valley · the whole
  journey". The route climbs from the yard to the summit, with a crossing that needs timber
  between areas:
    1. **Timber Yard:** the yard as it was, turned to face up the valley.
    2. **Shallow Creek:** the old bridge gap (2.4 m), the yard's own crossing.
    3. **Forest Road:** about 500 more trees, a log dump with three beams, and a culvert ditch
       (2.6 m at the road).
    4. **Gorge:** a 5.6 m gorge with a stone pier in the middle (two spans of 2.2 m), a snapped
       trestle, and a waterfall from the works' outfall.
    5. **Old Industrial Works:** a brick hall, a chimney, tanks, pipes, a tower crane with a hanging
       crate, and a 1.5 m retaining wall up to the upper yard. Six crates are there to stack.
    6. **Mountain Approach:** the road climbs in two pitches with a level bench at a crevasse
       (2.4 m), and there is snow above 13 m.
    7. **Flower Summit:** the giant flower in a ring of stones.
- **Stages:** the objective shows "k/7 Area · what to do". A flag in the stage's colour marks each
  goal, and a signpost marks each area. A bucket lost in a crossing comes back at the current
  stage's start, and players who fall with no safe ground near go back there too.
- **Streaming (ADR 0013):**
    - near tiles are built around each local camera at the player's voxel size;
    - a coarse 40 cm far lattice draws the rest of the map under fog;
    - tiles far behind are released, so memory stays bounded.
- **Multiplayer:**
    - the host runs the whole map's physics;
    - each guest streams around its own player, and the stage count travels in the host state;
    - a guest joining from another level reloads into the Valley.
- **Fixed on the way:** props more than 30 m from the yard's centre were silently sent back to their
  spawn by a fixed physics safety box. The box now covers the level.
- **Tests:**
    - `tests/unit/valley.test.ts`:
        - the route frame;
        - crossings run right across the valley;
        - a beam laid over each gap rests on both banks and the pier;
        - a tile builds the same alone and among neighbours;
        - streaming lets go of what it leaves;
        - stages complete only in order;
        - lost-bucket recovery;
        - every prop at rest;
        - snapshot positions far from the origin.
    - e2e:
        - single player: the Valley boots, stage 1 completes, and a teleport to the gorge streams the
          world in;
        - two tabs over the local transport: the guest's objective follows the host's stage.

## Settings menu (2026-11-22, owner request)

Owner: "Can I have a proper settings menu please. Accessible to both keyboard, mouse/gamepad/touch".

- **Opening it:** the **Settings** button (bottom left), `Esc`, or Start on any gamepad. In first
  person, `Esc` first releases the mouse (the browser takes that key press), and losing the mouse
  opens the menu. Solo play pauses while it is open; an online game keeps running.
- **Every input:**
    - mouse and touch: tap a tab or control. Targets are at least 44 px, and the dialog scrolls on
      short screens; on narrow screens each label sits above its control.
    - keyboard: arrow keys (up / down rows, left / right change), `Q` / `E` or Page Up / Down for
      sections, `Tab` cycles inside the dialog, `Enter` / `Space` press, `Esc` closes.
    - gamepad: D-pad or left stick (held: repeats), **A** press, **B** or Start close,
      **LB** / **RB** sections.
    - the current row is always highlighted, not only after keyboard use, so a pad player can see
      where they are.
- **While it is open,** the game gets no input: keys, mouse buttons, pad sticks and buttons are
  ignored, and the touch controls are hidden. The **A** that presses a menu button does not jump,
  and doesn't join a second player.
- **Sections:**
    - Game: resume, restart level, levels, play online, hide HUD, debug panel.
    - Controls: mouse sensitivity, invert mouse Y, gamepad look speed, invert gamepad Y, touch look
      speed (touch devices), over-the-shoulder camera.
    - Video: quality, voxel size (apply reloads; it moved here from the bottom-left box), look,
      field of view, camera bob & kick, leaves & particles.
    - Interface: text & menu size (80–160 %), control hints, reset all.
- **Saved** in local storage (`uncivil.settings`), only what differs from the defaults; bad or
  tampered data falls back to defaults. URL parameters (`?quality=`, `?look=`, `?bob=`, `?view=`)
  still override for one visit, without being saved. The debug panel and the `C` / `L` hotkeys
  change the same settings.
- **Voxel styling** (owner: "more like the voxel/grid theme … build up the corners"):
    - a 16×16-voxel frame (stepped corners, a bevel lit top-left and shaded bottom-right);
    - yellow L-blocks with bolts on each corner, one voxel proud of the frame, extruded in 3D: the
      face, three voxels of depth (a shaded right side and a dark underside, lit from the top left
      on every corner) and a shadow cast on the frame;
    - the whole face is the game's grey rock (owner: "the whole face look like the grey rock, with
      random depth across it and then inset the menu item faces"): a tileable 32×32-voxel patch
      of plates at random depths in the Rock palette, darker the deeper, with lit and shadowed
      step edges; the frame's bevel tints it at the edges;
    - each row, and the key-hint strip, is a slot cut into the rock: a dark floor, shadowed top
      and left walls, lit bottom and right ones, with rock between the slots;
    - buttons, tabs, switches, choices and sliders are blocks with stepped corners that press
      down. Focus shows as a voxel ring inside them.
    - `scripts/voxel-frame.mjs` generates the frame, corner and rock images (CSS data URIs).
- **Accessibility:** a real dialog (`role=dialog`, `aria-modal`). Tabs are `role=tab`; switches
  are `role=switch`; choices are radio groups; sliders give their value as text.
- **Tests:**
    - `tests/unit/settings.test.ts`: storage, clamping, junk and prototype-polluted data, URL
      overrides.
    - e2e: opens the menu with the mouse, `Esc` and a simulated gamepad, changes the field of view
      by keyboard and invert-Y by pad, and checks both survive a reload.

## Holding things in your hands (2026-11-21, owner request)

Owner: "It really needs to look like I am holding things with my arms".

- **Problem:** held things floated at the grab distance, eased in to 1.7 m from the eye. The arms
  are 0.84 m long, so they pointed at the object but stopped short of it.
- **Arm's length:** held things are now carried at the body's `holdReach` (arm's length + 6 cm)
  from the shoulders, for where you look (`handsHold` in `world.ts`).
    - Looking straight ahead, that is about 0.9 m from the eye; looking down, about 1.05 m.
    - Things grabbed from further away are drawn in at 3 m/s.
    - The mouse wheel can only bring them nearer.
    - Shared holds keep their distance: two carriers drawing a log in would pull it apart.
- **Both hands on it:** the arms aim at the grip, and the shoulders reach in by whatever the arm
  is short. The hands go either side of the grip: as wide as the thing (up to 0.35 m) for wide
  things, close together for small ones.
- **Leaning against a load keeps the hands on it:**
    - raised arms counter the torso's pitch;
    - the shoulders slide forward by what the lean takes back.
    - (Before, leaning back lifted the hands 20 cm off the grip.)
- **First person:** while you hold something, the arms drop their "ready" pose and aim at the
  object, the same as others see them.
- **Measured (`tests/unit/hands.test.ts`):** both hand tips are within 10 cm of the grip's height
  and 8 cm of its depth, either side of it. Checked for the plank at three look angles, the cube
  and the bucket, in your own view and as others see you.
- **The beaver body** keeps the old behaviour (`holdReach: Infinity`).

## Balance: where you grip something is where it turns (2026-11-21, owner request)

Owner: "Where I pick the logs up from should change their rotation point. Balance is a big part of
this game".

- **The grip was already the pivot:** the grab force acts at the point you grabbed. What was
  missing was a wrist. Heavy angular damping (6) kept everything level wherever you held it.
- **Now a wrist** (`wristTorque` in `src/sim/physics/grab.ts`, `applyWrist` in `world.ts`) holds
  the object at the angle you picked it up at, relative to which way you face.
    - It is a damped spring (2.2 Hz, critically damped), scaled by the body's inertia.
    - It is capped at 70 N·m, so the weight's twist about your hand decides what happens.
    - Angular damping on held things drops to 1.5. Things with a handle (the bucket) keep 6 and
      have no wrist: they hang from the handle.
- **Measured with the plank** (2.4 m), held up in front for two seconds:
    - gripped at its middle, it stays as picked up (within 4°);
    - 0.2 m off centre, it barely sags;
    - 0.45 m off, it tips about 45°;
    - by the end, it tips about 56° and hangs below the hand.
- **Shared holds:** each grip gives half a wrist's strength. Two carriers balance a log between
  them, and it doesn't roll in their hands.
- **Animation:** the wrist's load feeds the carry strain, so an unbalanced hold makes the body
  lean and tremble like a heavy one.
- **Tests:** `tests/unit/balance.test.ts` covers the wrist maths (shortest way round, damping, the
  cap, NaN safety) and the plank at four grips. It also checks the bucket has no wrist.
    - Co-op log test: the log resting on the bottom log is now taken off before the two-player lift.
      Before, whether the pair could lift the bottom log depended on how far the solo attempt had
      rolled it out from under the top one.

## Tall lanky people stand in for the beavers (2026-11-21, owner request, temporary)

Owner: "replace (temporarily) the beavers with people. But like tall lanky simple people. Think
Slenderman proportions".

- **`src/assets/person.ts`:** a 2 m person.
    - Small head, narrow torso, and very long thin arms and legs (fingertips just above the knee).
    - Hard hat and hi-vis vest, like the beavers.
    - Thin limbs use coverage25 sampling, so they stay solid on a 5–10 cm lattice.
    - Three new palette colours: skin, workwear and boot.
- **It uses the beaver's animation channels,** so grab, carry, throw, walk, the network and first
  person all work unchanged. It replaces the players' bodies and the River Lab's walking NPC.
- **One switch:** `PLAYER_BODY` in `src/assets/player-body.ts` picks the body, along with its eye
  height (1.86 m vs 1.22 m), shoulders, arm length and stride. Set it to `'beaver'` to undo.
- **Gameplay changes that come with the height:**
    - the eye is 64 cm higher;
    - things grabbed from further than 1.7 m ease in to 1.7 m (except while shared, or after a
      mouse-wheel change);
    - the collision capsule is unchanged (1.4 m).
- **Long arms nearly reach what you hold:** the plank floats about 40 cm past the fingertips (the
  beaver's gap was about a metre).
- **Tests:** the first-person body tests now run for both bodies. Two physics tests now aim from
  whatever eye height the body has. Measured with the person, the held bucket's tilt bound is 22°
  (20.0° measured). The whole unit suite passes with either body.

## Grab, carry and throw animation (2026-11-21, owner request)

Owner: "add some animation in for the carrying and grabbing of things… look and feel like a AAA game
that also just so happens to have this cool voxel pixel effect".

- **A body animator in the sim** (`src/sim/player-anim.ts`): springs towards pose targets, plus timed
  overlays on events. It runs at the fixed tick, so it is deterministic, and every player sees
  everyone's animation through four new beaver channels: reach, spread, lean and head pitch
  (`ANIM_MAX` is now 10).
- **Holding:**
    - the arms aim at the actual grip point, so a heavy log that sags pulls them down, and they
      spread for wide things;
    - the body leans back against the load, with a slight tremor under strain;
    - what you carry bobs with your step.
- **Grab:** a lunge towards the object, then a dip as its weight comes on (more for heavy things).
- **Other events:**
    - a missed grab swipes out and back;
    - a throw flings the arms up and lunges forward (the throw itself stays instant);
    - a drop lifts the paws slightly;
    - a hard landing dips the body forward.
- **The head follows where you look,** for other players to see.
- **First-person camera:** a small walk bob, and kicks on throws, landings and heavy loads, taken
  from your beaver's channels. _Camera bob & kick_ in the panel, or `?bob=off`, turns it off.
- **Seeing yourself:**
    - `C` watches your beaver from over its shoulder in first person;
    - `?view=side` gives a side-on view for screenshots.
- **Motions are exaggerated** (up to ~20 cm of lean or reach, 0.3–0.6 s) so they read on a 5–10 cm
  lattice rebuilt 20 times a second. Anything faster or smaller doesn't show.
- **Tests:** `tests/unit/player-anim.test.ts` (7 tests: aim, weight, spread, throw, miss, landing,
  bounded under random events).
- **Known limit:** things are held 1.3–1.5 m out (the grab distance), while the beaver's arms are
  34 cm long. The arms point at what you hold rather than touching it. Holding things closer would
  change how carrying plays, so that is the owner's call.

## Pixel look prototype (2026-11-21, owner request)

`?look=pixel`, `L`, or _Look_ in the debug panel's lighting section (`src/render/pixel-look.ts`):

- a quarter-resolution render with a nearest-neighbour upscale;
- silhouette outlines from depth, fading out between 25 and 60 m;
- posterized colour;
- lone sparkles and one-texel cracks filled in;
- bloom, vignette and MSAA turned off.

It is off by default.

## First person: your limbs at 1 cm (2026-11-21, owner report)

Owner, with a phone screenshot: looking down and walking backwards showed a few huge blocks; "can we
shrink the voxel size for the player's arms?"

- **Your own limbs are drawn on the 1 cm lattice.** That's your arms, legs and feet, as a
  renderer-only entity (`fp-body`, `beaverFirstPersonAsset`, `cellTier: 'fine'`). It replaces your
  beaver for your own camera. Other players still see your normal beaver.
- **The torso is left out in first person.** At 5–10 cm it filled the lower view a hand's width from
  the camera.
- **No more trailing:** voxel frames reach the screen a frame or two after their time. Your limbs
  are now sampled that much later (a measured, smoothed lead, up to 250 ms), so they keep up when
  you walk. Before, the body ended up in front of you when walking backwards.
- **Assets can choose their lattice** (`VoxelAsset.cellTier`). Your limbs use one sample per 1 cm
  cell.
- **Cost (SwiftShader container, slow CPU):** the voxel frame median goes from 24 ms to 39–45 ms in
  first person. The 1 cm lane becomes the slowest of the parallel lanes. Unmeasured on phones.

## Online co-op diagnosis: relays fine, direct connections fail (2026-11-21, owner report)

Owner: "It never showed up" (a hosted game, on the same network). ADR 0012 has the full write-up.

- **Measured against the real public relays:** they work. The direct WebRTC connection is what
  fails when local addresses can't be resolved and the router can't loop traffic back. That fits
  two devices on one Wi-Fi.
- **Changes:**
    - ten relays together, all on port 443;
    - a connection-status line in the online panel;
    - optional TURN support, read from repository secrets at build time.
- **Needs the owner:** an account with a TURN provider, and its credentials as secrets.

## Your own body in first person (2026-11-21, owner request)

Owner: "why can't I see my hands/arms/body". Your own beaver wasn't drawn when playing alone. In
co-op it was drawn for the others to see, but its short arms hang 38 cm below the eye, so they were
never in view.

- **Your beaver is drawn in solo too.** Each device draws its own player's beaver without the head,
  through a new `BEAVER_FIRST_PERSON` animation channel set by the renderer. The camera sits inside
  the head. Other players, and split screen, see the whole beaver.
- **Hands in view:** for your own camera only, the shoulders move forward and the torso back. Both
  arms rest in a ready pose with the paws at the bottom corners of the view.
- **Arms reach when holding:** a new `BEAVER_ARM_RAISE` channel lifts both arms toward what you hold
  and follows your look. Other players see it too.
- **Engine:** assets can leave a part out of a frame (`VoxelAsset.partHidden`), and rig joints can
  be translated as well as rotated (`Rig.setShift`). Cubes still never rotate.
- **Tests:** new unit tests check that the head is hidden only for your own camera, and that both
  paws land inside the default view and higher while holding. The co-op test now expects a body in
  solo play.
- **Open:** the arms follow the voxel frames (20–30 Hz), so they lag a little behind fast turns.

## Online co-op on itch.io (2026-11-21, owner request)

Owner: "I should be able to do multiplayer from itch.io". ADR 0012 has the design.

- **Peer to peer:** outside claude.ai, "Play online" now connects the players' browsers directly
  over WebRTC. Public Nostr relays carry only the handshake, through Trystero 0.26.0. There is no
  server or account of ours. Hosting, the games list, joining, slots and snapshots are the same as
  over the claude.ai room.
- The lobby connects when the panel is first opened. The code loads only then (27 KB gzipped).
- **Tests:** the online browser test now also runs over WebRTC between two pages, through a small
  local Nostr relay (`tests/e2e/nostr-relay.ts`).
- **Open:**
    - no TURN server, so players on very strict networks can't connect;
    - not yet tried against the real public relays, which this container can't reach;
    - latency on real networks is unmeasured.

## Per-item voxel sizes, and water in the bucket (2026-11-21, owner request)

Owner: "I can't tell the bucket has anything in it. What if we adjust the resolution of the voxel
grid per item, so big things have big blocks and small things have small blocks, all the way down
to 1x1x1." ADR 0011 has the design.

- **The bucket held no water.** It had a water level but no water part. It now has one, in a new
  bright blue (`bucket-water`).
- **Three lattices, one origin:** fine 1 cm (the bucket, the ragdoll's head and limbs), base 5 cm
  (the player's setting: the world, beavers, timber and props) and coarse 10 cm (the ute). The tier
  is picked from each asset's size. One voxel worker runs per lattice, and every lane's meshes for
  a voxel frame are applied together. `?tiers=off` puts everything back on one grid.
- **The bucket at 1 cm:** a 1.5 cm wall, a thin handle and a visible water surface. Before, it had
  an 8 cm wall around a hole one or two cells wide.
- **Cost (Timber Yard, SwiftShader):** median voxel frame 26 ms with tiers on against 37 ms off.
  The lanes work in parallel. Every vertex is still on its lattice (`verifyGrid`: 0 misaligned).
- **Tests:** 218 unit tests (new: tier rules, lattice sizes, a lane drawing only its own objects,
  out-of-reach objects cleared) and the browser suite.
- **Open:** objects on different lattices intersect instead of resolving by priority; the grid-line
  overlay shows the base lattice only; the tier thresholds may want tuning once more assets exist.

## Wind, leaves, particles, the tutorial and the level designer (2026-11-20, owner request)

Owner request: particle effects, falling leaves and wind; a level designer; a tutorial level; a
5 cm default grid. Join codes / choosing to host and a settings menu were deferred by the owner.

- **Wind:** one analytic field per level (`src/fx/wind.ts`: direction, base speed, gusts). It
  drives a windsock in the Timber Yard, water ripples, leaf drift and a drag force on light bodies
  that are moving or held (resting bodies are left asleep).
- **Particles as voxel cells:** falling leaves from the oak crowns (60 leaf slots within 30 m of
  the camera, resting on the ground or floating on the creek), dust when props land hard, wood
  chips for timber, and splashes when anything (a player too) drops into the water. Every device
  computes them from data it already has, so nothing extra goes over the network, and they stay on
  the world grid. Cost: about +1.3 ms per voxel frame at 10 cm and +2 ms at 5 cm (SwiftShader).
  The **Particles** toggle is in the debug panel's Physics section.
- **Tutorial (the new first level):** 8 steps (look, walk to a sign, jump a log, grab a crate,
  carry it onto a pad, throw a ball into a bin, bridge a ditch with a plank, deliver the bucket),
  each shown as "Step k/8" in the HUD. A first visit starts here; the **Levels** menu lists the
  Timber Yard and the River Lab.
- **Level designer:** **Levels → Level designer**. Tools: box, post, pine, oak, rock, ditch (two
  clicks), hill, plank / beam / log / crate / ball / bucket, start and goal. Click to place or
  select; arrows move (Shift: 1 m), Q / E turn, Delete removes; the panel edits numbers and
  materials. Changes show as outlines at once; **Build** rebuilds the voxel world (a reload, the
  camera is kept), **Play** playtests in first person. The draft is saved in the browser;
  **Copy JSON** / **Import** move levels in and out — paste one to Claude to add it to the game.
  Levels are the same JSON format as the tutorial (`src/levels/data.ts`), validated and clamped
  on load.
- **5 cm grid:** 5 cm was already the default. A size chosen with the slider is saved and wins over
  the default; the new **Reset to 5 cm** button (shown when another size is active) clears it, and
  choosing 5 cm now stores "no choice", so a later default change is not hidden.
- **Tests:** 212 unit tests pass (new: wind, particles, tutorial steps, designer data round trip,
  clamping and a custom level that builds and plays). New browser tests: the tutorial on a first
  visit, and the designer placing a box with a click.
- **Not done yet:** undo in the designer, pieces other than boxes from the toolbar (cylinders and
  ellipsoids work in JSON), sharing designed levels online (a guest needs the host's level data),
  more than 6 planks / 2 beams / 3 logs per level (fixed entity pools).

## Online co-op on phones (2026-11-20, owner request: "let two people join this on their phones")

ADR 0010. One device hosts the game; phones (or any device) join over the claude.ai artifact's
`room` capability — no server of ours.

- **How to play:** share the artifact with the players (Share menu; they must be signed in — a
  public link cannot join rooms). One person opens it and taps **Play online → Host a game**; the
  others open the same link, tap **Play online** and join the listed game (4-letter code). Up to 4
  players, including local split-screen players on the host.
- **Phones:** touch controls appear in first person — left thumb moves (push to the edge to run),
  right thumb looks, buttons Jump / Grab (Release) / Throw / Drop. Landscape works best.
- **Netcode:** host-authoritative; guests send input as presence (with press counters), the host
  sends 20 Hz pose snapshots (~600 bytes for the yard with two players), guests interpolate 150 ms
  behind and rebuild voxels locally. Prompts, objective and messages come from the host.
- **Also:** the sim now has 4 player slots (local and online share them).
- **Tests:** 92 unit tests × 2 = 184 pass (new: codec precision, wrap, garbage; sessions over an
  in-memory hub: lobby listing, slot assignment, guest movement on the host, snapshot fidelity,
  render delay, allowed actions, full games, leaving). New browser test: two pages linked by
  BroadcastChannel — host, join, guest drives player 2, guest renders 17 objects on the grid, leave
  frees the slot (passed 3 runs in a row). Touch checked in a Pixel 7 landscape emulation (jump
  button jumps 0.86 m; drag turns the view; layout clear of the dock).
- **Not tested:** the real claude.ai room (only reachable in the viewer) and real phones/networks.
  Latency feel, presence rate limits in practice and phone thermals are open. No prediction for a
  guest's own movement yet (it lags by a round trip + 150 ms). The host must stay in front.

## Local co-op: two players, split screen, gamepads (2026-11-20, owner request)

The owner will test two-player on a Steam Deck with two gamepads. ADR 0009 has the design.

- **Join:** press **A** on a pad: the first pad drives player 1 (keyboard and mouse still work),
  the next pad joins as **player 2** and the screen splits top (P1) / bottom (P2). Unplugging player
  2's pad returns to one player. Debug panel → Physics → Players also switches 1 / 2 (player 2 then
  stands still without a pad).
- **Pad controls:** left stick move · right stick look · A jump · LT or L3 sprint · RT grab /
  release · RB throw · B drop · X ragdoll · Y plank (player 1) · D-pad up/down reach.
- **Two beavers, one world:** both players are voxel beavers the other sees (walk cycle, carry
  pose), they bump into each other, and they can hold the same object: forces add, each bounded.
  Force cap per beaver raised 450 → **650 N**: beams and planks are easy alone, and the **113 kg log
  now needs two beavers** (unit tested: one cannot lift it, two can, each under the cap).
- Each player has their own creek recovery; the level objective is shared.
- **Split screen** works around the engine's CameraFrame ignoring viewport rects (half-height
  targets, compose viewports); water uses its sky reflection while split (planar reflection follows
  one camera only). Single player is unchanged.
- Also fixed: the level no longer starts with the comfort-test plank in your hands (it stays on by
  default in the River Lab only); level start no longer requests pointer lock without a click.
- **Tests:** 87 unit tests × 2 = 174 pass (new: deadzone, stick move and look rate, one command per
  press, Y only for player 1; two players move independently, bodies only in two-player mode, the
  two-beaver log lift, per-player creek recovery, two-player determinism). New browser test: both
  split halves render lit and different, player 2 walks on their own commands, back to one player.
- **Not measured:** the Steam Deck (no device here). In this sandbox's software GL, split screen at
  10 cm drew ~2,150 draw calls a frame (two views). Suggested start on the Deck: Low preset, 7.5–10
  cm voxels (slider), then try High / 5 cm. Gamepads were tested with simulated pads only; please
  check the button layout on the Deck (Steam Input may remap).

## Level 1 — the Timber Yard (2026-11-20, owner request after gate 2)

Owner, after trying the gate 2 build ("this works"): set up the very first level, in first person.
The design doc's first area is the **timber yard and shallow creek** (§3.1). Built ahead of the
roadmap's Epic 3 (co-op networking) at the owner's request; uses only the systems that exist
(physics, carry, throw, ragdoll). Sawmill, fastening, driving and co-op are later epics.

- **Default level** (`?level=lab` for the River Lab test scene). Starts in first person at sunrise
  in the yard, facing the creek; the objective is in the HUD.
- **Layout:** gravel yard with a timber shed, a six-plank stack, two 3.2 m beams (36 kg, liftable
  alone), a three-log pile (113 kg each, drag only), a crate, a saw bench (decoration until Epic 6),
  the parked ute, a co-worker beaver, and the bucket on a stump. North: a steep-walled creek (water
  0.85 m below the banks, 0.6 m deep) across the whole valley; the old footbridge has collapsed,
  leaving stone abutments **2.6 m** apart. Beyond: a forest road climbing to the terraced ridge,
  where the flower stands on the summit as the journey's landmark.
- **Objective:** get the bucket to the flag on the far bank (it must rest there 0.5 s). The intended
  solution is to carry the beams (and planks) across the gap and walk over. Throwing the bucket
  across (it weighs 1.5 kg) is likely possible and not forbidden (freeform, §2.1), but untested.
- **Recovery (§2.10):** falling into the creek puts you back on the last safe ground after 0.75 s;
  a bucket lost in the creek returns to its stump after 1.5 s. Both show a message.
- **Code:** levels are now data (`src/levels/level.ts`: terrain, layout, pieces, water, sun, spawn,
  actors, prop placements, rules); the River Lab is one (identical static output: 1,140,431 cells
  and 233,066 quads at 10 cm, as before). Shared terrain rasterizer, pines and rocks in
  `levels/common.ts`. Static scenery pieces are both voxels and colliders. The character's autostep
  now includes dynamic bodies, so laid beams can be walked onto.
- **Tests:** 79 unit tests × 2 cell sizes = 158 pass (8 new for the level: build, gap geometry,
  props at rest, creek fall recovery, walking across two laid beams, lifting a beam, objective once,
  bucket recovery). Browser tests: existing ones pinned to `?level=lab`; new yard test (first
  person, objective, 15 objects, grid invariant, delivery completes the objective with the toast).
- **Cost (sandbox CPU, Node):** static build at 5 cm 5.1 s, 6.8 M cells, **1.79 M triangles**
  (River Lab 1.49 M) after trimming trees and terracing the ridge and the upper forest (from 2.8 M).
  At 10 cm: 0.57 M triangles, 348 drawables in the browser.
- **Please try on the phone:** frame time at 5 cm in the yard (it has ~20 % more triangles than the
  River Lab that ran at 60 fps).

Known for this level: the sign board's lettering is abstract dots; the near abutment can look
very bright in the low sun; resting props still sit up to one cell into the voxel ground (gate 2
known issue 1); no fastening, so a beam bridge is only held by friction.

## Gate 2 — Epic 2 "Physical sandbox (offline)" (2026-11-20)

**Status: built and verified to the extent this environment allows. Waiting on the owner to try it
(an explicit gate). Epic 3 has not been started.** ADR 0008 records the design.

### Environment for every number below

|          |                                                                                         |
| -------- | --------------------------------------------------------------------------------------- |
| CPU      | Intel Xeon @ 2.10 GHz, 4 vCPU (cloud sandbox; a different, similar machine from gate 1) |
| GPU      | **none**: headless Chrome, SwiftShader software WebGL2                                  |
| Node     | 22.23.5                                                                                 |
| Packages | as gate 1, plus **@dimforge/rapier3d-compat 0.21.0** (exact pin)                        |

As at gate 1, there is no GPU here, so **frame times on a real desktop and on the owner's phone
were not measured**: the browser renders at ~0.5 fps in software, and every browser frame time and
dropped-tick count below is a sandbox artefact. CPU-side physics and voxel costs are real.

### Task 1 — mobile portrait layout (done first, own commit)

The voxel-size box and debug chip now sit in a bottom dock whose measured height bounds the debug
panel, so nothing can overlap. On screens ≤ 700 px wide the panel is a bottom sheet below the HUD
with the stats first, the HUD help is shortened, and touch targets are ≥ 40 px (also on any
coarse-pointer device). Wide screens narrow the HUD when the panel is open. H and F3 / the chip
still work. New e2e test checks the rectangles at 390 × 844, 768 × 1408, 1280 × 720 and 844 × 390
with the panel open and closed, touch-target heights, the chip toggle and H; it fails on the old
layout ("HUD overlaps debug panel" at 390 × 844). Screenshots: `docs/screenshots/layout/`.

### What was built (Epic 2)

- **Rapier** in the engine-free sim layer (`src/sim/physics/`, `src/sim/lab-physics.ts`), stepped
  by the existing fixed 60 Hz tick; poses flow out as snapshots → main thread samples at the voxel
  time → voxel worker rasterizes (unchanged). Nothing flows back from render or voxels.
- **Static collision from the analytic level, never voxels:** a 251 × 251 heightfield from
  `terrainHeight` (within 1.1 cm of the analytic surface), tree trunks and needle cones and rock
  hulls from the same `labLayout()` the voxel build uses, invisible walls at the Epic 1 walker limits.
- **Character:** Rapier kinematic character controller replaces the terrain walker: walk 2.2 m/s,
  run 4.2, jump, 0.32 m step-up (smoothed for the camera only), ground snap, 50° climb limit,
  bounded pushing of props (no contact forces on props from the capsule).
- **Grab / release / throw:** left click or E grabs what the crosshair points at (2.6 m reach) and
  releases it; right click throws; wheel adjusts reach; Q drops; G puts a plank in your hands. A
  context prompt under the crosshair says what a click will do. Force law: spring-damper at the grab
  anchor, gravity support first, capped at **450 N**; snag release after 0.75 s beyond 1.25 m (or at
  once beyond 2.2 m); held objects ignore the player (no stand-on-what-you-hold feedback).
- **Bodies:** plank 24 kg, log 113 kg (too heavy to lift alone; drag it), crate 25 kg, bouncy ball,
  ~1.5 kg bucket proxy, carry plank, **ragdoll dummy** (7 boxes, ball joints; T launches it), up to
  **25 stress bodies** kept moving by a deterministic fountain, and kinematic colliders following
  the scripted beaver and ute (they push props).
- **Safety bounds** after every step: |v| ≤ 30 m/s, |ω| ≤ 30 rad/s, recovery of lost bodies,
  and a 0.5 s post-release speed bound — all counted in the debug panel.
- **Scripted props stay available:** debug panel → Physics → Props, or `?props=scripted`.
- **Commands** are plain sequenced data with edge-triggered requests, sanitized before use.
- **Drop test:** `LabSim.dropTest()` / panel button; `scripts/drop-test.ts` writes the voxel
  captures (`docs/screenshots/epic2/drop-test-5cm.png`, `-10cm.png` and `.json`).
- Debug: physics collider wireframes, physics stats; `scripts/soak-physics.ts`,
  `scripts/capture-epic2.mjs`; `bench-voxels` runs with physics or scripted props.
- Publish build loads Rapier from jsDelivr through the import map (85 KB own bundle). **Not
  verified from here:** this sandbox cannot reach jsDelivr. `npm run build` bundles Rapier:
  main chunk 5.9 MB raw / 2.1 MB gzip (was 1.5 / 0.4 MB).

### Test results (actual)

- Unit (Vitest): **142 / 142 runs pass** (71 tests × 5 cm and 10 cm). New: command sanitizing and
  JSON round trip; grab force never above the cap for any distance, mass or velocity, gravity hold,
  log too heavy, NaN rejected, throw and reach bounds, view convention; heightfield vs analytic
  terrain (< 2 cm); props come to rest without sinking; character stands, walks, is stopped by walls,
  jumps and lands; climbs three 0.3 m terraces; grab-carry-throw for 10 s of turning with max held
  speed < 15 m/s and zero clamps; a violent flick drops the plank instead of flinging it; snag
  release on the log; Q drops; release speed bound; G carry; ragdoll settles with joints intact;
  identical states for identical commands (grabs, throws, ragdoll, drop test, stress); 25 bodies keep
  moving; scripted mode unchanged; drop test deterministic with stepped, never-vanishing voxel
  silhouettes and identical cells at rest.
- Browser (Playwright, production build): **9 / 9 pass** (2 new: UI overlap; physics sandbox
  grab → lift → throw → ragdoll → scripted switch with no console errors and 0 rejected parts).
  The boot test's dynamic/static overlap bound was raised from 50 to 400 cells: resting physics props
  share one layer of cells with the voxel ground (measured 123 at 5 cm; see known issue 1).
- `npm run typecheck`, `npm run lint`, `npm run build`: pass.

### Measurements (actual)

**10-minute playground soak** (`node scripts/soak-physics.ts 10`; scripted player walks, sprints,
jumps, carries the plank while turning and looking up and down, throws it, walks to and grabs the
nearest prop, drops it, launches the ragdoll every 40 s, runs the drop test; 25 stress bodies for the
second 5 minutes):

|                                       | ticks  | avg  | p50  | p95  | p99  | max (ms per 60 Hz tick) |
| ------------------------------------- | ------ | ---- | ---- | ---- | ---- | ----------------------- |
| base scene + player + ragdoll         | 18,000 | 0.51 | 0.47 | 0.83 | 1.16 | 4.77                    |
| + 25 moving stress bodies (36 active) | 18,000 | 1.56 | 1.60 | 2.53 | 3.06 | 12.86                   |

- Ticks over the 16.7 ms budget: **0** (so no dropped ticks from physics on this CPU).
- Held props: max speed 10.2 m/s, force never above the 450 N cap. Max sampled speed of any
  dynamic body 10.2 m/s. Non-finite poses 0, bodies recovered 0.
- 30 carries, 30 throws, 23 / 30 bot grabs succeeded (the 7 misses were not investigated; the bot
  aims at the prop's centre from wherever it stopped walking), 15 ragdolls.
- **Grab breaks 21**: 20 carries ended in a snag release and 1 log lift attempt broke. At every
  carry break the plank was touching static geometry (tree trunks or cones, rocks, the invisible
  boundary walls the bot wanders into, the ground). Nothing exploded; 3 post-release speed bounds
  and 1 linear clamp fired in 10 minutes; angular clamps 86 (ragdoll arms on their joints).
- Before two fixes in this gate, the soak found: (1) the grab sagged and saturated when turning,
  because the damper treated the swinging hold point as error (now uses its real velocity, with
  gravity support kept first under the cap); (2) a plank snag-released out of a tree trunk at
  21 m/s (now bounded for 0.5 s after any release).

**Main thread in the browser** (5 cm, low preset, software GL — physics numbers real, frame times
not): physics tick avg 0.83 / p95 2.9 ms with 1 moving body, 0.87 / 2.3 ms with 25; upload 4.0 ms
(1 body) and 10.9 ms (25 bodies) per applied voxel frame; frame time ~2,000 ms (software GL).

**Voxel worker cost with physics props** (Node, 5 cm, 20 Hz, `bench-voxels`; ms p50 / p95 per
voxel frame; same run, same machine for both):

| props             | moving extra bodies | raster | mesh  | total       |
| ----------------- | ------------------- | ------ | ----- | ----------- |
| scripted (Epic 1) | 0                   | 25.1   | 27.0  | 59.2 / 83.6 |
| physics           | 0                   | 24.7   | 26.7  | 61.0 / 88.6 |
| scripted          | 25                  | 46.5   | 50.5  | 138 / 173   |
| physics           | 25                  | 44.6   | 120.0 | 198 / 312   |

Physics bodies tumble on and rest against the terrain; each overlap with ground voxels re-meshes a
whole 6.4 m static region (the Epic 1 compositor rule), so meshing with 25 physics bodies costs
2.4× the scripted case. In the browser the worker took 147 ms (1 body) and 190 ms (25) per voxel
frame on this CPU; the voxel rate drops instead of the frame rate (0 skipped frames, lag 1–2).

**Phone and desktop GPU: not measured** (no access here). Please read the debug panel on the phone
with Extra moving objects at 1 and at 25: "frame ms", "physics tick ms", "worker total" and
"dropped ticks".

### Known issues and limitations

1. **Resting props look up to one cell sunk** into the ground: physics uses the analytic terrain,
   and the voxel ground surface lies 0–1 cell above it (0–5 cm at 5 cm). Lifting the collision
   surface would tie physics to the render setting; options for the owner are a fixed 2.5 cm lift
   or snapping the voxel ground down.
2. **25 physics bodies make voxel meshing expensive** (above). Options: per-cell static patching
   instead of whole-region re-meshing, smaller static regions near the play area, or treating
   one-cell ground contact as "dynamic hides nothing".
3. **Carrying a 2.4 m plank snags often** on trees and walls, because the held plank's orientation
   is free (damped). Orientation control (R / right mouse in the brief) is not built yet.
4. Ragdoll joints have no angle limits (arms can spin through); it never recovers on its own — it is
   an experiment, not the beaver.
5. The terraced ridge is only climbable for the first three benches (treads narrower than a
   heightfield cell); it is outside the play area.
6. Determinism is same-build, same-platform only (Rapier's enhanced-determinism build not used).
7. Rapier's heightfield misses rays exactly on cell boundaries; avoided by a non-round cell size.
8. No touch controls (out of scope unless requested). Firefox / Safari not tested.
9. Bundled build grew by ~1.7 MB gzip (Rapier's inlined WASM); the publish build loads it from the CDN.

### Owner gate — please try

1. In first person (`V`), click the plank, look up, walk and turn: does carrying feel responsive
   and bounded? Throw it (right click). Try the 113 kg log (you can drag it, not lift it).
2. Launch the ragdoll (`T`): funny enough to keep developing, or tone it down?
3. Is the one-cell sink of resting props (known issue 1) acceptable?
4. Phone numbers with 1 and 25 moving bodies (debug panel).
5. Should a held plank keep its orientation relative to the view (fewer snags) or stay floppy?

### Evidence

`docs/screenshots/epic2/`: 01 sandbox props, 02 first-person aim, 03 carrying the plank,
04 ragdoll launch, 05 ragdoll landed, 06 collider wireframes over the voxels, 07 25 moving bodies,
`drop-test-5cm.png` / `drop-test-10cm.png` (+ JSON: poses, angles, cell counts, hashes; both runs
identical). Regenerate with `node scripts/capture-epic2.mjs` and `node scripts/drop-test.ts`.

## Owner approval of Epic 1 (2026-11-20)

Aaron approved the River Lab ("Game looks fantastic", "I think this is going to work") after testing
the 5 cm build on an Android phone: Adreno 840, canvas 768 × 1408, High preset, 59.8 fps, frame
avg 16.7 ms / p95 19.1 ms / max 31.3 ms, 2,252 draw calls, 350 drawables, 1.5 M triangles, voxel
worker 28 ms per frame (raster 11.9, resolve 3.3, mesh 12.8), main-thread upload 1.1 ms, lag 1
frame, 0 skipped voxel frames. Known: in portrait the voxel-size box overlaps the debug panel.
Next: see `START_HERE.md` (mobile layout fix, then Epic 2).

## Gate 1b — voxel size as a quality setting, 5 cm default, worker reconstruction (2026-11-19)

Owner feedback on gate 1: frame rate fine on their phone, look approved. Requests: 5 cm voxels, then
a voxel-size slider (asked 0.5–10 cm). See ADR 0007.

- **Done:** cell size is a per-player setting, 5–10 cm in 0.5 cm steps, default 5 cm, bottom-left
  slider (saves, reloads), `#cell75`-style hash. Everything derives from it; physical render-unit
  sizes are constant so draw calls stay ~350 drawables.
- **Not done, by measurement:** below 5 cm. Static world cost on this CPU: 10 cm 1.4 s / 25 MB /
  0.47 M tris; 5 cm 7.3 s / 99 MB / 1.49 M; 4 cm 13 s / 157 MB / 2.2 M; 2.5 cm 47 s / 418 MB /
  5.2 M. 0.5 cm is ~8,000× the 10 cm cell count.
- **Phase C adopted** (needed for 5 cm): voxel world in a Web Worker. Browser measurements
  (software GL, 2 vCPU, low preset): 5 cm — worker build 3.4 s + static mesh 2.4 s, upload 0.2 s,
  1.52 M triangles, 352 drawables, voxel frame 76 ms median in the worker, **main-thread upload 3.6 ms
  median / 18.5 ms max**, heap 138 MB. 10 cm — 1.0 + 0.5 s, 0.47 M triangles, worker 16 ms,
  upload 1.4 ms median.
- At 5 cm on slower devices, moving props update at a lower effective voxel rate (~13 Hz here)
  rather than stalling frames; the debug panel shows lag and skipped voxel frames.
- Rasterizer interior fast path and empty-space skipping in meshing: identical output, 72 → 50 ms
  per voxel frame at 5 cm in Node.
- Beaver hat dome trimmed so the standing beaver is exactly 1.40 m at every cell size.
- Tests: 47 unit tests × 2 cell sizes = 94 pass; 7 browser tests pass (2 new: `#cell100` loads the
  10 cm world; default 5 cm with slider range 5–10).
- Screenshots in `docs/screenshots` are now at 5 cm; `docs/screenshots/10cm/` keeps three 10 cm
  references. The video `docs/media/river-lab.mp4` is still the 10 cm capture.

## Gate 1 — Epic 0 + Epic 1 "River Lab" (2026-11-19)

**Status: built and verified to the extent this environment allows. Waiting on the owner's visual
approval (an explicit gate). No later epic has been started.**

### Environment used for every number below

|                     |                                                                                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| CPU                 | Intel Xeon @ 2.10 GHz, 2 vCPU (cloud sandbox)                                                                              |
| GPU                 | **none** — Chrome 1xx headless, ANGLE → Mesa llvmpipe (software WebGL2)                                                    |
| Node                | 22.23.5                                                                                                                    |
| Browser tests       | system Google Chrome via Playwright 1.65.1, `--use-angle=swiftshader`                                                      |
| Viewport            | 1280 × 720 (screenshots), 960 × 540 (video)                                                                                |
| Packages (lockfile) | playcanvas 2.24.2, vite 8.3.8, typescript 6.0.3, vitest 5.1.1, @playwright/test 1.65.1                                     |
| Scaffold            | `npm create playcanvas@latest uncivil-engineers -- -f engine` (create-playcanvas 0.17.0, minimal engine starter, defaults) |

Because there is no GPU, **no frame-rate target in §7.4 has been measured**. Browser frame times
below are software-rendering times and must not be read as performance results. CPU-side voxel
reconstruction was measured headlessly in Node, which is representative of the main-thread cost on
a comparable desktop core (a fast desktop core will typically be quicker than this 2.1 GHz vCPU).

### Commands

```sh
npm install && npm run check        # typecheck, lint, 47 unit tests, production build
npm run test:e2e                    # 5 browser tests (builds must exist: npm run build)
node --expose-gc scripts/bench-voxels.ts 10 20
node scripts/bench-static.ts
npm run start & node scripts/capture.mjs --video
```

### What was built

- Epic 0: official scaffold kept (strict TS, ESLint, Prettier, Vite), Vitest + Playwright added,
  `npm run test`, `test:e2e`, `check`, lockfile committed, design doc in `docs/GAME_DESIGN.md`, ADRs.
- Grid contract (§5.1): 10 cm cells, fixed origin, `floor` indexing, half-open cells, signed integer
  indices, sparse 16³ chunks with small-integer keys.
- CPU reference rasterizer (§5.3): conservative world AABB → candidate cells → inverse-pose centre /
  sub-sample tests → per-object occupancy → deterministic composite → dirty chunks → greedy exposed-face
  meshes → one atomic commit before any pass renders. Four sampling policies switchable live.
- Assets from analytic volumes (§5.2): beaver on a joint rig with walk cycle and paddle tail (14 cells
  tall), ute with steered/spinning/suspended wheels, 2.4 × 0.2 × 0.1 m plank, 0.4 m × 2 m log, ~10 L
  bucket with handle, test cube and sphere, pines, rocks, reeds, flowers, terrain with river and a
  terraced ridge.
- Scripted motion only (no physics, §7.2 step 3): beaver walks a loop carrying the bucket and pauses to
  look around; ute laps an oval track; plank hovers, translates and tumbles; log rolls without slip;
  cube slides diagonally while turning; sphere bounces and rolls; 0/1/10/25 extra stress objects.
- Lighting and water (§5.6–5.8): dynamic sky at golden hour driving the sun colour and IBL, PCF5
  cascaded shadows, ACES tone mapping with a light warm grade, fog matched to the horizon, bloom,
  vignette, per-vertex voxel AO (ambient only); engine `Water` script for planar reflection with
  oblique clipping, refraction, depth tint, shoreline foam and caustics on the riverbed.
- Cameras: orbit (engine CameraControls) and a first-person walker with interpolated position,
  display-rate look, FOV and sensitivity; optional carried plank voxelized in world space.
- Debug panel (§7.3) and a test API used by Playwright and the capture script.

### Test results (actual)

- Unit (Vitest): **47 / 47 pass**. Covers negative coordinates and chunk seams, translation 0 → 0.1 m
  (exactly one transition), rotations 0°/15°/45°/89°/90° under all four policies, same-pose hash
  identity with zero dirty cells, overlap winners and restore-on-leave, static never erased, full-turn
  thin geometry for plank/log/wheel (never disappears under any policy), mesher vs brute force across
  seams (static and dynamic rules), no coplanar duplicates, greedy == per-face coverage, 100% vertices
  on grid planes, CCW winding, axis-aligned normals, AO, clock and snapshot interpolation, sim
  determinism, beaver height = 14 cells, both eyes visible (1–3 exposed cells each) plus teeth, nose,
  hat, vest, tail at 72 headings × 4 phases, wheels on the ground and visibly spinning, 3,000-frame
  long run with periodic hash identity and no chunk growth.
- Browser (Playwright, production build): **5 / 5 pass** — boot with no console errors and a
  colour-sane non-blank frame; every uploaded vertex on the grid and every render unit at identity;
  deterministic reconstruction per time; reference mode, all voxel rates, all policies and 25 stress
  objects without errors or rejected parts; first-person carry.
- `npm run typecheck`, `npm run lint`, `npm run build`: pass.

Bugs found by these checks and fixed during the gate: a crash from re-assigning render mesh instances
(the engine destroys previously assigned instances), and voxels rendering white because instances
were created before their meshes had a vertex-colour stream. The second passed every functional test
and was caught only by looking at screenshots; a pixel colour check now guards it.

### Measurements (actual)

**Static scene** (Node, `scripts/bench-static.ts`; browser at load in brackets):
313,600 terrain columns, ~1.14 M static cells, 2,611 chunks, ~35 MB typed arrays; rasterize
0.9–1.0 s [0.68–0.87 s]; mesh 268 regions 1.16 s [1.12–1.33 s]; 232k quads / 464k triangles.
Optimisation history: 1.32 M → 632k triangles (merge-friendly colour patches) → 464k (implicit
bedrock + terraced ridge, ADR 0005).

**Voxel reconstruction CPU cost per voxel frame** (Node, 20 Hz, scripted scene, after the two
output-identical optimisations in ADR 0002/0004; ms p50 / p95):

| Policy                   | Extra objects | Frames | Raster     | Resolve   | Mesh        | **Total**       | Max  | Samples | Cells | Dyn chunks meshed |
| ------------------------ | ------------- | ------ | ---------- | --------- | ----------- | --------------- | ---- | ------- | ----- | ----------------- |
| center                   | 0             | 300    | 1.4 / 2.0  | 0.6 / 0.8 | 5.6 / 9.0   | **7.6 / 11.7**  | 22.8 | 7.5k    | 5,332 | 29.8              |
| **coverage50 (default)** | 0             | 300    | 4.0 / 6.0  | 0.6 / 0.9 | 5.8 / 10.4  | **10.5 / 16.1** | 27.7 | 89.5k   | 6,006 | 30.4              |
| coverage25               | 0             | 300    | 4.2 / 6.0  | 0.7 / 1.1 | 5.8 / 11.1  | **10.9 / 16.1** | 26.1 | 89.5k   | 6,975 | 31.4              |
| conservative             | 0             | 300    | 3.6 / 5.5  | 0.7 / 1.1 | 10.5 / 16.9 | **14.9 / 22.0** | 31.8 | 57.5k   | 8,794 | 32.6              |
| coverage50               | 10            | 300    | 5.4 / 7.3  | 1.4 / 1.8 | 10.5 / 15.5 | **17.3 / 22.4** | 29.8 | 110.8k  | 7,200 | 61.4              |
| coverage50               | 25            | 300    | 7.4 / 11.5 | 3.2 / 4.5 | 16.9 / 26.6 | **27.7 / 42.2** | 50.8 | 144.1k  | 9,107 | 100.4             |
| coverage50, 10 min       | 0             | 12,000 | 3.9 / 5.4  | 0.6 / 0.8 | 5.5 / 10.0  | **10.0 / 15.4** | 31.7 | 89.4k   | 6,003 | 31                |

Raw output: `node --expose-gc scripts/bench-voxels.ts 10 20` (also saved locally as
`artifacts/bench-voxels.txt`, not committed).

Before those two optimisations the default was p50 12.6 / p95 16.9 ms (231k samples per frame).
**The §7.4 first-pass budget of ~4 ms raster + mesh is not met:** the default is about 2.5× over it
on this CPU (p50 10.0 ms over 10 minutes). Raster is ~4 ms, meshing ~5.5 ms (≈30 dynamic 16³ chunks
re-meshed per frame); GPU upload adds ~3–5 ms in the browser. There were no periodic >50 ms stalls
in the base scene (max 31.7 ms over 12,000 frames); 25 extra objects reach 50.8 ms.

**Browser** (software WebGL; for scale only): 409 drawables, ~3,700 draw calls per frame across the
main pass, depth pass, 3 shadow cascades, reflection and refraction; ~0.8 fps at 1280 × 720.
Heap ~90–120 MB.

**Memory / stability:** 10 simulated minutes at 20 Hz (12,000 voxel frames) in Node: heap flat at
7.3–7.7 MB after GC, chunk count +8 over the run (first visits of a quasi-periodic path), zero
rejected parts. The 3,000-frame unit test shows no chunk growth for strictly periodic motion.

### Known issues and limitations

1. **CPU budget over target** (above). Options for the owner: accept 12 Hz for distant/cheap objects,
   move rasterization + meshing to a worker with transferable buffers (Phase C, §5.5), reduce
   per-chunk fill cost (incremental padded-occupancy updates), or per-object meshes for isolated
   objects. Not done yet because Phase C should follow this measured gate.
2. **No GPU measurement.** 60 FPS at 1080p is unverified. Draw calls (~3,700) are the likely first
   GPU-side cost on real hardware; mitigations: larger static render regions, fewer cascades, culling
   the far ridge from the refraction pass, static batching.
3. Static shadows are re-rendered every frame (all cascades); a cached static cascade would help.
4. Fog colour is sampled from the sky once per sun change and only towards −Z.
5. Bucket water surface (smooth exception) is not implemented yet (Epic 7); the bucket is empty.
6. The first-person walker follows the analytic terrain height, not physics, and has no collisions
   with trees, props or the ute (Epic 2).
7. Firefox and other browsers not tested yet (Chromium only).
8. Water ripple normal map and caustics are procedural and tileable; they are a first pass.
9. The beaver face reads at 14 cells but needs owner judgement: under the hard-hat brim's shadow the
   eye row can read like goggles, and the teeth row is wide at some offsets.

### Owner gate — please judge

1. Beaver cuteness and legibility at 14 cells (screenshots 02, 03; video).
2. Size of the 10 cm voxels relative to characters, props and the world.
3. Diagonal turning: the stepped plank, log and ute (screenshots 05/06 voxel vs reference at the same
   instant; 10 rotation strip). Is the cell flicker acceptable at 20 Hz? Try 12/30/60 Hz live.
4. First-person comfort with a carried plank (screenshot 09; try `V` then `G` live).
5. Water: reflection of reconstructed objects, shallow colour, foam (screenshots 01, 08).
6. Golden-hour palette and atmosphere.
7. Sampling default (coverage50) vs alternatives.
8. Whether to proceed with the CPU optimisation path or Phase C workers before Epic 2.

### Evidence

`docs/screenshots/` (01–11) and `docs/media/river-lab.mp4` (deterministic, 24 fps, 20 Hz voxel
clock, continuously moving camera: the camera glides every frame while cells update only on voxel
frames). `docs/screenshots/stats-at-capture.json` holds the live stats at the end of capture.
