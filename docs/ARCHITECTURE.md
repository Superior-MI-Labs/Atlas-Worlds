# Atlas Worlds — first vertical slice
## Authority
Atlas Core owns published identity, concepts, visual representations, relationships, archive resolution and versioning. Atlas Worlds composes and instantiates spatial content. Game/application hosts own gameplay transactions and permissions. The current Hex World repository is the only implementation of its terrain, geometry, render, placement and edit contracts; engine-lock.json pins a qualified dependency. No second terrain model, catalog, command history or renderer. The reference editor remains available at engine/index.html.

## Chosen implementation
Compare (A) a complete fork of the existing editor with (B) a new thin assembly workbench using pinned engine modules. Choose B: preserve the old app and all its features, but expose a small composition workflow with explicit selection, review and capture. No changes to Hex World or Atlas source in this release. The static build checks out the engine at the exact SHA, includes its examples and vendored Atlas renderer and verifies the SHA. No unpinned remote module imports at runtime.

The first portable assembly is the existing smi-hex-prefab/1 payload, not a new competing schema. Its relative local offsets, physical grid, shapes and object bindings remain the canonical geometry payload. Capture explicit selected solid cells, not bounding-box contents. Refuse cell components or effects the existing payload cannot represent. Refuse unsupported sprite bindings instead of silently discarding dependencies. Publish-ready means a validated payload, not admission to the Atlas public catalog. Atlas's native spatial payload work must define pack ownership, explicit voids/requirements, dependency retention, and qualification before publishing these files as catalog records.

## Shared interface
app/commands.mjs is a narrow adapter over capturePrefab, planPrefab, makeEditPlan and applyEditPlan. Selection, camera and preview are ephemeral. User actions call the same proposal functions a later AI client can call. Proposals carry expected values, and apply rechecks the actual placement and original plan. One commit is one history entry. No automatic destructive replacement. The engine still defines collision and support; this initial slice conservatively protects occupied cells/effects, wet cells and unknown space, and does not claim full physical clearance evaluation.

## Initial product boundary
The workbench offers a bounded known region, existing hex-prism terrain and 2.5 ft vertex subdivisions; hex geometry is a first adapter, not the product identity. Explicit cell edits, selected cells, local reusable assemblies, camera rotation/pan/zoom, real Atlas static region selection and dependency-qualified import. Render uses existing GPU and projection. Unsupported animation/directional/interactive variants are excluded from the new simplified workflow; the reference editor retains them. A saved world is the native world snapshot; reusable assembly export is distinct. No recursive/nested spatial dependencies or live Atlas write access yet. Do not create a second Atlas asset database.

## Roadmap
1. Qualify capture/import/rotated placement, actual pinned Atlas dependency, undo/redo and exact world roundtrip.
2. Coordinate Atlas native spatial payloads and immutable provider adoption; publish/reload one actual assembly through the Atlas pipeline. Extend existing prefab contract to preserve materials, surface components, voids, dependencies and connectors rather than inventing redundant formats.
3. Add composition constraints and hierarchy, scene inspection, persistent storage and navigation/exploration through existing engine contracts.
4. Expose typed read/query/propose/apply tools for AI with host authorization and explicit conflict review. Never let imported content execute code.
5. Evaluate terrain representation and streaming with actual tavern/basement and large-region use cases.
