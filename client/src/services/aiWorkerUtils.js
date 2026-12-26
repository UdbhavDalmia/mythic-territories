// SECTION: WORKER SERIALIZATION
export function stripStateForWorker(val, seen = new WeakMap()) {
  if (val === null || typeof val !== 'object') return typeof val === 'function' ? undefined : val;
  if (seen.has(val)) return seen.get(val);
  if (Array.isArray(val)) {
    const arr = [];
    seen.set(val, arr);
    for (let i = 0; i < val.length; i++) arr[i] = stripStateForWorker(val[i], seen);
    return arr;
  }
  if (val instanceof Set) {
    const s = new Set();
    seen.set(val, s);
    for (const item of val) s.add(stripStateForWorker(item, seen));
    return s;
  }
  if (val instanceof Map) {
    const m = new Map();
    seen.set(val, m);
    for (const [k, v] of val) m.set(stripStateForWorker(k, seen), stripStateForWorker(v, seen));
    return m;
  }
  const out = {};
  seen.set(val, out);
  for (const [k, v] of Object.entries(val)) {
    if (typeof v === 'function' || k === 'images' || k === 'boardImgs' || k === 'boardMap') continue;
    out[k] = stripStateForWorker(v, seen);
  }
  return out;
}

// SECTION: JSON DOWNLOAD
export function downloadJsonFile(filename, jsonText) {
  try {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch { /* ignore */ }
}
