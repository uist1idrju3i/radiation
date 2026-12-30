const name = 'radiation_see_run_ruby';
const maxCodeBytes = 16 * 1024;
const encoder = new TextEncoder();

export function enableSeeWebMcp(context, runRuby) {
  if (typeof context?.registerTool !== 'function') {
    throw new Error('このブラウザーでは WebMCP の登録を利用できません。');
  }
  const controller = new AbortController();
  const { signal } = controller;
  const registration = context.registerTool({
    name,
    signal,
    description: 'Ruby エディターの内容を置き換え、陽子 SEE のスイープや斜入射換算を実行します。',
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
