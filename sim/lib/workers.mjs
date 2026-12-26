import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const REGISTER_HOOKS_PATH = fileURLToPath(
  new URL('../../test/helpers/registerHooks.js', import.meta.url)
);

export function runWorkerPool(workerFile, chunks, makeWorkerData) {
  const activeChunks = chunks.filter((c) => c && c.length > 0);
  if (activeChunks.length === 0) return Promise.resolve([]);

  return Promise.all(
    activeChunks.map((chunk, idx) => new Promise((resolve, reject) => {
      let settled = false;
      const worker = new Worker(workerFile, {
        workerData: makeWorkerData(chunk, idx),
        execArgv: ['--import', REGISTER_HOOKS_PATH]
      });
      worker.on('message', (msg) => {
        if (!settled) {
          settled = true;
          resolve(msg);
        }
      });
      worker.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      worker.on('exit', (code) => {
        if (!settled && code !== 0) {
          settled = true;
          reject(new Error(`Worker exited unexpectedly with code ${code}`));
        } else if (!settled) {
          settled = true;
          reject(new Error('Worker exited without posting a result'));
        }
      });
    }))
  );
}
