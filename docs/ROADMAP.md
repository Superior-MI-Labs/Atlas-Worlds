# Atlas Worlds roadmap

Goal: AI-native world creation for isometric sprite-based games. Visual Atlas is the content authority; Worlds owns semantic composition, geometry, instance state, gameplay projections, validation and export. The Browser Extension owns local AI/provider permissions and routing; OpenAI Plugin owns authenticated remote caller/gateway. Do not duplicate those systems.

## Established experimental foundations
- Shared terrain renderer and exact Atlas asset resolution; open-surface heightfield versus volumetric comparison, independent material mask, locked game cameras.
- Semantic regions and dependent populations, explicit structures, room templates and joined doorway anchors, square/hex gameplay projections.
- Revision-bound edit batches, manual viewport commands, explicit preview/commit, undo/redo, AI request/reply. Local Ollama is a temporary optional test adapter.
These are prototypes, not proof of production visual or navigation quality.

## Phase 5 — creator workflow (qualified prototype)
- Qualified: derived hierarchy and inspector (#32), direct selection and prop transforms (#33), unified exact artwork shelf, blank worlds and room placement (#34). All use existing scene commands; portable project save/open retains bounded history.
- Qualified and merged (#35): native polyline path drafting and population placement, offline interoperable planner fixture and explicit AI request discard.
- Qualified and merged (#36): structured room kit authoring and doorway snapping through shared doorway frames and the existing compiler.
- Qualified and merged (#37): structured path waypoint and population rule editing, authored-record change summary before commit.
- Qualified and deployed (#38): structured editing of existing room template doors and room instance references, validated scene-file import preview and manifest draft recovery.
- Qualified (#39): complete blank-to-woodland/inn creator workflow in production-bundle browser qualification, with exact synthetic Atlas archives, deterministic project and gameplay export roundtrip, and a separate nonblocking public Atlas artwork evidence check on main.
- Complete UI acceptance passed and deployed. Main public artwork evidence step completed; screenshot review remains distinct from functional qualification. Continue iterative visual/usability improvements without requiring operator approval for routine releases. Avoid separate manual and AI state.
- Gate: create, inspect, modify, cancel, undo, save, reopen and export a complete woodland/inn scene without rewriting the full manifest; browser tests plus human review.

## Phase 6 — visual and structural fidelity (current)
- First candidate: up to four additional exact terrain layers using the shared palette, ordered normalized blending, inward region feather and optional slope restriction. Paths retain priority; the independent raster and both mesh backends share authored weight evaluation.
- Architectural surface candidate: exact floor/wall/roof template materials, inherited by compiler parts (lintels use wall), shared six-surface budget and ordinary inspector/AI edits. Terrain and buildings reuse matching exact palette slots. No PBR or per-face materials yet.
- Generalize material fields and layer blends without coupling to vertex density; authored structure materials and directional sprite views, contact and occlusion diagnostics; doors, levels, stairs, attachment and assembly connections only when supported by spatial contracts.
- Gate: visually review actual Atlas scenes at locked game projection; validate collisions, passage clearance, structural support, sprite pivots and consistent scale. No diagnostic-only claim of production quality.

## Phase 7 — scale and performance
- Profile current scene preparation, extraction, rendering, asset decode, navigation and editing. Decide terrain backend using measured evidence, not preference. Heightfield for ordinary open ground is a candidate; keep true volumetric representation for required caves/overhangs only if justified.
- Introduce physical chunk extents, deterministic seeded locality, material/instance budgets, incremental invalidation and streaming. No global scene copy per brush dab. Preserve stable coordinate and asset identity contracts.
- Gate: compare identical reference scenes at growing sizes; publish triangle count, memory, frame-time and edit latency distributions, seam and cross-chunk regression results. Establish budgets from representative hardware.

## Phase 8 — reusable compositions and Atlas publication
- Reuse the Atlas versioned declarative payload/dependency resolver, not a second catalog. Support validated compositions, environment recipes and assemblies, exact dependency closure, previews, licenses and compatibility facts. Coordinate upstream contract before publication.
- Gate: publish, fetch exact pinned version, instantiate and roundtrip in a fresh workspace; reject incomplete/changed dependencies.

## Phase 9 — production consolidation and game export
- Select production terrain model based on Phase 6/7 evidence; migrate only supported legacy content with explicit compatibility and conversion checks. Unify proven authoring controls into one workspace.
- Export physical scene, exact artwork references, game projection and supported gameplay metadata. Qualify against a real downstream game consumer. Keep existing editor accessible until migration/export gates pass.

## Parallel integration dependency
Follow the operator-approved direction in [platform ADR 001](https://github.com/Superior-MI-Labs/.github/blob/main/docs/architecture/ADR-001-platform-capabilities.md) and [central checkpoint #2](https://github.com/Superior-MI-Labs/.github/issues/2). Public, account/cloud and live/local resource paths are distinct; Worlds owns local sessions and proposals. No implicit upload, cloud fallback, general executor or duplicate registry. The assigned offline fixture is `tests/fixtures/worlds-planner-v1.json` and `tests/interop-contract.test.mjs`; actual archive qualification remains the shared Atlas resolver and browser fixture. No new scene schema or remote grant. Periodically review [Browser Extension #22](https://github.com/Superior-MI-Labs/Browser-Extension/issues/22) and [OpenAI Plugin #2](https://github.com/Superior-MI-Labs/OpenAI-Plugin/issues/2). Reuse qualified transport when authenticated document exchange is available; no unsafe workaround or speculative capability. Keep external AI request/reply usable meanwhile. Release gates: exact-head unit/build/browser qualification and main deployment. No schedule or performance target is promised before evidence.
