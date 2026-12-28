// Sunucu ve veritabanı gerektirmez; sahte db/mail ile sentetik veri kullanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createContactHandler } from '../../backend/contact-mail.mjs';
import { createCrmBridge } from '../../backend/crm-bridge.mjs';
import { generateDataset } from '../../crm/src/data/generator.js';
import { runDataQuality } from '../../crm/src/domain/dataQuality.js';
import { ROLES } from '../../crm/src/domain/roles.js';
import { createStore } from '../../crm/src/services/store.js';
import * as actions from '../../crm/src/services/crmActions.js';
import { mergeWebMessages, mergeWebRecords } from '../../crm/src/services/webSync.js';

const ID = '11111111-2222-4333-8444-555555555555';
const origin = 'https://ornek.invalid';
const valid = { name: 'Sentetik Kişi', email: 'sentetik@example.invalid', subject: 'Genel bilgi', message: 'Deneme mesajı', kvkkAccepted: true };
const quiet = (t) => t.mock.method(console, 'error', () => {});

function contact({ dbResult = ID, dbFails = false, mailFails = false, noMail = false, noDb = false } = {}) {
  const calls = { db: [], mail: [] };
  const handle = createContactHandler({
    origin, publicOrigin: origin, businessEmail: 'isletme@example.invalid',
    db: noDb ? null : { query: async (sql, params) => {
      calls.db.push({ sql, params, mailsBefore: calls.mail.length });
      if (dbFails) throw Object.assign(new Error('x'), { code: '42883' });
      return { rows: [{ id: dbResult }] };
    } },
    mail: noMail ? null : { send: async (m) => {
      calls.mail.push(m);
      if (mailFails) throw Object.assign(new Error('x'), { code: 'ETIMEDOUT' });
      return true;
    } },
  });
  let ip = 0;
  const post = async (body) => {
    const response = await handle(new Request(origin + '/api/contact', { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), { ip: String(++ip) });
    return { status: response.status, body: await response.json() };
  };
  return { post, calls };
}

test('KVKK onayı olmadan kayıt ve e-posta yok', async () => {
  const { post, calls } = contact();
  for (const kvkkAccepted of [undefined, false, 'true', 1]) {
    const result = await post({ ...valid, kvkkAccepted });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'kvkk_required');
    assert.match(result.body.message, /KVKK/);
  }
  assert.equal((await post({ ...valid, marketingConsent: 'evet' })).status, 400);
  assert.deepEqual([calls.db.length, calls.mail.length], [0, 0]);
});

test('önce veritabanı, sonra işletme ve ziyaretçi e-postası', async () => {
  const { post, calls } = contact();
  const result = await post({ ...valid, marketingConsent: true });
  assert.deepEqual(result, { status: 200, body: { ok: true, id: ID, mailSent: true } });
  assert.equal(calls.db[0].mailsBefore, 0);
  assert.deepEqual(calls.db[0].params, [valid.name, valid.email, valid.subject, valid.message, true]);
  assert.deepEqual(calls.mail.map((m) => m.to), ['isletme@example.invalid', valid.email]);
});

test('e-posta başarısız olsa da kayıt yapıldıysa 200', async (t) => {
  quiet(t);
  for (const options of [{ mailFails: true }, { noMail: true }]) {
    assert.deepEqual(await contact(options).post(valid), { status: 200, body: { ok: true, id: ID, mailSent: false } });
  }
});

test('veritabanı yoksa ya da hata verirse e-posta yolu sürer; ikisi de yoksa 503', async (t) => {
  quiet(t);
  for (const options of [{ noDb: true }, { dbFails: true }]) {
    assert.deepEqual(await contact(options).post(valid), { status: 200, body: { ok: true, mailSent: true } });
  }
  const broken = contact({ dbFails: true, mailFails: true });
  assert.equal((await broken.post(valid)).status, 503);
  assert.equal(broken.calls.mail.length, 1, 'işletmeye ulaşmayan mesaj için ziyaretçiye onay gitmemeli');
});

test('günlük tavan dolunca 429 ve e-posta yok', async () => {
  const { post, calls } = contact({ dbResult: null });
  const result = await post(valid);
  assert.equal(result.status, 429);
  assert.equal(result.body.error, 'daily_limit');
  assert.equal(calls.mail.length, 0);
});

