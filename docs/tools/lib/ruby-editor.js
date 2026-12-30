import { requestWorker } from './worker-host.js';

export function createRubyEditor(input, highlighted) {
  const backdrop = highlighted.parentElement;
  let timer;
  let revision = 0;

  function syncScroll() {
    backdrop.scrollTop = input.scrollTop;
    backdrop.scrollLeft = input.scrollLeft;
  }

  function paint(source, markup) {
    // Rust の字句解析器が返す固定クラスとエスケープ済みのテキストだけを表示する。
    if (markup == null) highlighted.textContent = source;
    else highlighted.innerHTML = markup;
    if (source.endsWith('\n')) highlighted.append('\n');
    syncScroll();
  }

  function refresh() {
    clearTimeout(timer);
    const request = ++revision;
    const source = input.value;
    paint(source);
    timer = setTimeout(async () => {
      try {
        const result = await requestWorker('highlight', source);
        if (request === revision) paint(source, result);
      } catch {
        if (request === revision) paint(source);
      }
    }, 200);
  }

  input.addEventListener('input', refresh);
  input.addEventListener('scroll', syncScroll);
  input.closest('details')?.addEventListener('toggle', syncScroll);
  input.classList.add('tool-editor-overlay');
  return {
    setSource(source) {
      input.value = source;
      refresh();
    },
    showResult(source, markup) {
      if (source === input.value) {
        clearTimeout(timer);
        revision += 1;
        paint(source, markup);
      }
    },
  };
}
