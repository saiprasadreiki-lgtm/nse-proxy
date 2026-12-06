/**
 * ProChart — Free Render NSE/BSE CORS Proxy Server
 * Zero external dependencies (runs on Node.js 18+ built-in http & fetch).
 *
 * Usage:
 *   Health check : GET /
 *   Proxy feed   : GET /?url=<encoded_yahoo_or_nse_url>
 */

const http = require('http');

// Render automatically injects process.env.PORT
const PORT = process.env.PORT || 3000;

// Allowed target domains so nobody else can misuse your free Render server
const ALLOWED_HOSTS = [
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
  'archives.nseindia.com',
  'www.nseindia.com',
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

    // 2. Health Check Route (required by Render to mark service as Live)
    if (!targetParam) {
      sendResponse(
        res,
        200,
        JSON.stringify({
          status: 'ok',
          service: 'ProChart NSE/BSE Proxy',
          usage: '/?url=https://query2.finance.yahoo.com/v8/finance/chart/TCS.NS?interval=5m&range=5d',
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
