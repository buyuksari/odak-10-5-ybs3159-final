// database/er-diagram.png üreticisi: node database/er-diagram.mjs
// CRM modeli crm/src/domain/schema.js dosyasından okunur; web tabloları database/migrations ile eşleşir.
// Tarayıcı yolu ODAK_CHROME ile değiştirilebilir (Chrome, Edge veya Brave).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { SCHEMA } from '../crm/src/domain/schema.js';

const COLORS = { navy: '#0F3D6E', forest: '#1F5A48', orange: '#EE5406', cream: '#E6DEC8', ink: '#333F4C', paper: '#F7F3E9', muted: '#5C6674' };
const WIDTH = 1960;
const ROW = 24;
const HEAD = 40;

const shortType = { string: 'metin', int: 'tamsayı', bool: 'evet/hayır', datetime: 'tarih', array: 'liste', object: 'nesne' };
// Kalabalık tabloda web mesajına özgü isteğe bağlı alanlar tek satırda özetlenir.
const SUMMARISED = { Tickets: ['webMessageId', 'channel', 'contactEmail', 'message', 'assignee', 'resolutionNote'] };

function crmFields(table) {
  const { pk, fields } = SCHEMA[table];
  return Object.entries(fields)
    .filter(([name]) => !SUMMARISED[table]?.includes(name))
    .map(([name, f]) => ({ name, type: shortType[f.type], key: name === pk ? 'PK' : f.ref ? 'FK' : '' }));
}

const boxes = {};
const parts = [];
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const text = (x, y, value, cls, anchor = 'start') =>
  `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(value)}</text>`;

/** Tablo kutusu. `columns: 2` alanları iki sütuna böler. */
function table(id, { x, y, w, h, title = id, fields, columns = 1, note, color = COLORS.navy }) {
  const rows = Math.ceil(fields.length / columns);
  const height = h ?? HEAD + rows * ROW + 14 + (note ? note.length * 20 + 8 : 0);
  boxes[id] = { x, y, w, h: height };
  let svg = `<rect x="${x}" y="${y}" width="${w}" height="${height}" rx="10" fill="#fff" stroke="${color}" stroke-width="1.5"/>`;
  svg += `<path d="M${x} ${y + HEAD}V${y + 10}a10 10 0 0 1 10-10h${w - 20}a10 10 0 0 1 10 10v${HEAD - 10}z" fill="${color}"/>`;
  svg += text(x + 16, y + 26, title, 'head');
  fields.forEach((field, i) => {
    const col = Math.floor(i / rows);
    const left = x + 14 + col * (w / columns);
    const right = x + (col + 1) * (w / columns) - 14;
    const base = y + HEAD + 22 + (i % rows) * ROW;
    if (field.key) svg += text(left, base, field.key, field.key === 'PK' ? 'pk' : 'fk');
    svg += text(left + 28, base, field.name, field.key === 'PK' ? 'field strong' : 'field');
    if (field.type && columns === 1) svg += text(right, base, field.type, 'type', 'end');
  });
  note?.forEach((line, i) => { svg += text(x + 14, y + HEAD + rows * ROW + 28 + i * 20, line, 'note'); });
  parts.push(svg);
  return boxes[id];
}

