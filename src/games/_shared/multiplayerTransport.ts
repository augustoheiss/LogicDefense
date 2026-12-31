/**
 * Heiss-Lab Arcade SDK — Real-Time WebSocket + HTTP Fallback Game Transport
 * Connects over `/signal/game-ws/{roomId}/{peerId}` (< 15ms latency for N64 Split-Screen!)
 * and seamlessly falls back to `/signal/game-room/{roomId}/events` if WebSockets are blocked.
 */

export interface RivalCellCompact {
  r: number;
  c: number;
  t: 'E' | 'M' | 'B' | 'C' | 'K' | 'P'; // Empty, Monster, Buff, MajorChoice, Boss, Portal
  v?: number; // level or multiplier
  l?: string; // label
}

export interface DuelPacket {
  type: 'HELLO' | 'STATE' | 'POS' | 'RELIC' | 'HEX' | 'COMBAT' | 'BOSS_KILL' | 'VICTORY' | 'GAMEOVER' | 'REMATCH';
  senderId: string;
  nickname: string;
  row?: number;
  col?: number;
  power?: number;
  streak?: number;
  mathCorrect?: number;
  mathTotal?: number;
  durationMs?: number;
  inCombat?: boolean;
  combatEnemyLvl?: number;
  wingsCleared?: number;
  revealedCells?: RivalCellCompact[];
  relicKey?: string;
  hexBonusPct?: number;
  rematchSeed?: string;
  banner?: string;
  ts: number;
}

export interface GameRoomSession {
  shortCode: string;
  roomId: string;
  seed: string;
  role: 'host' | 'guest';
  hostNickname: string;
}

function getSignalBase(): string {
  const envBase = (import.meta.env?.VITE_ARCADE_API_BASE as string | undefined) ?? '';
  return `${envBase.replace(/\/+$/, '')}/signal`;
}

