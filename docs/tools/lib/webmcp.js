const maxCodeBytes = 16 * 1024;
const encoder = new TextEncoder();
const preferenceKey = 'radiation.tools.global.webmcp.v1';

export function bindWebMcpPreference(checkbox, status, supported, register) {
  let unregister;

  function refresh() {
    try {
      checkbox.checked = localStorage.getItem(preferenceKey) === 'true';
      checkbox.disabled = false;
      if (supported && checkbox.checked && register) unregister ??= register();
      else stop();
      const state = checkbox.checked ? '有効' : '無効';
      status.textContent = 'サイト共通の設定：' + state + '。' + (supported ? ' このブラウザーは WebMCP に対応しています。'
        : ' このブラウザーでは WebMCP を利用できません。');
    } catch (error) {
      stop();
      checkbox.disabled = true;
      status.textContent = 'WebMCP の設定を適用できません：' + error.message;
    }
  }

  function stop() {
    const release = unregister;
    unregister = undefined;
    release?.();
  }

  checkbox.addEventListener('change', () => {
    try {
      localStorage.setItem(preferenceKey, String(checkbox.checked));
      refresh();
    } catch (error) {
      refresh();
      status.textContent = 'WebMCP の設定を保存できません：' + error.message;
    }
  });
  addEventListener('storage', (event) => {
    if (event.key === preferenceKey || event.key === null) refresh();
  });
  addEventListener('pagehide', stop);
  addEventListener('pageshow', refresh);
  refresh();
}

export function enableRubyWebMcp(context, name, description, runRuby) {
  if (typeof context?.registerTool !== 'function') {
    throw new Error('このブラウザーでは WebMCP の登録を利用できません。');
  }
  const controller = new AbortController();
  const { signal } = controller;
  const registration = context.registerTool({
    name,
    signal,
    description,
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', minLength: 1, maxLength: maxCodeBytes },
      },
      required: ['code'],
      additionalProperties: false,
    },
    async execute(input) {
      try {
        signal.throwIfAborted();
        if (!input || typeof input !== 'object' || Array.isArray(input)
            || Object.keys(input).length !== 1 || !Object.hasOwn(input, 'code')
            || typeof input.code !== 'string' || input.code.length > maxCodeBytes
            || !input.code.trim() || encoder.encode(input.code).length > maxCodeBytes) {
          throw new Error('Ruby コードを UTF-8 で16 KiB 以内にしてください。空のコードは実行できません。');
        }
        const result = await runRuby(input.code, signal);
        signal.throwIfAborted();
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] };
      }
    },
  }, { signal });
  return () => {
    try {
      if (typeof context.unregisterTool === 'function') context.unregisterTool(name);
      else if (typeof registration === 'function') registration();
      else if (typeof registration?.unregister === 'function') registration.unregister();
      else if (typeof registration?.abort === 'function') registration.abort();
    } finally {
      controller.abort(new Error('WebMCP は無効です。'));
    }
  };
}
