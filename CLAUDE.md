# Odak 10,5 — Proje devri

YBS3159 üniversite ders projesi (ekip: Nexors). Bandırma için planlanan çalışma kafesinin ziyaretçi sitesi, mobil/masaüstü uygulaması, rezervasyon sistemi, yönetici paneli ve CRM'ini içerir. Marka sloganı “Senin alanın. Senin ritmin.” Kullanıcıyla Türkçe iletişim kur, tercihlerini koru ve küçük değişiklikleri yerinde uygula.

Depo **herkese açıktır**: https://github.com/buyuksari/odak-10-5-ybs3159-final

## Güncel yapı

- Yedi ziyaretçi sayfası: `index.html`, `hakkimizda.html`, `kesfet.html`, `galeri.html`, `rezervasyon.html`, `iletisim.html`, `gizlilik.html`.
- Uygulama `/app/`: kurulabilir PWA (`app/index.html`, `app/assets/`, `app/sw.js`, `app/manifest.json`). ODAK AI istemleri `app/prompts/`, bilgi tabanı `app/knowledge/odak-bilgi.md`; bu dosyalar çalışma anında okunur. Sunucu tarafı `backend/app-ai.mjs`, `backend/app-records.mjs`.
- CRM `/crm/`: React + Vite, kendi `package.json` dosyası ve `crm/CLAUDE.md` kuralları var. Verisi tarayıcıda sentetiktir; web kayıtları `backend/crm-bridge.mjs` köprüsüyle gelir.
- Yönetici paneli `/admin/`: `admin/index.html`, `admin/panel.js`, `admin/panel.css`, `admin/panel-revizyon.css`.
- HTML, CSS ve Vanilla JavaScript. Yerel Fraunces ve Manrope fontları, WebP mekân görselleri, MP4 hero videosu. Ortak tasarım `css/style.css`, `css/tokens.css`, `css/odak-revizyon.css`; gündüz varsayılan, gece modu `css/gece-modu.css`.
- 3D galeri: `js/galeri-bina.js`, `js/galeri-crm-maket.js` (kaynağı `crm/src/visitor-maket.js`), yerel Three.js. Kat seçimi, bahçe, otomatik tur, fotoğraf filtreleme, tam ekran fotoğraflar ve sağ rezervasyon paneli korunmalı. Bahçe binanın yanlarına ve arkasına uzanır, arkada dört masa ve sekiz sandalye var; yürüyüş yolları açık kalmalı.
- Rezervasyon ve asistan: `js/reservation*.js`, `js/assistant.js`, `backend/api.mjs`, `backend/assistant*.mjs`, `backend/admin.mjs`, `backend/entry-pass.mjs`.
- Veritabanı: PostgreSQL / Supabase, `database/migrations` **001–018**, `database/seed.sql`. ER diyagramı `node database/er-diagram.mjs` ile üretilir.
- API: Vercel'de `api/index.mjs`, `netlify/functions/*` işlevlerini saran tek yönlendiricidir. Node.js 22.18+. Gmail SMTP.
- Yayın dizini `dist/` yalnız `backend/build-netlify.mjs` içindeki izinli dosyalardan oluşur. Yeni site dosyasını buraya ve `backend/preview.mjs` iznine ekle.

## Yayın

- Canlı: https://odak-10-5.vercel.app (uygulama `/app/`, CRM `/crm/`). Ayarlar `vercel.json`; veritabanı Supabase.
- **`main` dalına push Vercel yayınını otomatik tetikler.** Push'tan önce testleri çalıştır. Eski Netlify adresi güncel değil.
- Kullanıcı ücretsiz çözüm istiyor.

## Yerel çalışma

- Kalıcı demo (Windows): `Yerel-Demo-Otomatik.vbs`; gerekirse `wscript.exe Yerel-Demo-Otomatik.vbs --open`. Sabit port 8814. Ana sayfa http://127.0.0.1:8814/ — yönetici `/admin/`.
- Yerel yönetici `yonetici@example.invalid`; parola `.env.demo-admin.local` dosyasında. Üretim yöneticisi Supabase Auth ve MFA kullanır.
- Eski `Yerel-Demo.cmd` ayrı 8813 demosudur. Yeni port veya ikinci kalıcı sunucu oluşturma; veri dizinini silme.
- Linux/macOS: `python3 -m http.server` yalnız siteyi açar; CRM için `npm --prefix crm run dev`.
- Testler: `npm run test:contact`, `node --test backend/app-ai.test.mjs`, `npm --prefix crm run test:audit`, `npm --prefix crm run build`, `VERCEL=1 node backend/build-netlify.mjs`; veritabanı testleri `package.json` ve `database/tests`. Testlerde sentetik veri kullan.

## İşletme ve güvenlik

- 7/24 açık, rezervasyon en fazla dört saat, rezervasyon zorunlu değil. Bahçe 15, kafe 30, beş adet altı kişilik grup masası (30 kişilik deneme/grup oturumu), dört yalıtımlı toplantı odası (4–6 kişilik), 40 sessiz bireysel masa, 60 şifreli dolap. Sayılar CRM (`crm/src/domain/constants.js` içindeki `CAPACITY`), ziyaretçi sitesi, seed ve `app/knowledge/odak-bilgi.md` ile aynı kalmalı; birlikte güncelle. Bahçe dışında sigara içilmez. 1. kat sesli çalışma ve toplantı, 2. kat sessiz çalışma.
- Bilgi tabanında olmayan bilgiyi (ör. Wi-Fi şifresi) sitede veya uygulamada uydurma.
- İşletme adresi `odak3550@gmail.com` (`js/contact-settings.js`). Yeni bir SMTP hesabı test edilmeden gönderimin çalıştığını iddia etme; uygulama şifresini kullanıcı güvenli yerel dosyaya veya Vercel'e girer.
- `.env*` (örnek hariç), kimlik bilgileri, API anahtarları, yedekler ve gerçek kişisel veriler commit edilmez, paylaşılmaz, loglanmaz. Yönetici yetkileri, RLS, JWT/MFA, güvenli QR bağlantıları ve minimum yetkili veritabanı rolleri korunmalı.
- CRM demo parolası herkese açıktır; canlıda `ODAK_CRM_PASSWORD` ondan farklı ve güçlü olmalı.
- Değişiklikten önce `git status` ve `git diff` ile mevcut kullanıcı işini kontrol et. Kullanıcı istemeden commit, push, dal birleştirme, canlı ortam ayarı, ödeme veya hesap açma yapma.

## Açık işler

- README'deki 2–3 dakikalık tanıtım videosu bağlantısı yer tutucudur.
- `docs/readme/app-masaustu-ikon.png` kullanıcı tarafından eklenecek.
- İstem kitapçığı `docs/istem-kitapcigi.md` içindedir; yeni istem eklenince PDF `node scripts/build-kitapcik-pdf.mjs` ile yeniden üretilir.
- Üretimde herkese açık Gemini erişimi için sağlayıcı koşulları doğrulanmalı.

## Ek referanslar

`README.md`, `docs/mimari.md`, `docs/kpi-tanimlari.md`, `crm/docs/`, `docs/design-system.md`, `docs/reservation-api.md`, `docs/admin-panel.md`, `docs/email-integration.md`, `docs/deployment-plan.md`, `docs/ai-assistant-gemini.md`. Eski belgelerdeki port, e-posta veya model bilgilerini kaynak koduyla karşılaştır.
