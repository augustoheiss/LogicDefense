/**
 * Logic Ascension PvP — Authoritative REST + WebSocket Client (`/signal/ascension-pvp/*`)
 */

import type { PvPPreset, PvPQuickPlayResponse, PvPRoomSummary, PvPTeam } from './pvpTypes';

function getPvPHttpBase(): string {
  const envBase = (import.meta.env?.VITE_ARCADE_API_BASE as string | undefined) ?? '';
  return `${envBase.replace(/\/+$/, '')}/signal/ascension-pvp`;
}

function getPvPWsUrl(
  roomId: string,
  peerId: string,
  nick: string,
  team: string,
  peerSecret?: string | null,
  hostToken?: string | null,
): string {
  const envBase = (import.meta.env?.VITE_ARCADE_API_BASE as string | undefined) ?? '';
  const params = new URLSearchParams({ nick, team });
  if (peerSecret) params.set('secret', peerSecret);
  if (hostToken) params.set('host_token', hostToken);
  const qs = params.toString();
  if (envBase) {
    const wsBase = envBase.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/signal/ascension-pvp/ws/${encodeURIComponent(roomId)}/${encodeURIComponent(peerId)}?${qs}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/signal/ascension-pvp/ws/${encodeURIComponent(roomId)}/${encodeURIComponent(peerId)}?${qs}`;
}

export async function createPvPRoom(opts: {
  hostNickname: string;
  preset: PvPPreset;
  fillBots: boolean;
  isPrivate?: boolean;
  durationSec: number;
}): Promise<PvPRoomSummary & { host_token: string }> {
  const res = await fetch(`${getPvPHttpBase()}/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      host_nickname: opts.hostNickname,
      preset: opts.preset,
      fill_bots: opts.fillBots,
      is_private: opts.isPrivate ?? true,
      duration_sec: opts.durationSec,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Servidor PvP indisponível.' }));
    throw new Error(String(err.detail ?? 'Não foi possível criar sala PvP.'));
  }
  return res.json();
}

