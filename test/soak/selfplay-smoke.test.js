import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

describe('selfplay smoke test', () => {
  it('runs 6 short games with notInLegal === 0 and threw === 0', () => {
    const out = execFileSync(process.execPath, [
      'sim/selfplay.mjs',
      '--botA=sim/bots/approach.mjs',
      '--botB=sim/bots/random.mjs',
      '--games=6',
      '--seed=42',
      '--maxTurns=40',
      '--workers=2'
    ], { encoding: 'utf8' });

    console.log(out.trim());
    assert.match(out, /notInLegal: 0/);
    assert.match(out, /threw: 0/);
    // TODO(E1b): dropped 18 -> 2 in 6-game smoke (0/9567 on 120 design positions); assert noEffect: 0 once last 2 edge cases are fixed
  });
});
