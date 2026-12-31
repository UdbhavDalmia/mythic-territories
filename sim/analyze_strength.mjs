// Offline only. Read existing reports without extracting files or starting AI searches.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PAIRS } from './strength_run.mjs';

export function readReport(file) {
  const source = file.endsWith('.zip')
    ? execFileSync('unzip', ['-p', resolve(file), 'strength-state.json'], { maxBuffer: 64 * 1024 ** 2 })
    : readFileSync(file);
  const rows = JSON.parse(source);
  if (!Array.isArray(rows) || !rows.length) throw Error('Empty or invalid report ' + file);
  return rows;
}

export function analyze(rows, prefix = 8) {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 8) throw Error('Expected prefix length 1–8');
  const groups = new Map();
  const seen = new Map();
  for (const row of rows) {
    const { revision, format, pair, seed, snowIsA, firstFaction, maxPlies, winningFaction, opening } = row;
    if (!/^[a-f0-9]{7,40}$/i.test(revision ?? '') || !['quick','classic9'].includes(format) ||
        !Object.hasOwn(PAIRS, pair) || !Number.isSafeInteger(seed) || seed < 0 ||
        typeof snowIsA !== 'boolean' || !Number.isInteger(maxPlies) || maxPlies < 1 ||
        !['snow','ash','draw'].includes(winningFaction) || !['snow','ash'].includes(firstFaction) ||
        !Array.isArray(opening) || !opening.length || opening[0]?.[0] !== firstFaction ||
        !opening.every(step => Array.isArray(step) && ['snow','ash'].includes(step[0]) && typeof step[1] === 'string')) {
      throw Error('Invalid or unversioned report row, seed ' + seed);
    }
    const key = [revision, format, pair, maxPlies].join('/');
    const game = [key, seed, snowIsA].join('/');
    const data = JSON.stringify(row);
    if (seen.has(game)) {
      if (seen.get(game) !== data) throw Error('Conflicting results for ' + game);
      continue;
    }
    seen.set(game, data);
    if (!groups.has(key)) groups.set(key, {
      revision, format, pair, maxPlies, games: 0, snow: 0, ash: 0, draw: 0, lines: new Map()
    });
    const group = groups.get(key);
    group.games++;
    group[winningFaction]++;
    const steps = opening.slice(0, prefix);
    const sig = JSON.stringify(steps);
    if (!group.lines.has(sig)) group.lines.set(sig, { seed, steps, games: 0, snow: 0, ash: 0, draw: 0 });
    const line = group.lines.get(sig);
    line.seed = Math.min(line.seed, seed);
    line.games++;
    line[winningFaction]++;
  }
  return [...groups.values()].map(({lines, ...group}) => ({
    ...group, lines: [...lines.values()].sort((a,b) => b.games - a.games || a.seed - b.seed)
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    prefix: { type: 'string', default: '8' }, fixtures: { type: 'string' }, json: { type: 'boolean' }
  } });
  const files = positionals.length ? positionals : readdirSync('.').filter(f => /^strength-state.*\.(zip|json)$/.test(f));
  if (!files.length) throw Error('Provide ZIP or JSON strength reports');
  const reports = analyze(files.flatMap(readReport), Number(values.prefix));
  if (values.json) console.log(JSON.stringify(reports));
  else console.table(reports.map(({lines, revision, ...group}) => ({
    ...group, revision: revision.slice(0,7), openings: lines.length, mostFrequent: lines[0].games
  })));
  if (values.fixtures) {
    const fixtures = reports.filter(r => r.pair === 'hard-vs-hard').flatMap(r =>
      r.lines.map(({seed, steps, games}) => ({revision: r.revision, format: r.format, seed, games, steps})));
    if (!fixtures.length) throw Error('No Hard mirrors to export');
    writeFileSync(values.fixtures, '[\n' + fixtures.map(f => '  ' + JSON.stringify(f)).join(',\n') + '\n]\n', {flag:'wx'});
  }
}
