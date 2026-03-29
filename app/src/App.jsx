import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

const SAMPLE_PROMPT = 'Design a small hilltop watchtower with a wood base, stone core, ladder shaft, and torch ring.';
const MOVE_SPEED = 5;
const PLAYER_HEIGHT = 1.7;

function App() {
  const mountRef = useRef(null);
  const wsRef = useRef(null);
  const stateRef = useRef({
    pointerLocked: false,
    yaw: 0,
    pitch: -0.35,
    keys: { w: false, a: false, s: false, d: false, space: false, shift: false },
    selectedFace: null,
    selectedBlock: null,
    lastPlayerSend: 0,
  });
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const blocksRef = useRef(new Map());
  const remotePlayersRef = useRef(new Map());
  const playerPositionRef = useRef(new THREE.Vector3(8, 5.2, 12));
  const highlightRef = useRef(null);
  const groundPlaneRef = useRef(null);

  const [architectPrompt, setArchitectPrompt] = useState(SAMPLE_PROMPT);
  const [architectLoading, setArchitectLoading] = useState(false);
  const [architectError, setArchitectError] = useState('');
  const [blueprint, setBlueprint] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [playerCount, setPlayerCount] = useState(1);

  const controlsText = useMemo(
    () => [
      'Click the world to capture the mouse',
      'WASD to move',
      'Space / Shift to float up or down',
      'Q to remove the targeted block',
      'E to place a block on the targeted face',
    ],
    [],
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#87baf5');
    scene.fog = new THREE.Fog('#9dc9ff', 24, 58);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(72, mount.clientWidth / mount.clientHeight, 0.1, 200);
    camera.position.copy(playerPositionRef.current);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const hemi = new THREE.HemisphereLight('#dbeafe', '#183153', 1.45);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffffff', 1.1);
    sun.position.set(10, 18, 8);
    scene.add(sun);

    const grid = new THREE.GridHelper(32, 32, '#84cc16', '#1e293b');
    grid.position.y = 0.01;
    scene.add(grid);

    const highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
      new THREE.LineBasicMaterial({ color: '#f97316' }),
    );
    highlight.visible = false;
    scene.add(highlight);
    highlightRef.current = highlight;

    const groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(128, 128),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    groundPlane.rotateX(-Math.PI / 2);
    scene.add(groundPlane);
    groundPlaneRef.current = groundPlane;

    const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
    const materials = {
      grass: new THREE.MeshStandardMaterial({ color: '#65a30d' }),
      dirt: new THREE.MeshStandardMaterial({ color: '#854d0e' }),
      stone: new THREE.MeshStandardMaterial({ color: '#9ca3af' }),
      wood: new THREE.MeshStandardMaterial({ color: '#b45309' }),
      glow: new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#ca8a04', emissiveIntensity: 0.4 }),
      player: new THREE.MeshStandardMaterial({ color: '#38bdf8' }),
    };

    function getMaterial(type = 'grass') {
      return materials[type] || materials.grass;
    }

    function blockKey(x, y, z) {
      return `${x},${y},${z}`;
    }

    function upsertBlock(block) {
      const key = blockKey(block.x, block.y, block.z);
      let mesh = blocksRef.current.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(blockGeometry, getMaterial(block.type));
        mesh.position.set(block.x, block.y, block.z);
        mesh.userData = { block: { ...block } };
        scene.add(mesh);
        blocksRef.current.set(key, mesh);
      }
      mesh.material = getMaterial(block.type);
      mesh.position.set(block.x, block.y, block.z);
      mesh.userData.block = { ...block };
    }

    function removeBlock(block) {
      const key = blockKey(block.x, block.y, block.z);
      const mesh = blocksRef.current.get(key);
      if (!mesh) return;
      scene.remove(mesh);
      blocksRef.current.delete(key);
    }

    function syncWorld(blocks) {
      const incoming = new Set();
      blocks.forEach((block) => {
        incoming.add(blockKey(block.x, block.y, block.z));
        upsertBlock(block);
      });
      for (const [key, mesh] of blocksRef.current.entries()) {
        if (!incoming.has(key)) {
          scene.remove(mesh);
          blocksRef.current.delete(key);
        }
      }
    }

    function syncPlayers(players) {
      const incomingIds = new Set();
      players.forEach((player) => {
        incomingIds.add(player.id);
        if (player.id === wsRef.current?.clientId) return;
        let mesh = remotePlayersRef.current.get(player.id);
        if (!mesh) {
          mesh = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.7, 0.75), materials.player.clone());
          scene.add(mesh);
          remotePlayersRef.current.set(player.id, mesh);
        }
        mesh.position.set(player.position.x, player.position.y, player.position.z);
      });

      for (const [id, mesh] of remotePlayersRef.current.entries()) {
        if (!incomingIds.has(id)) {
          scene.remove(mesh);
          remotePlayersRef.current.delete(id);
        }
      }
      setPlayerCount(Math.max(1, players.length));
    }

    const raycaster = new THREE.Raycaster();
    const direction = new THREE.Vector3();
    const velocity = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const clock = new THREE.Clock();

    function updateSelection() {
      if (!cameraRef.current) return;
      raycaster.setFromCamera({ x: 0, y: 0 }, cameraRef.current);
      const intersects = raycaster.intersectObjects([...blocksRef.current.values()], false);
      if (!intersects.length) {
        stateRef.current.selectedBlock = null;
        stateRef.current.selectedFace = null;
        highlight.visible = false;
        return;
      }
      const hit = intersects[0];
      const block = hit.object.userData.block;
      stateRef.current.selectedBlock = block;
      stateRef.current.selectedFace = hit.face?.normal?.clone() || new THREE.Vector3(0, 1, 0);
      highlight.visible = true;
      highlight.position.set(block.x, block.y, block.z);
    }

    function sendPacket(payload) {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
      }
    }

    function tryPlaceOrRemove(mode) {
      const selectedBlock = stateRef.current.selectedBlock;
      if (!selectedBlock) return;
      if (mode === 'remove' && selectedBlock.y > 0) {
        sendPacket({ type: 'removeBlock', block: selectedBlock });
      }
      if (mode === 'place') {
        const normal = stateRef.current.selectedFace || new THREE.Vector3(0, 1, 0);
        const next = {
          x: selectedBlock.x + Math.round(normal.x),
          y: selectedBlock.y + Math.round(normal.y),
          z: selectedBlock.z + Math.round(normal.z),
          type: 'wood',
        };
        if (next.y >= 0 && next.y <= 12) {
          sendPacket({ type: 'placeBlock', block: next });
        }
      }
    }

    function lockPointer() {
      renderer.domElement.requestPointerLock();
    }

    function onMouseDown() {
      if (!stateRef.current.pointerLocked) {
        lockPointer();
      }
    }

    function onPointerLockChange() {
      stateRef.current.pointerLocked = document.pointerLockElement === renderer.domElement;
    }

    function onMouseMove(event) {
      if (!stateRef.current.pointerLocked) return;
      stateRef.current.yaw -= event.movementX * 0.0024;
      stateRef.current.pitch -= event.movementY * 0.0024;
      stateRef.current.pitch = Math.max(-1.45, Math.min(1.45, stateRef.current.pitch));
    }

    function onKey(event, value) {
      const key = event.key.toLowerCase();
      if (key in stateRef.current.keys) {
        stateRef.current.keys[key] = value;
      }
      if (value) {
        if (key === 'q') tryPlaceOrRemove('remove');
        if (key === 'e') tryPlaceOrRemove('place');
      }
    }

    renderer.domElement.addEventListener('mousedown', onMouseDown);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('keydown', (event) => onKey(event, true));
    document.addEventListener('keyup', (event) => onKey(event, false));

    const animate = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const state = stateRef.current;
      const camera = cameraRef.current;
      if (!camera) return;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = state.yaw;
      camera.rotation.x = state.pitch;
      camera.getWorldDirection(direction);
      const flatForward = new THREE.Vector3(direction.x, 0, direction.z).normalize();
      const flatRight = new THREE.Vector3().crossVectors(flatForward, worldUp).normalize();
      velocity.set(0, 0, 0);
      if (state.keys.w) velocity.add(flatForward);
      if (state.keys.s) velocity.sub(flatForward);
      if (state.keys.d) velocity.sub(flatRight);
      if (state.keys.a) velocity.add(flatRight);
      if (state.keys.space) velocity.y += 1;
      if (state.keys.shift) velocity.y -= 1;
      if (velocity.lengthSq() > 0) {
        velocity.normalize().multiplyScalar(MOVE_SPEED * dt);
        playerPositionRef.current.add(velocity);
        playerPositionRef.current.y = Math.max(2.2, Math.min(10, playerPositionRef.current.y));
        camera.position.copy(playerPositionRef.current);
      }

      if (performance.now() - state.lastPlayerSend > 60) {
        sendPacket({
          type: 'playerMove',
          position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        });
        state.lastPlayerSend = performance.now();
      }

      updateSelection();
      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    };
    animate();

    const wsProtocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${wsProtocol}://${window.location.host}`);
    wsRef.current = ws;
    ws.addEventListener('open', () => setConnectionStatus('live'));
    ws.addEventListener('close', () => setConnectionStatus('offline'));
    ws.addEventListener('message', (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type === 'welcome') {
        ws.clientId = payload.clientId;
        syncWorld(payload.world.blocks);
        syncPlayers(payload.players);
      }
      if (payload.type === 'worldSnapshot') syncWorld(payload.blocks);
      if (payload.type === 'blockPlaced') upsertBlock(payload.block);
      if (payload.type === 'blockRemoved') removeBlock(payload.block);
      if (payload.type === 'players') syncPlayers(payload.players);
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!rendererRef.current || !cameraRef.current) return;
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      rendererRef.current.setSize(width, height);
      cameraRef.current.aspect = width / height;
      cameraRef.current.updateProjectionMatrix();
    });
    resizeObserver.observe(mount);

    return () => {
      resizeObserver.disconnect();
      ws.close();
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onMouseMove);
      renderer.dispose();
      mount.innerHTML = '';
    };
  }, []);

  async function handleArchitectSubmit(event) {
    event.preventDefault();
    setArchitectLoading(true);
    setArchitectError('');
    try {
      const response = await fetch('/api/architect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: architectPrompt }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Architect failed.');
      setBlueprint(payload.result);
    } catch (error) {
      setArchitectError(error.message || 'Architect failed.');
    } finally {
      setArchitectLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="side-panel">
        <div>
          <span className="eyebrow">Multiplayer voxel sandbox</span>
          <h1>Blocksmith Online</h1>
          <p>
            Minecraft-like browser world, server-authoritative block sync, and an AI architect that turns prompts into build plans.
          </p>
        </div>

        <div className="status-row">
          <div className={`status-pill ${connectionStatus}`}>{connectionStatus}</div>
          <div className="player-pill">players: {playerCount}</div>
        </div>

        <div className="card">
          <h2>Controls</h2>
          <ul>
            {controlsText.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <form className="card architect-card" onSubmit={handleArchitectSubmit}>
          <div className="section-head">
            <h2>AI Architect</h2>
            <button type="button" className="ghost" onClick={() => setArchitectPrompt(SAMPLE_PROMPT)}>
              Sample
            </button>
          </div>
          <textarea
            rows={6}
            value={architectPrompt}
            onChange={(event) => setArchitectPrompt(event.target.value)}
            placeholder="Describe a build, biome, tower, village, or landmark…"
          />
          <button type="submit" disabled={architectLoading}>
            {architectLoading ? 'Drafting…' : 'Generate blueprint'}
          </button>
          {architectError ? <div className="error-box">{architectError}</div> : null}
        </form>

        <div className="card blueprint-card">
          <h2>Blueprint</h2>
          {!blueprint ? (
            <p className="muted">Ask the architect for a tower, gate, bridge, or biome sculpture.</p>
          ) : (
            <>
              <p className="summary"><strong>{blueprint.title}</strong> — {blueprint.summary}</p>
              <p><strong>Footprint:</strong> {blueprint.footprint}</p>
              <p><strong>Palette:</strong> {blueprint.palette.join(', ')}</p>
              <ol>
                {blueprint.steps.map((step, index) => (
                  <li key={`${step.slice(0, 16)}-${index}`}>{step}</li>
                ))}
              </ol>
              <p className="muted"><strong>Tip:</strong> {blueprint.tip}</p>
            </>
          )}
        </div>
      </aside>

      <main className="world-shell">
        <div ref={mountRef} className="world-canvas" />
        <div className="crosshair">+</div>
      </main>
    </div>
  );
}

export default App;