const row = { id: ID, full_name: 'Sentetik Kişi', email: 'sentetik@example.invalid', subject: 'Genel bilgi', message: 'Deneme mesajı',
  status: 'open', assignee: '', resolution_note: '', marketing_consent: true, created_at: '2026-12-20T10:00:00+00:00' };

async function bridge() {
  const queries = [];
  const handle = createCrmBridge({ origin, secret: 'a'.repeat(64), staffPassword: 'Sentetik-Parola-1', local: false,
    db: { query: async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [sql.includes('crm_list') ? { rows: [row] } : { row: { ...row, status: params[1] } }] };
    } } });
  const call = async (path, { cookie, method = 'GET', body, from = origin } = {}) => {
    const response = await handle(new Request(origin + path, { method, headers: { origin: from, ...(cookie && { cookie }) },
      ...(body && { body: JSON.stringify(body) }) }));
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const login = async (email) => (await call('/api/crm/login', { method: 'POST', body: { email, password: 'Sentetik-Parola-1' } })).cookie;
  return { call, login, queries };
}

test('mesaj listesi oturum ister; Pazarlama göremez; e-posta yalnız Yöneticiye açık', async () => {
  const { call, login, queries } = await bridge();
  assert.equal((await call('/api/crm/messages')).status, 401);
  const admin = await call('/api/crm/messages', { cookie: await login('yonetici@odak105.com') });
  assert.equal(admin.body.messages[0].email, row.email);
  for (const account of ['resepsiyon@odak105.com', 'destek@odak105.com']) {
    const result = await call('/api/crm/messages', { cookie: await login(account) });
    assert.equal(result.body.messages[0].email, 'se***@example.invalid');
    assert.equal(result.body.messages[0].contact_key, admin.body.messages[0].contact_key);
  }
  const before = queries.length;
  const marketing = await call('/api/crm/messages', { cookie: await login('pazarlama@odak105.com') });
  assert.deepEqual([marketing.status, marketing.body], [403, { ok: false, error: 'forbidden' }]);
  assert.equal(queries.length, before, 'Pazarlama isteği veritabanına gitmemeli');
});

test('güncelleme: Origin, oturum, rol ve alan denetimi', async () => {
  const { call, login, queries } = await bridge();
  const path = `/api/crm/messages/${ID}/update`;
  const body = { status: 'in_progress', assignee: 'Destek & Üye İlişkileri', resolutionNote: ' not ' };
  const support = await login('destek@odak105.com');
  assert.equal((await call(path, { method: 'POST', body, cookie: support, from: 'https://kotu.invalid' })).status, 403);
  assert.equal((await call(path, { method: 'POST', body })).status, 401);
  for (const account of ['resepsiyon@odak105.com', 'pazarlama@odak105.com']) {
    assert.equal((await call(path, { method: 'POST', body, cookie: await login(account) })).status, 403);
  }
  for (const bad of [{ status: 'silindi' }, { ...body, assignee: 'x'.repeat(81) }, { ...body, resolutionNote: 'x'.repeat(1001) }, { ...body, assignee: 5 }]) {
    assert.equal((await call(path, { method: 'POST', body: bad, cookie: support })).status, 400);
  }
  assert.equal(queries.length, 0, 'reddedilen istek veritabanına gitmemeli');
  const done = await call(path, { method: 'POST', body, cookie: support });
  assert.equal(done.body.message.email, 'se***@example.invalid');
  assert.deepEqual(queries.at(-1).params, [ID, 'in_progress', 'Destek & Üye İlişkileri', 'not']);
});

const failures = (store) => runDataQuality(store.getState()).filter((r) => r.status !== 'PASS');
const merge = (store, records) => {
  const { patch, added } = mergeWebMessages(store.getState(), records);
  if (Object.keys(patch).length) store.commit(patch);
  return { patch, added };
};

test('web mesajı: idempotent ticket + CUS-W müşteri + KVKK izni, 16/16', () => {
  const store = createStore(generateDataset());
  assert.equal(merge(store, [row]).added, 1);
  const ticket = store.getState().Tickets.at(-1);
  const customer = store.getState().Customers.at(-1);
  assert.match(customer.customerId, /^CUS-W/);
  assert.equal(ticket.customerId, customer.customerId);
  assert.ok(Date.parse(customer.createdAt) <= Date.parse(ticket.openedAt));
  assert.equal(ticket.message, row.message);
  assert.equal(store.getState().Consents.at(-1).granted, true);
  assert.deepEqual(merge(store, [row]), { patch: {}, added: 0 });
  merge(store, [{ ...row, status: 'resolved', assignee: 'Destek', resolution_note: 'Yanıtlandı',
    first_response_at: '2026-12-20T11:00:00+00:00', resolved_at: '2026-12-20T12:00:00+00:00' }]);
  const solved = store.getState().Tickets.at(-1);
  assert.deepEqual([solved.status, solved.assignee, solved.resolutionNote], ['resolved', 'Destek', 'Yanıtlandı']);
  assert.deepEqual(failures(store), []);
});

