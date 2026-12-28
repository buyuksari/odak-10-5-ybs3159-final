# Odak 10,5 — İstem kitapçığı

Projede yapay zekâ araçlarına verilen istemlerin kaydı (ekip: Nexors, YBS3159). İstemler CO-STAR biçimindedir: Context, Objective, Style, Tone, Audience, Response.

Bu dosyada yalnız **metni elimizde olan** istemler yer alır. Kaybolan veya kaydedilmemiş bir istem sonradan yazılmış gibi eklenmez.

## Nerede ne var?

| Kayıt | İçerik | Konum |
|---|---|---|
| I01–I10, E01, E02 ve medya istemleri | Ziyaretçi sitesi ve görsel üretim | [`../istemler.md`](../istemler.md) |
| Çalışan sistem istemleri | ODAK AI, çalışma planı, ses yazımı, rezervasyon ve CRM asistanı | [`../app/prompts/`](../app/prompts/) |
| İstem 41–43 | İletişim mesajları, ODAK AI uygulaması, teslim öncesi düzeltmeler | Aşağıda, kelimesi kelimesine |

> [!NOTE]
> Bu iki grup arasında kalan geliştirme adımlarının istem metinleri bu depoda **kayıtlı değildir**; ekibin elindeki metinler aşağıdaki şablonla eklenmelidir. O dönemin yapılan işleri Git geçmişinden izlenebilir.

## Yeni istem şablonu

~~~text
İSTEM NN · Başlık
Parça: …   Araç: …   Tarih: GG.AA.YYYY

C — Context (Bağlam):
O — Objective (Amaç):
S — Style (Biçim):
T — Tone (Üslup):
A — Audience (Kitle):
R — Response (Çıktı):
~~~

## İstem 41 · İletişim mesajları ve CRM destek köprüsü

Araç: Claude Code · Etiket: özgün

~~~text
İSTEM 41 · "Bize Ulaşın" veritabanı kaydı, CRM Gelen Mesajlar köprüsü, KVKK onayı ve uygulama senkronizasyon düzeltmesi
Parça: Web sitesi / Back-end / Veritabanı / CRM   Araç: Claude Code   Tarih: 28.12.2026

C — Context (Bağlam):
Odak 10,5 (Bandırma 7/24 çalışma kafesi) projesinde rezervasyonlar (001–016) ve mobil uygulama sipariş/dolap kayıtları (017_app_records.sql) Supabase PostgreSQL üzerinden CRM'e canlı akıyor. Ancak "Bize Ulaşın" formu (iletisim.html → js/contact.js → api/index.mjs → backend/contact-mail.mjs) mesajları yalnızca Gmail SMTP ile e-posta olarak gönderiyor; veritabanına kaydetmiyor ve CRM'deki Destek & Şikâyetler (crm/src/modules/Support.jsx) ekranında göstermiyor. Ayrıca iletisim.html formunda KVKK metin bağlantısı var ama zorunlu onay kutusu yok. Ek olarak app/assets/crmSync.js içindeki pushCrmRecord fonksiyonu aynı tarayıcıda localStorage'da odak_crm_v1 bulduğunda mergeIntoLocalCrm sonrası erken dönüp /api/orders veya /api/lockers ucuna POST atmıyor.

O — Objective (Amaç):
1. Veritabanı (database/migrations/018_contact_messages.sql):
   - odak.contact_messages tablosunu oluştur (id uuid PK default gen_random_uuid(), full_name text, email text, subject text, message text, kvkk_accepted_at timestamptz not null default clock_timestamp(), marketing_consent boolean not null default false, status text not null default 'open' check (status in ('open','in_progress','resolved','closed')), assignee text not null default '', resolution_note text not null default '', created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp()).
   - RLS etkinleştir, public yetkilerini kaldır (revoke all).
   - 015_crm_bridge.sql ve 017_app_records.sql desenine birebir uyarak security definer fonksiyonları yaz:
     * odak.submit_contact_message(p_name, p_email, p_subject, p_message, p_marketing_consent) → odak_booking_writer rolüne yetkili; günlük 500 kayıt tavanı korumalı, oluşan uuid'yi döndürür.
     * odak.crm_list_contact_messages() → odak_admin_bridge rolüne yetkili; son 250 mesajı yeniden eskiye jsonb döndürür.
     * odak.crm_update_contact_message(p_id, p_status, p_assignee, p_resolution_note) → odak_admin_bridge rolüne yetkili; durum, sorumlu kişi ve çözüm notunu güncelleyip güncel kaydı jsonb döndürür.
