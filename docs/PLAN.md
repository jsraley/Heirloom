# Heirloom — Build Plan

A browser game about growing a unique houseplant, taking cuttings, and passing them on.
This plan splits the first version (v1) into tasks that separate agents can work on **in parallel**, each on its own branch, merged through pull requests.

---

## How parallel work stays safe

1. **Contracts first.** Task 0 defines every shared type and module signature before anyone else starts. After that, tasks talk to each other only through those contracts.
2. **One folder per task.** Each task owns a folder under `src/`. A task does not edit another task's folder.
3. **Shared types are frozen.** `src/core/` belongs to Task 0. If a task needs a contract change, it opens a separate small PR for just that change and says so in its PR description, so the others can rebase.
4. **Build against fixtures, not each other.** Tasks that consume another module's output (for example, the renderer drawing a grown plant) use hand-made fixture data from `src/core/fixtures/`, never the real module, until integration.
5. **Branch and PR per task.** Branch name `task/<id>-<slug>` (for example, `task/1b-renderer`). CI (typecheck, lint, tests) must pass before merge.

---

## Code review

CI proves the code runs. Review checks that it's correct and matches the design. There are two levels.

### On every PR

A PR is mergeable only when all of these are true:

1. **CI is green:** typecheck, lint, tests.
2. **Automated code review.** A reviewer agent (or `/code-review`), separate from the agent that wrote the code, checks for:
   - correctness bugs;
   - folder ownership: the PR touches only its task's folder (plus a declared contract-change PR, if any);
   - contract use: it uses `src/core/` types and signatures as defined, with no private copies or workarounds.
3. **Spec check.** The PR does what its task in this plan asks for, no more and no less, and meets the task's "done when" or tests. Anything deferred is listed in the PR description.
4. **Review comments are resolved.** The authoring agent fixes the findings, or explains in the PR why a finding doesn't apply.
5. **The owner merges.** Agents open PRs and respond to review, but only the project owner merges into `main`.

### Phase gates

No phase starts until the previous phase passes its gate.

| Gate | Who | What to check |
|---|---|---|
| **After Phase 0** | **Owner, carefully** | The contracts in `src/core/types.ts`, especially the plant `structure` type: can the sim produce it, can the renderer draw it, can the codec pack it small, and can a future server store it? Check that fixtures cover every stress state. This is the most expensive thing to change later. |
| **After Phase 1** | Reviewer agent + owner | Modules fit together: the renderer draws real `sim.tick` output, not only fixtures; real plants round-trip through the share codec within size budgets; save and catch-up work with the real sim. Fix any contract gaps before integration. |
| **After Phase 2** | **Owner plays it** | Play it for a few real days, plus a session with the dev time multiplier. Is it fun? Do you want to come back? Does sharing a cutting with a friend work end to end on a phone? Findings become Phase 3 tasks. |
| **After Phase 3** | Owner | A release check before sharing it widely: the deploy works, it installs as a PWA, there are no console errors, and old saves and links still load. |

---

## Phases at a glance

| Phase | Tasks | Runs in parallel? | Depends on |
|---|---|---|---|
| 0. Foundation | 0 | No, one agent | — |
| 1. Core modules | 1A–1F | **Yes, all six** | Phase 0 gate passed |
| 2. Integration and features | 2A–2D | **Yes, all four** (2A first if possible) | Phase 1 gate passed |
| 3. Tuning and polish | 3A–3B | Yes | Phase 2 gate passed |

Every PR goes through per-PR review, and every phase ends with a gate (see **Code review** above).

---

## Phase 0: Foundation (single agent, do first)

### Task 0: Scaffold, tooling, and contracts
**Owns:** repo root config, `src/core/`, `.github/`

