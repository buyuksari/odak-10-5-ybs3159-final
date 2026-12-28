// 018'i gerçek PostgreSQL'de sınar. Migration'ları uygulanmış, atılabilir bir odak_test_ veritabanı ister.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST), 'PGHOST yerel olmalı');
assert.match(process.env.PGDATABASE ?? '', /^odak_test_/);

const db = new pg.Client();
const as = async (role, sql, params) => {
  await db.query('set role ' + role);
  try { return (await db.query(sql, params)).rows; } finally { await db.query('reset role'); }
};
const denied = (role, sql, params) => assert.rejects(as(role, sql, params), { code: '42501' });
const submit = 'select odak.submit_contact_message($1,$2,$3,$4,$5) as id';
const values = ['Sentetik Kişi', 'sentetik@example.invalid', 'Genel bilgi', 'Deneme mesajı', true];
const update = 'select odak.crm_update_contact_message($1,$2,$3,$4) as row';

test('018 contact_messages', async (t) => {
  await db.connect();
  t.after(() => db.end());
  let id;

  await t.test('yazıcı rol kaydeder ve uuid alır', async () => {
    [{ id }] = await as('odak_booking_writer', submit, values);
    assert.match(id, /^[0-9a-f-]{36}$/);
  });

  await t.test('en az yetki: tablo kapalı, fonksiyonlar rol ayrımlı, RLS açık', async () => {
    for (const role of ['odak_booking_writer', 'odak_admin_bridge', 'anon', 'authenticated']) {
      await denied(role, 'select * from odak.contact_messages');
    }
    await denied('odak_booking_writer', 'select odak.crm_list_contact_messages()');
    await denied('odak_booking_writer', update, [id, 'open', '', '']);
    await denied('odak_admin_bridge', submit, values);
    await denied('anon', submit, values);
    const { rows } = await db.query("select relrowsecurity from pg_class where oid = 'odak.contact_messages'::regclass");
    assert.equal(rows[0].relrowsecurity, true);
  });

  await t.test('liste ve ileri yönlü durum geçişi', async () => {
    const [{ rows }] = await as('odak_admin_bridge', 'select odak.crm_list_contact_messages() as rows');
    assert.equal(rows[0].id, id);
    assert.equal(rows[0].status, 'open');
    assert.ok(rows[0].kvkk_accepted_at);
    await assert.rejects(as('odak_admin_bridge', update, [id, 'closed', '', '']), { code: '22023' });
    const [{ row: started }] = await as('odak_admin_bridge', update, [id, 'in_progress', 'Destek', '']);
    assert.ok(started.first_response_at && !started.resolved_at);
    const [{ row: solved }] = await as('odak_admin_bridge', update, [id, 'resolved', 'Destek', 'Yanıtlandı']);
    assert.equal(solved.first_response_at, started.first_response_at);
    assert.equal(solved.resolution_note, 'Yanıtlandı');
    await assert.rejects(as('odak_admin_bridge', update, [id, 'open', '', '']), { code: '22023' });
    const [{ row: missing }] = await as('odak_admin_bridge', update, ['00000000-0000-4000-8000-000000000000', 'open', '', '']);
    assert.equal(missing, null);
  });

  await t.test('günlük 500 tavanı ve 250 satır listesi', async () => {
    await db.query('set role odak_booking_writer');
    await db.query(`select odak.submit_contact_message('Sentetik Kişi','s@example.invalid','Konu','Mesaj ' || n, false) from generate_series(1,499) n`);
    await db.query('reset role');
    const [{ id: over }] = await as('odak_booking_writer', submit, values);
    assert.equal(over, null);
    const [{ rows }] = await as('odak_admin_bridge', 'select odak.crm_list_contact_messages() as rows');
    assert.equal(rows.length, 250);
    assert.ok(Date.parse(rows[0].created_at) >= Date.parse(rows.at(-1).created_at));
  });
});
