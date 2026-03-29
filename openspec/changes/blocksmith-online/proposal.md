## Why
A Minecraft-like sandbox is compelling, but to fit a modern AI-first Sundai project it needs more than block placement. The differentiator here is a shared online voxel world plus an AI architect that suggests build plans and generated structures from plain language.

## What Changes
- Add a client/server multiplayer voxel sandbox
- Add server-authoritative world state and player sync over WebSockets
- Add an AI architect panel that turns prompts into blueprint instructions
- Add simple persistence for placed/removed blocks during a running session

## Capabilities
- New spec: multiplayer-voxel-world

## Impact
Users get a browser-playable Minecraft-like sandbox with real networking and an AI-native creation loop.
