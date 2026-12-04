# ADR 0015 — Steam desktop packaging: an Electron wrapper, if and when the owner wants Steam

Status: proposed (evaluation for #106; the owner decides whether to go to Steam) · Date: 2026-12-04

## Context

The design doc makes no Steam promise: "Desktop packaged build can be considered later; no current
Steam packaging promise" (§4.1). Epic 10 asks for the evaluation to be done separately from the web
release (§8). This ADR is that evaluation: the wrapper, input and performance on desktop. Nothing is
built yet.

What the game needs from a runtime, from the code as it stands (epics-part-3 at 4e1fa80):

- **WebGL2** through PlayCanvas, and **module workers** for voxel meshing
  (`new Worker(new URL('./workers/voxel-worker.ts', import.meta.url), { type: 'module' })`).
- **Rapier** as WebAssembly. The `-compat` build inlines its WASM, so there's nothing extra to fetch.
- **No `SharedArrayBuffer`**, so no cross-origin isolation headers (COOP/COEP) are needed.
- **The Gamepad API** (`src/input/gamepad.ts`), **pointer lock**, **Web Audio**, and **localStorage**
  for settings.
- **WebRTC** data channels for online co-op, signalled over public Nostr relays (ADR 0012).
- A static build with relative URLs (`base: './'`). It is 15 MB on disk, 5.4 MB gzipped (measured on
  the build at 5f48afc).

The owner plays on a **Steam Deck** with two gamepads (ADR 0009), so SteamOS (Linux) is the platform
that matters most.

## Options

|               | What renders the game                                                                        | For                                                                                                                                                                         | Against                                                                                                                                                                                                                                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Electron**  | Its own bundled Chromium                                                                     | The same engine as Chrome and our Playwright tests, on Windows, macOS and Linux alike. Steamworks bindings exist ([steamworks.js](https://github.com/ceifa/steamworks.js)). | About 100 MB or more per platform, against a 5.4 MB web build. Chromium's own memory use.                                                                                                                                                                                                                                                        |
| **Tauri**     | The system webview: WebView2 (Windows), WKWebView (macOS), **WebKitGTK (Linux, so SteamOS)** | Small downloads.                                                                                                                                                            | On Linux, Tauri's own docs warn that a WebGL2 context can succeed while running on a software or slow path, and they suggest a non-WebGL fallback ([Linux graphics issues](https://v2.tauri.app/develop/debug/linux-graphics/)). The Gamepad API there needs a community plugin. It is a different engine on each platform from the one we test. |
| **NW.js**     | Its own bundled Chromium                                                                     | Much the same as Electron.                                                                                                                                                  | No advantage over Electron here, and a smaller ecosystem.                                                                                                                                                                                                                                                                                        |
| A native port | —                                                                                            | —                                                                                                                                                                           | It would mean rewriting the game. Out of the question.                                                                                                                                                                                                                                                                                           |

## Decision (proposed)

**If the owner decides to go to Steam, wrap the unchanged web build in Electron.** Don't start the
work until then.

- **Why Electron:** the Deck runs Linux, and Tauri would put the game on WebKitGTK there: the one
  engine we don't test, with WebGL2 and gamepad caveats. Electron runs the same Chromium everywhere,
  and our browser tests already run on Chromium.
- **Serve the build from a custom protocol**, such as `app://`, through Electron's protocol handler,
  not from `file://`. Chromium doesn't run module workers from `file://` pages, and the voxel worker
  is one. The relative URLs already work from any base.
- **One window, the game's code unchanged.** Fullscreen, `contextIsolation` on, no Node in the page.
  The desktop build may start audio without a click (Chromium's autoplay switch), which the web build
  can't.
- **Input:**
    - The game reads gamepads through the Gamepad API, which in Chromium sees Steam Input's virtual
      controller.
    - Ship a **Steam Input default configuration** ("gamepad"), and test the Deck's own controls plus a
      second pad, since ADR 0009 noted that Steam Input may remap the buttons.
    - Keyboard, mouse and pointer lock work as in the browser, and remapping (#98) carries over unchanged.
- **Online:**
    - The peer-to-peer transport (ADR 0012) works in Electron unchanged.
    - Desktop and itch.io players use the same relays and protocol, so they can play together, as long
      as their versions match (NET_PROTOCOL).
- **Steamworks is a second step, not part of the first build:**
    - **The overlay** needs `electronEnableSteamOverlay()` from steamworks.js. Its README asks for
      `contextIsolation: false` and `nodeIntegration: true`, and asks for the calls before the window
      is made ([#102](https://github.com/ceifa/steamworks.js/issues/102)). The project's issues report
      crashes from the call ([#121](https://github.com/ceifa/steamworks.js/issues/121)), and another
      library's author says it only worked on Windows. It needs testing on each platform, and it trades
      away the isolation above.
    - **Steam lobbies and Steam Datagram Relay** could become a new transport behind the same presence
      interface (ADR 0010). That would fix ADR 0012's open problem: with no TURN server, two players
      behind strict NATs can't connect.
    - **Achievements** are optional.
- **Release:**
    - A separate workflow (SteamPipe/SteamCMD) builds and uploads the Steam depots, with its secrets in
      GitHub like `BUTLER_API_KEY`.
    - The itch.io workflow stays as it is, and isn't changed without the owner's go.

## Consequences

- **Cost:**
    - A Steamworks partner account (the owner's), and the **$100 Steam Direct fee** per app. The fee is
      non-refundable, but recoupable once the game makes $1,000 adjusted gross revenue on Steam
      ([Valve](https://partner.steamgames.com/doc/gettingstarted/appfee)).
    - A store page, ratings, and Valve's review.
- **Size:** each platform's download grows from about 5 MB to over 100 MB.
- **Performance is unmeasured**, on desktop and on the Deck. This sandbox only has software GL, whose
  frame times say nothing about a GPU.
    - One forum thread reports a WebGL game running markedly worse in Chrome on a Steam Deck than on an
      M1 Mac mini ([Babylon.js forum](https://forum.babylonjs.com/t/steam-deck-linux-and-chrome-performance/47555)).
      That's an anecdote, not a measurement.
    - Split screen doubles the camera cost (ADR 0009).
- **Before any store page, measure on the owner's Deck:**
    - The Valley's summit and a two-view split screen, at 60 Hz.
    - Both the native Linux Electron build and the Windows build under Proton; keep the faster.
    - If the Deck falls short, the cell size setting (ADR 0007) and the render quality settings are the
      levers.
- **What's left for the owner:** whether to go to Steam at all. If yes, the order of work is:
    1. The Electron wrapper and a Deck measurement.
    2. A Steam Input configuration.
    3. The Steam release workflow.
    4. Then, optionally, the overlay, Steam lobbies and achievements.
