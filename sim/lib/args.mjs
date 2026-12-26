import { parseArgs } from 'node:util';

export function parseCliArgs(options = {}, argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    options,
    strict: false,
    allowPositionals: true
  });
  return { values, positionals };
}

export function intArg(val, fallback, { min = -Infinity, max = Infinity, name = 'arg' } = {}) {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid integer for --${name}: ${val}`);
  }
  return n;
}

export function floatArg(val, fallback, { min = -Infinity, max = Infinity, name = 'arg' } = {}) {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`Invalid number for --${name}: ${val}`);
  }
  return n;
}
