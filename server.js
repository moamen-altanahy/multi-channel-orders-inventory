// Local development server: the same handlers Vercel runs, plus the operations routes and
// the static dashboard. CI uses this to exercise the real HTTP surface.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const kit = require('./ops/kit_node.cjs');

const ROUTES = {
    '/api/orders': require('./api/orders'),
    '/api/audit': require('./api/audit'),
    '/api/products': require('./api/products'),
    '/api/stats': require('./api/stats'),
};
const STATIC = { '/': 'index.html', '/app.js': 'app.js', '/kit.css': 'kit.css', '/kit.js': 'kit.js',
                 '/demo/video': 'docs/walkthrough-video.mp4' };
const PORT = Number(process.env.PORT || 3000);

function dbCheck() {
    return require('./api/_db').pool.query('SELECT 1');
}

const server = http.createServer(async (req, res) => {
    // The same headers Vercel applies to every path (see vercel.json), so a local run and the
    // deployed site answer alike - the e2e check found the deployed-only gap.
    // Count this request towards the latency and 5xx numbers /api/metrics reports.
    kit.observe(req, res);
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    try {
        if (await kit.handleRaw(req, res, { appName: 'Multi-channel Orders and Inventory', dbCheck })) return;

        const url = new URL(req.url, 'http://localhost');
        const clean = url.pathname.replace(/\/+$/, '') || '/';

        if (ROUTES[clean]) {
            req.query = Object.fromEntries(url.searchParams);
            if (req.method === 'POST' || req.method === 'PUT') {
                try {
                    const raw = await kit.readBodyLimited(req, 64 * 1024);
                    req.body = raw ? JSON.parse(raw) : {};
                } catch (e) {
                    res.statusCode = 400;
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    return res.end(JSON.stringify({ error: 'invalid_json' }));
                }
            }
            // The Vercel runtime adds these helpers to the response object; local runs need them too.
            res.status = (code) => { res.statusCode = code; return res; };
            res.json = (body) => {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify(body));
                return res;
            };
            res.send = (body) => res.end(typeof body === 'string' ? body : JSON.stringify(body));
            return ROUTES[clean](req, res);
        }

        const file = STATIC[clean];
        if (file) {
            const full = path.join(__dirname, 'public', file);
            const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css'
                : file.endsWith('.mp4') ? 'video/mp4' : 'text/html';
            res.setHeader('Content-Type', type + '; charset=utf-8');
            return fs.createReadStream(full).pipe(res);
        }

        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ error: 'not found' }));
    } catch (e) {
        kit.log('error', 'unhandled', { error: String(e && e.message || e) });
        if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        return res.end(JSON.stringify({ error: 'internal error' }));
    }
});

server.listen(PORT, () => console.log(`multi-channel orders on http://localhost:${PORT}`));
module.exports = server;
