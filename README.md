# Blocksmith Online

Blocksmith Online is a Minecraft-inspired browser sandbox with real client/server architecture. Multiple players join the same voxel world, place and remove blocks, and use an AI architect to generate build blueprints from natural-language prompts.

## What it does

- renders a shared 3D voxel world in the browser
- syncs player positions and block edits through a WebSocket server
- supports placing and removing blocks in real time
- includes an AI architect that turns prompts into compact build plans
- ships as one deployable client + server app

## How to Run (from zero)

### Prerequisites

- Node.js 22+
- an OpenRouter API key
- a free OpenRouter model name

### Setup

1. Clone the repo:
   ```bash
   git clone https://github.com/sundaiclaw/blocksmith-online.git
   ```
2. Enter the app directory:
   ```bash
   cd blocksmith-online/app
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Create an env file:
   ```bash
   cp .env.example .env
   ```
5. Set the env vars in `.env`:
   ```bash
   OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
   OPENROUTER_MODEL=arcee-ai/trinity-large-preview:free
   OPENROUTER_API_KEY=your_key_here
   PORT=8080
   ```
6. Start the app:
   ```bash
   npm run build
   npm run start
   ```
7. Open the local URL:
   ```
   http://localhost:8080
   ```

## Limitations / known gaps

- This is a sophisticated MVP, not a full Minecraft replacement.
- World persistence is in server memory rather than a permanent database.
- There is no inventory, survival loop, crafting, mobs, auth, or chunk streaming.
- The AI architect gives build plans, but it does not auto-place structures.

## Stack

- React
- Three.js
- Express
- ws (WebSocket server)
- OpenRouter chat completions
- Cloud Run
- OpenSpec + Fabro workflow

Build on Sundai Club on March 29, 2026  
Sundai Project: pending publish — blocked by expired Sundai/GitHub auth during automated API creation
