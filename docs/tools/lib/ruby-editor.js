import { requestWorker } from './worker-host.js';

export function createRubyEditor(input, highlighted) {
  let timer;
  let revision = 0;

  function paint(markup) {
    // Rust の字句解析器が返す固定クラスとエスケープ済みのテキストだけを表示する。
    highlighted.innerHTML = markup;
  }

  function refresh() {
    clearTimeout(timer);
    const request = ++revision;
    const source = input.value;
    timer = setTimeout(async () => {
      try {
        const result = await requestWorker('highlight', source);
        if (request === revision) paint(result);
      } catch {
        if (request === revision) highlighted.textContent = source;
      }
    }, 200);
  }

  input.addEventListener('input', refresh);
  return {
    setSource(source) {
      input.value = source;
      refresh();
    },
    showResult(source, markup) {
      if (source === input.value) {
        clearTimeout(timer);
        revision += 1;
        paint(markup);
      }
    },
  };
}
