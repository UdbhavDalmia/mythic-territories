// SECTION: STATS & METADATA
export const YETI_STATS = {
  key: "snowYeti",
  name: "Yeti",
  stats: { hp: 10, def: 3, strength: 3, range: 1.5, agility: 1.3, control: 0.6 },
  ability: { name: "Ground Stomp", key: "GroundStomp" },
  veteranAbility: {
    key: "PermafrostPlating",
    isPermanentUpgrade: true,
    isPassive: true
  }
};

// SECTION: ASSET & VALUE CONSTANTS
export const YETI_IMAGE = "units/yeti.webp";
export const YETI_VALUE = 300;
export const YETI_PASSIVE_DESCRIPTION =
  "Thick Hide — Takes 1 less damage from ranged attacks (Range > 1.5) and is immune to push/displacement.";

// SECTION: GROUND STOMP VALUES
export const GROUND_STOMP_VALUES = {
  cooldown: 5,
  range: 1.5,
  radius: 1.5,
  damage: 2,
  strDebuff: 0.5,
  agiDebuff: 0.3,
  duration: 2
};

// SECTION: IMPORTS
import { applyAbilityDamage, applyDebuffToPiece } from "../../combatHelpers.js";

// SECTION: LOCAL HELPERS
function getPieceAt(r, c, pieces = []) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p && Math.hypot(p.row - r, p.col - c) < 0.7) return p;
  }
  return null;
}

// SECTION: GROUND STOMP ABILITY
export const GroundStompAbility = {
  name: "Ground Stomp",
  cooldown: GROUND_STOMP_VALUES.cooldown,
  requiresTargeting: true,
  range: GROUND_STOMP_VALUES.range,
  targetType: "enemy",
  canBeBlocked: true,
  effect: (p, t, gs) => {
    const primary = getPieceAt(t.r, t.c, gs.pieces);
    if (!primary) return;

    const pieces = gs.pieces || [];
    const tr = t.r;
    const tc = t.c;
    const radiusSq = GROUND_STOMP_VALUES.radius * GROUND_STOMP_VALUES.radius + 0.05;

    for (let i = 0; i < pieces.length; i++) {
      const u = pieces[i];
      if (!u || u.team === p.team) continue;
      if (typeof u.currentHp === "number" && u.currentHp <= 0) continue;
      const dx = u.row - tr;
      const dy = u.col - tc;
      if (dx * dx + dy * dy > radiusSq) continue;

      applyAbilityDamage(u, GROUND_STOMP_VALUES.damage, gs);

      applyDebuffToPiece(
        u,
        p.team,
        {
          type: "frostbite",
          strDebuff: GROUND_STOMP_VALUES.strDebuff,
          agiDebuff: GROUND_STOMP_VALUES.agiDebuff,
          duration: GROUND_STOMP_VALUES.duration
        },
        gs
      );
    }
  }
};
