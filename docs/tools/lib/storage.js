import { downloadFile } from './io.js';

const draftKey = (name) => 'radiation.moe:tools:' + name + ':v1';
const clock = (timestamp) => new Date(timestamp).toLocaleTimeString('ja-JP', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function savedStatus(status, timestamp) {
  if (timestamp > Number(status.dataset.savedAt || 0)) status.dataset.savedAt = timestamp;
  status.dataset.state = 'ok';
  status.textContent = status.dataset.savedAt ? '自動保存：最終保存 ' + clock(Number(status.dataset.savedAt))
    : '自動保存：まだ保存していません。';
}

function accessStorage(operation, status, write = false) {
  try {
    const result = operation(localStorage);
    if (write && result) savedStatus(status, result);
    return result;
  } catch (error) {
    const reason = error.name === 'QuotaExceededError' ? '保存容量の上限に達しました。'
      : error.name === 'SyntaxError' ? '保存データを読み取れません。' : 'ブラウザーの保存領域を利用できません。';
    status.dataset.state = 'error';
    status.textContent = '自動保存エラー：' + reason + (status.dataset.savedAt
      ? ' 最終保存 ' + clock(Number(status.dataset.savedAt)) : ' 正常に保存した記録はありません。');
    return null;
  }
}

function draftDiff(previous, current) {
  if (!previous) return 'この履歴で最も古い状態';
  const changes = [];
  const fields = Object.keys(current.fields).filter((key) => !same(previous.fields[key], current.fields[key]));
  if (fields.length) changes.push('照射条件 ' + fields.length + ' 項目を変更');
  const before = previous.points ?? previous.rows;
  const after = current.points ?? current.rows;
  if (before.length !== after.length) changes.push('入力行 ' + before.length + ' → ' + after.length);
  else if (!same(before, after)) changes.push('入力行を変更');
  if (previous.source !== current.source || (previous.rubyDirty ?? previous.dirty) !== (current.rubyDirty ?? current.dirty)) {
    const lines = (source) => source.split('\n').length;
    changes.push('Ruby を変更（' + lines(previous.source) + ' → ' + lines(current.source) + ' 行）');
  }
  if (current.fluence && previous.fluence) {
    const fluenceChanges = draftDiff(previous.fluence, current.fluence);
    if (fluenceChanges) changes.push('フルエンス：' + fluenceChanges);
  } else if (current.fluence) changes.push('フルエンス条件を追加');
  return changes.join('、');
}

export function createDraft(name, status, restore, previousFluence) {
  const key = draftKey(name);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = '保存履歴（元に戻す）';
  const list = document.createElement('ol');
  const empty = document.createElement('p');
  empty.textContent = '保存履歴はありません。';
  const scope = document.createElement('p');
  scope.textContent = '照射条件と Ruby を復元します。事象ログは変わりません。';
  details.append(summary, scope, empty, list);
  status.after(details);
  savedStatus(status);
  let baseline;
  let pending;
  let timer;
  let history = [];
  const readHistory = (saved) => (Array.isArray(saved?.history) ? saved.history.slice(-20) : []).filter((entry) =>
    Number.isFinite(entry?.timestamp) && entry.state?.fields && typeof entry.state.source === 'string'
    && Array.isArray(entry.state.points ?? entry.state.rows));

  function render() {
    list.replaceChildren();
    empty.hidden = history.length !== 0;
    for (let index = history.length - 1; index >= 0; index--) {
      const entry = history[index];
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'この状態へ戻す';
      button.addEventListener('click', () => restore(entry.state));
      row.append(clock(entry.timestamp) + '　' + (draftDiff(history[index - 1]?.state, entry.state) || '変更なし') + ' ', button);
      list.append(row);
    }
  }

  function flush() {
    clearTimeout(timer);
    if (!pending) return;
    const patch = pending;
    accessStorage((store) => {
      const saved = JSON.parse(store.getItem(key));
      const snapshots = readHistory(saved);
      const current = Object.fromEntries(Object.keys(baseline.state)
        .map((field) => [field, saved?.[field] ?? baseline.state[field]]));
      const state = { ...current, ...patch };
      if (same(snapshots.at(-1)?.state, state)) {
        pending = undefined;
        return null;
      }
      if (!snapshots.length && baseline && !same(baseline.state, state)) snapshots.push(baseline);
      const timestamp = Date.now();
      snapshots.push({ timestamp, state });
      const next = snapshots.slice(-20);
      store.setItem(key, JSON.stringify({ ...state, events: saved?.events, savedAt: timestamp, history: next }));
      pending = undefined;
      history = next;
      render();
      return timestamp;
    }, status, true);
  }
  addEventListener('pagehide', flush);
  render();
  return {
    load() {
      return accessStorage((store) => {
        const saved = JSON.parse(store.getItem(key));
        if (Number.isFinite(saved?.savedAt)) savedStatus(status, saved.savedAt);
        history = readHistory(saved);
        render();
        if (!previousFluence || saved?.fluence) return saved;
        const legacy = JSON.parse(store.getItem(draftKey(previousFluence)));
        return Array.isArray(legacy?.rows) ? { ...saved, fluence: legacy } : saved;
      }, status);
    },
    initialize(state) {
      baseline = { timestamp: Date.now(), state };
    },
    save(state) {
      pending = { ...pending, ...state };
      clearTimeout(timer);
      timer = setTimeout(flush, 450);
    },
    flush,
    discardPending() {
      clearTimeout(timer);
      pending = undefined;
    },
  };
}

export function createEventLog(root, name, download, storageStatus, previousFluence) {
  const form = root.querySelector('form');
  const list = root.querySelector('tbody');
  const kind = form.elements.namedItem('kind');
  const comment = form.elements.namedItem('comment');
  const status = root.querySelector('[role="status"]');
  const kinds = new Set([...kind.options].map(({ value }) => value));
  const limit = 200;
  const key = draftKey(name) + ':events';
  const access = (operation, write) => accessStorage(operation, storageStatus, write);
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
      const read = (id) => {
        const draft = draftKey(id);
        const saved = JSON.parse(store.getItem(draft + ':events') ?? store.getItem(draft) ?? 'null');
        const rows = Array.isArray(saved) ? saved : saved?.events;
        return Array.isArray(rows) ? rows.slice(0, limit).flatMap((entry, index) =>
          typeof entry?.timestamp === 'string' && entry.timestamp.length <= 30 && kinds.has(entry.kind)
          && typeof entry.comment === 'string' && entry.comment.length <= 500
            ? [{ ...entry, id: typeof entry.id === 'string' ? entry.id : id + '-legacy-' + index }] : []) : [];
      };
      const current = read(name);
      if (!previousFluence || store.getItem(key) !== null) return current;
      return merge(current, read(previousFluence))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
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
          return Date.now();
        }, true);
        unsaved = saved ? [] : pending;
        if (comment.value === input) comment.value = '';
      });
    } finally {
      adding = false;
      render();
    }
  });
  function refresh() {
    const saved = stored();
    if (saved?.length) {
      const timestamp = Date.parse(saved.at(-1).timestamp);
      if (timestamp > Number(storageStatus.dataset.savedAt || 0)) savedStatus(storageStatus, timestamp);
    }
    entries = merge(saved ?? entries, unsaved);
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
        if (previousFluence) {
          store.removeItem(draftKey(previousFluence));
          store.removeItem(draftKey(previousFluence) + ':events');
        }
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
