/**
 * shared/ai/policyRecorder.js
 *
 * Opt-in visit-share recorder for #5 (learned policy prior training).
 * Captures compact (action feature vector, root visit share pi(a|s)) samples
 * during self-play runs and stamps each turn with the final game outcome.
 *
 * Strictly OFF by default. Zero cost when not enabled.
 */
import { POLICY_SCHEMA_VERSION, buildPolicyContext, extractActionFeatures } from './policyPrior.js';

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

/**
 * Extract one compact policy training record from a completed MCTS root search.
 * Only records up to `maxActions` (default 16) highest-visit root children.
 */
export function buildPolicySample(gs, side, searchResult, { maxActions = 16 } = {}) {
  const root = searchResult?.tree?.root;
  const children = root?.children;
  if (!children || children.length === 0) return null;

  let totalVisits = 0;
  for (let i = 0; i < children.length; i++) {
    totalVisits += Math.max(0, children[i].visits || 0);
  }
  if (totalVisits <= 0) return null;

  const sorted = children.slice().sort((a, b) => (b.visits || 0) - (a.visits || 0));
  const limit = Math.min(maxActions, sorted.length);
  const ctx = buildPolicyContext(gs, side);
  const samples = new Array(limit);

  for (let i = 0; i < limit; i++) {
    const ch = sorted[i];
    const feat = extractActionFeatures(gs, side, ch.action, ch.prior || 0, ctx);
    const fArr = new Array(feat.length);
    for (let j = 0; j < feat.length; j++) fArr[j] = round3(feat[j]);
    samples[i] = {
      f: fArr,
      pi: round3((ch.visits || 0) / totalVisits),
      visits: ch.visits || 0
    };
  }

  return {
    v: POLICY_SCHEMA_VERSION,
    turn: gs?.turnCount || 0,
    side,
    n: totalVisits,
    samples
  };
}

/**
 * Attach game outcome label (+1 win, -1 loss, 0 draw) from each sample's own perspective.
 */
export function labelPolicySamples(records, winningFaction) {
  const w = winningFaction || 'draw';
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    r.outcome = w === 'draw' ? 0 : (r.side === w ? 1 : -1);
  }
  return records;
}
