/**
 * shared/ai/profiles.js
 *
 * Evaluation weight profiles for the AI.
 */

const BASE_WEIGHTS = Object.freeze({
  leaderPressure: 1.5,
  leaderDanger: 0.7,
  materialEHP: 2.0,
  abilityReadiness: 0.05,
  territory: 0.15,
  shrineAscension: 0.05,
  exposure: 0.35,
  formation: 0.15
});

export const PROFILES = Object.freeze({
  balanced: Object.freeze({
    name: 'balanced',
    scale: 2.8,
    noise: 0,
    adaptive: true,
    weights: Object.freeze({
      ...BASE_WEIGHTS,
      leaderDanger: 0,
      formation: 0.075
    })
  }),
  aggressor: Object.freeze({
    name: 'aggressor',
    scale: 2.8,
    noise: 0,
    weights: Object.freeze({
      ...BASE_WEIGHTS,
      leaderPressure: BASE_WEIGHTS.leaderPressure * 2,
      exposure: BASE_WEIGHTS.exposure * 0.6
    })
  }),
  turtle: Object.freeze({
    name: 'turtle',
    scale: 2.8,
    noise: 0,
    weights: Object.freeze({
      ...BASE_WEIGHTS,
      exposure: BASE_WEIGHTS.exposure * 1.8,
      territory: BASE_WEIGHTS.territory * 1.5,
      leaderPressure: BASE_WEIGHTS.leaderPressure * 0.7
    })
  })
});

// Offline fit on self-play seeds 61000–61179. Keep the adaptive balanced
// profile available as the benchmark and default.
export const TUNED_BALANCED = Object.freeze({
  ...PROFILES.balanced,
  name: 'tunedBalanced',
  weights: Object.freeze({
    leaderPressure: 2.058374,
    leaderDanger: 0.761992,
    materialEHP: 3.177471,
    abilityReadiness: 1.237314,
    territory: 1.122002,
    shrineAscension: 0.076636,
    exposure: 0.653046,
    formation: 0.358449
  })
});