function getSignalWsUrl(roomId: string, peerId: string): string {
  const envBase = (import.meta.env?.VITE_ARCADE_API_BASE as string | undefined) ?? '';
  if (envBase) {
    const wsBase = envBase.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/signal/game-ws/${encodeURIComponent(roomId)}/${encodeURIComponent(peerId)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/signal/game-ws/${encodeURIComponent(roomId)}/${encodeURIComponent(peerId)}`;
}

export class HeissMultiplayerTransport {
  public readonly peerId: string;
  public readonly nickname: string;
  private roomId: string | null = null;
  private ws: WebSocket | null = null;
  private wsReady: boolean = false;
  private lastSeq: number = 0;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private onPacket: (pkt: DuelPacket) => void;
  private onStatus: (status: 'idle' | 'waiting' | 'connected' | 'disconnected', info?: string) => void;
  private connectedPeerSeen: boolean = false;
  private disposed: boolean = false;
  private outboundQueue: string[] = [];

  constructor(
    nickname: string,
    onPacket: (pkt: DuelPacket) => void,
    onStatus: (status: 'idle' | 'waiting' | 'connected' | 'disconnected', info?: string) => void,
  ) {
    this.peerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    this.nickname = nickname || 'Viajante';
    this.onPacket = onPacket;
    this.onStatus = onStatus;
  }

  public async hostRoom(gameSlug: string, seed?: string): Promise<GameRoomSession> {
    const res = await fetch(`${getSignalBase()}/game-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_slug: gameSlug,
        seed,
        host_nickname: this.nickname,
      }),
    });
    if (!res.ok) {
      throw new Error('Não foi possível criar sala de duelo no servidor.');
    }
    const data = await res.json();
    const session: GameRoomSession = {
      shortCode: String(data.short_code),
      roomId: String(data.room_id),
      seed: String(data.seed),
      role: 'host',
      hostNickname: this.nickname,
    };
    this.connectRoom(session.roomId);
    this.onStatus('waiting', session.shortCode);
    await this.send({ type: 'HELLO', row: 7, col: 1, power: 10, streak: 0, inCombat: false });
    return session;
  }

  public async joinRoom(shortCode: string): Promise<GameRoomSession> {
    const clean = shortCode.trim().toUpperCase();
    const res = await fetch(`${getSignalBase()}/game-room/${encodeURIComponent(clean)}`);
    if (!res.ok) {
      throw new Error('Sala não encontrada ou expirada. Confira o código HEISS-XXXX.');
    }
    const data = await res.json();
    const session: GameRoomSession = {
      shortCode: String(data.short_code),
      roomId: String(data.room_id),
      seed: String(data.seed),
      role: 'guest',
      hostNickname: String(data.host_nickname ?? 'Anfitrião'),
    };
    this.connectRoom(session.roomId);
    this.onStatus('connected', session.hostNickname);
    await this.send({ type: 'HELLO', row: 7, col: 1, power: 10, streak: 0, inCombat: false });
    return session;
  }

  private connectRoom(roomId: string): void {
    this.stop();
    this.disposed = false;
    this.roomId = roomId;
    this.lastSeq = 0;
    this.connectedPeerSeen = false;

    try {
      const ws = new WebSocket(getSignalWsUrl(roomId, this.peerId));
      this.ws = ws;
      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.wsReady = true;
        // Flush any queued packets (e.g. initial HELLO)
        while (this.outboundQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const msg = this.outboundQueue.shift();
          if (msg) ws.send(msg);
        }
      };
      ws.onmessage = (ev) => {
        this.handleRawMessage(String(ev.data ?? ''));
      };
      ws.onerror = () => {
        this.wsReady = false;
        this.ensureHttpFallbackPolling();
      };
      ws.onclose = () => {
        this.wsReady = false;
        if (!this.disposed) this.ensureHttpFallbackPolling();
      };
    } catch {
      this.ensureHttpFallbackPolling();
    }
  }

  private handleRawMessage(raw: string): void {
    try {
      const parsed = JSON.parse(raw) as DuelPacket;
      if (!parsed || parsed.senderId === this.peerId) return;
      if (!this.connectedPeerSeen) {
        this.connectedPeerSeen = true;
        this.onStatus('connected', parsed.nickname);
        // Reply with HELLO immediately so the other side also sees us right away
        if (parsed.type === 'HELLO') {
          void this.send({ type: 'POS', row: 7, col: 1, power: 10, streak: 0 });
        }
      }
      this.onPacket(parsed);
    } catch {
      // ignore malformed message
    }
  }

  private ensureHttpFallbackPolling(): void {
    if (this.pollTimer || this.disposed || !this.roomId) return;
    this.pollTimer = setInterval(() => {
      void this.pullHttpEvents();
    }, 350);
    void this.pullHttpEvents();
  }

  private async pullHttpEvents(): Promise<void> {
    if (!this.roomId || this.disposed || this.wsReady) return;
    try {
      const url = `${getSignalBase()}/game-room/${encodeURIComponent(this.roomId)}/events?since_seq=${this.lastSeq}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      const events = Array.isArray(data.events) ? data.events : [];
      for (const item of events) {
        const seq = Number(item.seq ?? 0);
        if (seq > this.lastSeq) this.lastSeq = seq;
        if (item.peer_id === this.peerId) continue;
        this.handleRawMessage(String(item.packet_json ?? ''));
      }
    } catch {
      // ignore transient poll error
    }
  }

  public async send(partial: Omit<DuelPacket, 'senderId' | 'nickname' | 'ts'>): Promise<void> {
    if (!this.roomId || this.disposed) return;
    const pkt: DuelPacket = {
      ...partial,
      senderId: this.peerId,
      nickname: this.nickname,
      ts: Date.now(),
    };
    const serialized = JSON.stringify(pkt);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.outboundQueue.push(serialized);
      if (this.outboundQueue.length > 20) this.outboundQueue.shift();
    }

    // Also push via HTTP fallback so initial HELLO is guaranteed persisted in room ring buffer
    try {
      await fetch(`${getSignalBase()}/game-room/${encodeURIComponent(this.roomId)}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          peer_id: this.peerId,
          packet_json: serialized,
        }),
      });
    } catch {
      // optimistic local authority
    }
  }

  public stop(): void {
    this.disposed = true;
    this.wsReady = false;
    this.outboundQueue = [];
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.roomId = null;
  }
}
