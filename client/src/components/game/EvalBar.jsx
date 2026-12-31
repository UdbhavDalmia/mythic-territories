import { useMemo } from 'react';
import { evaluate } from '@shared/ai/evaluate.js';

function scoreToSnowPercent(score, gameState) {
  if (gameState?.gameOver) {
    if (gameState.winner === 'snow') return 100;
    if (gameState.winner === 'ash') return 0;
    return 50;
  }
  const safe = Number.isFinite(score) ? Math.max(-1, Math.min(1, score)) : 0;
  const pct = 50 + 50 * Math.tanh(safe * 3.8);
  return Math.max(2, Math.min(98, Math.round(pct * 10) / 10));
}

function formatAdvantage(score, gameState) {
  if (gameState?.gameOver) {
    if (gameState.winner === 'snow') return 'Frost Wins';
    if (gameState.winner === 'ash') return 'Ash Wins';
    return 'Draw';
  }
  const safe = Number.isFinite(score) ? score : 0;
  const abs = Math.abs(safe * 10);
  if (abs < 0.05) return 'Even';
  const sign = safe > 0 ? '+' : '-';
  return `${sign}${abs.toFixed(1)}`;
}

function buildEvalKey(gameState) {
  if (!gameState || !Array.isArray(gameState.pieces) || gameState.pieces.length === 0) return 'empty';
  const piecesKey = gameState.pieces
    .map((p) => `${p.id}:${p.team}:${Number(p.row).toFixed(2)},${Number(p.col).toFixed(2)},${p.currentHp},${p.maxHp},${p.isVeteran ? 1 : 0},${p.isRooted ? 1 : 0},${p.rootedFor ?? 0},${p.stuck ?? 0},${p.isDazed ? 1 : 0},${p.dazedFor ?? 0},${p.isTrapped ? 1 : 0},${p.isCounterStance ? 1 : 0},${p.heat ?? 0},${p.coiledCharges ?? 0}`)
    .join('|');
  const shieldsKey = (gameState.shields || []).map((s) => `${s.pieceId}:${s.hp ?? ''}:${s.duration ?? ''}`).join(',');
  const debuffsKey = (gameState.debuffs || []).map((d) => `${d.pieceId}:${d.name}:${d.duration ?? ''}`).join(',');
  return `${gameState.battleFormat || ''}|${gameState.currentTurn || ''}|${gameState.gameOver ? 1 : 0}|${gameState.winner || ''}|${piecesKey}|${shieldsKey}|${debuffsKey}`;
}

export default function EvalBar({ gameState }) {
  const evalKey = buildEvalKey(gameState);
  const { snowPct, ashPct, label, leader } = useMemo(() => {
    if (evalKey === 'empty') {
      return { snowPct: 50, ashPct: 50, label: 'Even', leader: 'even' };
    }
    let score = 0;
    try {
      score = evaluate(gameState, 'snow', 'balanced');
    } catch {
      score = 0;
    }
    const sPct = scoreToSnowPercent(score, gameState);
    const aPct = Math.round((100 - sPct) * 10) / 10;
    const text = formatAdvantage(score, gameState);
    const lead = gameState.gameOver
      ? (gameState.winner === 'snow' ? 'snow' : gameState.winner === 'ash' ? 'ash' : 'even')
      : (Math.abs(score) < 0.005 ? 'even' : score > 0 ? 'snow' : 'ash');
    return { snowPct: sPct, ashPct: aPct, label: text, leader: lead };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evalKey]);

  const badgeClass = leader === 'snow'
    ? 'text-ice-light'
    : leader === 'ash'
      ? 'text-magma-core'
      : 'text-on-surface-variant/80';

  return (
    <div
      className="w-full max-w-[min(100%,932px)] mx-auto mb-1.5 px-1 select-none shrink-0"
      role="meter"
      aria-label={`Frost vs Ash live evaluation: Frost ${Math.round(snowPct)}%, Ash ${Math.round(ashPct)}%, ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(snowPct)}
    >
      <div className="flex items-baseline justify-between mb-1 font-label-caps text-[10px] sm:text-[11px] leading-none tracking-[0.18em] uppercase">
        <span className="text-ice-light/90">
          Frost <span className="text-on-surface/90 font-semibold tabular-nums ml-1">{Math.round(snowPct)}%</span>
        </span>
        <span className={`font-semibold tabular-nums tracking-[0.14em] ${badgeClass}`}>
          {label}
        </span>
        <span className="text-magma-core/90">
          <span className="text-on-surface/90 font-semibold tabular-nums mr-1">{Math.round(ashPct)}%</span> Ash
        </span>
      </div>

      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-300 ease-out"
          style={{
            width: `${snowPct}%`,
            background: 'linear-gradient(90deg, #38bdf8 0%, #a5f3fc 100%)',
            boxShadow: leader === 'snow' ? '0 0 10px rgba(125, 211, 252, 0.55)' : 'none'
          }}
        />
        <div
          className="absolute inset-y-0 right-0 transition-[width] duration-300 ease-out"
          style={{
            width: `${ashPct}%`,
            background: 'linear-gradient(90deg, #fb923c 0%, #ef4444 100%)',
            boxShadow: leader === 'ash' ? '0 0 10px rgba(239, 68, 68, 0.55)' : 'none'
          }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-void-black/70"
        />
      </div>
    </div>
  );
}