- Vite + TypeScript (strict) project; Vitest for tests; ESLint + Prettier.
- GitHub Actions: CI on every PR (typecheck, lint, test); deploy `main` to GitHub Pages.
- Folder layout with an empty `index.ts` per module: `src/{core,sim,render,species,share,save,ui,app}`.
- **`src/core/types.ts`**, the most important deliverable:
  - `Genes`: leaf shape, leaf size, color, variegation, bushiness, branching, phototropism strength, seed.
  - `SpeciesDef`: growth rules, gene ranges, needs (ideal water, light, root space; tolerance), flowering conditions, format version.
  - `PlantState`: id, species id, genes, age, **structure** (tree of stem segments, nodes, leaves, roots), needs levels (water, light exposure, root fullness), health and stress, dormancy flag, flowering state, lineage, grower's player id.
  - `Environment`: light position or level per pot slot, pot size.
  - `CareAction`: water, move, rotate, prune(nodeId), repot.
  - `SaveFile`: player id, windowsill (slots, unlocked count), plants, last-seen timestamp, version.
  - `CuttingPayload` and `ShowcasePayload` for share links.
- **Module signatures** (stubs that throw "not implemented"), for example:
  - `sim.tick(plant, env, species, dtHours) → PlantState`
  - `sim.applyAction(plant, action, species) → PlantState`
  - `render.drawPlant(ctx, plant, species, opts)`
  - `share.encodeCutting / decodeCutting / encodeShowcase / decodeShowcase`
  - `save.load / save.save / migrate`
  - `core.rng(seed)`: seeded, deterministic random number generator
  - `core.clock`: the current time, with a dev speed multiplier
- **Fixtures** in `src/core/fixtures/`: a handful of `PlantState` objects (seedling, healthy mature, thirsty and drooping, leggy, root-bound, dormant, flowering) so Phase 1 tasks can test against realistic data.
- `CONTRIBUTING.md` covering the parallel-work rules above.

**Done when:** CI is green, an empty page deploys to Pages, all types and stubs compile, fixtures exist, and the owner has passed the **Phase 0 gate**.

---

## Phase 1: Core modules (parallel: six agents)

### Task 1A: Growth simulation
**Owns:** `src/sim/`

- Implement `tick`: needs change over time (soil dries, roots fill the pot, light exposure depends on position).
- Growth: stems extend, nodes form, leaves unfurl, branches split according to genes and species rules; phototropism bends growth toward light; rotating the pot changes which side gets light.
- Stress responses that the renderer can show: droop (dry), yellowing (overwatered), legginess and pale color (low light), scorch (too much light), slowed growth and visible roots (root-bound).
- Wilt and recover; nothing ever dies. Setbacks drop leaves and slow growth.
- Dormancy after about 2 days of neglect: the plant stops getting worse. Track it with `condition.hoursUnattended` (add `dtHours` each tick), never by looking at a single tick's `dtHours`, since catch-up sends time in chunks. Any care resets it (so caring never lets a plant fall dormant), but a dormant plant only wakes when the care addresses its biggest stress; `{ type: 'moved' }` counts as care, and addresses light stress.
- Flowering when the plant is mature and conditions stay good long enough.
- `applyAction` for water, move, rotate, prune (removes the subtree and wakes nearby nodes), and repot.
- **Deterministic:** the same inputs give the same output. A long tick equals many short ticks (within tolerance), which offline catch-up depends on. Use keyed randomness (`randomFor(seed, nodeId, tag)`) compared against accumulated pressure (such as `budPressure`), never a shared random stream or a per-tick chance; see CONTRIBUTING rule 5.

**Tests:** determinism, tick-splitting equivalence, each stress state is reachable and recoverable, dormancy cap, prune behavior.

### Task 1B: Renderer
**Owns:** `src/render/`

- Draw a `PlantState` to canvas in a soft, stylized vector style: flat colors, gentle outlines.
- Pot, soil, stems (curves following the segment tree), leaves (shape, size, color, and variegation from genes), flowers, visible roots when root-bound.
- Visual signals for every stress state in the fixtures. The player should be able to *read* the plant without meters.
- Subtle idle animation (a gentle sway).
- Hit-testing: `nodeAt(x, y)` so the UI can prune a clicked stem.
- `renderToPNG(plant)` for snapshot export.
- Build and check it against **fixtures only**; add a dev page (`/dev/render.html`) that shows every fixture side by side.
- Draw every shape in `LEAF_SHAPES`.
- Performance: the `largest` fixture must animate smoothly on a phone (aim for under 4 ms per frame on desktop).

### Task 1C: Species and genes
**Owns:** `src/species/`

