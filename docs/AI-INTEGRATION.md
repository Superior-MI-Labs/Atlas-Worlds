# AI integration boundary

Atlas Worlds owns the world manifest, edit evaluator, asset qualification, visual preview and explicit user commit. No model or remote caller owns world state. The portable request/response contract is the existing atlas-worlds-study-ai-request/1 packet and atlas-worlds-study-edits/1 batch. It is not a new bridge protocol.

## Current working paths
- Public site: explicitly export a request, submit it to a chosen AI, import its JSON reply or paste it and choose Preview AI reply. The original request snapshot binds the scene revision, session and exact permitted assets; a changed revision invalidates it. Manual editing is a distinct, intentionally author-controlled input path.
- Local development: optional standalone Ollama adapter, loopback only; same request and response validation. Intended as a fallback/test adapter, not a second shared provider service.
- Both paths: preview, explicit Apply or Cancel; no automatic commit. Response limit 256 KiB.

## Cross-project coordination
Browser Extension v0.4.2 at f7295ed839c3c04f842e5c23a78db8a7f3a9cc00 supports explicitly approved registered extension adapters, ai.generate text input 1000 UTF-16 code units, output 8000, not arbitrary web origins. OpenAI Plugin at 1dcf52d8c3f527c2d0a7593c37fea250196b44c9 has a qualified local MCP diagnostic and an echo-only gateway pilot. Authenticated remote browser transport is not live. The structured world request cannot safely fit the current text capability; do not fragment it, overload echo or bypass identity checks.

- https://github.com/Superior-MI-Labs/Browser-Extension/issues/22
- https://github.com/Superior-MI-Labs/OpenAI-Plugin/issues/2#issuecomment-7271662399

Proposed future integration: a reviewed bounded document exchange through the registered application adapter and existing gateway, after authenticated echo qualification. Extension owns local permission, provider routing and revocation; plugin owns authenticated remote caller/session; Worlds owns the content contract. Require explicit context disclosure, negotiated request/response limits, request correlation, cancellation, revocation and no automatic retry. No new capability ID, web origin trust, endpoint or wire format is assumed. First pilot returns a proposal only. Do not send private scene data through the current diagnostic or echo pilot.

Qualification will require actual approved application identity, genuine provider/gateway interoperability, wrong-session and revoked-link rejection, cancellation, oversized/malformed replies, exact asset allowlist enforcement and user-reviewed commit. Until then file handoff remains the public workflow.