2. Back-end (backend/contact-mail.mjs, api/index.mjs, backend/crm-bridge.mjs):
   - POST /api/contact isteğinde kvkkAccepted === true zorunlu olsun (yoksa 400 + anlaşılır Türkçe hata), marketingConsent isteğe bağlı boolean olarak kabul edilsin.
   - Supabase kipinde (odak_booking_writer db bağlantısı mevcutsa) mesaj önce odak.submit_contact_message ile veritabanına yazılsın, ardından mevcut Gmail SMTP işletme ve ziyaretçi onay e-postaları gönderilsin. E-posta geçici olarak başarısız olsa bile veritabanına kayıt yapıldıysa 200 { ok: true, id, mailSent } dönsün; kayıt kaybolmasın.
   - backend/crm-bridge.mjs içine iki yeni uç ekle:
     * GET /api/crm/messages (oturum zorunlu; admin dışındaki rollerde email maskeli + contact_key ekli).
     * POST /api/crm/messages/:id/update (Origin + oturum zorunlu; yalnızca admin ve support rolleri değiştirebilir; status, assignee, resolutionNote doğrulayıp odak.crm_update_contact_message çağırır).
3. İletişim Formu (iletisim.html, js/contact.js, ilgili CSS):
   - Formun gönder butonunun üstüne erişilebilir, zorunlu "Gizlilik ve KVKK aydınlatma metnini okudum, kabul ediyorum" onay kutusu (gizlilik.html bağlantılı) ve isteğe bağlı "Kampanya ve duyurular için e-posta izni veriyorum" onay kutusu ekle.
   - KVKK işaretlenmeden form gönderilmesin; mevcut aria-describedby / aria-live hata mekanizmasıyla Türkçe hata göstersin ve ilk hatalı alana odaklansın.
   - POST /api/contact gövdesine kvkkAccepted ve marketingConsent alanlarını ekle. Başarı mesajında kısa kayıt referansını göster.
4. CRM Gelen Mesajlar Entegrasyonu (crm/src/domain/schema.js, crm/src/services/webSync.js, crm/src/modules/Support.jsx):
   - webSync.js, mevcut rezervasyon ve sipariş eşitlemesiyle birlikte GET ../api/crm/messages ucunu çeksin; gelen web mesajlarını idempotent biçimde Tickets listesine ve Customers tablosuna işlesin (yeni web müşterileri CUS-W önekiyle açılsın, customer.createdAt <= ticket.openedAt kronolojisi korunsun, marketing_consent true ise KVKK izni applyConsents ile kaydedilsin).
   - Eklenen opsiyonel alanların (ör. channel, message, assignee, resolutionNote, webMessageId) crm/src/domain/schema.js ve crm/src/domain/dataQuality.js (16/16 veri sağlığı) ile tam uyumlu olmasını sağla.
   - Support.jsx içinde web sitesinden gelen gerçek mesajlar "Web · Gerçek" rozetiyle sentetik kayıtlardan ayırt edilsin, "Tümü / Yalnızca Web" filtresi olsun; satıra/detaya tıklandığında mesajın tam metni, sorumlu kişi seçimi, çözüm notu ve durum geçişi (Açık → İşlemde → Çözüldü → Kapalı) görünsün ve değişiklikler POST ../api/crm/messages/:id/update ile sunucuya yazılarak sayfa yenilenince korunsun. (Sunucu yoksa yerel sentetik mod sessizce sürsün.)
5. Mobil Uygulama CRM Senkronizasyon Düzeltmesi (app/assets/crmSync.js):
   - pushCrmRecord fonksiyonu, mergeIntoLocalCrm(entry) başarılı olsa bile sunucuya (sendCrmEntry(entry) → /api/orders veya /api/lockers) gönderimi atlamasın; böylece aynı tarayıcıda CRM açıkken yapılan sipariş/dolap işlemleri Supabase odak.app_records tablosuna da yazılsın.

