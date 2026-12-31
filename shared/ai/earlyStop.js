// Sample only new plies. Inherited visits can establish a leader but cannot
// establish fresh support for it or a plateau in this search.
export function createStopCheck() {
  let previous, steady = 0;
  return sample => {
    const { leader, visits, second, total, gap, iterations, depthSum, elapsed, deadline, dynamic } = sample;
    const last = previous;
    const count = iterations - (last?.iterations ?? 0);
    if (count <= 0) {
      steady = 0;
      return null;
    }
    const depth = (depthSum - (last?.depthSum ?? 0)) / count;
    previous = { leader, visits, iterations, depthSum, depth };
    if (!last || leader !== last.leader || visits - last.visits < count * 0.55 ||
        depth < 3 || gap < 0.025 || Math.abs(depth - last.depth) > 0.45) {
      steady = 0;
      return null;
    }
    if (++steady < 3 || elapsed <= 0 || elapsed >= deadline) return null;
    // Deeper, settled lines need less of the remaining clock. Shallow
    // or ambiguous searches keep working even with a large inherited lead.
    const minFraction = Math.max(0.38, 0.94 - (depth - 3) * 0.09);
    if (elapsed < deadline * minFraction) return null;
    const remaining = Math.ceil((deadline - elapsed) * iterations / elapsed);
    if (visits - second > remaining * 1.15) return 'lead';
    if (dynamic && visits > total * 0.65 && gap >= 0.08) return 'obvious';
    return null;
  };
}
