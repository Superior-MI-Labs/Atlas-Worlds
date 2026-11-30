# Atlas Worlds roadmap

Goal: AI-native world creation for isometric sprite-based games. Visual Atlas is the content authority; Worlds owns semantic composition, geometry, instance state, gameplay projections, validation and export. The Browser Extension owns local AI/provider permissions and routing; OpenAI Plugin owns authenticated remote caller/gateway. Do not duplicate those systems.

## Established experimental foundations
- Shared terrain renderer and exact Atlas asset resolution; open-surface heightfield versus volumetric comparison, independent material mask, locked game cameras.
- Semantic regions and dependent populations, explicit structures, room templates and joined doorway anchors, square/hex gameplay projections.
- Revision-bound edit batches, manual viewport commands, explicit preview/commit, undo/redo, AI request/reply. Local Ollama is a temporary optional test adapter.
These are prototypes, not proof of production visual or navigation quality.

## Phase 5 — creator workflow (current)
- One hierarchy derived from canonical scene records, contextual inspector, visible preview controls, portable project save/open with bounded history.
- Extend direct selection and transform, intentional composition tools, consistent asset/assembly browsing, import/export and error recovery. Avoid separate manual and AI state.
- Gate: create, inspect, modify, cancel, undo, save, reopen and export a complete woodland/inn scene without rewriting the full manifest; browser tests plus human review.

## Phase 6 — visual and structural fidelity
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
Periodically review [Browser Extension #22](https://github.com/Superior-MI-Labs/Browser-Extension/issues/22) and [OpenAI Plugin #2](https://github.com/Superior-MI-Labs/OpenAI-Plugin/issues/2). Reuse qualified transport when authenticated document exchange is available; no unsafe workaround or speculative capability. Keep external AI request/reply usable meanwhile. Release gates: exact-head unit/build/browser qualification and main deployment. No schedule or performance target is promised before evidence.
