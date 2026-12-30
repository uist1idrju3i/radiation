import { downloadFile } from './io.js';

const draftKey = (name) => 'radiation.moe:tools:' + name + ':v1';

function accessStorage(operation, status) {
  const unavailable = 'このブラウザーでは下書きを保存できません。必要なデータはファイルに保存してください。';
  try {
    return operation(localStorage);
  } catch {
    status.textContent = unavailable;
    return null;
  }
}

export function createDraft(name, status) {
  const key = draftKey(name);
  const access = (operation) => accessStorage(operation, status);
  return {
    load() {
      return access((store) => JSON.parse(store.getItem(key)));
    },
    save(draft) {
      access((store) => {
        const events = JSON.parse(store.getItem(key))?.events;
        store.setItem(key, JSON.stringify({ ...draft, events }));
      });
    },
  };
}

export function createEventLog(root, name, download, storageStatus) {
  const form = root.querySelector('form');
  const list = root.querySelector('tbody');
  const kind = form.elements.namedItem('kind');
  const comment = form.elements.namedItem('comment');
  const status = root.querySelector('[role="status"]');
  const kinds = new Set([...kind.options].map(({ value }) => value));
  const limit = 200;
  const key = draftKey(name) + ':events';
  const access = (operation) => accessStorage(operation, storageStatus);
  const locked = (operation) => navigator.locks ? navigator.locks.request(key, operation) : operation();
  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.textContent = '事象ログを .csv で保存';
  root.querySelector('.tool-table-wrap').after(saveButton);
  let entries = [];
  let unsaved = [];
  let adding = false;

  function stored() {
    return access((store) => {
      const saved = JSON.parse(store.getItem(key) ?? store.getItem(draftKey(name)) ?? 'null');
      const rows = Array.isArray(saved) ? saved : saved?.events;
      return Array.isArray(rows) ? rows.slice(0, limit).flatMap((entry, index) =>
        typeof entry?.timestamp === 'string' && entry.timestamp.length <= 30 && kinds.has(entry.kind)
        && typeof entry.comment === 'string' && entry.comment.length <= 500
          ? [{ ...entry, id: typeof entry.id === 'string' ? entry.id : 'legacy-' + index }] : []) : [];
    });
  }

  function merge(saved, pending) {
    return [...new Map([...saved, ...pending].map((entry) => [entry.id, entry])).values()];
  }

  function render() {
    list.replaceChildren();
    for (const entry of entries) {
      const row = list.insertRow();
      for (const value of [entry.timestamp, entry.kind, entry.comment]) row.insertCell().textContent = value;
    }
    list.closest('table').hidden = entries.length === 0;
    form.querySelector('button').disabled = adding || entries.length >= limit;
    saveButton.disabled = !download || entries.length === 0;
    status.textContent = entries.length >= limit ? '200件に達しました。必要な記録を保存してから下書きを消去してください。' : '';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (adding || entries.length >= limit || !kinds.has(kind.value) || comment.value.length > 500) return;
    adding = true;
    const timestamp = new Date().toISOString();
    const id = globalThis.crypto?.randomUUID?.() ?? timestamp + '-' + Math.random().toString(36).slice(2);
    const input = comment.value;
    const pending = [...unsaved, { id, timestamp, kind: kind.value, comment: input.trim() }];
    render();
    try {
      await locked(() => {
        const latest = stored() ?? entries;
        const merged = merge(latest, pending);
        if (merged.length > limit) {
          entries = latest;
          return;
        }
        entries = merged;
        const saved = access((store) => {
          store.setItem(key, JSON.stringify(entries));
          return true;
        });
        unsaved = saved ? [] : pending;
        if (comment.value === input) comment.value = '';
      });
    } finally {
      adding = false;
      render();
    }
  });
  function refresh() {
    entries = merge(stored() ?? entries, unsaved).slice(0, limit);
    render();
  }
  addEventListener('storage', (event) => {
    if (event.key === key || event.key === draftKey(name) || event.key === null) refresh();
  });
  saveButton.addEventListener('click', () => downloadFile(name + '-events.csv', eventLogCsv(entries), 'text/csv;charset=utf-8'));
  refresh();

  return {
    entries: () => entries,
    async clear() {
      return locked(() => access((store) => {
        store.removeItem(draftKey(name));
        store.removeItem(key);
        return true;
      }));
    },
  };
}

function eventLogCsv(entries) {
  const cell = (value) => '"' + (/^[\s\uFEFF]*[=+@-]|^[\r\n\t]/u.test(value) ? "'" : '')
    + value.replaceAll('"', '""') + '"';
  return 'timestamp,event,comment\n'
    + entries.map(({ timestamp, kind, comment }) => [timestamp, kind, comment].map(cell).join(',')).join('\n') + '\n';
}
