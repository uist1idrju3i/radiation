import { makeSweepSource } from './see-source.js';
import { requestWorker } from './worker-host.js';

const name = 'radiation_see_cross_section';

export function enableSeeWebMcp(context) {
  if (typeof context?.registerTool !== 'function') {
    throw new Error('このブラウザーでは WebMCP の登録を利用できません。');
  }
  let enabled = true;
  const controller = new AbortController();
  const registration = context.registerTool({
    name,
    signal: controller.signal,
    description: '入力された陽子照射条件1点の SEE 断面積またはゼロ事象の上限を計算します。',
    inputSchema: {
      type: 'object',
      properties: {
        energy_mev: { type: 'number', exclusiveMinimum: 0, maximum: 1e6 },
        fluence_cm2: { type: 'number', minimum: 1e-6, maximum: 1e20 },
        events: { type: ['string', 'null'], pattern: '^[0-9]{1,20}$' },
        confidence: { type: 'number', minimum: 0.5, maximum: 0.999 },
      },
      required: ['energy_mev', 'fluence_cm2', 'events', 'confidence'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async execute(input) {
      try {
        if (!enabled || !input || typeof input !== 'object' || Object.keys(input).length !== 4
            || !Number.isFinite(input.energy_mev) || input.energy_mev <= 0 || input.energy_mev > 1e6
            || !Number.isFinite(input.fluence_cm2) || input.fluence_cm2 < 1e-6 || input.fluence_cm2 > 1e20
            || !Number.isFinite(input.confidence) || input.confidence < 0.5 || input.confidence > 0.999
            || !(input.events === null || (typeof input.events === 'string' && /^[0-9]{1,20}$/.test(input.events)))) {
          throw new Error('WebMCP に指定できる計算条件の範囲を確認してください。');
        }
        const source = makeSweepSource([input], input.confidence);
        const { result } = await requestWorker('run', source);
        if (!enabled) throw new Error('WebMCP は無効です。');
        return { content: [{ type: 'text', text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] };
      }
    },
  }, { signal: controller.signal });
  return () => {
    enabled = false;
    try {
      if (typeof context.unregisterTool === 'function') context.unregisterTool(name);
      else if (typeof registration === 'function') registration();
      else if (typeof registration?.unregister === 'function') registration.unregister();
      else if (typeof registration?.abort === 'function') registration.abort();
    } finally {
      controller.abort();
    }
  };
}
