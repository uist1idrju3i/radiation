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

const labels = {
  preset: '入力例', confidence: '片側信頼水準', custom: '任意の信頼水準',
  'use-tilt': '斜入射換算', let: 'シリコンの LET', angle: '入射角', beam: 'ビームフルエンス',
  direction: '換算方向', 'beam-value': '換算する値', 'beam-unit': '電流単位',
  'beam-area': '照射面積', 'beam-charge': '電荷数',
  'weibull-mode': 'ワイブル曲線', 'weibull-sat': '飽和断面積', 'weibull-threshold': 'しきいエネルギー',
  'weibull-width': 'ワイブル曲線の幅', 'weibull-shape': 'ワイブル曲線の形状係数',
};
const display = (value) => value === '' || value == null ? '未入力'
  : typeof value === 'boolean' ? (value ? 'はい' : 'いいえ')
  : ({ to_flux: '電流からフラックス', to_current: 'フラックスから電流',
    active: '計測中', dead_time: '不感時間', off: 'ビーム停止' })[value] ?? String(value);
const weibullModes = { off: '表示しない', fit: '観測点から参考フィット', manual: '手入力' };
const displayWeibullMode = (value) => Object.hasOwn(weibullModes, value) ? weibullModes[value] : display(value);

export function rubyDiff(before, after) {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  let first = 0;
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (first < Math.min(oldEnd, newEnd) && oldLines[first] === newLines[first]) first++;
  while (oldEnd > first && newEnd > first && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return ['Ruby（' + (first + 1) + '行目から）',
    ...oldLines.slice(first, oldEnd).map((line) => '- ' + line),
    ...newLines.slice(first, newEnd).map((line) => '+ ' + line)];
}

function draftDiff(previous, current) {
  if (!previous) return ['この履歴で最も古い状態'];
  const changes = [];
  const change = (label, before, after, format = display) => {
    if (!same(before, after)) changes.push(label + '：' + format(before) + ' → ' + format(after));
  };
  for (const id of Object.keys(current.fields)) {
    if (Object.hasOwn(labels, id)) {
      change(labels[id], previous.fields[id], current.fields[id], id === 'weibull-mode' ? displayWeibullMode : display);
    }
  }
  const before = previous.points ?? previous.rows;
  const after = current.points ?? current.rows;
  const columns = current.points ? ['エネルギー', 'フルエンス', '事象数', '観測済み'] : ['状態', 'フラックス', '時間'];
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const name = (current.points ? '照射点 ' : '照射区間 ') + (i + 1);
    columns.forEach((column, index) => change(name + '・' + column, before[i]?.[index], after[i]?.[index]));
  }
  change('Ruby を手動編集', previous.rubyDirty ?? previous.dirty, current.rubyDirty ?? current.dirty);
  if (previous.source !== current.source) changes.push(...rubyDiff(previous.source, current.source));
  if (current.fluence && previous.fluence) {
    const plan = draftDiff(previous.fluence, current.fluence);
    if (plan.length) changes.push('試験計画', ...plan);
  } else if (current.fluence) changes.push('試験計画を追加');
  return changes;
}

export function createDraft(name, status, restore, previousFluence, {
  scope: scopeText = '試験計画、試験結果の入力と Ruby を復元します。',
  valid = (state) => state?.fields && typeof state.source === 'string' && Array.isArray(state.points ?? state.rows),
  describe = draftDiff,
} = {}) {
  const key = draftKey(name);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = '保存履歴（元に戻す）';
  const list = document.createElement('ol');
  const empty = document.createElement('p');
  empty.textContent = '保存履歴はありません。';
  const scope = document.createElement('p');
  scope.textContent = scopeText;
  details.append(summary, scope, empty, list);
  status.after(details);
  savedStatus(status);
  let baseline;
  let pending;
  let timer;
  let history = [];
  const readHistory = (saved) => (Array.isArray(saved?.history) ? saved.history.slice(-20) : []).filter((entry) =>
    Number.isFinite(entry?.timestamp) && valid(entry.state));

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
      const diff = document.createElement('pre');
      diff.className = 'tool-history-diff';
      const previous = history[index - 1];
      const changes = previous ? describe(previous.state, entry.state) : ['この履歴で最も古い状態'];
      diff.textContent = changes.length ? changes.join('\n') : '変更なし';
      row.append(clock(entry.timestamp) + ' ', button, diff);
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
      store.setItem(key, JSON.stringify({ ...state, savedAt: timestamp, history: next }));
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
    sync(apply) {
      addEventListener('storage', (event) => {
        if (event.key !== key || event.storageArea !== localStorage) return;
        flush();
        const state = this.load();
        if (valid(state)) apply(state);
      });
    },
    save(state) {
      pending = { ...pending, ...state };
      clearTimeout(timer);
      timer = setTimeout(flush, 450);
    },
    flush,
    clear() {
      return accessStorage((store) => {
        store.removeItem(key);
        if (previousFluence) store.removeItem(draftKey(previousFluence));
        clearTimeout(timer);
        pending = undefined;
        return true;
      }, status);
    },
  };
}
