// Match-local and opt-in. Measure responsiveness, never infer temperature.
export function createAiLimits(enabled = false) {
  let level = 0, pressure = 0, recovery = 0;
  return {
    budget(cap, nominal) {
      return Math.min(cap, Math.floor(nominal * (10 - Math.max(0, level - 1)) / 10));
    },
    canPonder() { return level === 0; },
    reset() { level = pressure = recovery = 0; },
    observe(info, elapsed, cap) {
      if (!enabled || !['deadline', 'lead', 'obvious'].includes(info?.exitReason) ||
          !(info.iterations > 0 && info.ms >= 150 && elapsed > 0 && cap >= 200)) return;
      const rate = 1000 * info.iterations / info.ms;
      const slow = elapsed > cap + Math.max(100, cap * 0.12) || rate < 1000;
      pressure = slow ? pressure + 1 : 0;
      recovery = !slow && rate >= 1400 ? recovery + 1 : 0;
      if (pressure >= 3) {
        level = Math.min(4, level + 1);
        pressure = 0;
      } else if (recovery >= 5) {
        level = Math.max(0, level - 1);
        recovery = 0;
      }
    }
  };
}
