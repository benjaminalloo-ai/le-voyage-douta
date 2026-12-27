import * as THREE from 'three';
import Peer, { type DataConnection } from 'peerjs';
import type { MiiConfig } from '../player/miiSystem';
import { buildMiiInstance, makeNameplate } from '../player/miiSystem';
import { bindHumanoidRig, animateHumanoid, type HumanoidRigRefs } from '../player/characterAnim';
import { createBlobShadow } from '../player/blobShadow';
import type { VoxelBlockRecord } from '../gameplay/saveManager';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';

export type MpRole = 'offline' | 'host' | 'guest';

export interface MpPlayerPacket {
  id: string;
  name: string;
  mii: MiiConfig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedNorm: number;
  swimming: boolean;
  toolKey: string | null;
  swinging: boolean;
  hp: number;
}

export type MpMessage =
  | { type: 'hello'; player: MpPlayerPacket }
  | {
      type: 'welcome';
      hostPlayer: MpPlayerPacket;
      world: { timeOfDay: number; season: string; weather: string };
      blocks: VoxelBlockRecord[];
      buildings: PlacedBuildingRecord[];
    }
  | { type: 'state'; player: MpPlayerPacket }
  | { type: 'block_place'; block: VoxelBlockRecord }
  | { type: 'block_break'; blockId: string }
  | { type: 'building_place'; rec: PlacedBuildingRecord }
  | { type: 'building_remove'; uid: string }
  | { type: 'chat'; fromId: string; fromName: string; text: string }
  | { type: 'leave'; id: string };

export interface RemoteAvatar {
  id: string;
  name: string;
  mii: MiiConfig;
  group: THREE.Group;
  model: THREE.Group | null;
  rig: HumanoidRigRefs | null;
  blobShadow: THREE.Mesh;
  toolSocket: THREE.Group;
  currentToolKey: string | null;
  targetPos: THREE.Vector3;
  targetYaw: number;
  speedNorm: number;
  swimming: boolean;
  swingTimer: number;
  lastSeen: number;
}

export interface MpCallbacks {
  getLocalPacket: () => MpPlayerPacket;
  getWorldSnapshot: () => {
    world: { timeOfDay: number; season: string; weather: string };
    blocks: VoxelBlockRecord[];
    buildings: PlacedBuildingRecord[];
  };
  onApplyWorldSnapshot: (msg: Extract<MpMessage, { type: 'welcome' }>) => void;
  onRemoteBlockPlace: (block: VoxelBlockRecord) => void;
  onRemoteBlockBreak: (blockId: string) => void;
  onRemoteBuildingPlace: (rec: PlacedBuildingRecord) => void;
  onRemoteBuildingRemove: (uid: string) => void;
  onChat: (fromName: string, text: string) => void;
  onStatusChange: (status: string, code: string | null, peerCount: number) => void;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return `OUTA-${out}`;
}

export function normalizeRoomCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('OUTA') && clean.length >= 8) {
    return `OUTA-${clean.slice(4, 8)}`;
  }
  if (clean.length === 4) return `OUTA-${clean}`;
  return clean.slice(0, 9);
}

/**
 * Peer-to-peer multiplayer manager using PeerJS (WebRTC DataChannel across devices/Internet)
 * WITH instant BroadcastChannel fallback for same-browser multi-tab sessions!
 * Zero backend server required — runs natively on GitHub Pages!
 */
export class MultiplayerManager {
  public role: MpRole = 'offline';
  public roomCode: string | null = null;
  public readonly localId = `p_${Date.now().toString(36)}_${Math.floor(Math.random() * 99999)}`;
  public readonly remotePlayers = new Map<string, RemoteAvatar>();
  public readonly group = new THREE.Group();

  private peer: Peer | null = null;
  private conns = new Map<string, DataConnection>();
  private bc: BroadcastChannel | null = null;
  private heroOutaProto: THREE.Object3D | null = null;
  private miiProto: THREE.Object3D | null = null;
  private toolProtos = new Map<string, THREE.Object3D>();
  private sendAccum = 0;
  private peerStatus = 'Hors ligne';

