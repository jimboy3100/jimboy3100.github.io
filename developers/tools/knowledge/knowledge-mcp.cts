'use strict';
// Local read-only MCP adapter for public, static knowledge files.
// Supports 2025-11-25 and compatible initialize-handshake clients; no HTTP listener.
import fs = require('node:fs');
import path = require('node:path');
import readline = require('node:readline');

interface DocEntry {
    name?: string;
    url?: string;
}
interface KnowledgeDoc {
    resources?: DocEntry[];
    features?: DocEntry[];
    mechanics?: DocEntry[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const base = path.join(__dirname, '..', '..', '..', 'knowledge');
const files: Record<string, string> = {
    get_legend_mod_features: 'features.json',
    get_game_mechanics: 'mechanics.json',
    get_supported_game_modes: 'modes.json',
    get_game_information: 'game.json',
    get_official_resources: 'resources.json'
};
const empty = { type: 'object', properties: {}, additionalProperties: false };
const tools = Object.keys(files).map(name => ({
    name,
    description: 'Read public ' + files[name] + ' documentation; not live server data.',
    inputSchema: empty,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}));
tools.push({
    name: 'search_documentation',
    description: 'Search the curated public resource titles and documented feature/mechanic names; returns source URLs.',
    inputSchema: {
        type: 'object',
        properties: { query: { type: 'string', minLength: 1, maxLength: 200 } } as unknown as Record<string, never>,
        required: ['query'],
        additionalProperties: false
    } as typeof empty & { required: string[] },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
});
const read = (f: string): unknown => JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')) as unknown;
const version = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const send = (x: Record<string, unknown>): boolean => process.stdout.write(JSON.stringify(x) + '\n');
let initialized = false;
const reply = (id: unknown, res: Record<string, unknown>): boolean => send({ jsonrpc: '2.0', id, result: res });
const error = (id: unknown, code: number, message: string): boolean => send({ jsonrpc: '2.0', id, error: { code, message } });
const result = (x: unknown): Record<string, unknown> => ({ content: [{ type: 'text', text: JSON.stringify(x, null, 2) }] });
readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false }).on('line', line => {
    let q: unknown;
    try { q = JSON.parse(line); } catch { return error(null, -32700, 'Parse error'); }
    if (!isRecord(q) || q['jsonrpc'] !== '2.0' || typeof q['method'] !== 'string') return error(isRecord(q) ? (q['id'] ?? null) : null, -32600, 'Invalid request');
    if (!Object.prototype.hasOwnProperty.call(q, 'id')) { if (q['method'] === 'notifications/initialized') initialized = true; return; }
    const id = q['id'];
    const method = q['method'];
    const params = q['params'] === undefined ? {} : q['params'];
    if (!isRecord(params)) return error(id, -32602, 'Invalid params');
    if (method === 'initialize') {
        const pv = typeof params['protocolVersion'] === 'string' ? params['protocolVersion'] : '';
        const v = version.includes(pv) ? pv : version[0];
        return reply(id, { protocolVersion: v, capabilities: { tools: {} }, serverInfo: { name: 'legend-mod-public-knowledge', version: '1.0.0' }, instructions: 'Read-only local snapshot of public documentation. Follow source URLs for current facts.' });
    }
    if (method === 'ping') return reply(id, {});
    if (method === 'server/discover') return error(id, -32601, 'Use initialize-handshake protocol');
    if (!initialized) return error(id, -32002, 'Initialize first');
    if (method === 'tools/list') return reply(id, { tools });
    if (method !== 'tools/call') return error(id, -32601, 'Method not found');
    const name = typeof params['name'] === 'string' ? params['name'] : '';
    const args = params['arguments'] ?? {};
    if (!isRecord(args)) return error(id, -32602, 'Invalid arguments');
    try {
        if (Object.hasOwn(files, name)) {
            if (Object.keys(args).length) return error(id, -32602, 'No arguments supported');
            return reply(id, result(read(files[name]!)));
        }
        if (name === 'search_documentation') {
            if (Object.keys(args).some(k => k !== 'query') || typeof args['query'] !== 'string' || !args['query'].trim() || args['query'].length > 200) return error(id, -32602, 'Invalid query');
            const terms = args['query'].toLowerCase().trim().split(/\s+/);
            const resDoc = read('resources.json') as KnowledgeDoc;
            const featDoc = read('features.json') as KnowledgeDoc;
            const mechDoc = read('mechanics.json') as KnowledgeDoc;
            const rows: DocEntry[] = [...(resDoc.resources || []), ...(featDoc.features || []), ...(mechDoc.mechanics || [])];
            return reply(id, result(rows.filter(r => terms.every(t => String(r.name || '').toLowerCase().includes(t) || String(r.url || '').toLowerCase().includes(t))).slice(0, 30)));
        }
        return error(id, -32602, 'Unknown tool');
    } catch (e) { return reply(id, { isError: true, content: [{ type: 'text', text: 'Public knowledge snapshot unavailable.' }] }); }
});
export {};
