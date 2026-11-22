/**
 * A timeout that keeps its pace in a tab nobody is looking at. The browser slows the ordinary timers of a hidden page
 * (once a second, then once a minute), which would make the auto mode of the tall grass crawl while the player is on
 * another site; a timer running in a Web Worker is not slowed down.
 */
let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, () => void>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    const src = `self.onmessage = (e) => { const { id, ms } = e.data; setTimeout(() => self.postMessage(id), ms); };`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e: MessageEvent<number>) => {
      const fn = waiting.get(e.data);
      waiting.delete(e.data);
      fn?.();
    };
  } catch {
    worker = null; // no workers (very old browser): the ordinary timer is used
  }
  return worker;
}

/** Calls `fn` after `ms`; returns the function that cancels it */
export function setBgTimeout(fn: () => void, ms: number): () => void {
  const w = getWorker();
  if (!w) {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  }
  const id = ++next;
  waiting.set(id, fn);
  w.postMessage({ id, ms });
  return () => void waiting.delete(id);
}
