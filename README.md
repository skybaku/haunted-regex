# Haunted Regex

Haunted Regex is a browser puzzle about the paths a regular expression tries. A ghost carries its ticket through a gate. When the letters left on the ticket cannot open the exit, you can watch it turn around and try the other path.

## Play

[Play The Signpost at the Fork](https://skybaku.github.io/haunted-regex/signpost.html) · [Open the full demo](https://skybaku.github.io/haunted-regex/)

- **The Signpost at the Fork** · Open `signpost.html`. Read three tickets, set one sign for the whole queue, then press **Release Ghosts**. Get all three ghosts out with at most one backtrack. The next queue keeps the sign where you left it.
- **The Last Door** · Open `game.html`. Predict which ghost will finish first, pull the lever, then rescue the trapped ghost by changing the last tile. The 3D room uses WebGL.
- **The comparison** · Open `index.html`. Play the two hallways side by side, or enter a pattern and input to step through the custom matcher's trace.

## Run locally

Use Node.js 22.19 or a compatible later LTS release, with npm. From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The home page links to both rooms. The app runs entirely in the browser and requires no accounts or API keys.

## Test and build

```sh
npm test -- --run
npm run build
npm run preview
```

The production build creates `dist/`. Serve its contents from a static web server, keeping the `assets/` directory alongside the three HTML pages.

## How it works

`src/core/` parses a supported subset of regular expressions and records the choices its matcher makes. The 2D replay and 3D race use those events to show advances and backtracks. In the signpost room, flipping the sign changes the order of the two regex branches. The traces determine which gates a ghost tries and how many times it returns to the fork.

The Kiro [requirements](.kiro/specs/haunted-regex-core/requirements.md), [design](.kiro/specs/haunted-regex-core/design.md), and [task list](.kiro/specs/haunted-regex-core/tasks.md) document the core matcher and replay.
