import { detectCapabilities } from './lib/capabilities.js';
import { bindWebMcpPreference } from './lib/webmcp.js';

const { modelContext, wasm, worker } = detectCapabilities();
bindWebMcpPreference(document.getElementById('webmcp'), document.getElementById('mcp-status'),
  Boolean(modelContext && wasm && worker));
