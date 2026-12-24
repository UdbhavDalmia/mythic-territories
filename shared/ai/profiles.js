/**
 * shared/ai/profiles.js
 *
 * Evaluation weight profiles for the AI. Initial guesses to be tuned later.
 */

const BALANCED_WEIGHTS = Object.freeze({
  leaderPressure: 1.0,
  materialEHP: 1.0,
  abilityReadiness: 0.4,
  territory: 0.4,
  shrineAscension: 0.2,
  exposure: 0.5,
  formation: 0.2
});

export const PROFILES = Object.freeze({
  balanced: Object.freeze({
    name: 'balanced',
    scale: 2.0,
    noise: 0,
    weights: BALANCED_WEIGHTS
  }),
  aggressor: Object.freeze({
    name: 'aggressor',
    scale: 2.0,
    noise: 0,
    weights: Object.freeze({
      ...BALANCED_WEIGHTS,
      leaderPressure: BALANCED_WEIGHTS.leaderPressure * 2,
      exposure: BALANCED_WEIGHTS.exposure * 0.6
    })
  }),
  turtle: Object.freeze({
    name: 'turtle',
    scale: 2.0,
    noise: 0,
    weights: Object.freeze({
      ...BALANCED_WEIGHTS,
      exposure: BALANCED_WEIGHTS.exposure * 1.8,
      territory: BALANCED_WEIGHTS.territory * 1.5,
      leaderPressure: BALANCED_WEIGHTS.leaderPressure * 0.7
    })
  })
});
