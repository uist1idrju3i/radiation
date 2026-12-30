export function requestWorker(action, source, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./rad-worker.mjs', import.meta.url), { type: 'module' });
    const timeout = setTimeout(() => finish(reject, new Error('制限時間を超えたため停止しました。')), timeoutMs);

    function finish(settle, value) {
      clearTimeout(timeout);
      worker.terminate();
      settle(value);
    }
    worker.onmessage = ({ data }) => {
      if (data.ok) finish(resolve, data.result);
      else finish(reject, new Error(data.error));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(reject, new Error('計算用 Worker を起動または実行できませんでした。'));
    };
    worker.onmessageerror = () => finish(reject, new Error('計算結果を読み取れませんでした。'));
    worker.postMessage({ action, source });
  });
}
