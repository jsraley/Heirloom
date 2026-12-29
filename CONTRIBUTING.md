# Contributing to Heirloom

Heirloom is built by several agents working in parallel. These rules keep that safe.
The full plan, including every task and the review gates, is in [docs/PLAN.md](docs/PLAN.md).

## Setup

```sh
npm install
npm run dev     # local dev server
npm run check   # typecheck, lint, format check, tests (what CI runs)

npx playwright install chromium   # once, for the end-to-end tests
npm run e2e     # builds the game and plays it in a browser (CI runs this too)
```

If Chromium won't start on Linux because of missing system libraries,
`npx playwright install --with-deps chromium` installs them (it needs sudo).

## The rules

1. **One folder per task.** Each task owns one folder under `src/` and edits nothing outside it:

   | Folder | Task |
   |---|---|
   | `src/core/` | Task 0: shared types, utilities, fixtures |
   | `src/sim/` | 1A: growth simulation |
   | `src/render/` | 1B: renderer |
   | `src/species/` | 1C: species and genes |
   | `src/share/` | 1D: share codec |
   | `src/save/` | 1E: save, time, offline catch-up |
   | `src/ui/`, `public/` | 1F: app shell, UI, PWA |
   | `src/app/`, `src/main.ts` | 2A: game loop integration |

2. **Import only from `src/core` and your own folder.** Only `src/app` imports other modules. ESLint enforces this (`no-restricted-imports`), so CI fails on a violation.

3. **Contracts live in `src/core/`.** `src/core/types.ts` and the signatures in each module's `index.ts` are how modules talk to each other. To change one, open a **separate, small PR** containing only that change, and say so in its description, so other tasks can rebase. Don't change a contract inside a feature PR.

4. **Build against fixtures, not other modules.** `src/core/fixtures/` has a test species and plants covering every visible state (seedling, healthy, thirsty, overwatered, leggy, scorched, root-bound, dormant, flowering), plus `largest`, a worst-case plant at every size limit for size and speed tests. Use them until integration.

5. **Deterministic by default.** Never use `Math.random` or `Date.now`; use the injected `Clock` for time.
   - **The simulation uses keyed randomness:** `randomFor(plant.genes.seed, node.id, DECISION_TAG)` from `src/core`. It never draws from a shared stream. Key decisions by seed, node id, a decision tag or an event count, never by tick number.
   - **Compare that fixed value to something cumulative**, such as `StemNode.budPressure`, which grows by `rate × dtHours`. Never compare it to a per-tick chance like `rate × dtHours`, because then a 6-hour tick and six 1-hour ticks would disagree. The pattern is in the comment on `randomFor` in `src/core/rng.ts`.
   - One-off events (new starter genes, taking a cutting) take an `Rng` from `rng(seed)`.

6. **Never mutate inputs.** Functions that change a plant return a new `PlantState`.

7. **Validate plants in tests.** Anything that produces a `PlantState` should check it with `validatePlant` (it must return `[]`).

8. **Player ids are public.** A `PlayerId` travels in every shared link. Never use it as a password, token or proof of identity. A future server must authenticate players separately.

9. **Leaf shapes come from `LEAF_SHAPES` in `src/core/types.ts`.** Species may only use those names, and the renderer must draw all of them. Adding one is a contract change; never remove or rename one.

## Branches and pull requests

- Branch: `task/<id>-<slug>`, for example `task/1b-renderer`. The task's issue gives the exact name.
- One PR per task, with `Closes #<issue>` in the description.
- List anything deferred in the PR description.

### Before a PR can merge

- [ ] CI is green: typecheck, lint, format, tests, build
- [ ] Automated code review by a separate reviewer agent (or `/code-review`): correctness, folder ownership, contract use
- [ ] Spec check: the PR does what its issue asks, no more and no less
- [ ] Review comments resolved (fixed, or explained in the PR)
- [ ] **Merged by the project owner**, never by an agent

Phases are separated by review gates (issues labelled `gate`). The next phase doesn't start until the gate issue is closed.

## Conventions (summary of `src/core/types.ts`)

- 2D side view. Centimetres. Origin at the soil surface where the main stem starts; +x right, **+y up** (renderers flip for canvas).
- Angles in radians: 0 is straight up, positive turns toward +x. A stem node's `angle` is relative to its parent segment.
- Game time in hours (`dtHours`, `ageHours`); wall-clock timestamps in epoch ms (`...At`).
- Genes are normalised 0..1 and mapped through the species' ranges with `mapRange`.
- Light comes from one side of the sill. A pot's `facing` (±1) flips which side of the plant is lit; `Environment.lightSide` is already in the plant's own frame.
