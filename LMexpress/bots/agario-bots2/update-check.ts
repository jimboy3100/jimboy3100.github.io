'use strict';
import http = require('http');
import https = require('https');

const REDIRECT = new Set<number>([301, 302, 303, 307, 308]);

interface FetchUpdateOptions {
    timeoutMs?: number;
    maxBytes?: number;
}

// One deadline covers DNS, connection, redirects and the complete response.
async function fetchUpdateText(url: string, opts: FetchUpdateOptions = {}): Promise<string> {
    const timeoutMs = opts.timeoutMs === undefined ? 10000 : opts.timeoutMs;
    const maxBytes = opts.maxBytes === undefined ? 65536 : opts.maxBytes;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        let target = new URL(url);
        for (let redirects = 0; ; redirects++) {
            if (target.protocol !== 'https:' && target.protocol !== 'http:') {
                throw new Error('Unsupported update URL protocol');
            }
            if (target.username || target.password) throw new Error('Credentials in update URL are not supported');
            const transport = target.protocol === 'https:' ? https : http;
            const options: https.RequestOptions = { signal: controller.signal };
            if (transport === https) options.rejectUnauthorized = true;
            const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
                transport.get(target, options, resolve).once('error', reject);
            });
            const statusCode = response.statusCode || 0;
            if (REDIRECT.has(statusCode)) {
                response.destroy();
                if (redirects >= 5 || !response.headers.location) throw new Error('Invalid update redirect');
                const next = new URL(response.headers.location, target);
                if (target.protocol === 'https:' && next.protocol !== 'https:') {
                    throw new Error('Insecure update redirect');
                }
                target = next;
                continue;
            }
            if (statusCode < 200 || statusCode >= 300) {
                response.destroy();
                throw new Error('Update HTTP status ' + statusCode);
            }
            if (Number(response.headers['content-length']) > maxBytes) {
                response.destroy();
                throw new Error('Update response too large');
            }
            const chunks: Uint8Array[] = [];
            let size = 0;
            for await (const chunk of response) {
                const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
                size += buf.length;
                if (size > maxBytes) throw new Error('Update response too large');
                chunks.push(buf);
            }
            return Buffer.concat(chunks).toString('utf8');
        }
    } finally {
        clearTimeout(timer);
    }
}

export = { fetchUpdateText };
