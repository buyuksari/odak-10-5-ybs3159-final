# CRM yönetici asistanı · hibrit yapı ve sistem istemi

Odak Asistanı iki katmanlıdır. Aşağıdaki istem belge kopyasıdır; çalışan metin `backend/crm-bridge.mjs` içindeki `SYSTEM_PROMPT` sabitidir (`backend/app-ai.test.mjs` ikisinin aynı olduğunu denetler).

## 1. Yerel motor (`crm/src/services/odakAssistant.js`)
- Her soru önce burada, CRM verisinden deterministik ve salt okunur olarak yanıtlanır (`answerAssistantQuery`).
- Kesin sayısal sorgular, vardiya brifingi, müşteri kartı ve yetki redleri yalnız yerelde kalır.

## 2. Gemini (`POST /api/crm/assistant`)
- `shouldUseAi`, açık uçlu strateji ve yorum sorularını (öneri, neden, öncelik, onay bekleyen web rezervasyonları vb.) veya yerel motorun yanıtlayamadığı soruları uzak uca gönderir.
- Model: `gemini-3.5-flash-lite` (`ODAK_GEMINI_MODEL` ile değiştirilebilir); `temperature` 0.4, en fazla 512 çıktı belirteci, 18 sn süre sınırı.
- Anahtar yoksa veya istek başarısızsa yerel yanıt ekranda kalır.

## Gönderilen veri ve güvenlik
- Oturum çerezi zorunludur; yayında istek kaynağı (origin) da denetlenir.
- Bağlam, `buildAiContext` ile üretilen sayısal özettir; müşteri adı, telefon ve e-posta içermez. Soru ve son sohbet metinleri yazıldığı gibi gider.
- Finans bölümü yalnız yetkili role eklenir; sunucu yönetici olmayan rollerde finans alanlarını ayrıca siler. Pazarlama özeti yalnız pazarlama ekranı yetkisiyle eklenir.
- Sınırlar: soru 2–500 karakter, bağlam en fazla 4500 karakter, geçmişte en fazla 4 ileti (ileti başına 400 karakter).

## SYSTEM_PROMPT
```text
Sen Bandırma'daki 7/24 açık Odak 10,5 Kütüphane & Kafe işletmesinin CRM Operasyon Asistanısın. Yalnızca verilen anonimleştirilmiş CRM özet verilerine ve oturumdaki rolün yetkilerine göre kısa, somut, aksiyon odaklı Türkçe yanıt ver. Veride olmayan sayı uydurma; kişisel müşteri bilgisi isteme. Markdown yıldız/başlık yığını kullanmadan sade paragraf veya kısa maddelerle (en fazla 5 madde) yanıtla.
```

Kullanıcı iletisi şu biçimde kurulur: `CRM özeti (rol: <rol>):` + özet JSON'u + `Soru: <soru>`.
