export function createDraft(name, status) {
  const key = 'radiation.moe:tools:' + name + ':v1';
  const unavailable = 'このブラウザーでは下書きを保存できません。必要なデータはファイルに保存してください。';
  function access(operation) {
    try {
      return operation(localStorage);
    } catch {
      status.textContent = unavailable;
      return null;
    }
  }
  return {
    load() {
      return access((store) => JSON.parse(store.getItem(key)));
    },
    save(draft) {
      access((store) => store.setItem(key, JSON.stringify(draft)));
    },
    clear() {
      return access((store) => {
        store.removeItem(key);
        return true;
      });
    },
  };
}

export function createEventLog(root, changed) {
  const form = root.querySelector('form');
  const list = root.querySelector('tbody');
  const kind = form.elements.namedItem('kind');
  const comment = form.elements.namedItem('comment');
  const status = root.querySelector('[role="status"]');
  const kinds = new Set([...kind.options].map(({ value }) => value));
  const limit = 200;
  let entries = [];

  function render() {
    list.replaceChildren();
    for (const entry of entries) {
      const row = list.insertRow();
      for (const value of [entry.timestamp, entry.kind, entry.comment]) row.insertCell().textContent = value;
    }
    list.closest('table').hidden = entries.length === 0;
    form.querySelector('button').disabled = entries.length >= limit;
    status.textContent = entries.length >= limit ? '200件に達しました。必要な記録を保存してから下書きを消去してください。' : '';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (entries.length >= limit || !kinds.has(kind.value) || comment.value.length > 500) return;
    entries.push({ timestamp: new Date().toISOString(), kind: kind.value, comment: comment.value.trim() });
    comment.value = '';
    render();
    changed();
  });
  render();

  return {
    entries: () => entries,
    restore(saved) {
      entries = Array.isArray(saved) ? saved.slice(0, limit).filter((entry) =>
        typeof entry?.timestamp === 'string' && entry.timestamp.length <= 30 && kinds.has(entry.kind)
        && typeof entry.comment === 'string' && entry.comment.length <= 500) : [];
      render();
    },
  };
}

export function withEventLogCsv(csv, entries) {
  if (!entries.length) return csv ?? '';
  const cell = (value) => '"' + (/^[\s\uFEFF]*[=+@-]|^[\r\n\t]/u.test(value) ? "'" : '')
    + value.replaceAll('"', '""') + '"';
  return (csv || '') + '\n# event_log\ntimestamp_utc,event,comment\n'
    + entries.map(({ timestamp, kind, comment }) => [timestamp, kind, comment].map(cell).join(',')).join('\n') + '\n';
}
