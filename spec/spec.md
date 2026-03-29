# Blocksmith Online

## OpenSpec change
blocksmith-online

## What it does
Blocksmith Online is a Minecraft-inspired multiplayer voxel sandbox for the browser. Players move around a shared 3D block world, place and remove voxels, and use an AI architect to generate build plans from prompts.

## Tech stack
- Vite client
- Node.js + Express server
- Three.js for rendering
- ws for multiplayer state sync
- OpenRouter free model for AI architect

## AI integration requirements
- Use OpenRouter env vars only
- Make a real model call in the main user flow
- Return a structured blueprint/build-plan response
- Render the AI output as a readable architect panel in the UI

## Demo flow
1. Open the app and join the shared voxel world.
2. Walk around with FPS controls.
3. Place/remove blocks.
4. Generate an AI build plan from a prompt.
5. Follow the blueprint inside the world.
