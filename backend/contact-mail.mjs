import { renderContactBusinessEmail, renderContactVisitorEmail } from './email-templates.mjs';

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const control = /[\u0000-\u001f\u007f]/;
const emailPattern = /^[^\s@<>"']+@[^\s@<>"'.]+(?:\.[^\s@<>"'.]+)+$/;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

const KVKK_MESSAGE = 'Mesaj göndermek için Gizlilik ve KVKK aydınlatma metnini onaylaman gerekiyor.';
// İşlev süresi dolmadan yanıt dönebilmek için e-posta beklemesinin üst sınırı.
const MAIL_WAIT_MS = 9000;

export function createContactHandler({ origin, mail, businessEmail, publicOrigin, db = null, local = false }) {
  const hits = new Map();

  function limited(ip) {
    const now = Date.now();
    if (hits.size > 2048) for (const [key, list] of hits) if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(key);
    const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) { hits.set(ip, recent); return true; }
    recent.push(now);
    hits.set(ip, recent);
    return false;
  }

  function validate(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const { name, email, subject, message, botField, marketingConsent = false } = data;
    if (typeof marketingConsent !== 'boolean') return null;
    if ([name, email, subject, message].some((v) => typeof v !== 'string')) return null;
    if (botField != null && typeof botField !== 'string') return null;
    const n = name.trim(), e = email.trim(), s = subject.trim(), m = message.trim();
    if (n.length < 3 || n.length > 100 || control.test(n) || n.split(/\s+/).filter(Boolean).length < 2) return null;
    if (e.length > 150 || !emailPattern.test(e)) return null;
    if (s.length < 2 || s.length > 120 || control.test(s)) return null;
    if (m.length < 2 || m.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(m)) return null;
    return { name: n, email: e, subject: s, message: m, marketingConsent };
  }

  /** Kayıt kimliği; günlük tavan doluysa null, veritabanı yoksa ya da yazılamazsa undefined. */
  async function save(input) {
    if (!db) return undefined;
    try {
      const { rows } = await db.query('select odak.submit_contact_message($1, $2, $3, $4, $5) as id',
        [input.name, input.email, input.subject, input.message, input.marketingConsent]);
      return rows[0]?.id ?? null;
    } catch (error) {
      console.error('contact_db_error', { code: String(error?.code || 'unknown').slice(0, 40) });
      return undefined;
    }
  }

  async function deliver(message, errorLabel) {
    let timer;
    try {
      return await Promise.race([
        mail.send(message),
        new Promise((resolve) => { timer = setTimeout(resolve, MAIL_WAIT_MS, false); }),
      ]) === true;
    } catch (error) {
      console.error(errorLabel, { code: String(error?.code || 'unknown').slice(0, 40) });
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  return async function handle(request, { ip } = {}) {
    if (request.method !== 'POST') return reply({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
    if (!local && request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
    try {
      if (Number(request.headers.get('content-length')) > 8192) return reply({ ok: false, error: 'too_large' }, 413);
      const raw = await request.text();
      if (raw.length > 8192) return reply({ ok: false, error: 'too_large' }, 413);
      let data = null;
      try { data = JSON.parse(raw); } catch { /* geçersiz JSON */ }
      if (data && typeof data.botField === 'string' && data.botField.trim()) return reply({ ok: false, error: 'invalid' }, 400);
      const input = validate(data);
      if (!input) return reply({ ok: false, error: 'invalid' }, 400);
      if (data.kvkkAccepted !== true) return reply({ ok: false, error: 'kvkk_required', message: KVKK_MESSAGE }, 400);
      const key = ip || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip') || 'unknown';
      if (limited(key)) return reply({ ok: false, error: 'rate_limited' }, 429, { 'Retry-After': '600' });
      if (!db && !mail) return reply({ ok: false, error: 'mail_unavailable' }, 503);

      // Önce veritabanı: e-posta sonradan başarısız olsa da mesaj kaybolmaz.
      const id = await save(input);
      if (id === null) return reply({ ok: false, error: 'daily_limit' }, 429, { 'Retry-After': '3600' });

      let mailSent = false;
      if (mail) {
        const stamp = id || Date.now() + '-' + Math.random().toString(36).slice(2);
        const business = () => deliver({
          to: businessEmail, replyTo: input.email, idempotencyKey: 'odak-contact-biz-' + stamp,
          ...renderContactBusinessEmail({ ...input, receivedAt: new Date().toISOString(), publicOrigin }),
        }, 'contact_mail_error');
        const visitor = () => deliver({
          to: input.email, idempotencyKey: 'odak-contact-vis-' + stamp,
          ...renderContactVisitorEmail({ ...input, publicOrigin }),
        }, 'contact_ack_error');
        if (id) [mailSent] = await Promise.all([business(), visitor()]);
        // Kayıt yoksa, işletmeye ulaşmayan bir mesaj için ziyaretçiye onay gönderilmez.
        else if ((mailSent = await business())) await visitor();
      }
      if (id) return reply({ ok: true, id, mailSent });
      return mailSent ? reply({ ok: true, mailSent }) : reply({ ok: false, error: 'mail_unavailable' }, 503);
    } catch (error) {
      console.error('contact_error', { code: String(error?.code || 'unknown').slice(0, 40) });
      return reply({ ok: false, error: 'unavailable' }, 503);
    }
  };
}