S — Style (Biçim):
- Mevcut mimari, güvenlik kuralları (RLS, security definer, Origin/CSRF, timingSafeEqual, en az yetki, gizli veri sızdırmama) ve Odak 10,5 marka tasarım dili (tokens.css, gece/gündüz modu, WCAG AA kontrast, 320/390 px mobil uyum) birebir korunur.
- Kurulu Claude skill'lerinden arayüz ve erişilebilirlik kararları için ui-ux-pro-max ve impeccable skill'lerinden yararlan (kullanılan skill'lerin karara etkisini sonda 1–2 cümleyle belirt).
- Yeni dış bağımlılık ekleme. Çalışan rezervasyon, yönetici ve CRM özelliklerini bozma.

T — Tone (Üslup):
Kıdemli full-stack ve veritabanı güvenlik mühendisi gibi davran. Tüm kullanıcı mesajları ve açıklamalar doğal, net Türkçe olsun.

A — Audience (Kitle):
Odak 10,5 ziyaretçileri, CRM kullanan işletme/destek ekibi ve projeyi canlı web → veritabanı → CRM akışıyla test edecek ders hocası.

R — Response (Çıktı):
- Değiştirilen/eklenen dosyalar: database/migrations/018_contact_messages.sql, backend/contact-mail.mjs, api/index.mjs, backend/crm-bridge.mjs, iletisim.html, js/contact.js, ilgili css dosyası, crm/src/domain/schema.js, crm/src/services/webSync.js, crm/src/modules/Support.jsx, app/assets/crmSync.js ve ilgili testler.
- Sonunda: (1) değişen dosyaların özeti, (2) kullanılan skill'lerin katkısı, (3) çalıştırdığın testlerin gerçek çıktıları (`npm --prefix crm run test:audit`, `npm --prefix crm run build`, `node backend/build-netlify.mjs` ve yeni eklenen birim testleri), (4) doğrulanan/doğrulanamayan kabul kriterleri. Henüz git push yapma; önce değişiklikleri ve test sonuçlarını raporla.
~~~

## İstem 41-R1 · Mesaj ucunda rol sınırı

Sonuca göre verilen düzeltme · Etiket: özgün, CO-STAR dışı

~~~text
Harika olmuş, ellerine sağlık. Önerdiğin gibi GET /api/crm/messages ucunu yalnızca admin, support ve ops rolleriyle sınırla (marketing rolüne 403 dönsün). Testleri (test:contact ve crm test:audit) yeniden çalıştırıp tüm İstem 41 değişikliklerini anlamlı bir Türkçe commit mesajıyla yerel olarak commit'le (henüz git push yapma).
~~~

## İstem 42 · ODAK AI uygulaması, site girişi ve uydurmama kuralı

Araç: Claude Code · Etiket: özgün

~~~text
İSTEM 42 · ODAK AI masaüstü uygulaması (PWA), web sitesi giriş düğmesi, bilgi dosyası, prompts klasörü ve uydurmama kuralı
Parça: Yapay zekâ uygulaması / Web sitesi / Back-end   Araç: Claude Code   Tarih: 28.12.2026

C — Context (Bağlam):
Odak 10,5 projesinde /app/ altında kurulabilir bir PWA (app/index.html, app/manifest.json, app/sw.js, app/assets/app.js) ve backend/app-ai.mjs içinde 3 farklı Gemini LLM görevi (ODAK AI sohbet + canlı UI kartları, ses transkripsiyonu /api/ai-transcribe, çalışma planı üretici /api/ai-plan) ile CRM'e canlı sipariş/dolap/rezervasyon aktarımı zaten çalışıyor. Ancak ders final rubriğinin 20 puanlık "Yapay Zekâ Uygulaması" bölümünde şu 4 açık kaldı:
(1) Ana web sitesindeki 7 HTML sayfasında /app/ (ODAK AI) uygulamasına ulaşılan görünür bir giriş düğmesi yok.
(2) /app/ içinde kullanıcıya tek tıkla "Masaüstüne Yükle" (beforeinstallprompt) sunan açık bir kurulum düğmesi yok ve uygulama masaüstüne kurulduğunda (display-mode: standalone) #shell hâlâ 430 px dar sütun kalıyor.
(3) Sistem istemleri ve bilgi tabanı yalnızca backend kodunun içinde gömülü; rubriğin istediği ayrı prompts/ ve knowledge/ klasörleri yok.
(4) backend/app-ai.mjs sistem isteminde "bilgi dosyasında olmayan bir şey sorulduğunda uydurma, bilmediğini söyle ve iletişim sayfasına yönlendir" kuralı açıkça tanımlı değil.

O — Objective (Amaç):
1. Bilgi dosyası ve prompts klasörü:
   - app/knowledge/odak-bilgi.md oluştur: Odak 10,5'in tek doğruluk kaynağı (7/24 çalışma, 5 alan ve kapasiteleri, giriş/üyelik/kafe/toplantı/deneme/dolap fiyatları — js/business-pricing.js ve crm/src/domain/catalog.js ile birebir aynı — kurallar, iletişim adresi odak3550@gmail.com ve açık "Bilgi Tabanında Olmayanlar" listesi: Wi-Fi şifresi, kesin sokak adresi, otopark ücreti, menü dışı alerjen/diyet ürünleri vb.).
   - app/prompts/ klasörünü oluştur ve sistem istemlerini düzenli Markdown dosyaları olarak kaydet:
     * app/prompts/odak-ai-sistem.md (ODAK AI sohbet + canlı UI kartları + kesin uydurmama kuralı)
     * app/prompts/odak-ai-plan.md (Çalışma programı üretici istemi)
     * app/prompts/odak-ai-transcribe.md (Ses transkripsiyonu istemi)
     * app/prompts/rezervasyon-asistan-sistem.md (Web rezervasyon asistanı sistem istemi özeti)
     * app/prompts/crm-asistan-sistem.md (CRM yönetici asistanı sistem istemi)
     * app/prompts/README.md (3 LLM görevinin, güvenlik kurallarının ve bilgi kaynağının kısa özeti)
2. Bilmediğini uydurmama kuralı (backend/app-ai.mjs):
   - odakSystemPrompt() içine açık kural ekle: Odak 10,5 bilgi tabanında yer almayan bir bilgi sorulduğunda (ör. Wi-Fi şifresi, kesin sokak adresi, otopark, menüde olmayan ürün/fiyat, başka işletmeler) ASLA tahmin yürütme veya bilgi uydurma; "Bu bilgi sistemimde kayıtlı değil; güncel bilgi için İletişim sayfamızdan bize ulaşabilirsin." şeklinde dürüst ve kısa yanıt ver.
   - Bu kuralı mevcut backend/app-ai.mjs testleri veya yeni bir birim testiyle (bilinmeyen soru kontrolü + prompt tutarlılığı) doğrula.
3. Masaüstü PWA deneyimi ve "Masaüstüne Yükle" düğmesi (app/index.html, app/assets/app.js, app/assets/style.css, app/manifest.json):
   - app/assets/app.js içinde beforeinstallprompt olayını dinle; tarayıcı kurulumu destekliyorsa üst çubukta (.desktop-links) ve uygulama içinde (Ana Sayfa / Ayarlar) görünür bir "Masaüstüne Yükle" düğmesi göster; tıklandığında kurulum penceresini açsın. Tarayıcı beforeinstallprompt vermiyorsa (ör. Safari/Firefox) tek cümlelik menüden yükleme ipucu göstersin. Uygulama zaten kuruluysa (display-mode: standalone) düğme gizlensin.
   - display-mode: standalone olduğunda ve ekran genişliği >= 768 px ise (masaüstüne kurulmuş pencerede): telefon çerçevesi görünmesin, #shell temiz ve ferah bir masaüstü uygulama penceresi olarak genişlesin (ör. max-width: 720px veya düzenli masaüstü oranında, yatay taşmasız, gece/gündüz ve 3 renk paletinde uyumlu).
   - app/manifest.json alanlarını (id, scope, start_url, icons any/maskable, display: standalone, description) Chrome/Edge/Brave PWA yüklenebilirlik ölçütlerine göre kontrol et.
4. Ana web sitesinden görünür ODAK AI girişi (js/script.js, css/odak-revizyon.css veya css/style.css):
   - 7 ziyaretçi sayfasının tamamında sağ alt köşede, Odak 10,5 marka diline (Lacivert #0F3D6E, Turuncu #EE5406, Krem #E6DEC8, gece modu uyumlu) yakışan zarif, erişilebilir bir "ODAK AI · Uygulama" yüzen düğmesi ekle.
   - Düğmeye tıklayınca küçük, klavyeyle (Escape / odak dönüşü) kapanabilen bir hızlı kart açılsın: (a) "ODAK AI Asistanı Aç" → app/ bağlantısı, (b) "Masaüstüne / Telefona Kur" → app/?yukle=1 bağlantısı (bu parametreyle açılınca /app/ kurulum ipucunu öne çıkarsın), (c) kısa 1 cümlelik açıklama ("Sesli/yazılı asistan, canlı müsaitlik, kafe siparişi ve şifreli dolap").
   - 320 px ve 390 px mobil ekranlarda altbilgi, rezervasyon butonları veya mobil menü ile çakışmasın; prefers-reduced-motion'a uysun; kontrast >= 4,5:1 olsun.
5. Yayın güvenliği (backend/build-netlify.mjs):
   - app/prompts/ ve app/knowledge/ dosyalarının gizli bilgi içermediğinden emin ol; dist/ üretiminin (VERCEL=1 node backend/build-netlify.mjs) hatasız çalıştığını doğrula.

S — Style (Biçim):
- Mevcut HTML/CSS/Vanilla JS yapısı, design-dna.json tokenları, Fraunces/Manrope tipografi, gece/gündüz modu ve WCAG AA erişilebilirlik standartları korunur.
- Yeni dış bağımlılık ekleme.
- Kurulu Claude skill'lerinden arayüz, görsel cila ve erişilebilirlik için impeccable ve ui-ux-pro-max skill'lerini kullan; katkılarını raporda kısaca belirt.

T — Tone (Üslup):
Kıdemli ürün tasarımcısı ve full-stack mühendis gibi davran; kullanıcıya görünen her metin kısa, doğal, dürüst Türkçe olsun.

A — Audience (Kitle):
Odak 10,5'i masaüstüne veya telefona kuracak öğrenciler, web sitesini gezen ziyaretçiler ve siteden asistan düğmesine basıp "bilmediği bir şey sorarak" test edecek ders hocası.

R — Response (Çıktı):
- Değişen/eklenen dosyaların listesi, kullanılan skill'lerin katkısı, gerçek test çıktıları (`npm run test:contact`, `npm --prefix crm run test:audit`, `npm --prefix crm run build`, `VERCEL=1 node backend/build-netlify.mjs`, yeni eklenen app-ai / tarayıcı testleri) ve doğrulanan/doğrulanamayan kabul kriterleri.
- Değişiklikler temizse anlamlı bir Türkçe commit mesajıyla yerel olarak commit'le (henüz git push yapma).
~~~

## İstem 42-R1 · CRM asistanı isteminin düzeltilmesi

Sonuca göre verilen düzeltme · Etiket: özgün, CO-STAR dışı

~~~text
Harika olmuş, ellerine sağlık! Tek küçük düzeltme gerekiyor: app/prompts/crm-asistan-sistem.md dosyasında "CRM asistanı dil modeli kullanmıyor" yazmışsın, oysa CRM asistanı hibrit çalışıyor — hızlı sayısal sorgular yerelde (crm/src/services/odakAssistant.js), açık uçlu strateji ve yorum soruları ise backend/crm-bridge.mjs içindeki POST /api/crm/assistant ucu üzerinden SYSTEM_PROMPT ile Gemini (gemini-3.5-flash-lite) kullanıyor. Lütfen app/prompts/crm-asistan-sistem.md dosyasını backend/crm-bridge.mjs içindeki gerçek hibrit yapı ve SYSTEM_PROMPT ile güncelle, testleri doğrula ve aynı dala (istem-41-iletisim-mesajlari) küçük bir düzeltme commit'i olarak ekle (henüz push etme).
~~~

## İstem 43 · Teslim öncesi düzeltmeler, ER diyagramı ve README

Araç: Claude Code · Etiket: özgün

~~~text
İSTEM 43 · Canlı test pürüzlerinin giderilmesi, ER diyagramı görseli, yapılandırma güncellemeleri ve 7 maddeli final README
Parça: Bütünlük / Belgeler / Web sitesi / Yapay zekâ uygulaması   Araç: Claude Code   Tarih: 28.12.2026

C — Context (Bağlam):
Odak 10,5 (Ekip: Nexors) projesinin tüm temel parçaları (7 sayfalı ziyaretçi sitesi, 3D galeri, PostgreSQL/Supabase 001–018 veritabanı, CRM + Web Köprüsü + Gelen Web Mesajları, Gmail SMTP e-posta, /app/ ODAK AI PWA + app/prompts/) https://odak-10-5.vercel.app adresinde canlı yayında ve uçtan uca test edildi. Canlı doğrulamada 3 küçük pürüz tespit edildi ve final teslim yönergesinin "Repo düzeni, belgeler ve README'nin 7 zorunlu maddesi" bölümündeki son eksikler tamamlanacak.

O — Objective (Amaç):
1. Canlı testte yakalanan 3 küçük pürüzü düzelt:
   - Bilet ekranındaki Wi-Fi kartı (app/assets/app.js): Canlı ODAK AI asistanı Wi-Fi şifresi için "sistemimde kayıtlı değil" dediği için uygulamadaki bilet ekranında sabit/sahte Wi-Fi şifresi gösterilmesin; kartı kaldır veya "Wi-Fi bilgisi girişte resepsiyondan paylaşılır" biçiminde asistanla %100 tutarlı sade bir bilgi satırına çevir.
   - Ana sayfa yüzen ODAK AI düğmesi çakışması (js/script.js, css/odak-revizyon.css): Ana sayfada en üstteyken (ör. 1015×986 masaüstü görünümde) sağ alttaki "ODAK AI · Uygulama" düğmesi hero bölümündeki "Videoyu durdur" düğmesinin ve "Yapay zekâ destekli mekân tasviri" yazısının üstüne biniyor. Hero video kontrolü ve medya etiketini çakışma algılamasına ekle veya konumlandırmayı ayarla; hiçbir genişlikte (320, 390, 1024, 1280, 1440 px) üst üste binmesin.
   - /app/ konsol uyarısı (app/assets/app.js): /app/?yukle=1 açılışında konsola düşen "Uncaught (in promise) AbortError: Transition was skipped" hatasını gider (document.startViewTransition çağrılarında veya ilgili geçişte promise reddi yakalansın, konsol hatası 0 olsun).
2. ER diyagramı görseli ve mimari/KPI belgeleri:
   - crm/docs/veri-modeli.md içindeki 14 tablolu ilişkisel veri modeli ile canlı web/uygulama tablolarını (reservations, contact_messages, app_records) temiz ve okunaklı biçimde gösteren yüksek çözünürlüklü database/er-diagram.png görselini üret (yerel Playwright/Brave + SVG/HTML ile dış bağımlılık eklemeden).
   - Yönergedeki örnek klasör yapısıyla uyumlu olması için docs/mimari.md (parçaların bağlantı şeması, veri akışı tablosu ve teknik gerekçeler) ve docs/kpi-tanimlari.md (crm/docs/kpi-sozlugu.md ile tutarlı KPI, RFM ve kohort tanımları) dosyalarını oluştur veya mevcut belgelerle tutarlı biçimde bağla.
3. Masaüstü AI uygulaması ekran görüntüsü:
   - Playwright/Brave ile /app/ uygulamasının masaüstü kurulu (standalone) görünümünü (~720×840 pencere, adres çubuğu olmadan, gerçek kişisel veri içermeden) docs/readme/app-masaustu-pencere.png olarak kaydet. (Masaüstü simgesi görüntüsü docs/readme/app-masaustu-ikon.png sonradan kullanıcı tarafından eklenecektir.)
4. Yapılandırma ve proje rehberi güncellemeleri:
   - .env.example dosyasını güncel canlı ortam değişkenleriyle uyumlu hâle getir (eski ODAK_GROQ_API_KEY satırını kaldır; GEMINI_API_KEY, ODAK_GEMINI_MODEL, ODAK_CRM_PASSWORD, ODAK_APP_AI, ODAK_DB_CA gibi güncel boş şablon değişkenlerini ekle — hiçbir gerçek anahtar veya gizli değer yazma).
   - CLAUDE.md dosyasını projenin güncel son hâline göre (public repo buyuksari/odak-10-5-ybs3159-final, 7 sayfa, /app/ PWA + app/prompts/, /crm/ + 001–018 migration'lar, Vercel + Supabase yayını) güncelle.
5. README.md'nin 7 zorunlu maddesini eksiksiz tamamla:
   - (1) Start-up adı (Odak 10,5), logosu ve tek cümlelik tanımı.
   - (2) Canlı bağlantılar tablosu: Ziyaretçi sitesi (https://odak-10-5.vercel.app), Odak CRM (https://odak-10-5.vercel.app/crm/), Mobil/Masaüstü ODAK AI Uygulaması (https://odak-10-5.vercel.app/app/ ve kurulum bağlantısı app/?yukle=1) ve "2–3 Dakikalık Tanıtım Videosu" bölümü (video linki için belirgin yer tutucu: `[Tanıtım videosu bağlantısı eklenecek]`).
   - (3) Ekran görüntüleri: Ana sayfa (masaüstü + mobil), CRM paneli, mobil uygulama ve yeni eklenen masaüstü ODAK AI uygulaması (docs/readme/app-masaustu-pencere.png; masaüstü simgesi için de kısa kurulum açıklaması).
   - (4) Kullanılan teknolojiler tablosuna her teknoloji için 1 cümlelik "Neden seçildi?" gerekçe sütunu ekle.
   - (5) Projeyi yerelde çalıştırma adımları (1, 2, 3 diye numaralı, Linux/macOS ve Windows uyumlu, sade).
   - (6) Test için güvenli demo CRM giriş bilgileri tablosu (yalnızca sentetik veri içerdiği açıkça belirtilerek: yonetici@odak105.com, resepsiyon@odak105.com, destek@odak105.com, pazarlama@odak105.com — demo şifre: Odak105!).
   - (7) Ekip Üyeleri ve Görev Dağılımı bölümü — Ekip Adı: **Nexors**:
     * Mustafa BÜYÜKSARI — Proje koordinasyonu, full-stack mimari, veritabanı & API, CRM web köprüsü, PWA ve canlı yayın
     * Elif YAMACI — UI/UX tasarım sistemi, marka kimliği, ziyaretçi sitesi arayüzü ve görsel üretim
     * Ahmet ATAÇ — CRM veri modeli, sentetik veri üretimi, KPI/RFM/kohort analitiği ve doğrulama testleri
     * Hacer Ayça ERDEM — Yapay zekâ asistanı senaryoları, bilgi tabanı, prompts/ yapısı ve CO-STAR istem dokümantasyonu
     * Hilal BAYRAM — İşletme kuralları, rezervasyon ve KVKK süreçleri, kalite/erişilebilirlik denetimi ve sunum hazırlığı
   - Belgeler tablosuna database/er-diagram.png, docs/mimari.md, docs/kpi-tanimlari.md, app/prompts/ ve docs/istem-kitapcigi.md bağlantılarını ekle.

S — Style (Biçim):
- Mevcut Odak 10,5 marka kimliği (#0F3D6E lacivert, #1F5A48 orman yeşili, #EE5406 turuncu, #E6DEC8 krem, Fraunces/Manrope), güvenlik kuralları ve izin listeli dist/ yapısı korunur.
- Yeni npm bağımlılığı ekleme.
- Kurulu Claude skill'lerinden arayüz/görsel doğrulama için impeccable ve ui-ux-pro-max skill'lerinden yararlan; katkılarını kısaca raporla.

T — Tone (Üslup):
Projeyi değerlendirecek ders hocasının ve repoyu ilk kez açan bir geliştiricinin hızla okuyup anlayabileceği net, abartısız, profesyonel Türkçe.

A — Audience (Kitle):
YBS3159 ders hocası, Nexors proje ekibi ve GitHub portföyünü inceleyecek kişiler.

R — Response (Çıktı):
- Değişen/eklenen dosyaların listesi, kullanılan skill'lerin katkısı, gerçek test çıktıları (`npm run test:contact`, `node --test backend/app-ai.test.mjs`, `npm --prefix crm run test:audit`, `npm --prefix crm run build`, `VERCEL=1 node backend/build-netlify.mjs` ve tarayıcıda hero düğme çakışması + sıfır konsol hatası doğrulaması).
- Tüm testler geçerse anlamlı bir Türkçe commit mesajıyla main dalına commit'le ve GitHub'a push et.
~~~
