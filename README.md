# StudyKit

**A keyboard-first desktop study app that turns self-contained HTML revision modules into a full study
environment: spaced repetition, timed exams, global search and progress tracking. Built with Tauri v2 (Rust)
and TypeScript.**

[![CI](https://github.com/gorrv/studykit-app/actions/workflows/ci.yml/badge.svg)](https://github.com/gorrv/studykit-app/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-7c8cff)](https://gorrv.github.io/studykit-app/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**[Live demo](https://gorrv.github.io/studykit-app/)** (runs in the browser with sample content) ·
**[Download for macOS](https://github.com/gorrv/studykit-app/releases/latest)** (.dmg)

The demo ships three original sample modules: algorithms, automata, and number theory. The app works with
any modules in the same format (see [Bring your own content](#bring-your-own-content)).

## Screenshots

| | |
|---|---|
| ![Home dashboard](docs/screenshots/home.png) | ![A module in the library](docs/screenshots/library.png) |
| **Home**: streak, daily goal, reviews due, activity heatmap | **Library**: a module with the app's sidebar and notes |
| ![Spaced-repetition review](docs/screenshots/review.png) | ![Timed exam](docs/screenshots/exam.png) |
| **Review**: SM-2 spaced repetition over generated questions | **Exam**: timed paper, navigator, marking |
| ![Command palette](docs/screenshots/palette.png) | ![Statistics](docs/screenshots/stats.png) |
| **⌘K palette**: search every module, run any action | **Statistics**: accuracy, study-time heatmap, card maturity |

## Features

- **Spaced repetition (SM-2).** Every quiz topic in every module becomes a review card. Questions are *generated
  live* by the module's own engine, so you never see the same question twice and every answer is checked by the
  code that wrote it.
- **Timed exams.** You pick the modules, the length and the time limit. The paper has a question navigator and
  flags, submits itself when time runs out, and is marked with explanations, a per-topic breakdown and a history.
- **Global search and command palette.** ⌘K / Ctrl+K searches sections, tools and body text across all modules
  through an inverted index with prefix matching and field-weighted ranking. The same palette runs actions too.
- **Progress tracking.** Streaks, a daily goal, a 12-week activity heatmap, weak topics, accuracy over time, an
  hour × weekday heatmap and SRS card maturity.
- **Focus timer.** A Pomodoro timer that keeps running across navigation and summarises what you answered.
- **Workspace and notes.** Two modules side by side with a draggable divider, plus markdown notes for each section.
- **Keyboard-first.** `g h/l/r/f/e/a` go to each view, `⌘K` or `/` opens search, `?` shows help. A short
  first-run tour explains the core loop.
- **Runs everywhere.** It runs as a native macOS app through Tauri, or as a plain web app. Every Tauri call has
  a browser fallback (state goes to `localStorage`).

## Architecture

```mermaid
flowchart LR
  subgraph Content["Content (HTML modules)"]
    D["./content (bundled demo)"]
    P["../studykit (private)"]
    C["$STUDYKIT_DIR (yours)"]
  end
  S["scripts/sync-modules.mjs<br/>copy · inject bridge · extract"]
  Content --> S
  S --> CAT["public/catalog.json<br/>sections · tools · quiz topics · search chunks"]
  S --> MOD["public/modules/*.html<br/>+ bridge.js"]
  CAT --> CORE["src/core (TypeScript)<br/>SRS · exams · search · stats · storage"]
  MOD <-- "postMessage protocol" --> UI["src/ui<br/>views · palette · router"]
  CORE --> UI
  UI -- "Tauri commands" --> RUST["Rust<br/>src-tauri shell + crates/studykit-core<br/>SRS · number theory · regex derivatives"]
```

- **Sync** (`scripts/sync-modules.mjs`) copies each module and injects `public/bridge.js`. It also extracts a
  catalog by parsing the DOM with jsdom: sections, interactive tools, search chunks, and quiz topics, which it
  reads by running the module's own scripts in jsdom.
- **Bridge** (`public/bridge.js`) runs inside each module iframe. It reports navigation and quiz answers to the
  app, and generates and marks exam questions *inside* the module, so answers never leave the page that can
  check them.
- **Core** (`src/core`) holds the pure, DOM-free TypeScript logic, all unit-tested: SM-2 scheduling, exam
  planning and scoring, the search index, statistics, focus sessions, and versioned state (older saved files still load).
- **UI** (`src/ui`) is plain TypeScript and DOM with no framework: a hash router, ten views, the command palette,
  SVG charts and the tour.
- **Rust** (`crates/studykit-core`, `src-tauri`) is a std-only core library (the same SM-2 scheduler, number
  theory, and a Brzozowski-derivative regex matcher) exposed to the UI as Tauri commands, and it saves state
  atomically to the app data directory.

The full contracts are in [ARCHITECTURE.md](ARCHITECTURE.md). Design rationale is in [docs/DESIGN.md](docs/DESIGN.md),
and the Rust side in [RUST.md](RUST.md).

## Tech stack

TypeScript (strict) · Vite · Vitest + jsdom · Tauri v2 · Rust 2021 (std-only core) · GitHub Actions ·
GitHub Pages. There is no UI framework: the views are plain DOM, about 4,900 lines of TypeScript in `src/`.

## Testing

- **162 front-end tests** (Vitest + jsdom) across 22 files. They cover the core logic, every view, the
  palette, the tour, the sync script, and the bridge loaded into a *real* module page (exam generation,
  marking, theme, navigation, debounced tool reports).
- **Rust tests.** Unit tests for each core module plus **parity tests**: `scripts/gen-fixtures.mjs` runs the
  original JavaScript engines and writes JSON fixtures, and `cargo test` checks the Rust port against them.
  That covers about 17,000 number-theory cases (gcd, modular power and inverse, φ, order, CRT, primality),
  about 5,700 regex-matching cases, and the SM-2 schedule step by step.
- **CI** (GitHub Actions) runs type-checking, all tests and a production build on every push. It also runs
  the Rust tests, deploys the browser build to GitHub Pages from `main`, and on `v*` tags builds the macOS
  `.dmg` and attaches it to a GitHub Release.

## Run it locally

```bash
npm install
npm run sync          # copy + instrument the modules, write public/catalog.json
npm run dev           # browser: http://localhost:5173

# desktop (needs Rust: https://rustup.rs, and on macOS the Xcode command-line tools)
npm run tauri dev
npm run tauri build   # → target/release/bundle/ (.app / .dmg)

npm run check                  # type-check + all front-end tests
cargo test -p studykit-core    # Rust unit + parity tests
```

Progress is saved in `~/Library/Application Support/dev.studykit.desktop/state.json` (desktop) or in the
browser's local storage. You can export or import it from Settings.

## Bring your own content

StudyKit doesn't depend on any one course. `npm run sync` takes its modules from the first of these that exists:

| Order | Source | `catalog.source` |
|---|---|---|
| 1 | `$STUDYKIT_DIR`, any directory in the module format | `custom` |
| 2 | `../studykit`, a sibling checkout of your own modules | `private` |
| 3 | `./content`, the bundled original demo modules | `demo` |

`npm run sync -- --demo` forces the demo content. A source directory contains `dist/modules/<id>.html` (or a
`build.js` that produces it). Each module is one self-contained HTML page:

- sections are `.topic-section[id]` elements (`start`, `topic1` …, `cram`, `practice`), each titled by its `h1`
- interactive tools are `.tool[data-run]` blocks
- a global `QZ_GEN` array of `{ topic, make() }` question generators, where `make()` returns
  `{ topic, prompt, answer, check(input) → { ok, msg? }, explain, kind?, choices? }`

```bash
STUDYKIT_DIR=~/my-modules npm run sync && npm run dev
```

The full format and the bridge protocol are in [ARCHITECTURE.md](ARCHITECTURE.md).

## License

[MIT](LICENSE) © 2026 Gor
