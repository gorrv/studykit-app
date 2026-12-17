# StudyKit: CV and LinkedIn copy

Numbers below were counted from the repository: 162 Vitest tests in 22 files, 25 Rust `#[test]` functions,
and parity fixtures of about 17,000 number-theory and about 5,700 regex cases. Update them if they change.
The live demo is https://gorrv.github.io/studykit-app/ and the code is https://github.com/gorrv/studykit-app.

## CV entry

**StudyKit**: desktop study app (Tauri v2, Rust, TypeScript) · [live demo](https://gorrv.github.io/studykit-app/) · [code](https://github.com/gorrv/studykit-app)

- Built a cross-platform desktop and web study app in TypeScript and Tauri v2 (Rust). It has spaced repetition
  (SM-2), timed exams, global full-text search, statistics and a focus timer, with no UI framework, and every
  native call falls back to the browser.
- Designed a postMessage bridge that instruments existing self-contained HTML modules at build time. Exam questions are
  generated and marked inside each module's own iframe, so answers never leave the code that can
  check them. A Node/jsdom pipeline extracts each module's sections, tools, quiz topics and search index.
- Ported the scheduling, number-theory and regex-derivative engines to a std-only Rust crate exposed as Tauri
  commands. Parity tests check the port against about 23,000 fixtures generated from the original
  JavaScript engines.
- Wrote 162 front-end tests (Vitest and jsdom, including the bridge running inside a real module) and 25 Rust
  tests. GitHub Actions type-checks and tests every push, deploys a live demo to GitHub Pages, and publishes a
  macOS `.dmg` to GitHub Releases on version tags.

> If you need a shorter version, keep bullets 1, 2 and 4.

## LinkedIn project description

**StudyKit**: a keyboard-first study app I built to revise for my degree, and then generalised so it works
with any set of interactive HTML revision modules. It adds spaced repetition, timed mock exams, search across
every module, progress statistics and a Pomodoro timer. Questions are generated live by each module's own
code, so you never see the same question twice and every answer is checked by the engine that wrote it.
It's built with Tauri v2 (Rust) and TypeScript without a UI framework, and it's tested with Vitest and
Rust parity tests against the original JavaScript engines. CI deploys a browser demo and a macOS build.

Skills: TypeScript · Rust · Tauri · Vite · Vitest · jsdom · GitHub Actions · Algorithms (SM-2, inverted index,
Brzozowski derivatives)

## Talking points for interviews

- **Why a bridge instead of re-implementing quizzes?** The modules already contain correct question generators
  and checkers. Running them in place avoids a second implementation that could drift.
- **Why parity fixtures?** They let the Rust port be checked against the JavaScript behaviour on thousands of
  inputs, including edge cases like `Math.round` half-rounding, which Rust reproduces with `(x + 0.5).floor()`.
- **Why no framework?** The app has about 4,900 lines of TypeScript and ten views. Plain DOM with event
  delegation kept the bundle around 150 kB (about 49 kB gzipped) and the tests simple to write in jsdom.
