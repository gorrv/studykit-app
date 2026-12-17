# StudyKit App

A desktop app around the StudyKit revision modules: the eight modules (notes, interactive tools, self-tests)
plus progress tracking, spaced repetition, timed exams, global search, notes and a split-screen workspace.
Built with **Tauri v2** (Rust) and a TypeScript/Vite front end. It also runs in an ordinary browser.

## Quick start

```bash
# 1. the StudyKit repo must sit next to this one (or set STUDYKIT_DIR)
#    ~/Projects/studykit        ← existing modules
#    ~/Projects/studykit-app    ← this repo
npm install
npm run sync          # copies + instruments the modules, writes public/catalog.json

# 2a. in the browser
npm run dev           # http://localhost:5173

# 2b. as a desktop app (needs Rust: https://rustup.rs, and on macOS the Xcode command-line tools)
npm run tauri dev
npm run tauri build   # → target/release/bundle/ (.app / .dmg)
```

`npm run check` runs the type-checker and all 159 tests. `cargo test -p studykit-core` runs the Rust tests,
including parity tests against fixtures generated from the original JavaScript engines (`npm run fixtures`).

## What's in it

| Where | What |
|---|---|
| Home | streak, today's progress against your daily goal, reviews due, weak topics, per-module progress, 12-week activity heatmap, recent mistakes |
| Library | every module (`g l`), with the app's own topic list (visited ticks, pins) and a notes drawer per section (markdown) |
| Review | spaced repetition (SM-2) over every quiz topic in every module; questions are generated live by the modules themselves; combo counter for runs of right answers |
| Focus | a Pomodoro timer (`g f`, default 25/5 min) that keeps running while you study anywhere, with a live pill in the nav rail and a summary of what you answered |
| Statistics | accuracy over time, a per-module breakdown, an hour × weekday heatmap, SRS card maturity (new / learning / young / mature) and focus totals (`g a`) |
| Exam | pick modules, length and time; timed paper with a question navigator and flags; auto-submits; marking with explanations, per-topic chart, history |
| Search & commands | ⌘K / Ctrl+K anywhere — sections, tools and text across all modules, plus actions (start review, start focus, new exam, toggle theme, open / review a module, the tour) |
| Workspace | two modules side by side with a draggable divider |
| Notes, Settings | all your notes in one place; theme, daily goal, exam length, export / import / reset |

Shortcuts: `g h` home, `g l` library, `g r` review, `g f` focus, `g e` exam, `g a` statistics, `⌘K` or `/` search, `?` help.

A short welcome tour runs on first launch (replay it from Settings or the palette). Reaching the daily goal and
streak milestones gets a small celebration. Design notes and the research behind them: [docs/DESIGN.md](docs/DESIGN.md).

Your progress is saved in `~/Library/Application Support/dev.studykit.desktop/state.json` (desktop) or the
browser's local storage (browser). Export it from Settings to back it up.

## How it fits together

See [ARCHITECTURE.md](ARCHITECTURE.md). In short: `scripts/sync-modules.mjs` copies each module and injects
`public/bridge.js`, which reports quiz answers and navigation to the app and lets the app generate and mark
exam questions inside the module (so every question stays checked by the module's own engine).
`src/core` is the tested logic; `src/ui` the interface; `crates/studykit-core` the Rust library (spaced
repetition, number theory, regular-expression derivatives) exposed to the UI through Tauri commands.

## Status

- Front end and logic: type-checked, 159 tests passing, smoke-tested against the real modules.
- Rust: written and reviewed by hand, and its algorithms checked against the fixtures by a line-by-line
  port — but **never compiled** (no Rust toolchain was available where it was written). The first
  `cargo build` may need small fixes. See [RUST.md](RUST.md).
