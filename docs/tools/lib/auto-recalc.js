const key = 'radiation.tools.global.auto-recalc.v1';

export function bindAutoRecalc(checkbox, status, onChange) {
  function refresh() {
    try {
      checkbox.checked = localStorage.getItem(key) === 'true';
      status.textContent = '';
    } catch {
      status.textContent = '自動再計算の共通設定を読み込めません。';
    }
    onChange?.(checkbox.checked);
  }

  checkbox.addEventListener('change', () => {
    try {
      localStorage.setItem(key, String(checkbox.checked));
      status.textContent = '';
    } catch {
      status.textContent = '自動再計算の共通設定を保存できません。';
    }
    onChange?.(checkbox.checked);
  });
  addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) refresh();
  });
  addEventListener('pageshow', refresh);
  refresh();
}