/** Üst uç (tek) `from`, alt uç (çok ya da tek) `to`. `points` dik açılı yol noktalarıdır. */
function link(points, { optional = false, many = true, color = COLORS.ink } = {}) {
  const dir = (a, b) => [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
  const stroke = `stroke="${color}" stroke-width="1.6" fill="none"`;
  let svg = `<polyline points="${points.map((p) => p.join(',')).join(' ')}" ${stroke}/>`;
  const bar = ([x, y], [dx, dy], at) => `<path d="M${x + dx * at - dy * 7} ${y + dy * at + dx * 7}l${dy * 14} ${-dx * 14}" ${stroke}/>`;
  const start = points[0];
  const sd = dir(start, points[1]);
  svg += bar(start, sd, 8);
  if (optional) svg += `<circle cx="${start[0] + sd[0] * 20}" cy="${start[1] + sd[1] * 20}" r="5" fill="${COLORS.paper}" stroke="${color}" stroke-width="1.6"/>`;
  else svg += bar(start, sd, 14);
  const end = points.at(-1);
  const [dx, dy] = dir(end, points.at(-2));
  if (many) {
    const tip = [end[0] + dx * 15, end[1] + dy * 15];
    svg += `<path d="M${end[0] - dy * 8} ${end[1] + dx * 8}L${tip[0]} ${tip[1]}L${end[0] + dy * 8} ${end[1] - dx * 8}" ${stroke}/>`;
  } else svg += bar(end, [dx, dy], 8) + bar(end, [dx, dy], 14);
  parts.push(svg);
}

/* ---------- Başlık ---------- */
parts.push(text(60, 72, 'Odak 10,5 · İlişkisel veri modeli', 'title'));
parts.push(text(60, 106, 'CRM: 14 tablo, sentetik veri, tarayıcıda (localStorage)  ·  Canlı web ve uygulama: PostgreSQL / Supabase, odak şeması', 'sub'));
parts.push(text(60, 158, 'Odak CRM veri modeli (14 tablo)', 'section'));

/* ---------- CRM: orta sütun (müşteriye bağlı kayıtlar) ---------- */
const xB = 520;
const wB = 500;
let y = 186;
for (const id of ['Interactions', 'Tickets', 'Consents', 'ConsentHistory', 'CampaignEvents', 'LockerAssignments', 'Reservations', 'Memberships']) {
  const box = table(id, {
    x: xB, y, w: wB, columns: 2, fields: crmFields(id),
    note: id === 'Tickets' ? ['Web mesajında ayrıca: webMessageId, message, assignee…'] : undefined,
  });
  y += box.h + 26;
}
const crmBottom = y - 26;

table('Customers', { x: 60, y: 186, w: 300, h: crmBottom - 186, fields: crmFields('Customers') });
table('Campaigns', { x: 1180, y: boxes.ConsentHistory.y - 130, w: 300, fields: crmFields('Campaigns') });
table('Orders', { x: 1180, y: boxes.CampaignEvents.y + 40, w: 300, h: boxes.Memberships.y - boxes.CampaignEvents.y + boxes.Memberships.h / 2, fields: crmFields('Orders') });
table('OrderItems', { x: 1600, y: boxes.LockerAssignments.y, w: 300, fields: crmFields('OrderItems') });
table('Products', { x: 1600, y: boxes.Memberships.y - 30, w: 300, fields: crmFields('Products') });
table('AuditLogs', { x: 1600, y: 186, w: 300, fields: crmFields('AuditLogs'), note: ['Fiziksel FK yoktur: her tabloya', 'entity + entityId ile bağlanır.', 'Yalnız eklenir.'] });

const mid = (id, offset = 0) => boxes[id].y + boxes[id].h / 2 + offset;
const right = (id) => boxes[id].x + boxes[id].w;

// Customers -> orta sütun
for (const id of ['Interactions', 'Tickets', 'Consents', 'ConsentHistory', 'CampaignEvents', 'LockerAssignments', 'Reservations', 'Memberships']) {
  link([[360, mid(id)], [xB, mid(id)]], { optional: id === 'Tickets' });
}
// Customers -> Orders: orta sütundaki iki kutunun arasındaki boşluktan geçer.
const gap = boxes.LockerAssignments.y - 13;
link([[360, gap], [1180, gap]], { optional: true });
// Orders -> isteğe bağlı sipariş bağlantısı taşıyan kayıtlar
for (const id of ['CampaignEvents', 'LockerAssignments', 'Reservations', 'Memberships']) {
  const at = id === 'CampaignEvents' ? boxes.Orders.y + 30 : mid(id);
  link([[1180, at], [right(id), at]], { optional: true });
}
// Campaigns -> CampaignEvents
link([[1180, mid('Campaigns')], [1100, mid('Campaigns')], [1100, boxes.CampaignEvents.y + 26], [right('CampaignEvents'), boxes.CampaignEvents.y + 26]]);
// Orders -> OrderItems, Products -> OrderItems
link([[1480, mid('OrderItems')], [1600, mid('OrderItems')]]);
link([[1750, boxes.Products.y], [1750, boxes.OrderItems.y + boxes.OrderItems.h]]);
// Products -> Memberships: Orders kutusunun altından.
const under = boxes.Memberships.y + boxes.Memberships.h - 14;
link([[1600, under], [right('Memberships'), under]]);
// Memberships -> Memberships (yenileme)
const m = boxes.Memberships;
link([[m.x + 40, m.y + m.h], [m.x + 40, m.y + m.h + 18], [m.x + 130, m.y + m.h + 18], [m.x + 130, m.y + m.h]], { optional: true, many: false });
parts.push(text(m.x + 142, m.y + m.h + 22, 'yeniler (renewsMembershipId)', 'note'));

/* ---------- Web köprüsü ---------- */
const bridgeY = crmBottom + 50;
parts.push(`<rect x="60" y="${bridgeY}" width="${WIDTH - 120}" height="52" rx="10" fill="#FFF1E8" stroke="${COLORS.orange}" stroke-width="1.5" stroke-dasharray="7 5"/>`);
parts.push(text(WIDTH / 2, bridgeY + 32, 'Web köprüsü  /api/crm/*  ·  canlı kayıtlar CRM tablolarına aktarılır; onay, iptal ve destek kararı geri yazılır', 'bridge', 'middle'));

/* ---------- Canlı web ve uygulama tabloları ---------- */
const sectionY = bridgeY + 112;
parts.push(text(60, sectionY, 'Canlı web ve uygulama tabloları (PostgreSQL, odak şeması)', 'section'));
const top = sectionY + 30;
const web = (name, type, key = '') => ({ name, type, key });
const green = COLORS.forest;
table('areas', { x: 60, y: top, w: 250, color: green, fields: [web('id', 'int', 'PK'), web('code', 'metin'), web('name', 'metin'), web('floor_number', 'int')] });
table('places', { x: 380, y: top, w: 250, color: green, fields: [web('id', 'int', 'PK'), web('area_id', 'int', 'FK'), web('code', 'metin'), web('capacity', 'int')] });
table('reservations', {
  x: 700, y: top, w: 320, color: green,
  fields: [web('id', 'uuid', 'PK'), web('request_id', 'uuid'), web('place_id', 'int', 'FK'), web('starts_at', 'tarih'), web('ends_at', 'tarih'),
    web('party_size', 'int'), web('status', 'durum'), web('hold_until', 'tarih'), web('checked_in_at', 'tarih')],
  note: ['Aynı yerde çakışan saat engellenir', '(GiST exclusion constraint).', '→ CRM: Reservations, Customers, Consents'],
});
table('reservation_contacts', {
  x: 1070, y: top, w: 320, color: green,
  fields: [web('reservation_id', 'uuid', 'PK'), web('full_name', 'metin'), web('channel', 'metin'), web('contact_value', 'metin'), web('marketing_consent_at', 'tarih')],
});
table('contact_messages', {
  x: 1430, y: top, w: 220, color: green,
  fields: [web('id', '', 'PK'), web('full_name', ''), web('email', ''), web('subject', ''), web('message', ''), web('marketing_consent', ''), web('status', ''), web('assignee', ''), web('resolution_note', ''), web('created_at', '')],
  note: ['→ CRM: Tickets,', 'Customers, Consents'],
});
table('app_records', {
  x: 1680, y: top, w: 220, color: green,
  fields: [web('idempotency_key', '', 'PK'), web('kind', ''), web('payload (jsonb)', ''), web('created_at', '')],
  note: ['kind: order | locker', '→ CRM: Orders,', 'OrderItems,', 'LockerAssignments,', 'Customers'],
});
link([[310, top + 62], [380, top + 62]]);
link([[630, top + 62], [700, top + 62]]);
link([[1020, top + 62], [1070, top + 62]], { many: false });
for (const id of ['reservations', 'contact_messages', 'app_records']) {
  const x = boxes[id].x + boxes[id].w / 2;
  parts.push(`<path d="M${x} ${boxes[id].y}V${bridgeY + 62}m-7 8l7-10 7 10" stroke="${COLORS.orange}" stroke-width="2" stroke-dasharray="7 5" fill="none"/>`);
}

const bottom = Math.max(...Object.values(boxes).map((b) => b.y + b.h));
parts.push(text(60, bottom + 48, 'Gösterim: || tam bir · o| sıfır ya da bir · kaz ayağı çok. PK birincil anahtar, FK yabancı anahtar. Yönetici, e-posta, hız sınırı ve asistan kota tabloları bu diyagramda yoktur.', 'note'));
const height = bottom + 80;

const font = async (file) => (await readFile(new URL('../assets/fonts/' + file, import.meta.url))).toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Fraunces; src: url(data:font/ttf;base64,${await font('fraunces.ttf')}); font-weight: 100 900; }
@font-face { font-family: Manrope; src: url(data:font/ttf;base64,${await font('manrope.ttf')}); font-weight: 200 800; }
body { margin: 0; background: ${COLORS.paper}; }
svg { display: block; font-family: Manrope, sans-serif; }
.title { font: 600 40px Fraunces, serif; fill: ${COLORS.navy}; }
.section { font: 600 24px Fraunces, serif; fill: ${COLORS.navy}; }
.sub { font-size: 17px; fill: ${COLORS.muted}; }
.head { font-size: 16px; font-weight: 700; fill: #fff; }
.field { font-size: 14px; fill: ${COLORS.ink}; }
.strong { font-weight: 700; }
.type { font-size: 12px; fill: ${COLORS.muted}; }
.pk { font-size: 11px; font-weight: 800; fill: #B23E00; }
.fk { font-size: 11px; font-weight: 800; fill: ${COLORS.forest}; }
.note { font-size: 13px; fill: ${COLORS.muted}; }
.bridge { font-size: 16px; font-weight: 700; fill: #8F3200; }
</style><svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">${parts.join('')}</svg>`;

const out = fileURLToPath(new URL('./er-diagram.png', import.meta.url));
const browser = await chromium.launch({
  executablePath: process.env.ODAK_CHROME ||
    (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/brave-browser'),
});
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, fullPage: true });
  console.log(`${out} (${WIDTH * 2}×${height * 2})`);
} finally {
  await browser.close();
}
