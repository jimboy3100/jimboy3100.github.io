'use strict';
const http = require('http');
const https = require('https');

const REDIRECT = new Set([301, 302, 303, 307, 308]);

// One deadline covers DNS, connection, redirects and the complete response.
async function fetchUpdateText(url, { timeoutMs = 10000, maxBytes = 65536 } = {}) {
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
            const options = { signal: controller.signal };
            if (transport === https) options.rejectUnauthorized = true;
            const response = await new Promise((resolve, reject) => {
                transport.get(target, options, resolve).once('error', reject);
            });
            if (REDIRECT.has(response.statusCode)) {
                response.destroy();
                if (redirects >= 5 || !response.headers.location) throw new Error('Invalid update redirect');
                const next = new URL(response.headers.location, target);
                if (target.protocol === 'https:' && next.protocol !== 'https:') {
                    throw new Error('Insecure update redirect');
                }
                target = next;
                continue;
            }
            if (response.statusCode < 200 || response.statusCode >= 300) {
                response.destroy();
                throw new Error('Update HTTP status ' + response.statusCode);
            }
            if (Number(response.headers['content-length']) > maxBytes) {
                response.destroy();
                throw new Error('Update response too large');
            }
            const chunks = [];
            let size = 0;
            for await (const chunk of response) {
                size += chunk.length;
                if (size > maxBytes) throw new Error('Update response too large');
                chunks.push(chunk);
            }
            return Buffer.concat(chunks).toString('utf8');
        }
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { fetchUpdateText };
