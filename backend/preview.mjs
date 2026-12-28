import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { ApiError, errorResponse } from './api.mjs';
import { createAppAi } from './app-ai.mjs';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8',
};
const pages = new Set(['/', '/index.html', '/hakkimizda.html', '/kesfet.html',
  '/galeri.html', '/rezervasyon.html', '/iletisim.html', '/gizlilik.html']);

export function preview(handler, origin, { databaseMode = false, assistant = false } = {}) {
  const host = new URL(origin).host;
  const reservations = reservationCookies(handler, origin);
  // /app/ uygulamasının AI uçları; yerelde de yalnız ODAK_APP_AI/ODAK_AI_PUBLIC_APPROVED ve anahtarla açılır.
  const appAi = createAppAi({ env: { ...process.env, ODAK_ALLOWED_ORIGIN: origin } });
  const appAiPaths = new Set(['/api/health', '/api/ai-chat', '/api/ai-plan', '/api/ai-transcribe']);
  return async (request, ip) => {
    if (request.headers.get('host') !== host) return errorResponse(new ApiError(403, 'forbidden_origin'));
    const { pathname } = new URL(request.url);
    if (appAiPaths.has(pathname)) return appAi(request, { ip });
    if (!pathname.startsWith('/api/')) {
      if (!['GET', 'HEAD'].includes(request.method)) return errorResponse(new ApiError(405, 'method'));
      const allowed = pages.has(pathname) || ['/admin/', '/admin/index.html', '/admin/panel.css', '/admin/panel-revizyon.css', '/admin/panel.js', '/admin/qr-decoder.js'].includes(pathname) ||
        /^\/(?:css|js)\/[a-z0-9-]+\.(?:css|js)$/.test(pathname) ||
        /^\/assets\/(?:fonts|images)\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:woff2|ttf|webp|png)$/i.test(pathname) ||
        pathname === '/assets/video/odak-hero.mp4' ||
        ['/app/', '/app/index.html', '/app/manifest.json', '/app/sw.js'].includes(pathname) ||
        /^\/app\/assets\/[A-Za-z0-9_-]+\.(?:js|css|ttf|jpg|png)$/.test(pathname);
      if (!allowed) return errorResponse(new ApiError(404, 'not_found'));
      const path = pathname === '/' ? '/index.html' : pathname === '/admin/' ? '/admin/index.html' : pathname === '/app/' ? '/app/index.html' : pathname;
      try {
        const file = await readFile(new URL('..' + path, import.meta.url));
        const content = databaseMode && path === '/rezervasyon.html' ?
          file.toString('utf8').replace('<head>', '<head><meta name="odak-reservation-mode" content="database">' +
            (assistant ? '<meta name="odak-assistant" content="enabled">' : '')) : file;
        return new Response(request.method === 'HEAD' ? null : content, { headers: {
          'Content-Type': types[extname(path).toLowerCase()],
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        } });
      } catch { return errorResponse(new ApiError(404, 'not_found')); }
    }

    return reservations(request, ip);
  };
}

export function reservationCookies(handler, origin, { secure = false } = {}) {
  const flags = '; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : '');
  return async (request, ip) => {
    const { pathname } = new URL(request.url);
    const creating = pathname === '/api/holds' && request.method === 'POST';
    const match = /^\/api\/reservations\/([0-9a-f-]{36})(?:\/(?:submit|entry-cards))?$/i.exec(pathname);
    const cookiePath = match ? '/api/reservations/' + match[1] : '';
    if ((creating || (match && request.method !== 'GET')) && request.headers.get('origin') !== origin) {
      return errorResponse(new ApiError(403, 'forbidden_origin'));
    }

    let forwarded = request;
    if (match) {
      const cookie = /(?:^|;\s*)odak_access=([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.get('cookie') || '');
      const headers = new Headers(request.headers);
      headers.delete('authorization');
      if (cookie) headers.set('Authorization', 'Bearer ' + cookie[1]);
      forwarded = new Request(request, { headers });
    }

    const response = await handler(forwarded, ip);
    const output = new Headers(response.headers);
    output.set('X-Odak-Server-Time', new Date().toISOString());
    if (creating && response.ok) {
      const { accessToken, ...summary } = await response.json();
      const attrs = flags + '; Path=/api/reservations/' + summary.reference;
      output.set('Set-Cookie', 'odak_access=' + accessToken + attrs);
      return Response.json(summary, { status: response.status, headers: output });
    }
    if (match && request.method === 'DELETE' && response.ok) {
      output.set('Set-Cookie', 'odak_access=; Max-Age=0' + flags + '; Path=' + cookiePath);
    }
    return new Response(response.body, { status: response.status, headers: output });
  };
}
