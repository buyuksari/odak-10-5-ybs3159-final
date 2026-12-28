# ODAK AI istemleri

## Üç LLM görevi (`backend/app-ai.mjs`, Gemini)
| Görev | Uç | İstem |
| --- | --- | --- |
| Sohbet + canlı UI kartları (rezervasyon planı, kafe, Pomodoro, fiyat) | `POST /api/ai-chat` | [odak-ai-sistem.md](odak-ai-sistem.md) |
| Çalışma planı üretici | `POST /api/ai-plan` | [odak-ai-plan.md](odak-ai-plan.md) |
| Ses transkripsiyonu | `POST /api/ai-transcribe` | [odak-ai-transcribe.md](odak-ai-transcribe.md) |

Bu üç dosya çalışma anında okunur; istemi değiştirmek için Markdown dosyasını düzenlemek yeterlidir.

Diğer asistanlar: [rezervasyon-asistan-sistem.md](rezervasyon-asistan-sistem.md) (web sitesi, özet) ve [crm-asistan-sistem.md](crm-asistan-sistem.md) (CRM; yerel motor + `POST /api/crm/assistant` üzerinden Gemini).

## Bilgi kaynağı
[../knowledge/odak-bilgi.md](../knowledge/odak-bilgi.md) sohbet istemine `{{BILGI}}` yerinde eklenir. Saatler, alanlar, kapasiteler, fiyatlar, kurallar ve "Bilgi Tabanında Olmayanlar" listesi oradadır.

## Güvenlik kuralları
- Bilgi tabanında olmayan soru için uydurma yok: "Bu bilgi sistemimde kayıtlı değil; güncel bilgi için İletişim sayfamızdan bize ulaşabilirsin."
- Model rezervasyonu kesinleştirmez; kullanıcı rezervasyon ekranında onaylar.
- Plan ve kart blokları sunucuda doğrulanır (alan, kapasite, süre, geçmiş tarih).
- İstemciden yalnız rol ve düz metin kabul edilir; istek boyutu ve sıklığı sınırlıdır.
- API anahtarı yalnız sunucudadır. Bu klasörlere gizli bilgi veya kişisel veri yazılmaz; `dist/` yayınına kopyalanmaz.

Test: `node --test backend/app-ai.test.mjs`
