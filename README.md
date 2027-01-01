# Hypertrophy

Personal hypertrophy coach. Static PWA, no build step, no dependencies. GitHub Pages serves the repo root.

Four sessions a week, Upper / Lower twice each, on the same days Frank already trains:

| Day | Session |
| --- | --- |
| Sun | Lower A · squat + glutes |
| Mon | Upper A · chest + delts |
| Wed | Lower B · hip thrust + quads |
| Thu | Upper B · back + shoulders |

## How the program works

- Every exercise is a named slot with a weight and a rep range. Nothing is left open as "pick a movement".
- **Double progression**: hit the top of the range on every set, the load goes up by the smallest increment next session.
  Inside the range, the load holds. Two sessions in a row below the bottom of the range and that exercise drops 10%.
- Assisted pull-up is an inverted load: hitting the top of the range removes 5 kg of assistance.
- **Deload** every 6th week: half the sets, same weights, RIR 3, no progression.
- RIR 2 on working sets. No deadlifts: posterior chain runs on hip thrust, seated and lying leg curls,
  reverse hyper and single-leg leg press.
- Steps floor 7,500 a day plus a 30-minute walk on Tue, Fri and Sat.

## Files

- `engine.js` — program data and pure progression maths (no DOM).
- `app.js` — screens, logging, timer.
- `styles.css`, `index.html` — shell.
- `sw.js`, `manifest.webmanifest` — offline / installable.
- `tests/selftest.mjs` — engine tests: `node tests/selftest.mjs`.

## Layout

- **Today** — next session in the rotation, steps card, bodyweight card.
- **Progress** — bodyweight trend, waist, per-lift best-set e1RM trends. Export for the 4-week review.
- **Program** — the week, weekly hard sets per muscle, settings, changelog, backup.

State lives in `localStorage` under `hyp_v1`. Export produces a JSON file for review.
