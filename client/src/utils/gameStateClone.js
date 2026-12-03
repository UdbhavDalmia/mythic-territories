/**
 * Safe state cloner and timer formatting helpers for Game.jsx
 */
export function formatTime(seconds) {
  if (seconds === undefined || seconds === null) return '10:00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function cloneGameState(gs) {
  if (!gs) return null;
  return {
    ...gs,
    pieces: gs.pieces ? gs.pieces.map(p => ({
      ...p,
      ability: p.ability ? { ...p.ability } : undefined,
      veteranAbility: p.veteranAbility ? { ...p.veteranAbility } : undefined
    })) : [],
    frostfallBlessings: gs.frostfallBlessings?.length ? gs.frostfallBlessings.map(b => ({ ...b })) : [],
    spikeRains: gs.spikeRains?.length ? gs.spikeRains.map(s => ({ ...s })) : [],
    reignOfFires: gs.reignOfFires?.length ? gs.reignOfFires.map(r => ({ ...r })) : [],
    shields: gs.shields?.length ? gs.shields.map(s => ({ ...s })) : [],
    debuffs: gs.debuffs?.length ? gs.debuffs.map(d => ({ ...d })) : [],
    temporaryBoosts: gs.temporaryBoosts?.length ? gs.temporaryBoosts.map(b => ({ ...b })) : [],
    specialTerrains: gs.specialTerrains?.length ? gs.specialTerrains.map(t => ({ ...t })) : [],
    unstableGrounds: gs.unstableGrounds?.length ? gs.unstableGrounds.map(u => ({ ...u })) : [],
    glacialWalls: gs.glacialWalls?.length ? gs.glacialWalls.map(w => ({ ...w, points: w.points ? w.points.map(p => ({ ...p })) : undefined })) : [],
    glacialFractureZones: gs.glacialFractureZones?.length ? gs.glacialFractureZones.map(z => ({ ...z })) : [],
    wallPoints: gs.wallPoints?.length ? gs.wallPoints.map(p => ({ ...p })) : [],
    deathMeteors: gs.deathMeteors?.length ? gs.deathMeteors.map(m => ({ ...m })) : [],
    events: gs.events?.length ? [...gs.events] : [],
    snowTerritory: Array.isArray(gs.snowTerritory) ? gs.snowTerritory : (gs.snowTerritory ? Array.from(gs.snowTerritory) : []),
    ashTerritory: Array.isArray(gs.ashTerritory) ? gs.ashTerritory : (gs.ashTerritory ? Array.from(gs.ashTerritory) : [])
  };
}