test('maskeli e-posta müşteriye yazılmaz; aynı ön ekli iki kişi çift kayıt sayılmaz', () => {
  const store = createStore(generateDataset());
  const masked = { ...row, email: 'se***@example.invalid', contact_key: 'anahtar-1' };
  merge(store, [masked, { ...masked, id: '99999999-2222-4333-8444-666666666666', contact_key: 'anahtar-2' }]);
  assert.deepEqual(store.getState().Customers.slice(-2).map((c) => c.email), ['', '']);
  assert.deepEqual(failures(store), []);
  merge(store, [{ ...row, contact_key: 'anahtar-1' }]);
  assert.equal(store.getState().Customers.filter((c) => c.email === row.email).length, 1);
});

test('rezervasyondan sonra gelen eski mesaj müşteri kronolojisini korur', () => {
  const store = createStore(generateDataset());
  const reservation = { reference: 'aaaaaaaa-0000-4000-8000-000000000001', status: 'confirmed', area: 'iki', place: 'S-01',
    starts_at: '2026-12-30T10:00:00+03:00', ends_at: '2026-12-30T11:00:00+03:00', created_at: '2026-12-25T10:00:00+03:00',
    channel: 'email', contact_value: row.email, full_name: row.full_name };
  store.commit(mergeWebRecords(store.getState(), [reservation]).patch);
  const before = store.getState().Customers.length;
  merge(store, [row]);
  assert.equal(store.getState().Customers.length, before);
  assert.ok(Date.parse(store.getState().Customers.at(-1).createdAt) <= Date.parse(row.created_at));
  assert.deepEqual(failures(store), []);
});

test('anonimleştirme mesaj metnini siler; yeniden eşitleme geri getirmez', () => {
  const store = createStore(generateDataset());
  merge(store, [row]);
  const { customerId } = store.getState().Tickets.at(-1);
  const result = actions.anonymizeCustomerAction({ store, role: ROLES.ADMIN, now: () => '2026-12-31T12:00:00+03:00' }, { customerId });
  assert.ok(result.ok, JSON.stringify(result));
  merge(store, [row]);
  const ticket = store.getState().Tickets.at(-1);
  assert.deepEqual([ticket.message, ticket.contactEmail], [undefined, undefined]);
  assert.equal(store.getState().Customers.at(-1).email, '');
});

test('uygulama: yerel CRM yazımı başarılı olsa da sunucuya gönderir', async () => {
  const source = await readFile(new URL('../../app/assets/crmSync.js', import.meta.url), 'utf8');
  const backup = { format: 'odak-crm-backup', version: 2, data: { Customers: [], Orders: [], OrderItems: [], AuditLogs: [], LockerAssignments: [] } };
  const posted = [];
  let online = false;
  const context = vm.createContext({
    window: {}, page: '', render() {}, store: { save() {} }, uid: () => 'abcdefgh1234', AbortSignal,
    localStorage: { getItem: () => JSON.stringify(backup), setItem() {} },
    fetch: async (url) => { posted.push(url); return { ok: online, status: online ? 201 : 503, json: async () => ({ ok: online }) }; },
  });
  vm.runInContext(source + '\nthis.api={pushCrmRecord,flushCrmOutbox}', context);
  const user = {};
  const entry = { type: 'order', id: 'ORD-A1', idempotencyKey: 'APP-ORD-A1', createdAt: '2026-12-28T10:00:00+03:00', customer: {}, order: {}, orderItems: [] };
  assert.equal(await context.api.pushCrmRecord(user, entry), true);
  assert.deepEqual(posted, ['/api/orders']);
  assert.equal(user.crmOutbox[0].crmStatus, 'queued', 'sunucu almadıysa kuyrukta kalmalı');
  online = true;
  await context.api.flushCrmOutbox(user);
  assert.deepEqual(posted, ['/api/orders', '/api/orders']);
  assert.equal(user.crmOutbox[0].crmStatus, 'synced');
});
