/**
 * Rebuild both reference sets, then regenerate the manifest:
 *   node --import ./test/helpers/registerHooks.js sim/build_reference.mjs
 *   node --import ./test/helpers/registerHooks.js sim/build_reference.mjs --seedBase=5000 --out=docs/ai/reference/phase2_reference_test.json
 *   node --import ./test/helpers/registerHooks.js sim/build_reference_manifest.mjs
 *
 * Add --stored to recalculate metadata for an existing corpus at its recorded engine commit.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initGame, withGameState } from '../shared/logic.js';
import { applyAction, legalActions } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';

const root = new URL('../', import.meta.url);
const manifestUrl = new URL('docs/ai/reference/MANIFEST.json', root);
const useStoredCorpus = process.argv.includes('--stored');
const files = {
  design: 'docs/ai/reference/phase2_reference.json',
  test: 'docs/ai/reference/phase2_reference_test.json'
};

function describeSet(file) {
  const { count, positions } = JSON.parse(readFileSync(new URL(file, root), 'utf8'));
  assert.ok(positions.length > 0, `${file} has no positions`);
  assert.equal(positions.length, count, `${file} has an incorrect count`);

  const seeds = positions.map(({ seed }) => seed);
  const lines = positions.map(({ seed, turn, side, replay, values }) => {
    const signatures = Object.keys(values).sort();
    if (!useStoredCorpus) {
      const state = { testMode: false };
      initGame(state);
      Object.assign(state, { gameStarted: true, quiet: true, searchMode: true });
      for (const action of replay) {
        withGameState(state, () => applyAction(state, action));
      }
      const position = `${file}, seed ${seed}, turn ${turn}`;
      assert.equal(state.currentTurn, side, `${position}: replay side changed`);
      assert.deepEqual(legalActions(state).map(actionSig).sort(), signatures,
        `${position}: legal actions changed; rebuild the reference set`);
    }
    return `${seed}:${turn}:${signatures.join(',')}`;
  });

  return {
    file, count,
    seedMin: Math.min(...seeds),
    seedMax: Math.max(...seeds),
    actionSetHash: createHash('sha256').update(lines.join('\n')).digest('hex')
  };
}

const sets = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, describeSet(file)]));
const engineCommit = useStoredCorpus
  ? JSON.parse(readFileSync(manifestUrl, 'utf8')).engineCommit
  : execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(root), encoding: 'utf8' }).trim();
assert.match(engineCommit, /^[a-f0-9]{40}$/);
const manifest = {
  version: 1,
  engineCommit,
  createdAt: new Date().toISOString(),
  hashFormat: 'sha256 of lines seed:turn:sortedActionSigs.join(",") joined by \n',
  sets
};
writeFileSync(manifestUrl, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Rebuilt docs/ai/reference/MANIFEST.json from ${sets.design.count} design and ${sets.test.count} test positions.\n`);
