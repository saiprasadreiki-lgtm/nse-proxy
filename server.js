/**
 * ProChart — Free Render NSE/BSE CORS Proxy Server
 * Zero external dependencies (runs on Node.js 18+ built-in http & fetch).
 *
 * Usage:
 *   Health check : GET /
 *   Proxy feed   : GET /?url=<encoded_yahoo_or_nse_url>
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// Render automatically injects process.env.PORT
const PORT = process.env.PORT || 3000;

// PWA Icon (SVG) for Android Home Screen & APK
const APP_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#131722"/>
  <rect x="116" y="220" width="44" height="140" rx="8" fill="#ef5350"/>
  <rect x="134" y="170" width="8" height="230" rx="4" fill="#ef5350"/>
  <rect x="234" y="150" width="44" height="190" rx="8" fill="#26a69a"/>
  <rect x="252" y="100" width="8" height="290" rx="4" fill="#26a69a"/>
  <rect x="352" y="110" width="44" height="165" rx="8" fill="#2962ff"/>
  <rect x="370" y="72" width="8" height="245" rx="4" fill="#2962ff"/>
</svg>`;

const APP_MANIFEST = JSON.stringify({
  name: 'ProChart — Personal Trading Terminal',
  short_name: 'ProChart',
  description: 'Live NSE/BSE, Crypto Spot & Perpetual Futures Charting + Scanner',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#131722',
  theme_color: '#131722',
  icons: [
    { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
  ],
});

const SERVICE_WORKER_JS = `
self.addEventListener('install', (e) => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
`;

// Allowed target domains so nobody else can misuse your free Render server
const ALLOWED_HOSTS = [
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
  'archives.nseindia.com',
  'www.nseindia.com',
  'fapi.binance.com',
  'api.india.delta.exchange',
  'api.coindcx.com',
  'public.coindcx.com',
];

/**
 * Helper to send a JSON or text response with open CORS headers
 */
function sendResponse(res, statusCode, body, contentType = 'application/json; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  // 1. Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    sendResponse(res, 204, '');
    return;
  }

  try {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const targetParam = reqUrl.searchParams.get('url');

    // 2. PWA Assets & Health Check Routes
    if (reqUrl.pathname === '/manifest.json') {
      sendResponse(res, 200, APP_MANIFEST, 'application/manifest+json; charset=utf-8');
      return;
    }
    if (reqUrl.pathname === '/icon.svg') {
      sendResponse(res, 200, APP_ICON_SVG, 'image/svg+xml; charset=utf-8');
      return;
    }
    if (reqUrl.pathname === '/sw.js') {
      sendResponse(res, 200, SERVICE_WORKER_JS, 'application/javascript; charset=utf-8');
      return;
    }
    if (reqUrl.pathname === '/health') {
      sendResponse(res, 200, JSON.stringify({ status: 'ok', service: 'ProChart App & Proxy' }));
      return;
    }

    // Serve the full ProChart App directly on / when index.html is in the repo
    if (!targetParam) {
      const indexPath = path.join(__dirname, 'index.html');
      if (fs.existsSync(indexPath)) {
        const html = fs.readFileSync(indexPath, 'utf8');
        sendResponse(res, 200, html, 'text/html; charset=utf-8');
        return;
      }
      sendResponse(
        res,
        200,
        JSON.stringify({
          status: 'ok',
          service: 'ProChart NSE/BSE Proxy',
          note: 'Upload index.html to the same GitHub repo to open your ProChart app directly on this URL.',
        })
      );
      return;
    }

    // 3. Validate Target URL & Host Whitelist
    let targetUrl;
    try {
      targetUrl = new URL(targetParam);
    } catch (err) {
      sendResponse(res, 400, JSON.stringify({ error: 'Invalid target URL' }));
      return;
    }

    if (!ALLOWED_HOSTS.includes(targetUrl.hostname)) {
      sendResponse(res, 403, JSON.stringify({ error: `Host not allowed: ${targetUrl.hostname}` }));
      return;
    }

    // 4. Fetch Data from Yahoo Finance / NSE with Browser Headers & Timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const upstream = await fetch(targetUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeoutId);

    const textBody = await upstream.text();
    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';

    sendResponse(res, upstream.status, textBody, contentType);
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Upstream request timed out' : err.message || 'Proxy error';
    sendResponse(res, 502, JSON.stringify({ error: msg }));
  }
});

// Bind to 0.0.0.0 as required by Render
server.listen(PORT, '0.0.0.0', () => {
  console.log(`ProChart NSE/BSE Proxy running on port ${PORT}`);
});
