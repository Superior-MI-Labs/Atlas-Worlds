# Atlas Worlds
A paint-first world creation application for humans and AI. Build reusable, explorable environments from Atlas content. Independent continuous right-handed Z-up spatial foundation (X/Y ground plane); an isometric view is a camera choice.

[Open Atlas Worlds](https://superior-mi-labs.github.io/Atlas-Worlds/)

## Development
Requires Node 22.12+.
```sh
npm ci
npm run dev
npm test
npm run build
```
See [architecture and roadmap](docs/ARCHITECTURE.md).

The first release is a bounded volumetric sculpting pilot: add, carve, smooth or flatten solid terrain, adjust brush size, strength and softness, navigate, cancel, undo and redo, and save or reopen the bounded terrain. The derived surface uses shared field-gradient normals and invocation-local sample caching; procedural diagnostic colors are not published Atlas materials. No assembly import/publication, natural-language service, collision, or large-world streaming yet.

Current scene format: versioned Z-up physical dimensions and sparse geometry/material/placement state, with explicit migration of earlier Y-up files. No Atlas-native assembly publication yet.

See the [development roadmap](docs/ROADMAP.md) and [AI integration boundary](docs/AI-INTEGRATION.md). The composition workspace supports explicit portable project files with committed scene and bounded history; old AI requests are invalid on reopen.
