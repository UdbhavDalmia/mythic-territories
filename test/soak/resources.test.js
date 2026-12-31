import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('resource benchmark reports six comparable blocks and isolates fresh searches', () => {
  const result = execFileSync(process.execPath, [
    '--expose-gc', '--import', './test/helpers/registerHooks.js', 'bench/ai_resources.mjs',
    '--format=classic9', '--timeMs=15', '--cooldownMs=0', '--json', '--fresh'
  ], { encoding: 'utf8', timeout: 30000 });
  const report = JSON.parse(result);
  assert.equal(report.config.format, 'classic9');
  assert.equal(report.rows.length, 30);
  assert.equal(report.measured.lookups, 25);
  assert.equal(report.stages.sustained.lookups, 15);
  assert.equal(report.config.positions.length, 5);
  assert.ok(report.ttStorage.typedBytes > 0);
  assert.ok(report.retainedTree.nodes >= report.retainedTree.boards);
  if (report.retainedTree.nodes) {
    assert.equal(report.retainedTree.boards, 1 + report.retainedTree.replies);
  }
  assert.ok(report.memoryBytes.cooldown.rss > 0);
  assert.ok(Number.isFinite(report.throughputChangePct));
  for (const [i, row] of report.rows.entries()) {
    assert.equal(row.position, i % 5);
    assert.equal(row.inherited, 0);
    assert.equal(row.ttRestored, 0);
    assert.ok(row.peak.rss >= row.before.rss);
    assert.ok(row.elapsedMs > 0 && row.cpuMs >= 0);
    assert.ok(row.gcCount >= 0 && row.gcMs >= 0);
    assert.equal(row.visits, row.iterations);
  }
});

test('fixed-work resource benchmark counts new iterations separately from inherited visits', () => {
  const report = JSON.parse(execFileSync(process.execPath, [
    '--expose-gc', '--import', './test/helpers/registerHooks.js', 'bench/ai_resources.mjs',
    '--format=quick', '--iterations=64', '--cooldownMs=0', '--json'
  ], { encoding: 'utf8', timeout: 30000 }));
  assert.equal(report.config.iterations, 64);
  assert.equal(report.measured.avgIterations, 64);
  assert.ok(report.rows.some(row => row.inherited > 0));
  for (const row of report.rows) assert.equal(row.visits, row.iterations + row.inherited);
});
