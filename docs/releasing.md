# Releasing to itch.io

Releases are automatic: `.github/workflows/itch-release.yml`.

- **Pull request into `main`:** typecheck, lint, formatting, unit tests, the production build and
  the browser smoke tests. Nothing is released.
- **Push to `main` (a merged pull request):** the same tests, then the build in `dist/` goes to
  itch.io with [butler](https://itch.io/docs/butler/) as `azzaisme/water-you-doing:html5`.
  If any test fails, nothing is released.
- **By hand:** Actions → "Test and release to itch.io" → Run workflow (on `main`).

Each release gets the version `<run number>-<commit>` (for example `42-46c4454`). itch.io shows it
on the upload, and butler only uploads the files that changed.

## One-time setup

1. **itch.io project:** create the project `water-you-doing` (if it isn't there yet) and set "Kind
   of project" to **HTML**.
2. **API key:** at <https://itch.io/user/settings/api-keys>, generate a key. In the GitHub
   repository, open Settings → Secrets and variables → Actions → New repository secret, and add
   it as `BUTLER_API_KEY`. Never commit the key.
3. **First release:** merge into `main` (or run the workflow by hand). Then in the itch.io project's
   edit page, tick **"This file will be played in the browser"** on the `html5` upload, and set:
    - viewport 1280 × 720, with "Click to launch in fullscreen" off and the fullscreen button on;
    - "Mobile friendly" on, landscape (touch controls are built in).

    Save. Later releases replace that upload in place, so this is only done once.

4. **Optional:** to release somewhere else, set a repository **variable** `ITCH_TARGET` (for
   example `someone/another-game`).

## Notes

- The itch.io build is `npm run build`. It bundles everything, including the engine and Rapier,
  and uses relative URLs. The claude.ai artifact uses `npm run build:publish` instead, which loads
  the engine from a CDN.
- **Online play on itch.io** is peer to peer (ADR 0012): WebRTC between the players' browsers, set
  up through public Nostr relays. Without a TURN relay, players connect only when a direct route
  exists. That often fails for two devices on one Wi-Fi, and behind strict NATs.

## Optional: a TURN relay for online play

A TURN server carries game data when the players' browsers can't connect directly. Any provider
works, as long as it gives static credentials, for example:

- Metered (Open Relay);
- ExpressTURN;
- a self-hosted coturn.

Add three repository secrets (Settings → Secrets and variables → Actions):

| Secret            | Example                                                                            |
| ----------------- | ---------------------------------------------------------------------------------- |
| `TURN_URLS`       | `turn:relay.example.com:80,turn:relay.example.com:443,turns:relay.example.com:443` |
| `TURN_USERNAME`   | the username the provider gives you                                                |
| `TURN_CREDENTIAL` | the password the provider gives you                                                |

The next release builds them in. They end up in the published game (every browser needs them), so
use a free or capped plan. A guest uses about 12 KB/s, roughly 45 MB an hour.

- CI runs the checks, unit tests and build. It does not run the browser tests: on the runner's
  software rendering they outgrew the job's time limit. Each branch runs the browser
  tests that cover its change before review; the full browser suite (`npx playwright test --trace off`)
  runs on the integration branch after each batch of merges and must pass before it merges into
  `main` (see `AGENTS.md`).

## Release checks (#105)

What has to pass before a release, and the test that checks each. CI runs the first row on every
pull request and push to `main`. The browser tests run on the integration branch after each batch
of merges, and before it merges into `main` (see `AGENTS.md`).

| Check                                | Test                                                                                                         | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A clean checkout builds and passes   | CI: `.github/workflows/itch-release.yml`, job "Checks, unit tests, build"                                    | `npm ci` from the lockfile on a fresh runner, then typecheck, lint, formatting, every unit test and the production build. Nothing is released unless it passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Nothing piles up over a long session | `tests/unit/soak.test.ts`                                                                                    | Ten minutes of game time, four players walking, sprinting, jumping, grabbing and throwing, in the yard and in the Valley. Physics bodies (the game's and Rapier's), colliders and entities stay exactly the same. The JS heap after a forced collection stays within 10 % (measured: +0.8 % and +0.6 %); this soak is the fine one, catching a leak of about 6 KB a second. The yard is hosted, with a guest that acknowledges: the host's history (snapshot times, listings kept for acknowledgements, acks, recent messages) stays bounded. The game's messages and the hazards' outcomes grow only with what players do (about 15 and 0.2 a minute here, each held under 60); what the hazards track per piece stays within the pieces. The playtest log holds at most 4000 entries |
|                                      | `tests/e2e/release-checks.spec.ts`, "soak"                                                                   | The same in the browser: ten minutes in the yard, two players in split screen (player 1 on the keyboard). Voxel objects, physics bodies and entities stay the same. Render units: none is left empty once its 2 s are up, and they don't climb (minutes 8–9 against 3–4). The page's JS heap after a forced collection: minutes 8–9 within 15 % of minutes 3–4 (measured: 108.7 MB, then 105.7 MB; with the render-unit leak #161 fixed, it no longer climbs). This soak only catches a leak above about 100 KB a second (a planted 240 KB/s one fails it); the unit soak above is the fine one                                                                                                                                                                                        |
| Every vertex on the 10 cm grid       | `tests/e2e/smoke.spec.ts` (single views); `tests/e2e/release-checks.spec.ts`                                 | The Valley as it streams in, at every stage start from the creek to the summit; split screen in two, three and four views, with the players moving                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Online play on a bad network         | `tests/unit/net-robust.test.ts`                                                                              | 100–300 ms latency and 10 % loss: joining, walking, jumps landing once, lifting the log together, refusing garbage from a guest, reconnecting, eight players, a jump across a lost update                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
|                                      | `tests/unit/net-headroom.test.ts`                                                                            | The host's state inside the room's 4 KiB (UTF-8) with everything moving and eight players; a guest that misses updates or joins late still gets every pose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
|                                      | `tests/unit/hidden-host.test.ts`, `tests/unit/host-away.test.ts`                                             | A host whose tab is hidden or quiet: guests are told and kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
|                                      | `tests/e2e/smoke.spec.ts`, "online co-op over a bad network"                                                 | In the browser, through the `?netsim` shim: the guest reloads and rejoins as the same player                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| The itch.io embed                    | `tests/e2e/embed.spec.ts`                                                                                    | See "Embed checks" below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Credits and licences                 | `tests/unit/credits.test.ts`, `tests/e2e/embed.spec.ts` (credits)                                            | See "Credits and licences" below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The celebration at the goal          | `tests/unit/celebration.test.ts`, `victory-net.test.ts`, `victory-card.test.ts`; `tests/e2e/victory.spec.ts` | The timeline from game time since the goal, the beavers' cheer, each player's credits, the card's words (never ranked); online, the guest plays it from the host's goal tick within a snapshot and gets the same card; skipping, Play again, Choose level, reduced motion (no orbit, no petals), split screen in 2–4 views with the grid holding during the orbit, the card at 160 % text (`accessibility.spec.ts`), and its cost on software GL                                                                                                                                                                                                                                                                                                                                       |
| Messages reach guests whole          | `tests/unit/event-text.test.ts`                                                                              | No message the game can show is longer than the 120 characters the host sends                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Embed checks (what itch's iframe needs)

itch.io shows the game in a cross-origin iframe on its own page. `tests/e2e/embed.spec.ts` plays
the game the same way; it is part of the full browser suite run before every release:

- A stand-in itch page on one host frames the game on another.
- The iframe grants `autoplay; fullscreen *; gamepad`: the features the game uses. This wasn't
  checked against the live itch.io page, so an embed without full screen is tested too.
- Chrome blocks sound until a gesture, as real browsers do. The test's `--autoplay-policy=user-gesture-required` flag is a safeguard for a browser whose default allows autoplay: this Chrome blocks it by default.

| Check                 | What the game does (and the test checks)                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Sound                 | The browser keeps it suspended until the first click, tap or key inside the game; then it runs                                  |
| Pointer lock          | Only taken by a click inside the game; that click never grabs the thing under the crosshair. Esc releases it and opens the menu |
| Resizing              | The canvas and the HUD follow the frame's size                                                                                  |
| Full screen           | itch's own button, or Settings → Game → Full screen (only offered where allowed); the canvas fills the screen and returns       |
| Tab hidden            | The sound pauses. A solo game stops at the menu (paused), so you come back to it waiting                                        |
| Online, host hidden   | Guests are told the host's game is in the background and may stop until they come back; they stay in the game                   |
| Online, a peer leaves | A guest who leaves is held for a minute (they can come back). A host who leaves is waited for 20 s, then the guest is told      |

- **Hidden tabs.** Headless Chrome never hides a tab. The test hides the page the way the browser
  announces it: the visibility state changes, and a `visibilitychange` event fires. A host hidden
  for minutes, peer to peer, keeps its guests: Trystero drops a peer only when the WebRTC
  connection closes. See `tests/unit/hidden-host.test.ts`.
- **Plain http.** The test pages are plain `http`. Secure-context features, such as peer-to-peer
  online play, aren't covered there.

## Credits and licences

The build writes `third-party-licenses.txt` next to `index.html`. It holds the licence notice of
every bundled package (`scripts/third-party-licenses.ts`), and Settings → Game → Credits & licences
links to it. Adding a production dependency means adding its credit to `src/ui/credits.ts`:
`tests/unit/credits.test.ts` fails until it is there with the right licence.