export async function quickPlayPvP(opts: {
  nickname: string;
  fillBots: boolean;
  preset?: PvPPreset;
}): Promise<PvPQuickPlayResponse> {
  const res = await fetch(`${getPvPHttpBase()}/quickplay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nickname: opts.nickname,
      fill_bots: opts.fillBots,
      preset: opts.preset ?? '5v5',
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Servidor de Partida Rápida indisponível.' }));
    throw new Error(String(err.detail ?? 'Não foi possível encontrar partida online.'));
  }
  return res.json();
}

export async function resolvePvPRoom(shortCode: string): Promise<PvPRoomSummary> {
  const clean = shortCode.trim().toUpperCase();
  const res = await fetch(`${getPvPHttpBase()}/rooms/${encodeURIComponent(clean)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Sala não encontrada.' }));
    throw new Error(String(err.detail ?? 'Sala PvP não encontrada ou expirada.'));
  }
  return res.json();
}

export async function listOpenPvPRooms(): Promise<PvPRoomSummary[]> {
  try {
    const res = await fetch(`${getPvPHttpBase()}/rooms`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.rooms) ? (data.rooms as PvPRoomSummary[]) : [];
  } catch {
    return [];
  }
}

export interface PvPInputFrame {
  mr: number;
  mc: number;
  ar: number;
  ac: number;
  fire: boolean;
  dash: boolean;
  nova: boolean;
}

export class AscensionPvPClient {
  public peerId: string;
  private ws: WebSocket | null = null;
  private disposed = false;
  private seq = 0;
  private activeConn: {
    roomId: string;
    nickname: string;
    preferredTeam: 'auto' | 'solar' | 'obsidian';
    hostToken?: string | null;
  } | null = null;
  private peerSecret: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private visListener: (() => void) | null = null;
  private onMessage: (msg: Record<string, unknown>) => void;
  private onStatus: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void;

  constructor(
    onMessage: (msg: Record<string, unknown>) => void,
    onStatus: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void,
  ) {
    this.peerId = `u_${Math.random().toString(36).slice(2, 10)}`;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  private resolvePersistentPeerId(roomId: string): string {
    try {
      const key = `heiss_pvp_peer_${roomId}`;
      const existing = window.sessionStorage.getItem(key);
      if (existing && /^[A-Za-z0-9_-]{4,48}$/.test(existing)) {
        return existing;
      }
      const fresh = this.peerId || `u_${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(key, fresh);
      return fresh;
    } catch {
      return this.peerId;
    }
  }

  private loadPeerSecret(roomId: string): string | null {
    try {
      const existing = window.sessionStorage.getItem(`heiss_pvp_secret_${roomId}`);
      return existing && existing.length >= 8 ? existing : null;
    } catch {
      return null;
    }
  }

  private savePeerSecret(roomId: string, secret: string): void {
    this.peerSecret = secret;
    try {
      window.sessionStorage.setItem(`heiss_pvp_secret_${roomId}`, secret);
    } catch {
      // ignore storage quota errors
    }
  }

  public connect(
    roomId: string,
    nickname: string,
    preferredTeam: 'auto' | 'solar' | 'obsidian' = 'auto',
    hostToken?: string | null,
  ): void {
    this.disconnect();
    this.disposed = false;
    this.reconnectAttempts = 0;
    this.peerId = this.resolvePersistentPeerId(roomId);
    this.peerSecret = this.loadPeerSecret(roomId);
    this.activeConn = { roomId, nickname: nickname || 'Arqueiro', preferredTeam, hostToken: hostToken ?? null };

    // On mobile phones (e.g., switching to WhatsApp and back), resume socket immediately on tab return!
    const onVis = () => {
      if (document.visibilityState === 'visible' && !this.disposed && this.activeConn) {
        if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
          this.reconnectAttempts = 0;
          this.openSocket();
        }
      }
    };
    this.visListener = onVis;
    document.addEventListener('visibilitychange', onVis);

    this.openSocket();
  }

  private openSocket(): void {
    if (this.disposed || !this.activeConn) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const { roomId, nickname, preferredTeam, hostToken } = this.activeConn;
    this.onStatus('connecting');
    const url = getPvPWsUrl(roomId, this.peerId, nickname, preferredTeam, this.peerSecret, hostToken);
    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.reconnectAttempts = 0;
        this.onStatus('connected');
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object') {
            if (parsed.t === 'welcome' && typeof parsed.peerSecret === 'string' && parsed.peerSecret.length >= 8) {
              this.savePeerSecret(roomId, parsed.peerSecret);
            }
            this.onMessage(parsed);
          }
        } catch {
          // ignore malformed packet
        }
      };
      ws.onerror = () => {
        // Wait for onclose to decide whether to auto-reconnect or surface final error
      };
      ws.onclose = (ev) => {
        if (this.disposed) return;
        const fatal = ev.code === 4404 || ev.code === 4403 || ev.code === 4400;
        if (!fatal && this.reconnectAttempts < 4 && this.activeConn) {
          this.reconnectAttempts += 1;
          const delayMs = 600 * this.reconnectAttempts;
          this.reconnectTimer = setTimeout(() => {
            if (!this.disposed) this.openSocket();
          }, delayMs);
          return;
        }
        const reason =
          ev.code === 4404
            ? 'Sala encerrada ou não encontrada.'
            : ev.code === 4403
              ? 'Sala lotada.'
              : 'Desconectado da sala PvP.';
        this.onStatus('closed', reason);
      };
    } catch {
      this.onStatus('error', 'Não foi possível abrir WebSocket.');
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public sendLobbyConfig(cfg: {
    team?: PvPTeam | 'solar' | 'obsidian';
    preset?: PvPPreset;
    fillBots?: boolean;
    durationSec?: number;
  }): void {
    this.sendRaw({ op: 'lobby_cfg', ...cfg });
  }

  public sendStartMatch(): void {
    this.sendRaw({ op: 'start_match' });
  }

  public sendSceneReady(): void {
    this.sendRaw({ op: 'scene_ready' });
  }

  public sendInput(frame: PvPInputFrame): void {
    this.seq += 1;
    this.sendRaw({
      op: 'in',
      seq: this.seq,
      mr: Number(frame.mr.toFixed(2)),
      mc: Number(frame.mc.toFixed(2)),
      ar: Number(frame.ar.toFixed(2)),
      ac: Number(frame.ac.toFixed(2)),
      fire: frame.fire ? 1 : 0,
      dash: frame.dash ? 1 : 0,
      nova: frame.nova ? 1 : 0,
    });
  }

  public sendTouchAltar(altarId: string): void {
    this.sendRaw({ op: 'altar', id: altarId });
  }

  public sendMathAnswer(qid: string, choiceIdx: number): void {
    this.sendRaw({ op: 'ans', qid, i: choiceIdx });
  }

  public sendCancelMath(): void {
    this.sendRaw({ op: 'cancel_math' });
  }

  public sendPing(kind: 'protect' | 'center' | 'sacrifice' | 'core' | 'help' | 'gg'): void {
    this.sendRaw({ op: 'ping', kind });
  }

  public disconnect(): void {
    this.disposed = true;
    this.activeConn = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.visListener) {
      document.removeEventListener('visibilitychange', this.visListener);
      this.visListener = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
