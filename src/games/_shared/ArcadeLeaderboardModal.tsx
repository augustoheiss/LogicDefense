import { useEffect, useState } from 'react';
import {
  ArcadeGameSlug,
  ArcadeLeaderboardRow,
  ArcadeMode,
  fetchArcadeLeaderboard,
  loadLocalPassport,
  syncPassport,
} from './arcadeClient';

interface LocalFallbackRow {
  nickname: string;
  score: number;
  waveOrFloor: number;
  date: string;
}

interface ArcadeLeaderboardModalProps {
  open: boolean;
  gameSlug: ArcadeGameSlug;
  gameTitle: string;
  dailySeed?: string;
  localRows?: LocalFallbackRow[];
  formatScore?: (n: number) => string;
  onClose: () => void;
  onPassportUpdated?: (nickname: string, classroomCode: string | null) => void;
}

export function ArcadeLeaderboardModal({
  open,
  gameSlug,
  gameTitle,
  dailySeed,
  localRows = [],
  formatScore = (n) => n.toLocaleString('pt-BR'),
  onClose,
  onPassportUpdated,
}: ArcadeLeaderboardModalProps) {
  const existing = loadLocalPassport();
  const [tab, setTab] = useState<'daily' | 'classic' | 'classroom' | 'local'>('daily');
  const [nickname, setNickname] = useState(existing?.nickname ?? '');
  const [classroom, setClassroom] = useState(existing?.classroomCode ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [rows, setRows] = useState<ArcadeLeaderboardRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (!open || tab === 'local') return;
    let active = true;
    setLoading(true);

    const mode: ArcadeMode | 'all' =
      tab === 'daily' ? 'daily' : tab === 'classic' ? 'classic' : 'all';
    const classFilter = tab === 'classroom' ? classroom.trim().toUpperCase() || null : null;

    fetchArcadeLeaderboard(gameSlug, {
      mode,
      seed: tab === 'daily' ? dailySeed : undefined,
      classroomCode: classFilter,
      limit: 30,
    }).then((res) => {
      if (!active) return;
      setRows(res.entries);
      setOnline(res.online);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [open, tab, gameSlug, dailySeed, classroom]);

  if (!open) return null;

  const handleSavePassport = async () => {
    setSavingProfile(true);
    setProfileMsg(null);
    const res = await syncPassport({
      nickname: nickname.trim() || 'Viajante',
      classroomCode: classroom.trim() || null,
    });
    setSavingProfile(false);
    if (res.error) {
      setProfileMsg(`⚠️ ${res.error}`);
    } else {
      setNickname(res.passport.nickname);
      setClassroom(res.passport.classroomCode ?? '');
      setProfileMsg(res.online ? '✅ Passaporte salvo na nuvem!' : '💾 Salvo localmente (offline)');
      onPassportUpdated?.(res.passport.nickname, res.passport.classroomCode);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Placar ${gameTitle}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(3, 6, 16, 0.84)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 640,
          maxHeight: '88vh',
          overflowY: 'auto',
          background: 'linear-gradient(165deg, #0b1022 0%, #070914 100%)',
          border: '1px solid rgba(251, 191, 36, 0.35)',
          borderRadius: 16,
          boxShadow: '0 24px 80px rgba(0,0,0,0.85), 0 0 36px rgba(56,189,248,0.12)',
          padding: 22,
          color: '#e2e8f0',
          fontFamily: "'Inter', system-ui, sans-serif",
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.24em', color: '#fbbf24', textTransform: 'uppercase', fontWeight: 700 }}>
              HEISS-LAB ARCADE · SQLITE / TURSO CLOUD
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
              🏆 Placar — {gameTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(148,163,184,0.25)',
              color: '#cbd5e1',
              borderRadius: 8,
              padding: '6px 12px',
              cursor: 'pointer',
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        {/* Anonymous LGPD Passport Editor */}
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(56, 189, 248, 0.22)',
            borderRadius: 12,
            padding: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 11, color: '#7dd3fc', fontWeight: 700, marginBottom: 8 }}>
            🪪 Seu Passaporte Anônimo (Zero E-mail · LGPD Escolar)
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={20}
              placeholder="Seu apelido (ex.: Arqueiro7A)"
              style={{
                flex: '1 1 160px',
                background: '#050814',
                border: '1px solid #334155',
                borderRadius: 8,
                padding: '8px 10px',
                color: '#f8fafc',
                fontSize: 13,
              }}
            />
            <input
              type="text"
              value={classroom}
              onChange={(e) => setClassroom(e.target.value.toUpperCase())}
              maxLength={20}
              placeholder="Código Turma (ex.: TURMA-7A)"
              style={{
                flex: '1 1 150px',
                background: '#050814',
                border: '1px solid #334155',
                borderRadius: 8,
                padding: '8px 10px',
                color: '#fbbf24',
                fontSize: 13,
                textTransform: 'uppercase',
              }}
            />
            <button
              type="button"
              onClick={handleSavePassport}
              disabled={savingProfile}
              style={{
                background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                border: 'none',
                borderRadius: 8,
                padding: '8px 14px',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {savingProfile ? 'Salvando...' : 'Salvar Perfil'}
            </button>
          </div>
          {profileMsg && (
            <div style={{ marginTop: 6, fontSize: 11, color: profileMsg.startsWith('⚠️') ? '#fca5a5' : '#86efac' }}>
              {profileMsg}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
          {(
            [
              ['daily', '🌅 Oráculo Diário'],
              ['classic', '🌐 Global Clássico'],
              ['classroom', '🏫 Minha Turma'],
              ['local', '💻 Local (Offline)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: tab === id ? '1px solid #fbbf24' : '1px solid rgba(148,163,184,0.2)',
                background: tab === id ? 'rgba(251,191,36,0.16)' : 'rgba(15,23,42,0.55)',
                color: tab === id ? '#fde68a' : '#94a3b8',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Table body */}
        {tab === 'local' ? (
          localRows.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#64748b', fontSize: 13, padding: 24 }}>
              Nenhum recorde salvo neste navegador ainda.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {localRows.map((r, i) => (
                <div
                  key={`${r.nickname}-${i}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '38px 1fr 110px 64px 90px',
                    alignItems: 'center',
                    padding: '9px 12px',
                    borderRadius: 8,
                    background: i === 0 ? 'rgba(251,191,36,0.10)' : 'rgba(15,23,42,0.5)',
                    border: '1px solid rgba(148,163,184,0.12)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 800, color: i < 3 ? '#fbbf24' : '#64748b' }}>#{i + 1}</span>
                  <span style={{ fontWeight: 700, color: '#f1f5f9' }}>{r.nickname}</span>
                  <span style={{ fontWeight: 800, color: '#38bdf8' }}>{formatScore(r.score)}</span>
                  <span style={{ color: '#94a3b8', fontSize: 12 }}>Nv.{r.waveOrFloor}</span>
                  <span style={{ color: '#64748b', fontSize: 11, textAlign: 'right' }}>{r.date}</span>
                </div>
              ))}
            </div>
          )
        ) : loading ? (
          <p style={{ textAlign: 'center', color: '#38bdf8', fontSize: 13, padding: 28 }}>
            Consultando SQLite / Turso na nuvem...
          </p>
        ) : !online ? (
          <p style={{ textAlign: 'center', color: '#fbbf24', fontSize: 13, padding: 24 }}>
            Servidor Arcade offline neste ambiente. Use a aba <strong>Local (Offline)</strong> ou inicie o backend FastAPI na porta 8000!
          </p>
        ) : tab === 'classroom' && !classroom.trim() ? (
          <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 13, padding: 24 }}>
            Digite um <strong>Código de Turma</strong> acima (ex.: <code>TURMA-7A</code>) e clique em <strong>Salvar Perfil</strong> para ver o ranking exclusivo da sua sala!
          </p>
        ) : rows.length === 0 ? (
          <p style={{ textAlign: 'center', color: '#64748b', fontSize: 13, padding: 24 }}>
            Nenhum recorde registrado neste modo ainda — conquiste o #1 agora!
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {rows.map((r) => {
              const eff = typeof r.meta?.oracleEfficiency === 'number'
                ? Math.round((r.meta.oracleEfficiency as number) * 100)
                : null;
              return (
                <div
                  key={r.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '42px 1fr 110px 64px 72px',
                    alignItems: 'center',
                    padding: '9px 12px',
                    borderRadius: 8,
                    background:
                      r.rank === 1
                        ? 'rgba(251,191,36,0.12)'
                        : r.rank === 2
                          ? 'rgba(148,163,184,0.10)'
                          : 'rgba(15,23,42,0.55)',
                    border:
                      r.rank === 1
                        ? '1px solid rgba(251,191,36,0.4)'
                        : '1px solid rgba(148,163,184,0.12)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 900, color: r.rank === 1 ? '#fbbf24' : r.rank === 2 ? '#e2e8f0' : r.rank === 3 ? '#f59e0b' : '#64748b' }}>
                    {r.rank === 1 ? '👑' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`}
                  </span>
                  <div>
                    <span style={{ fontWeight: 700, color: '#f8fafc' }}>{r.nickname}</span>
                    {r.classroomCode && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 10,
                          padding: '1px 6px',
                          borderRadius: 99,
                          background: 'rgba(56,189,248,0.14)',
                          color: '#7dd3fc',
                        }}
                      >
                        {r.classroomCode}
                      </span>
                    )}
                  </div>
                  <span style={{ fontWeight: 800, color: '#38bdf8' }}>{formatScore(r.score)}</span>
                  <span style={{ color: '#94a3b8', fontSize: 12 }}>Nv.{r.waveOrFloor}</span>
                  <span style={{ color: eff && eff >= 95 ? '#fbbf24' : '#64748b', fontSize: 11, textAlign: 'right', fontWeight: 700 }}>
                    {eff !== null ? `η ${eff}%` : `${r.mathCorrect}/${r.mathTotal}`}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
