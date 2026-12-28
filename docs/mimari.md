# Odak 10,5 — Mimari

Yayındaki sistemin parçaları, aralarındaki veri akışı ve temel teknik kararlar. İlk servis seçimi araştırması [`technical-architecture.md`](technical-architecture.md) dosyasındadır; o belge planlama aşamasını anlatır, güncel yapı burasıdır.

## Parçaların bağlantı şeması

```mermaid
flowchart LR
    subgraph Istemci["Tarayıcı"]
        S["Ziyaretçi sitesi<br>7 sayfa · 3D galeri"]
        M["ODAK AI uygulaması<br>/app/ · PWA"]
        Y["Yönetici paneli<br>/admin/"]
        C["Odak CRM<br>/crm/ · React"]
        L[("localStorage<br>14 tablolu sentetik veri")]
    end

    subgraph Vercel["Vercel"]
        D["dist/<br>izin listeli statik dosyalar"]
        API["api/index.mjs<br>tek /api/* yönlendiricisi"]
    end

    subgraph Veri["Supabase"]
        P[("PostgreSQL · odak şeması<br>001–018 migration")]
        AU["Auth · JWT · TOTP"]
    end

    G["Gemini API"]
    E["Gmail SMTP"]

    D --> S & M & Y & C
    S --> API
    M --> API
    Y --> API
    C --> API
    C <--> L
    API -->|odak_booking_writer| P
    API -->|odak_admin_bridge| P
    API --> AU
    API --> G
    API --> E
```

Yerelde aynı `backend/` kodu Node sunucusu ve taşınabilir PostgreSQL ile çalışır. CRM web köprüsü yalnız yayın (Supabase) kipinde açıktır.

## Veri akışı

| Akış | Kaynak | Uç | Veritabanı / servis | CRM'de göründüğü yer |
|---|---|---|---|---|
| Klasik rezervasyon | `rezervasyon.html`, `/app/` | `/api/availability`, `/api/holds`, `/api/reservations/:id` | `odak.reservations`, `odak.reservation_contacts`; e-posta | `Reservations`, `Customers`, `Consents` |
| Rezervasyon asistanı | `rezervasyon.html`, `/app/` | `/api/assistant/*` | Gemini; uygunluk veritabanından | Onaya gönderilirse klasik akışla aynı |
| Onay ve iptal | `/admin/` veya `/crm/` | `/api/manage/*`, `/api/crm/reservations/:id/confirm\|cancel` | `odak.reservations`; e-posta | `Reservations` |
| İletişim mesajı | `iletisim.html` | `/api/contact` | `odak.contact_messages`; e-posta | `Tickets`, `Customers`, `Consents` |
| Destek kararı | `/crm/` | `/api/crm/messages/:id/update` | `odak.contact_messages` | `Tickets` |
| Kafe siparişi ve dolap | `/app/` | `/api/orders`, `/api/lockers` | `odak.app_records` | `Orders`, `OrderItems`, `LockerAssignments`, `Customers` |
| Uygulama asistanı | `/app/` | `/api/ai-chat`, `/api/ai-plan`, `/api/ai-transcribe` | Gemini; istemler `app/prompts/`, bilgi `app/knowledge/` | — |
| CRM asistanı | `/crm/` | `/api/crm/assistant` (açık uçlu sorular) | Gemini; anonimleştirilmiş özet | Sayısal sorular yerelde hesaplanır |

Tabloların alanları ve ilişkileri: [ER diyagramı](../database/er-diagram.png) · [CRM veri modeli](../crm/docs/veri-modeli.md) · KPI'lar: [`kpi-tanimlari.md`](kpi-tanimlari.md)

## Teknik gerekçeler

| Karar | Gerekçe |
|---|---|
| Ziyaretçi sitesi derlemesiz HTML, CSS ve JavaScript | Sayfalar doğrudan açılıp incelenebilir; içerik arama motoruna ve JavaScript'siz tarayıcıya hazır gelir. |
| CRM ayrı bir React uygulaması | Çok ekranlı, durum yoğun bir iş uygulaması; sitenin yükünü artırmadan `/crm/` altında ayrı derlenir. |
| Tek API girişi (`api/index.mjs`) | İşlevler Web `Request`/`Response` ile yazıldığı için yerel sunucu ve Vercel aynı kodu çalıştırır. |
| Kurallar veritabanında | Kapasite ve çakışma (GiST exclusion constraint) eşzamanlı isteklerde de korunur; tarayıcı yalnız ön izleme yapar. |
| Dar yetkili veritabanı rolleri ve `security definer` işlevleri | Herkese açık uçlar tablolara doğrudan erişemez; yalnız izin verilen işlemi yapar. |
| CRM verisi tarayıcıda sentetik | Ders sunumu gerçek müşteri verisi olmadan, sunucu kapalıyken de çalışır. Gerçek web kayıtları köprüyle ayrıca gelir. |
| Gemini yalnız sunucuda | API anahtarı tarayıcıya gitmez; istek boyutu ve sıklığı sınırlanır, yanıttaki kartlar sunucuda doğrulanır. |
| İzin listeli `dist/` | Yayına yalnız `backend/build-netlify.mjs` içindeki dosyalar girer; `.env`, testler ve belgeler karışmaz. |

## Bilinen sınırlar

- CRM'in kendi kayıtları cihaza özeldir (`localStorage`); iki bilgisayar aynı sentetik düzenlemeleri görmez.
- CRM demo girişi bir prototiptir. Sunucu yetkisi yalnız köprü uçlarında vardır; canlıda `ODAK_CRM_PASSWORD` demo parolasından farklı olmalıdır.
- Supabase Auth/MFA/RLS'nin canlı güvenlik doğrulaması ve yük testi planlıdır.
