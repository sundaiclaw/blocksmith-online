import express from 'express';
import { createServer } from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const app = express();
const port = Number(process.env.PORT || 8080);

app.use(express.json({ limit: '1mb' }));
app.use(express.static(distDir));

const WORLD_SIZE = 16;
const HEIGHT_LIMIT = 8;
const blocks = new Map();
const players = new Map();

function key(x, y, z) {
  return `${x},${y},${z}`;
}

function setBlock(block) {
  blocks.set(key(block.x, block.y, block.z), block);
}

function removeBlock(block) {
  blocks.delete(key(block.x, block.y, block.z));
}

function createInitialWorld() {
  if (blocks.size) return;
  for (let x = 0; x < WORLD_SIZE; x += 1) {
    for (let z = 0; z < WORLD_SIZE; z += 1) {
      const height = Math.max(0, Math.min(4, Math.round(2 + Math.sin(x * 0.55) + Math.cos(z * 0.45))));
      for (let y = 0; y <= height; y += 1) {
        const top = y === height;
        setBlock({ x, y, z, type: top ? 'grass' : y >= height - 1 ? 'dirt' : 'stone' });
      }
    }
  }
  [
    { x: 6, y: 4, z: 6, type: 'glow' },
    { x: 10, y: 4, z: 9, type: 'wood' },
    { x: 10, y: 5, z: 9, type: 'wood' },
  ].forEach(setBlock);
}

createInitialWorld();

function snapshotPlayers() {
  return Array.from(players.entries()).map(([id, player]) => ({ id, ...player }));
}

function broadcast(wss, payload) {
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) client.send(message);
  });
}

async function generateBlueprint(prompt) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL;
  const baseUrl = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';

  if (!apiKey || !model) {
    throw new Error('OpenRouter env is missing.');
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      max_tokens: 900,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are the AI architect for a multiplayer voxel sandbox. Return compact valid JSON only with keys: title, summary, footprint, palette, steps, tip. palette and steps must be arrays of short strings. Keep steps actionable for a small browser-block build.',
        },
        {
          role: 'user',
          content: `Create a build blueprint for this prompt: ${prompt}`,
        },
      ],
    }),
  });

  const json = await response.json();
  if (!response.ok) {
    throw new Error(json?.error?.message || 'Architect request failed.');
  }

  const content = json?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Architect returned no content.');
  }

  return JSON.parse(content);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, players: players.size, blocks: blocks.size });
});

app.post('/api/architect', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  if (prompt.length < 10) {
    return res.status(400).json({ error: 'Give the architect a more detailed prompt.' });
  }
  try {
    const result = await generateBlueprint(prompt);
    return res.json({ model: process.env.OPENROUTER_MODEL, result });
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Architect failed.' });
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(distDir, 'index.html'));
});

const server = createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (socket) => {
  const clientId = crypto.randomUUID();
  players.set(clientId, {
    position: { x: 8, y: 5.2, z: 12 },
    color: '#38bdf8',
  });

  socket.send(
    JSON.stringify({
      type: 'welcome',
      clientId,
      world: { blocks: Array.from(blocks.values()) },
      players: snapshotPlayers(),
    }),
  );
  broadcast(wss, { type: 'players', players: snapshotPlayers() });

  socket.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());
      if (payload.type === 'playerMove') {
        const player = players.get(clientId);
        if (!player) return;
        player.position = payload.position;
        broadcast(wss, { type: 'players', players: snapshotPlayers() });
      }
      if (payload.type === 'placeBlock') {
        const block = payload.block;
        if (typeof block?.x !== 'number' || typeof block?.y !== 'number' || typeof block?.z !== 'number') return;
        if (block.y < 0 || block.y > HEIGHT_LIMIT) return;
        setBlock({ x: Math.round(block.x), y: Math.round(block.y), z: Math.round(block.z), type: block.type || 'wood' });
        broadcast(wss, { type: 'blockPlaced', block: { x: Math.round(block.x), y: Math.round(block.y), z: Math.round(block.z), type: block.type || 'wood' } });
      }
      if (payload.type === 'removeBlock') {
        const block = payload.block;
        if (typeof block?.x !== 'number' || typeof block?.y !== 'number' || typeof block?.z !== 'number') return;
        removeBlock({ x: Math.round(block.x), y: Math.round(block.y), z: Math.round(block.z) });
        broadcast(wss, { type: 'blockRemoved', block: { x: Math.round(block.x), y: Math.round(block.y), z: Math.round(block.z) } });
      }
    } catch {
      // ignore malformed packets
    }
  });

  socket.on('close', () => {
    players.delete(clientId);
    broadcast(wss, { type: 'players', players: snapshotPlayers() });
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Blocksmith Online listening on ${port}`);
});