- The first species as a data file: a trailing vine (a pothos-like plant with an original name). It sets gene ranges, needs, growth rules, and flowering conditions. Leaf shapes come from `LEAF_SHAPES` only.
- `randomGenes(species, rng)` for starter plants.
- `takeCutting(parent, rng)`: small drift on every gene, plus a rare bigger mutation (new variegation, an unusual leaf shape). Carries the lineage forward.
- A species registry and schema validation, so adding a species later means adding one data file.
- A second, sketch-only species file (an upright leafy plant) to prove the format generalizes. It doesn't need to be balanced.

### Task 1D: Share codec
**Owns:** `src/share/`

- Compact binary packing of `CuttingPayload` (genes, lineage, species id, version) and `ShowcasePayload` (the full grown structure).
- Base64url encoding in the URL fragment (`#c=…` for a cutting, `#v=…` for a view).
- Format version byte plus a checksum (CRC32) on every payload; reject corrupt links clearly instead of crashing.
- Compression for showcase payloads; target ≤ 2 KB for a mature plant.
- **Tests:** round-trips, corruption detection, old-version handling, size budgets (a cutting should be < 200 characters).
- Test the showcase budget on the `largest` fixture. If 2 KB can't be met by tighter packing, propose a lower `maxNodes` (a species change) in the PR rather than raising the budget.

### Task 1E: Save, time, and offline catch-up
**Owns:** `src/save/`

- localStorage save and load with a version number and a migration hook.
- Generate the player id on first launch.
- Offline catch-up: on load, simulate the time elapsed since last seen in bounded chunks, using `sim.tick` via the contract (mocked in tests).
- Dev controls: time multiplier, "skip 6 hours", reset save.
- Handle a clock that moves backwards (do nothing rather than break).

### Task 1F: App shell, UI, and PWA
**Owns:** `src/ui/`, `public/`

- Windowsill screen: 3–5 pot slots (locked and unlocked), a light gradient across the sill.
- Plant close-up view with action controls: water, move toward or away from light, rotate, prune mode (click a stem), repot.
- Dialogs: "Plant this cutting from Sam's …?", share sheet (copy link, download PNG), ancestry panel ("great-grandchild of …").
- Uses stub or fixture plants and a placeholder canvas until integration.
- PWA: manifest, icons, a service worker for offline play, and an install prompt.
- Mobile-first layout; it must feel good on a phone.

---

## Phase 2: Integration and features (parallel: four agents)

### Task 2A: Game loop integration *(start first; the others rebase onto it)*
**Owns:** `src/app/`

- Wire sim, render, save, and UI together: load save → catch up → render loop → actions → autosave.
- Starter flow: a first-time player gets one plant with random genes.
- Prune via the renderer's hit-testing.

### Task 2B: Sharing flows
- Take a cutting → generate a link → copy or share (Web Share API on phones).
- Open a `#c=` link → validate → prompt → plant it in a free pot (or explain that no pot is free).
- Live view link (`#v=`): a read-only view of a friend's plant with a "take a cutting" button.
- PNG snapshot export of one plant or the whole windowsill.
- Ancestry panel populated from lineage.

### Task 2C: Progression
- Pot slots unlock over time or with milestones (first cutting, first flower, and so on).
- A flowering moment with special visuals.
- A mutation reveal when a cutting rolls something rare.

### Task 2D: End-to-end tests
- Playwright: first launch, care actions, reload with elapsed time, take a cutting, open the link in a fresh browser profile, view link, PNG export.

---

## Phase 3: Tuning and polish (parallel)

### Task 3A: Balance and pacing
- A headless script that simulates a week of play under different care patterns (attentive, busy, neglectful, weekend away).
- Tune so that: there's visible growth every few hours, maturity takes about a week, flowering is achievable but rare, and a busy weekend never ruins a plant.

### Task 3B: Feel and polish
- Sound (optional), a satisfying watering animation, juicy prune feedback, accessibility (contrast, reduced motion, keyboard), copy and tone.

---

## Out of scope for v1 (recorded so the design leaves room)

Day/night light cycle, server and accounts (from existing player ids), visiting friends' windowsills, descendant counts, push notifications, tamper-proof links, more species, breeding, hardiness traits, events and pests, fertilizer and misting, watering a friend's plant.
