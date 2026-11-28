# Atlas Worlds
A paint-first world creation application for humans and AI. Build reusable, explorable environments from Atlas content. Independent continuous 3D spatial foundation; an isometric view is a camera choice.

[Open Atlas Worlds](https://superior-mi-labs.github.io/Atlas-Worlds/)

## Development
Requires Node 22.12+.
```sh
npm install
npm run dev
npm test
npm run build
```
See [architecture and roadmap](docs/ARCHITECTURE.md).

The first release is a bounded volumetric sculpting pilot: add or carve solid terrain, adjust brush radius, navigate, cancel, undo and redo. Procedural diagnostic surface colors are not published Atlas materials. No persistence, assembly import/publication, natural-language service, collision, or large-world streaming yet.
