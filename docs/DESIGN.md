# StudyKit App — design notes

These notes cover why the interface looks and behaves the way it does. They are short findings from studying apps people
enjoy studying with (Anki, RemNote, Obsidian, Notion, Duolingo) and keyboard-first tools in the Linear and Raycast
style, followed by what StudyKit takes from them.

## Findings

**Visual hierarchy and typography.** The calm apps (Linear, Notion, Obsidian) use a small set of type sizes that
step by a fixed ratio (about 1.2 to 1.25), with one strong page title, muted secondary text, and very few weights.
Contrast does the work of hierarchy, and lines and boxes are kept to a minimum. Numbers that change use tabular
figures so they don't jitter.

**Spacing and elevation.** A 4 px spacing grid, with three elevations at most (flat surface, raised card, overlay),
keeps dense dashboards readable. Overlays (the palette and dialogs) get the only large shadows and a blurred
backdrop, so it is always clear what has focus.

**Colour as identity.** Notion and RemNote give each space a colour or icon, and Duolingo gives each unit one. A
consistent colour chip per subject makes long lists easy to scan and ties charts to the same subjects. The accent
colour stays reserved for "do this next".

**Motion.** Linear and Raycast use short motion (120–250 ms, ease-out) only to explain a change: a page fades in, a
palette scales up, a bar fills. Anything continuous (pulsing, looping) is reserved for live state, like a running
timer or an active streak. Everything has to respect `prefers-reduced-motion`.

**Empty states.** Good empty states (Linear, Notion) say what will appear there, show one clear next action, and
use a small, quiet illustration instead of a bare icon. An empty chart should explain how it fills up.

**Onboarding.** The best first runs are short (3–5 steps), can be skipped, and teach the core loop rather than every
feature. Anki's weak spot is the opposite: users never learn its scheduling model. One sentence on why spaced
repetition works and a pointer to the keyboard is enough. The tour can be replayed later from a command.

**Feedback and celebration.** Duolingo's main hook is immediate, proportionate feedback: a small, satisfying
confirmation for each right answer, a combo for runs of right answers, and a bigger moment for streak milestones
and the daily goal. Confetti on every answer becomes noise. Feedback for wrong answers stays neutral and
informative (show the answer and the explanation), never punishing.

**Focus.** Pomodoro-style sessions (25 minutes of work, 5 of break) are a common feature in study tools such as
Forest and Notion templates, and the Obsidian timer plugins. Two things matter: a visible but unobtrusive timer
that survives navigation, and a summary at the end ("25 min, 18 questions, 83% right") that makes the effort
tangible.

**Statistics.** Anki's stats page is the reference: reviews over time, accuracy, the hour-of-day breakdown, and the
card maturity split (new, learning, young, mature). Learners use it to decide what to do next, so each chart needs
a one-line plain-language reading next to it.

**Keyboard-first.** Linear, Raycast and Obsidian treat ⌘K as the hub for *actions* ("Start review", "Toggle
theme", "Open X") as well as for search. Fuzzy, word-prefix matching and showing each shortcut next to its command
teach the keyboard over time.

## What StudyKit does with this

- **Design tokens** in `src/styles.css`: a type scale (`--fs-*`), a 4 px spacing scale (`--sp-*`), three elevations
  (`--shadow-1..3`), motion tokens (`--dur-*`, `--ease`), and a refined light theme with warmer neutrals and
  stronger text contrast.
- **Module identity**: every module has a colour and an icon (`src/ui/modules.ts`), used on Home, in the Library,
  Exam setup, Statistics and the palette.
- **First-run tour** (`src/ui/tour.ts`): four skippable steps, remembered in `settings.onboarded`. You can replay it
  from Settings or from the palette ("Show the welcome tour").
- **Focus sessions** (`#/focus`, `g f`): a Pomodoro timer (default 25/5 minutes, configurable), a live pill in the nav
  rail that stays visible while you study anywhere in the app, and a summary of questions answered and accuracy.
  Each finished session is stored in `state.sessions`.
- **Feedback**: a short "pop" on right answers, a combo counter in Review (3, 5 and 10 in a row), and celebratory
  toasts when you reach the daily goal or a streak milestone (3, 7, 14, 30, 50, 100 or 365 days). No confetti.
- **Statistics** (`#/stats`, `g a`): accuracy over time, per-module breakdown, an hour × weekday heatmap, SRS card
  maturity (new / learning / young / mature, using Anki's 21-day threshold), and focus-session totals.
- **Empty states**: inline SVG illustrations (`src/ui/illustrations.ts`) with one clear next action.
- **Command palette**: an "Actions" group (start review, start focus, new exam, statistics, toggle theme, tour,
  shortcuts, review per module) with word-prefix matching, and the shortcut shown next to each command.
- **Motion**: staggered card entrance, answer pop, and timer pulse, all disabled under `prefers-reduced-motion`.
