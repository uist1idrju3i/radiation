import { detectCapabilities } from './lib/capabilities.js';
import { bindWebMcpPreference } from './lib/webmcp.js';
import { bindAutoRecalc } from './lib/auto-recalc.js';

const { modelContext, wasm, worker } = detectCapabilities();
bindAutoRecalc(document.getElementById('auto-run'), document.getElementById('auto-status'));
bindWebMcpPreference(document.getElementById('webmcp'), document.getElementById('mcp-status'),
  Boolean(modelContext && wasm && worker));
