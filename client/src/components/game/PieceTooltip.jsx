import React, { useEffect, useRef } from 'react';
import * as C from '@shared/constants.js';
import * as E from '@shared/utils.js';

export function formatHp(value) {
  if (value === null || value === undefined || value === '') return '?';
  const number = typeof value === 'number' ? value : parseFloat(value);
  if (Number.isNaN(number)) return value;
  const rounded = Math.round(number * 10) / 10;
  return Number.isInteger(rounded) ? Math.round(rounded) : parseFloat(rounded.toFixed(1));
}

function PieceTooltip({ hoveredPiece, gameState, initialMousePos, isModalActive = false }) {
  const popupRef = useRef(null);
  const targetMousePosRef = useRef(initialMousePos || { x: 0, y: 0 });
  const currentMousePosRef = useRef(initialMousePos || { x: 0, y: 0 });
  const popupRafRef = useRef(null);
  const sizeRef = useRef({ w: 400, h: 280, measured: false });

  useEffect(() => { sizeRef.current.measured = false; }, [hoveredPiece?.id]);
  useEffect(() => {
    if (initialMousePos?.x > 0 && initialMousePos?.y > 0) {
      targetMousePosRef.current = { ...initialMousePos };
      currentMousePosRef.current = { ...initialMousePos };
    }
  }, [initialMousePos]);

  useEffect(() => {
    if (!hoveredPiece) {
      if (popupRafRef.current) cancelAnimationFrame(popupRafRef.current);
      popupRafRef.current = null;
      return;
    }
    const applyTransform = (x, y) => {
      if (!popupRef.current) return;
      if (!sizeRef.current.measured && popupRef.current.offsetWidth) {
        sizeRef.current = { w: popupRef.current.offsetWidth, h: popupRef.current.offsetHeight, measured: true };
      }
      const { w, h } = sizeRef.current;
      const left = Math.max(10, x + w + 33 > window.innerWidth - 15 ? x - w - 18 : x + 18);
      const top = Math.max(10, y + h + 33 > window.innerHeight - 15 ? window.innerHeight - h - 15 : y + 18);
      popupRef.current.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    };
    const updatePosition = () => {
      const target = targetMousePosRef.current;
      const current = currentMousePosRef.current;
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) {
        current.x = target.x; current.y = target.y;
        applyTransform(current.x, current.y);
        popupRafRef.current = null;
        return;
      }
      current.x += dx * 0.22; current.y += dy * 0.22;
      applyTransform(current.x, current.y);
      popupRafRef.current = requestAnimationFrame(updatePosition);
    };
    const handlePointerMove = event => {
      targetMousePosRef.current = { x: event.clientX, y: event.clientY };
      if (!popupRafRef.current) popupRafRef.current = requestAnimationFrame(updatePosition);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    if (!popupRafRef.current) popupRafRef.current = requestAnimationFrame(updatePosition);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (popupRafRef.current) cancelAnimationFrame(popupRafRef.current);
      popupRafRef.current = null;
    };
  }, [hoveredPiece]);

  if (!hoveredPiece || gameState?.gameOver || isModalActive || gameState?.pendingAscension) return null;
  const piece = hoveredPiece;
  const type = C.PIECE_TYPES[piece.key] || {};
  const maxHpValue = piece.maxHp ?? piece.currentHp ?? type.stats?.strength ?? piece.strength ?? 1;
  const hpValue = piece.currentHp ?? maxHpValue;
  const maxHp = Number(maxHpValue) || 1;
  const hp = Number(hpValue) || 0;
  const hpPct = Math.max(0, Math.min(100, Math.round(hp / maxHp * 100)));
  const hpColor = hpPct > 60 ? '#44dd88' : hpPct > 30 ? '#ffcc44' : '#ff4444';
  const stats = piece.stats || type.stats;
  const boosts = [
    piece.shrineBoost > 0 && `Shrine (+${piece.shrineBoost})`,
    piece.anchorBoost > 0 && `Anchor (+${piece.anchorBoost})`,
    piece.overloadBoost?.duration > 0 && `Infusion (+${piece.overloadBoost.amount}, ${piece.overloadBoost.duration} turns)`,
    ...(gameState?.temporaryBoosts || []).filter(item => item.pieceId === piece.id).map(item => `${C.ABILITIES[item.name]?.name || item.name} (+${item.amount}, ${item.duration} turns)`)
  ].filter(Boolean);
  const debuffs = (gameState?.debuffs || []).filter(item => item.pieceId === piece.id).map(item => {
    const label = C.ABILITIES[item.name]?.name || item.name || 'Debuff';
    if (item.type === 'frostbite') return `Frostbite (-${item.strDebuff || 0.5} STR, -${item.agiDebuff || 0.3} AGI, ${item.duration} turns)`;
    return `${label}${item.amount ? ` (${item.amount > 0 ? '-' : ''}${item.amount}, ${item.duration} turns)` : ` (${item.duration} turns)`}`;
  });
  const status = [
    piece.stuck > 0 && `Stuck (${piece.stuck} turns)`,
    (piece.rootedFor ?? 0) > 0 && `Rooted (${piece.rootedFor} turns)`,
    piece.isRooted && piece.rootedFor === undefined && 'Rooted',
    (piece.dazedFor ?? 0) > 0 && `Dazed (${piece.dazedFor} turns)`,
    piece.isDazed && piece.dazedFor === undefined && 'Dazed',
    (piece.hasPriestsWard || piece.hasDefensiveWard) && "Priest's Ward",
    piece.hasPermanentAegis && 'Permanent Aegis',
    piece.isTrapped && 'Trapped by Shrine',
    piece.hasDeathMeteorInvincibility && 'Meteor Shield',
    piece.hasHelpFromAboveActive && 'Divine Shield',
    piece.key === 'snowGlacierMonk' && piece.innerChillActive && 'Inner Chill (+0.5 DEF)',
    piece.key === 'snowGlacierMonk' && piece.isCounterStance && 'Counter-Stance (Steadfast)',
    (gameState?.debuffs || []).some(item => item.pieceId === piece.id && item.name === 'ShatterfangDef') && 'Shatterfang (-DEF)',
    piece.key === 'ashFurnaceGolem' && `Heat: ${piece.heat || 0}/${piece.isVeteran ? 4 : 3}`,
    piece.key === 'ashBloodWing' && (piece.coiledCharges || 0) > 0 && (
      piece.coiledCharges >= 2 ? 'Coiled Strike READY (+1 Range)' : `Coiled: ${piece.coiledCharges}/2`
    ),
    (gameState?.moltenTethers || []).some(mt => mt && (mt.unitAId === piece.id || mt.unitBId === piece.id) && (mt.duration === undefined || mt.duration > 0)) && 'Molten Tethered'
  ].filter(Boolean);
  const selected = gameState?.selectedPiece;
  let preview = null;
  if (selected && selected.team !== piece.team) {
    try { preview = E.previewDamage(selected, piece, gameState); } catch (error) { console.error(error); }
  }
  const statItems = stats || typeof piece.strength === 'number' ? [
    ['⚔️', E.getEffectiveStrength(piece, gameState), 'Strength'],
    ['🛡️', E.getEffectiveDefense(piece, gameState), 'Defense'],
    ['🎯', gameState ? E.getPieceAttackRadius(piece, gameState) : (piece.range ?? stats?.range ?? 1), 'Range'],
    ['💨', E.getEffectiveAgility(piece, gameState), 'Agility'],
    ['🌐', E.getEffectiveControl(piece, gameState), 'Control']
  ] : [];

  return (
    <div ref={popupRef} id="piecePopup" className="piece-popup pointer-events-none" style={{ display: 'block', position: 'fixed', top: 0, left: 0, zIndex: 'var(--z-tooltip, 10050)', willChange: 'transform', transform: `translate3d(${Math.round(((initialMousePos?.x) || 100) + 18)}px, ${Math.round(((initialMousePos?.y) || 100) + 18)}px, 0)` }}>
      <strong>{type.name || 'Unit'}</strong> ({piece.team?.[0]?.toUpperCase()}{piece.team?.slice(1)})<br />
      <div style={{ margin: '3px 0 4px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}><span>HP</span><span style={{ color: hpColor }}>{formatHp(hpValue)}/{formatHp(maxHpValue)}</span></div>
        <div style={{ height: 5, background: 'rgba(255,255,255,0.12)', borderRadius: 3 }}><div style={{ width: `${hpPct}%`, height: '100%', background: hpColor, borderRadius: 3, transition: 'width 0.3s' }} /></div>
      </div>
      {!piece.isVeteran && maxHp > 0 && <div style={{ color: '#aaccff', fontSize: 11 }}>Veteran Progress: {formatHp(piece.damageDealt || 0)}/{formatHp(maxHpValue)}</div>}
      {piece.isVeteran && <div style={{ color: '#00aaff', fontSize: 11, fontWeight: 'bold' }}>★ VETERAN</div>}
      {statItems.length > 0 && <div style={{ color: '#aac', fontSize: 11, margin: '4px 0', display: 'flex', gap: 6, flexWrap: 'wrap' }}>{statItems.map(([icon, value, label]) => <span key={label} title={label}>{icon}{formatHp(value)}</span>)}</div>}
      {boosts.length > 0 && <div style={{ color: '#44ffaa', fontSize: 11 }}>{boosts.map((item, index) => <React.Fragment key={item}>{index > 0 && <br />}{item}</React.Fragment>)}</div>}
      {debuffs.length > 0 && <div style={{ color: '#ff5555', fontSize: 11 }}>{debuffs.map((item, index) => <React.Fragment key={item}>{index > 0 && <br />}{item}</React.Fragment>)}</div>}
      {status.length > 0 && <div style={{ color: '#ffff55', fontSize: 11 }}>Status: {status.join(', ')}</div>}
      {piece.ability?.key && <div style={{ marginTop: 5, fontSize: 11, lineHeight: 1.3 }}><span style={{ color: '#88ccff' }}>Active:</span> <span style={{ color: '#ffcc00' }}>{piece.ability.name}</span> ({piece.ability.cooldown > 0 ? `CD: ${piece.ability.cooldown}` : 'Ready'}){C.ABILITY_DESCRIPTIONS[piece.ability.key] && <><br /><span style={{ color: '#ddd' }}>{C.ABILITY_DESCRIPTIONS[piece.ability.key]}</span></>}</div>}
      {C.PASSIVE_DESCRIPTIONS[piece.key] && <div style={{ marginTop: 3, fontSize: 11, lineHeight: 1.3 }}><span style={{ color: '#aaffaa' }}>Passive:</span> {C.PASSIVE_DESCRIPTIONS[piece.key]}</div>}
      {piece.isVeteran && piece.veteranAbility?.key && C.ABILITY_DESCRIPTIONS[piece.veteranAbility.key] && <div style={{ marginTop: 3, fontSize: 11 }}><span style={{ color: '#38bdf8' }}>Veteran:</span> {C.ABILITY_DESCRIPTIONS[piece.veteranAbility.key]}</div>}
      {preview && <div id="tacticalPredictor"><div>Attack: {C.PIECE_TYPES[selected.key]?.name || selected.key} → {type.name || piece.key}</div><div>HP: {formatHp(hpValue)}/{formatHp(maxHpValue)} | DMG: <span className="pred-dmg">-{formatHp(preview.dmg)}</span></div>{preview.isFatal && !piece.hasDeathMeteorInvincibility && !piece.hasHelpFromAboveActive ? <div className="pred-fatal" style={{ color: '#EF4444', fontWeight: 'bold' }}>☠ LETHAL STRIKE</div> : <div>Remaining HP: <span className="pred-chip" style={{ color: '#44ffaa' }}>{formatHp(Math.max(0, hp - preview.dmg))}</span></div>}</div>}
    </div>
  );
}

export default React.memo(PieceTooltip);
