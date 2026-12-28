# Odak 10,5 — KPI, RFM ve kohort tanımları

Özet tanımlar. Asıl kaynak [`crm/docs/kpi-sozlugu.md`](../crm/docs/kpi-sozlugu.md) ile `crm/src/domain/kpis.js` ve `analytics.js` dosyalarıdır; fark olursa kod geçerlidir.

**Ortak kurallar:** Tüm göstergeler sentetik CRM verisinden canlı hesaplanır. Payda 0 ise `—` gösterilir. Varsayılan dönem Aralık 2026'dır. Tutarlar kuruş cinsinden saklanır. **Geçerli sipariş**, durumu `completed` veya `partial_refund` olan sipariştir.

## Dersin 8 KPI'ı

| KPI | Formül |
|---|---|
| Net satış geliri | Geçerli siparişlerin satır toplamı − iade; depozito hariç |
| Geçerli sipariş sayısı | İptal ve tam iade dışındaki siparişler |
| Aktif müşteri | Dönemde en az 1 geçerli siparişi olan tekil müşteri |
| Yeni müşteri | İlk geçerli siparişi döneme düşen tekil müşteri |
| Ortalama sipariş tutarı | Net satış ÷ geçerli sipariş sayısı |
| Tekrar satın alma oranı | Dönemde en az 2 geçerli siparişi olan müşteri ÷ aktif müşteri |
| Açık destek talebi | Dönem sonuna kadar açılmış, `open` veya `in_progress` kayıtlar |
| Ortalama çözüm süresi | `resolvedAt − openedAt` ortalaması (saat); yalnız çözülmüş kayıtlar |

## Odak 10,5'e özel KPI'lar

| KPI | Formül |
|---|---|
| Aylık düzenli gelir (MRR) | Dönem sonunda aktif, yinelenen üyeliklerin aylık net bedeli |
| Gece payı | 23.00–07.00 arasındaki giriş rezervasyonu ve satışı ÷ tümü |
| Grup odası doluluğu | Dolu oda-saat ÷ (oda sayısı × 14 × gün); pencere 09.00–23.00 |
| Dolap doluluğu | Dolu dolap-gün ÷ (toplam dolap × gün) |
| Kafe ek satış oranı | Kafe ürünü de alan giriş/oda/üyelik müşteri-günü ÷ tüm giriş/oda/üyelik müşteri-günü |
| Abonelik kaybı (churn) | 7 gün içinde yenilenmeyen biten ya da iptal abonelik ÷ dönem başındaki aktif abonelik |
| Pasifleşme riski | Aboneliği hiç olmayan ve son işlemi 30 günden eski müşteri ÷ aboneliksiz müşteri; churn'e eklenmez |

## RFM

Kurala dayalı davranış segmentasyonudur, tahmin modeli değildir. Referans an, seçilen dönemin son günüdür (dönem: yılbaşından, son 6 ay veya son 3 ay).

| Puan | R: son alışverişten bu yana | F: geçerli sipariş adedi | M: dönem harcaması |
|---:|---|---|---|
| 5 | 0–7 gün | 5 ve üzeri | 2.500 TL üzeri |
| 4 | 8–21 gün | 4 | 1.000–2.500 TL |
| 3 | 22–45 gün | 3 | 400–1.000 TL |
| 2 | 46–75 gün | 2 | 150–400 TL |
| 1 | 76+ gün | 1 | 150 TL ve altı |

Segment **R ve F** puanlarıyla belirlenir; 25 hücrenin tamamı çakışmasız kaplanır. M puanı müşteri profilinde ve ciro incelemesinde kullanılır.

| Segment | R | F |
|---|---|---|
| Şampiyonlar | 5 | 4–5 |
| Sadık müşteriler | 3–4 | 4–5 |
| Kaybetmemeliyiz | 1–2 | 5 |
| Risk altında | 1–2 | 3–4 |
| Potansiyel sadıklar | 4–5 | 2–3 |
| İlgi bekliyor | 3 | 3 |
| Uyumak üzere | 3 | 1–2 |
| Uykuda | 1–2 | 1–2 |
| Umut vadeden | 4 | 1 |
| Yeni müşteriler | 5 | 1 |

Dönemde alışverişi olmayan ve anonimleştirilmiş müşteriler segmentlenmez.

## Kohort elde tutma

- **Kohort:** Müşterinin ilk geçerli siparişini verdiği ay (2026 takvim ayları).
- **Hücre:** O kohorttan, ilk aydan `n` ay sonra alışveriş yapanların oranı. Her ay ayrı ölçülür; kümülatif değildir.
- Veri döneminden sonraki aylar "gözlenmedi" olarak işaretlenir, sıfır sayılmaz.

## Kampanya hedefleme

Yalnız ilgili kanalda (e-posta, SMS vb.) KVKK izni açık ve anonimleştirilmemiş müşteriler hedeflenir; izinsizler ayrıca sayılır. Dönüşüm oranı = dönüşen ÷ gönderilen.
