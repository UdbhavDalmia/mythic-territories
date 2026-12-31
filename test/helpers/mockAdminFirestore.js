// Model document reads and commit writes only when the transaction succeeds.
const documents = new Map();
let revision = 0;

export function clearDocuments() {
  documents.clear();
}

export function getApps() {
  return [{}];
}

export const getApp = () => ({});

export const Timestamp = {
  fromMillis(ms) {
    return { toMillis: () => ms };
  }
};

function snapshot(path) {
  const document = documents.get(path);
  return { exists: documents.has(path), data: () => document && { ...document } };
}

export function getFirestore() {
  return {
    collection(name) {
      const doc = (id) => {
        const path = `${name}/${id}`;
        return { path, get: async () => snapshot(path) };
      };
      return {
        doc,
        where(field, operator, values) {
          if (operator === '==') values = [values];
          else if (operator !== 'in') throw new Error(`Unsupported mock query operator: ${operator}`);
          const buildQuery = (orderSpec = null) => ({
            orderBy(orderField, direction = 'asc') {
              if (direction !== 'asc' && direction !== 'desc') {
                throw new Error(`Unsupported mock orderBy direction: ${direction}`);
              }
              return buildQuery({ field: orderField, direction });
            },
            limit(count) {
              const get = async (after = '') => {
                const prefix = `${name}/`;
                let paths = [...documents.keys()].sort()
                  .filter((path) => path.startsWith(prefix) && path > after && values.includes(documents.get(path)[field]));
                if (orderSpec) {
                  const dir = orderSpec.direction === 'desc' ? -1 : 1;
                  paths = paths.sort((a, b) => {
                    const av = documents.get(a)[orderSpec.field] ?? 0;
                    const bv = documents.get(b)[orderSpec.field] ?? 0;
                    if (av < bv) return -1 * dir;
                    if (av > bv) return 1 * dir;
                    return a.localeCompare(b);
                  });
                }
                const docs = paths
                  .slice(0, count)
                  .map((path) => ({ ...snapshot(path), ref: doc(path.slice(prefix.length)) }));
                return { docs, empty: docs.length === 0 };
              };
              return { get, startAfter: (last) => ({ get: () => get(last.ref.path) }) };
            }
          });
          return buildQuery();
        }
      };
    },
    async runTransaction(callback, attempt = 0) {
      // Retry a contended transaction from a fresh snapshot, as Firestore does.
      // This test double conservatively treats any concurrent write as a conflict.
      const start = revision;
      const writes = [];
      const set = (ref, value) => writes.push(() => documents.set(ref.path, value));
      const result = await callback({
        get: (ref) => ref.get(),
        create: set,
        set,
        update: (ref, updates) => writes.push(() => {
          documents.set(ref.path, { ...documents.get(ref.path), ...updates });
        }),
        delete: (ref) => writes.push(() => documents.delete(ref.path))
      });
      if (start !== revision) {
        if (attempt >= 4) throw new Error('Transaction retry limit reached');
        return this.runTransaction(callback, attempt + 1);
      }
      for (const write of writes) write();
      if (writes.length) revision++;
      return result;
    }
  };
}

export function initializeApp() {
  throw new Error('The test must not initialize a real Firebase app');
}

export const cert = initializeApp;
