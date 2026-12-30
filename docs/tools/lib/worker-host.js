export function requestWorker(action, source, timeoutMs = 5000, signal, tool = 'see') {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(new URL('./rad-worker.mjs', import.meta.url), { type: 'module' });
    const timeout = setTimeout(() => finish(reject, new Error('制限時間を超えたため停止しました。')), timeoutMs);

    function abort() {
      finish(reject, signal.reason);
    }

    function finish(settle, value) {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      worker.terminate();
      settle(value);
    }
    worker.onmessage = ({ data }) => {
      if (data.ok) finish(resolve, data.result);
      else finish(reject, Object.assign(new Error(data.error), { log: data.log }));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(reject, new Error('計算用 Worker を起動または実行できませんでした。'));
    };
    worker.onmessageerror = () => finish(reject, new Error('計算結果を読み取れませんでした。'));
    signal?.addEventListener('abort', abort, { once: true });
    worker.postMessage({ action, source, tool });
  });
}
