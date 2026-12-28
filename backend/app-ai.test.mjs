// Ağ ve veritabanı gerektirmez: Gemini çağrısı sahte fetcher ile yakalanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createAppAi, extractPlan, odakSystemPrompt, UNKNOWN_REPLY } from './app-ai.mjs';
import { pricing } from '../js/business-pricing.js';
import { CATALOG } from '../crm/src/domain/catalog.js';
import { CAPACITY } from '../crm/src/domain/constants.js';

const origin = 'https://ornek.invalid';
const file = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const lira = (amount) => '₺' + amount.toLocaleString('tr-TR');
const user = (text) => [{ role: 'user', parts: [{ text }] }];

async function ask(path, payload, modelText) {
  const sent = [];
  const handle = createAppAi({
    env: { GEMINI_API_KEY: 'sentetik', ODAK_APP_AI: 'true' },
    limit: async () => {},
    fetcher: async (url, init) => {
      sent.push(JSON.parse(init.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: modelText }] } }] });
    },
  });
  const response = await handle(new Request(origin + path, { method: 'POST', headers: { origin }, body: JSON.stringify(payload) }), { ip: '1' });
  return { sent: sent[0], body: await response.json() };
}

test('sistem istemi uydurmama kuralını ve bilgi tabanını taşır', () => {
  const prompt = odakSystemPrompt();
  assert.ok(prompt.includes(UNKNOWN_REPLY));
  assert.match(prompt, /ASLA tahmin yürütme veya bilgi uydurma/);
  assert.match(prompt, /Bilgi Tabanında Olmayanlar/);
  for (const topic of ['Wi-Fi', 'sokak adresi', 'Otopark', 'alerjen']) assert.ok(prompt.includes(topic), topic);
  assert.doesNotMatch(prompt, /\{\{|<!--/);
});

test('sohbet isteği Markdown istemiyle gider', async () => {
  const { sent, body } = await ask('/api/ai-chat', { contents: user('Wi-Fi şifresi nedir?') }, UNKNOWN_REPLY);
  assert.ok(sent.systemInstruction.parts[0].text.includes(UNKNOWN_REPLY));
  assert.deepEqual(body, { reply: UNKNOWN_REPLY, plan: null, widget: null });
});

test('bilinmeyen soruya sunucu tahmini kart eklemez', () => {
  for (const question of ['Otopark ücreti ne kadar?', 'Menüde cheesecake var mı, fiyatı ne?', 'Yarın 15:00 sessiz alanda otopark var mı?']) {
    assert.deepEqual(extractPlan(UNKNOWN_REPLY, user(question)), { reply: UNKNOWN_REPLY, plan: null, widget: null }, question);
  }
  // Bilinen soruda kart davranışı korunur.
  assert.deepEqual(extractPlan('Latte ₺120.', user('Latte ne kadar?')).widget, { type: 'prices' });
});

test('plan ve transkripsiyon istemleri dosyadan gelir', async () => {
  const plan = await ask('/api/ai-plan', { topic: 'Türev', days: 2, minutes: 60 }, 'Gün 1');
  assert.match(plan.sent.systemInstruction.parts[0].text, /çalışma koçusun/);
  const voice = await ask('/api/ai-transcribe', { audio: 'AAAA', mimeType: 'audio/webm' }, 'EMPTY');
  assert.match(voice.sent.contents[0].parts[1].text, /yazıya dök/);
  assert.equal(voice.body.text, '');
});

test('bilgi dosyası fiyat ve kapasite kaynaklarıyla aynı', async () => {
  const knowledge = await file('app/knowledge/odak-bilgi.md');
  for (const { amount, label } of [...pricing.passes, ...pricing.memberships]) assert.ok(knowledge.includes(lira(amount)), label);
  for (const { name, priceKurus } of CATALOG) assert.ok(knowledge.includes(lira(priceKurus / 100)), name);
  // Ekrandaki menü (app.js) ile bilgi dosyasındaki menü satırları.
  const app = await file('app/assets/app.js');
  const costs = JSON.parse(app.match(/cost=(\[[\d,]+\])/)[1]);
  const menu = knowledge.split('## Kafe menüsü')[1].split('\n## ')[0];
  assert.deepEqual([...menu.matchAll(/₺(\d+)/g)].map((m) => Number(m[1])), costs);
  assert.ok(knowledge.includes(`${CAPACITY.floor2.groupRooms} ses yalıtımlı`));
  assert.ok(knowledge.includes(`${CAPACITY.floor2.examSeats} yer`));
  assert.ok(knowledge.includes(`${CAPACITY.floor3.reservableDesks} tek kişilik`));
  assert.ok(knowledge.includes(`${CAPACITY.floor3.lockers} kişisel şifreli dolap`));
  assert.ok(knowledge.includes('odak3550@gmail.com'));
});

test('CRM istem belgesi köprüdeki SYSTEM_PROMPT ile aynı', async () => {
  const prompt = (await file('backend/crm-bridge.mjs')).match(/const SYSTEM_PROMPT = "(.*)";/)[1];
  assert.ok((await file('app/prompts/crm-asistan-sistem.md')).includes(prompt));
});

test('istem ve bilgi klasörlerinde gizli bilgi yok', async () => {
  for (const folder of ['app/prompts', 'app/knowledge']) {
    for (const name of await readdir(new URL('../' + folder, import.meta.url))) {
      const text = await file(folder + '/' + name);
      assert.doesNotMatch(text, /AIza[\w-]{20,}|sk-[\w-]{20,}|postgres(?:ql)?:\/\/|SMTP_PASS|Odak105/i, name);
    }
  }
});
