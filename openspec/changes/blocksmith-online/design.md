## Context
The project must feel like a recognizable Minecraft-inspired sandbox while staying small enough to ship as a polished MVP. A server-authoritative architecture is required so clients share one world state instead of running isolated simulations.

## Goals
- Render a navigable 3D voxel world in the browser
- Sync player positions and block edits through a central WebSocket server
- Support place/remove actions with basic world persistence in server memory
- Add an AI architect that outputs concise block-by-block or layer-by-layer build plans

## Non-Goals
- Full chunk streaming, survival systems, mobs, crafting, inventory, auth, or permanent database persistence
- Pixel-perfect Minecraft parity

## Decisions
- Use Three.js on the client for rendering and camera controls
- Use Express + ws on the server for HTTP + WebSocket state sync
- Keep the voxel world compact and procedural to fit browser performance limits
- Use OpenRouter free models for the AI architect feature
- Serve client and server from one deployable app for Cloud Run simplicity

## Risks / Trade-offs
- Cloud Run is fine for MVP multiplayer but not ideal for massive always-on worlds
- Browser voxel rendering needs careful block culling to avoid drawing hidden faces
- AI architect output should be structured enough to render as a usable blueprint, not just prose
