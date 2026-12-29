export const name = 'territory';

const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

function teamScore(ctx, team) {
  const cells = ctx.territory[team];
  if (ctx.quick) return clamp01(cells / 64);
  const T = ctx.territory.threshold;
  const sig = sigmoid((cells - T) / 3);
  const sigPart = ctx.territory.exact ? 0.4 * sig : 0.2 * sig;
  return clamp01(0.6 * (cells / (ctx.territory.area ?? 100)) + sigPart);
}

export function term(ctx) {
  return {
    snow: teamScore(ctx, 'snow'),
    ash: teamScore(ctx, 'ash')
  };
}
