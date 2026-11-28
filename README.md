# Atlas Worlds
A spatial composition workbench in the Superior MI Atlas ecosystem. Create terrain, place published Atlas artwork, capture reusable spatial assemblies, preview their placement and commit reviewed changes.

[Open Atlas Worlds](https://superior-mi-labs.github.io/Atlas-Worlds/) (available after qualified Pages deployment).

This initial workbench imports the qualified Hex World engine at an exact commit in engine-lock.json. The full original builder is also served under engine/ as a reference application; no copied engine implementation is maintained here. Read [architecture and scope](docs/ARCHITECTURE.md).

## Develop locally
Run `python3 scripts/setup_engine.py` to check out the exact public dependency. Serve the repository root with `python3 -m http.server 8000`, then open http://localhost:8000. Node 22: `node --test tests/*.test.mjs`. Browser QA: install Playwright/Chromium, start the server, run `python3 tests/browser.py`. The separate actual Atlas test requires network access. No API key or server is needed for the workbench.

## Status
Prototype: native smi-hex-prefab/1 import/export, local assembly session, pinned static Atlas sprite placement, multi-cell terrain commands and bounded native world reopen. Publication into the Atlas catalog, nested assemblies, rich material payloads, arbitrary geometry, navigation and AI service integration are not yet implemented. Export files are not automatically published content.

## Independent terrain experiment
[Terrain laboratory](https://superior-mi-labs.github.io/Atlas-Worlds/terrain.html) tests sparse scalar volumes, continuous region overlap and add/carve brushes. It is separate from the native hex assembly prototype; no new production save format or Atlas texture integration yet.
