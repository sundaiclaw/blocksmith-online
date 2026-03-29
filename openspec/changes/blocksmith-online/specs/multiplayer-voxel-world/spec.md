## ADDED Requirements

### Requirement: Shared voxel world
The system MUST present a multiplayer voxel world that multiple players can join through one server.

#### Scenario: Connect multiple players
- **WHEN** two or more users open the app
- **THEN** they join the same world state
- **AND** player positions are synchronized through the server

### Requirement: Block placement and removal
The system MUST allow users to place and remove blocks and broadcast those edits to connected players.

#### Scenario: Edit world blocks
- **WHEN** a player places or removes a block
- **THEN** the server updates world state
- **AND** the change appears for other connected players

### Requirement: AI architect guidance
The system MUST provide an in-product AI feature that helps users build inside the voxel world.

#### Scenario: Generate a build plan
- **WHEN** the user enters a build prompt
- **THEN** the system returns a structured blueprint or build plan
- **AND** the UI presents it in a readable, actionable format
