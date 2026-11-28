# Atlas Worlds — independent foundation
## Purpose
A creative application for constructing, exploring and publishing reusable environments. Humans and AI eventually invoke the same typed operations. Atlas owns reusable content identity, definitions, versioning, dependencies and qualification. Worlds owns physical composition and live world state. No gameplay rules or mandatory interaction grid.

## Decisions
- Coordinates: Cartesian XYZ, meters, Y up. Orthographic camera is presentation only.
- Terrain: a sampled implicit scalar field (negative solid, positive empty); sparse edited sample blocks over an analytic initial field. Sample spacing is explicit, fixed per world, independent of brush size and camera. A sample belongs to one global block, not each mesh chunk touching it. Render chunks own cubes, never authored identity. All adjacent chunks evaluate the same boundary samples.
- Meshing: deterministic marching tetrahedra with a common face diagonal and outward winding. Meshes are derived caches, not saved content. Dirty sample edits invalidate all incident chunks. Extraction is bounded, not a production streaming system or exact metric signed-distance field. Field-gradient normals provide continuous shading across chunk boundaries.
- Commands: a single TerrainWorld owns committed field, stroke proposal, bounded history and apply/cancel/undo/redo. UI sends physical brush centers and radius. Preview queries the same field with the patch layered on it. One gesture becomes one history entry. No alternate AI mutation path.
- Renderer: Three.js (WebGL2) provides mesh rendering, ray picking and camera transforms; no custom graphics library. UI holds only transient camera/gesture/tool state and mesh cache. No framework required at this scale.
- Content: published definitions, authored assemblies, placed instances and live state are distinct. Plan shared Atlas resolver/SDK adoption as upstream contracts qualify. Do not create a new content catalog, generic executable manifest or duplicate asset SDK. No publication until a supported native spatial payload exists.
- Geometry comparison: heightfields are simple and fast but cannot represent arbitrary caves; polygon meshes suit authored buildings but not continuous volume carving. Sparse implicit volumes are the terrain choice; future objects remain independent spatial instances.

## First acceptance tests
Sculpt a hill, carve an interior void, cancel without changing the field, commit one stroke, undo and redo, and verify shared seam segments on adjacent chunks. Browser tests use real pointer input and check the rendered workspace. A closed finite terrain island makes boundaries and sides accessible; outermost samples remain empty. No terrain persistence or cross-world blending claimed in this slice.

## Sequence
1. Independent workspace, physical coordinates, renderer, sculpting commands, tests.
2. Brush falloff and strength, smooth/flatten, bounded region persistence; evaluate resolution and measured remesh performance.
3. Real Atlas surface materials and verified dependencies; paint independent material weights.
4. Atlas object placement/scatter, transforms and directional representations.
5. Capture/import spatial assemblies through coordinated versioned Atlas domain payloads. Preserve source identity, local transforms, dependency references, explicit bounds and void semantics; no render chunks in published records.
6. Landscape composition: translate/rotate compatible regions, resample onto shared physical lattice where needed, explicit overlap masks and preview. Blend compatible scalar fields (normalize physical distance scales or reinitialize when necessary), material weights and vegetation separately. Protect roads, entrances, caves, structures and water continuity; preserve deliberate hard joins. Blend is not blindly union or averaging arbitrary unrelated volumes. Bake a validated result or retain explicit immutable source refs; choose after pilot.
7. Qualify/publish reusable assemblies through Atlas, import into a fresh world.
8. Exploration/navigation, interactions and runtime permissions.
9. AI read/query/propose/apply using existing commands, with preview, conflict checking and authorization.
10. Streaming, levels of detail and large worlds after profiling.

No speculative empty packages or schemas. Current code implements phase 1 and a small portion of phase 2. Each new capability needs an executable end-to-end acceptance test.

## Phase 2: sculpting and local persistence
Brush settings are captured once per stroke. Add/carve preserve the existing volumetric min/max targets; strength interpolates scalar values, and soft edge tapers influence radially. Smooth samples a simultaneous six-neighbor average per dab, not an order-dependent in-place filter. Flatten uses a local horizontal plane at the first dab's elevation, retained even across a break in pointer contact. These are bounded field operations, not exact distance reinitialization or terrain erosion; smoothing can shrink thin features and flatten can alter cavities within its radius. The original transaction/history boundary remains the only editor mutation route. Local terrain snapshots contain a versioned analytic base ID, physical spacing and sorted sparse sample overrides. No mesh, runtime history or renderer data is serialized. The file is a local prototype save, not an Atlas spatial assembly contract. Restore validates all samples before replacing the current world and resets history. Files with unknown base, duplicate/boundary/nonfinite samples, unsupported values or excessive size are refused. No legacy import.

## Phase 2 qualification: derived surface quality
Choose interpolated scalar-field gradients over mesh-local vertex welding: chunk-local welding cannot guarantee shared boundary normals without stitching independently built meshes. Compute gradients with central differences (one-sided at the finite domain border), interpolate at the same zero crossings used for geometry, and normalize. Cache sample values and gradients only inside one extraction invocation; committed field and preview patch remain the sole data sources. A one-sample halo invalidates affected neighboring chunks conservatively. Normals are presentation approximations for a sampled implicit field, not collision or material data. Stationary gradients use a deterministic fallback. Regression tests count actual field reads against the previous eight reads per cube, compare shared normals before and after a halo-only edit, and preserve existing geometry/history tests. No persistent cache format or new user-facing tool.

Phase 3 dependency: Atlas's shared exact runtime resolver is being qualified upstream; Worlds must consume the approved published contract rather than introduce its own ZIP parser, catalog or asset registry. First material pilot must resolve a real authored surface representation by immutable identity, paint through existing composition history, restore its binding, and show seams without altering geometry. Do not infer a tiling material from arbitrary sprite tags or diagnostic colors. Inspect the actual published content contract before selecting the pilot.