  constructor(
    scene: THREE.Scene,
    private cb: MpCallbacks
  ) {
    this.group.name = 'Multiplayer_Remote_Players';
    scene.add(this.group);
  }

  public setPrototypes(outaProto: THREE.Object3D | null, miiProto: THREE.Object3D | null): void {
    this.heroOutaProto = outaProto;
    this.miiProto = miiProto;
  }

  public registerTool(key: string, proto: THREE.Object3D): void {
    this.toolProtos.set(key, proto);
  }

  public getStatusLabel(): string {
    return this.peerStatus;
  }

  public getPeerCount(): number {
    return this.remotePlayers.size + 1;
  }

  private emitStatus(label: string): void {
    this.peerStatus = label;
    this.cb.onStatusChange(label, this.roomCode, this.getPeerCount());
  }

  private peerIdForCode(code: string): string {
    return `levoyagedouta-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  }

  public hostRoom(customCode?: string): string {
    this.disconnect();
    const code = customCode ? normalizeRoomCode(customCode) : makeRoomCode();
    this.role = 'host';
    this.roomCode = code;
    this.emitStatus(`Hébergement… (${code})`);

    // Instant local BroadcastChannel so two tabs on the same browser connect immediately!
    try {
      this.bc = new BroadcastChannel(`levoyagedouta-mp-${code}`);
      this.bc.onmessage = (ev) => this.handleMessage(ev.data as MpMessage, 'bc');
    } catch {
      // BroadcastChannel unavailable
    }

    // Real WebRTC P2P via PeerJS public signaling server (for phones, tablets, friends over Internet)
    try {
      const peer = new Peer(this.peerIdForCode(code), {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;
      peer.on('open', () => {
        this.emitStatus(`En ligne · Code ${code}`);
      });
      peer.on('connection', (conn) => {
        this.bindConnection(conn);
      });
      peer.on('error', () => {
        // Still playable over same-browser BroadcastChannel even if signaling server unreachable
        this.emitStatus(`Local/P2P · Code ${code}`);
      });
    } catch {
      this.emitStatus(`Local · Code ${code}`);
    }
    return code;
  }

  public joinRoom(rawCode: string): boolean {
    const code = normalizeRoomCode(rawCode);
    if (!code || code.length < 4) return false;
    this.disconnect();
    this.role = 'guest';
    this.roomCode = code;
    this.emitStatus(`Connexion à ${code}…`);

    // Same-browser BroadcastChannel (works immediately!)
    try {
      this.bc = new BroadcastChannel(`levoyagedouta-mp-${code}`);
      this.bc.onmessage = (ev) => this.handleMessage(ev.data as MpMessage, 'bc');
      this.bc.postMessage({ type: 'hello', player: this.cb.getLocalPacket() } as MpMessage);
    } catch {
      // Ignore
    }

    // Cross-device WebRTC P2P via PeerJS
    try {
      const peer = new Peer({
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;
      peer.on('open', () => {
        const conn = peer.connect(this.peerIdForCode(code), { reliable: true });
        this.bindConnection(conn);
      });
      peer.on('error', () => {
        if (this.remotePlayers.size === 0) {
          this.emitStatus(`Hôte local / en attente (${code})`);
        }
      });
    } catch {
      this.emitStatus(`Local · ${code}`);
    }
    return true;
  }

  private bindConnection(conn: DataConnection): void {
    conn.on('open', () => {
      this.conns.set(conn.peer, conn);
      if (this.role === 'guest') {
        conn.send({ type: 'hello', player: this.cb.getLocalPacket() } as MpMessage);
        this.emitStatus(`Connecté · ${this.roomCode}`);
      } else {
        this.emitStatus(`Hôte (${this.getPeerCount()} joueurs)`);
      }
    });
    conn.on('data', (data) => {
      this.handleMessage(data as MpMessage, conn.peer);
    });
    conn.on('close', () => {
      this.conns.delete(conn.peer);
      this.emitStatus(this.roomCode ? `En ligne · ${this.roomCode}` : 'Hors ligne');
    });
  }

  public broadcast(msg: MpMessage, excludePeerId?: string): void {
    if (this.role === 'offline') return;
    for (const [pid, conn] of this.conns.entries()) {
      if (pid === excludePeerId) continue;
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // Ignore send failure
        }
      }
    }
    if (this.bc && excludePeerId !== 'bc') {
      try {
        this.bc.postMessage(msg);
      } catch {
        // Ignore
      }
    }
  }

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 80);
    if (!clean) return;
    const p = this.cb.getLocalPacket();
    this.broadcast({ type: 'chat', fromId: p.id, fromName: p.name, text: clean });
    this.cb.onChat(p.name, clean);
  }

  private handleMessage(msg: MpMessage, fromTransport: string): void {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'hello') {
      if (msg.player.id === this.localId) return;
      this.upsertRemotePlayer(msg.player);
      if (this.role === 'host') {
        const snap = this.cb.getWorldSnapshot();
        const welcome: MpMessage = {
          type: 'welcome',
          hostPlayer: this.cb.getLocalPacket(),
          world: snap.world,
          blocks: snap.blocks,
          buildings: snap.buildings,
        };
        const conn = this.conns.get(fromTransport);
        if (conn && conn.open) conn.send(welcome);
        else this.bc?.postMessage(welcome);
      }
      this.emitStatus(`Connecté (${this.getPeerCount()} joueurs) · ${this.roomCode}`);
      return;
    }

    if (msg.type === 'welcome') {
      if (msg.hostPlayer.id === this.localId) return;
      this.upsertRemotePlayer(msg.hostPlayer);
      this.cb.onApplyWorldSnapshot(msg);
      this.emitStatus(`Connecté (${this.getPeerCount()} joueurs) · ${this.roomCode}`);
      return;
    }

    if (msg.type === 'state') {
      if (msg.player.id === this.localId) return;
      this.upsertRemotePlayer(msg.player);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'block_place') {
      this.cb.onRemoteBlockPlace(msg.block);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'block_break') {
      this.cb.onRemoteBlockBreak(msg.blockId);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'building_place') {
      this.cb.onRemoteBuildingPlace(msg.rec);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'building_remove') {
      this.cb.onRemoteBuildingRemove(msg.uid);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'chat') {
      if (msg.fromId === this.localId) return;
      this.cb.onChat(msg.fromName, msg.text);
      if (this.role === 'host') this.broadcast(msg, fromTransport);
      return;
    }

    if (msg.type === 'leave') {
      this.removeRemotePlayer(msg.id);
      this.emitStatus(this.roomCode ? `Connecté (${this.getPeerCount()} joueurs) · ${this.roomCode}` : 'Hors ligne');
    }
  }

  private shadowsEnabled = true;

  public setShadowsEnabled(on: boolean): void {
    this.shadowsEnabled = on;
    for (const av of this.remotePlayers.values()) {
      av.blobShadow.visible = !on;
      av.model?.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          c.castShadow = on;
          c.receiveShadow = on;
        }
      });
    }
  }

  private upsertRemotePlayer(p: MpPlayerPacket): void {
    let av = this.remotePlayers.get(p.id);
    if (!av) {
      const g = new THREE.Group();
      const toolSocket = new THREE.Group();
      let model: THREE.Group | null = null;
      let rig: HumanoidRigRefs | null = null;

      if (p.mii.mode === 'mii' && this.miiProto) {
        model = buildMiiInstance(this.miiProto, p.mii, this.shadowsEnabled);
        model.scale.setScalar(1.1);
        rig = bindHumanoidRig(model);
      } else if (this.heroOutaProto) {
        model = this.heroOutaProto.clone(true) as THREE.Group;
        model.scale.setScalar(1.06);
        rig = bindHumanoidRig(model);
      }
      if (model) {
        g.add(model);
        const hand = rig?.forearmL ?? rig?.armL;
        if (hand) {
          if (rig?.forearmL) toolSocket.position.set(-0.048, -0.258, 0.032);
          else toolSocket.position.set(-0.18, -0.49, -0.10);
          hand.add(toolSocket);
        }
      }
      const blobShadow = createBlobShadow(0.72, 0.88);
      blobShadow.visible = !this.shadowsEnabled;
      g.add(blobShadow);

      const plate = makeNameplate(p.name || 'Voyageur', '#8ef4ff', 'rgba(14, 34, 42, 0.80)');
      plate.position.y = 2.45;
      g.add(plate);
      g.position.set(p.x, p.y, p.z);
      this.group.add(g);

      av = {
        id: p.id,
        name: p.name,
        mii: p.mii,
        group: g,
        model,
        rig,
        blobShadow,
        toolSocket,
        currentToolKey: null,
        targetPos: new THREE.Vector3(p.x, p.y, p.z),
        targetYaw: p.yaw,
        speedNorm: p.speedNorm,
        swimming: p.swimming,
        swingTimer: 0,
        lastSeen: performance.now(),
      };
      this.remotePlayers.set(p.id, av);
    }

    av.targetPos.set(p.x, p.y, p.z);
    av.targetYaw = p.yaw;
    av.speedNorm = p.speedNorm;
    av.swimming = p.swimming;
    av.lastSeen = performance.now();
    if (p.swinging) av.swingTimer = 0.34;

    if (p.toolKey !== av.currentToolKey) {
      av.currentToolKey = p.toolKey;
      while (av.toolSocket.children.length > 0) av.toolSocket.remove(av.toolSocket.children[0]);
      if (p.toolKey && this.toolProtos.has(p.toolKey)) {
        const tc = this.toolProtos.get(p.toolKey)!.clone(true);
        tc.scale.setScalar(p.toolKey === 'tool_spear' ? 1.1 : 0.95);
        tc.rotation.set(0.65, -0.15, 0.3);
        av.toolSocket.add(tc);
      }
    }
  }

  private removeRemotePlayer(id: string): void {
    const av = this.remotePlayers.get(id);
    if (!av) return;
    this.group.remove(av.group);
    this.remotePlayers.delete(id);
  }

  public update(dt: number, elapsed: number): void {
    if (this.role === 'offline') return;

    // Broadcast local player state at ~12 Hz
    this.sendAccum += dt;
    if (this.sendAccum >= 0.085) {
      this.sendAccum = 0;
      this.broadcast({ type: 'state', player: this.cb.getLocalPacket() });
    }

    // Smoothly interpolate & animate remote players with real elbow/knee/torso kinematics
    const now = performance.now();
    for (const [id, av] of this.remotePlayers.entries()) {
      if (now - av.lastSeen > 12000) {
        this.removeRemotePlayer(id);
        this.emitStatus(this.roomCode ? `En ligne (${this.getPeerCount()} j.) · ${this.roomCode}` : 'Hors ligne');
        continue;
      }
      av.group.position.lerp(av.targetPos, Math.min(1, dt * 10));
      let dy = av.targetYaw - av.group.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      av.group.rotation.y += dy * Math.min(1, dt * 10);

      let swingProgress = 0;
      if (av.swingTimer > 0) {
        av.swingTimer = Math.max(0, av.swingTimer - dt);
        swingProgress = 1.0 - av.swingTimer / 0.34;
      }
      if (av.rig) {
        animateHumanoid(av.rig, elapsed, {
          speedNorm: av.speedNorm,
          onGround: !av.swimming,
          swimming: av.swimming,
          swingProgress,
          hasTool: Boolean(av.currentToolKey),
        });
      }
    }
  }

  public disconnect(): void {
    if (this.role !== 'offline') {
      try {
        this.broadcast({ type: 'leave', id: this.localId });
      } catch {
        // Ignore
      }
    }
    for (const c of this.conns.values()) {
      try { c.close(); } catch { /* ignore */ }
    }
    this.conns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    if (this.bc) {
      try { this.bc.close(); } catch { /* ignore */ }
      this.bc = null;
    }
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
    this.role = 'offline';
    this.roomCode = null;
    this.peerStatus = 'Hors ligne';
    this.cb.onStatusChange('Hors ligne', null, 1);
  }
}
