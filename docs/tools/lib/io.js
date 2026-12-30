export function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function copySource(editor) {
  if (typeof navigator.clipboard?.writeText === 'function'
      && (document.permissionsPolicy ?? document.featurePolicy)?.allowsFeature('clipboard-write') !== false) {
    try {
      await navigator.clipboard.writeText(editor.value);
      return;
    } catch {
      // 直接コピーできない環境では入力欄からコピーする。
    }
  }
  editor.focus();
  editor.select();
  if (!document.execCommand('copy')) throw new Error('Ruby を選択しました。ブラウザーのコピー操作を使ってください。');
}

export function bindDrawio(button, plot, save, link) {
  function open() {
    if (button.disabled || plot.hidden) return;
    save.click();
    link.click();
  }
  button.addEventListener('click', open);
  plot.addEventListener('dblclick', open);
}

export async function readRubyFile(file) {
  if (file.size > 65536) throw new Error('Ruby ファイルは 64 KiB 以下にしてください。');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error('UTF-8 の Ruby ファイルを選んでください。');
  }
}
