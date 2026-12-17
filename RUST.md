# StudyKit — the Rust side

## Shared spec: the SM-2 variant (`src/core/srs.ts` ⇔ `studykit_core::srs`)

Both implementations must produce identical numbers; `tests/fixtures/srs.json` (written from the TS
side) is checked by `cargo test`.

```text
DAY_MS   = 86_400_000
q        = 5 if ok else 2;   d = 5 - q
ease'    = round2( max(1.3, ease + (0.1 - d * (0.08 + d * 0.02))) )     round2(x) = Math.round(x * 100) / 100
           → ok: +0.10, wrong: −0.32, never below 1.3
ok:      reps' = reps + 1;  lapses' = lapses
         interval' = 1                                          if reps' == 1
                     6                                          if reps' == 2
                     min(3650, max(interval + 1, Math.round(interval * ease')))   otherwise   (uses the NEW ease; MAX_INTERVAL = 3650 days)
wrong:   reps' = 0;  lapses' = lapses + 1;  interval' = 1
due'     = now + interval' * DAY_MS;   last' = now
new card: ease 2.5, interval 0, reps 0, lapses 0, due = now, last = null
```

`Math.round` rounds halves towards +∞; Rust uses `(x + 0.5).floor()` to match.

## Layout

```
Cargo.toml                      workspace: src-tauri, crates/studykit-core
crates/studykit-core/           pure Rust, std only (serde_json is a dev-dependency for fixture tests)
  src/srs.rs                    the spec above
  src/numtheory.rs              gcd, egcd, mod_pow, mod_inv, phi, order, crt, is_prime, factor, divisors
  src/regex.rs                  Re AST, parser, printer, nullable, der, simp (7 rules), ders, matcher, trace
  tests/parity.rs               compares against tests/fixtures/*.json
src-tauri/                      Tauri v2 shell
  tauri.conf.json               window 1400×900 "StudyKit", devUrl :5173, frontendDist ../dist
  capabilities/default.json     core:default
  src/lib.rs                    commands (below) + run()
  src/main.rs                   calls studykit_app_lib::run()
  icons/                        placeholder icons (regenerate with `npx tauri icon path/to/1024.png`)
scripts/gen-fixtures.mjs        builds numtheory.json / regex.json from the ORIGINAL studykit JS engines
tests/fixtures/                 numtheory.json, regex.json (from gen-fixtures), srs.json (from the TS side)
```

## Prerequisites

* Rust stable via [rustup](https://rustup.rs): `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
* macOS: Xcode Command Line Tools — `xcode-select --install`
* Windows: Microsoft C++ Build Tools + WebView2 (preinstalled on Windows 11)
* Linux: `libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev`
* Node 18+ and `npm install` in this folder (brings the Tauri CLI as `npm run tauri`)

## Build, run, test

```sh
# Rust core: unit tests + parity against the JS engines
cargo test -p studykit-core

# regenerate the parity fixtures (needs the studykit repo: $STUDYKIT_DIR, ../studykit or ~/Projects/studykit)
npm run fixtures

# desktop app in development (Vite dev server + hot reload)
npm run sync && npm run tauri dev

# release bundle (.app/.dmg on macOS, .msi/.exe on Windows, .deb/.AppImage on Linux)
npm run sync && npm run tauri build
# output: target/release/bundle/
```

The app data (`state.json`, plus `state.json.bak` — the previous save) lives in the Tauri app data
directory, e.g. `~/Library/Application Support/dev.studykit.desktop/` on macOS. `core_info` reports the
exact path.

## Commands exposed to the front end

`invoke(name, args)` from `@tauri-apps/api/core`. All argument names are single words, so the JS
(camelCase) and Rust (snake_case) spellings coincide. Errors reject the promise with a string.

| command        | args                        | returns |
|----------------|-----------------------------|---------|
| `load_state`   | –                           | `string` — saved JSON, `""` when nothing saved yet |
| `save_state`   | `{ json: string }`          | `null` — validated as JSON, written atomically (tmp + fsync + rename) |
| `core_info`    | –                           | `{ version, coreVersion, dataDir, statePath }` |
| `srs_new_card` | `{ key, now }`              | `SrsCard` |
| `srs_grade`    | `{ card: SrsCard, ok, now }`| `SrsCard` |
| `nt_gcd`       | `{ a, b }`                  | `number` |
| `nt_egcd`      | `{ a, b }`                  | `{ g, x, y }` with `x·a + y·b = g` |
| `nt_mod_pow`   | `{ a, e, n }`               | `number` (`n = 1` → 0) |
| `nt_mod_inv`   | `{ a, n }`                  | `number \| null` (`a` may be negative) |
| `nt_phi`       | `{ n }`                     | `number` |
| `nt_order`     | `{ a, n }`                  | `number \| null` (null if gcd(a, n) ≠ 1 or n < 2) |
| `nt_crt`       | `{ a, m, b, n }`            | `{ x, modulus } \| null` (coprime moduli) |
| `nt_is_prime`  | `{ n }`                     | `boolean` (deterministic Miller–Rabin, all u64) |
| `nt_factor`    | `{ n }`                     | `[p, k][]` |
| `re_parse`     | `{ pattern }`               | `string` — normalised print, e.g. `"a·b + c*"` |
| `re_match`     | `{ pattern, input, simp }`  | `boolean` |
| `re_trace`     | `{ pattern, input, simp }`  | `{ ch: string \| null, raw, re, size }[]` (input ≤ 64 chars) |

Note: JS numbers are exact only up to 2^53; the Rust side is exact for all of `u64`.

Regex syntax (same as the notes and `reParse`): `0` = ∅, `1` = ε, other letters/digits are characters,
`+` alternation, `·`/`.`/juxtaposition sequence, postfix `*`, parentheses. No `~`, `{n}` or records.

## Honest status

CI (`.github/workflows/ci.yml`) now builds the core and runs `cargo test -p studykit-core` (unit + parity
tests) on every push; the Tauri shell is built by the release job on `v*` tags. Original note:

The Rust code was **written without a Rust compiler available** (the authoring sandbox has no toolchain).
It is deliberately conservative — stable Rust 2021, std only in the core, no clever generics — and the
algorithms were cross-checked by porting them line for line to Python and running them against the
generated fixtures (0 mismatches across ~17 000 number-theory and ~5 700 regex cases). Even so, expect
that the first `cargo build` may need a small fix or two (a type annotation, a borrow, an unused-import
warning). The most likely spots are `src-tauri/src/lib.rs` (Tauri API surface) and
`crates/studykit-core/tests/parity.rs` (serde_json access).
