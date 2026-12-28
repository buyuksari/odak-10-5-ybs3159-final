// Bağlantının HTML hedefi JavaScript kapalıyken de çalışır.
const atlamaBaglantisi = document.querySelector('.atlama');
const anaIcerik = document.getElementById('ana-icerik');

if (anaIcerik) document.body.classList.add('odak-yeni-gorunum');

const siteHeader = document.querySelector('.site-header .icerik');
if (siteHeader && anaIcerik) {
  const key = 'odak-renk-modu';
  const toggle = document.createElement('button');
  toggle.className = 'renk-modu';
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Gece modu');
  let selected;
  try { selected = localStorage.getItem(key); } catch { /* Depolama isteğe bağlı. */ }

  function applyMode(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.setAttribute('aria-label', dark ? 'Gündüz moduna geç' : 'Gece moduna geç');
    toggle.title = dark ? 'Gündüz moduna geç' : 'Gece moduna geç';
    toggle.textContent = dark ? '☀' : '☾';
  }

  applyMode(selected === 'dark');
  siteHeader.append(toggle);
  toggle.addEventListener('click', () => {
    selected = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyMode(selected === 'dark');
    try { localStorage.setItem(key, selected); } catch { /* Seçim bu sayfada geçerli. */ }
  });
}

// Yüzen cam üst menü: sayfa kaydırılınca durum sınıfı eklenir.
const ustSerit = document.querySelector('.site-header');
if (ustSerit) {
  // Koyu üst bant varsa menü, bant bitip açık zemine geçilene kadar koyu cam kalır.
  const koyuBant = document.querySelector('.home-hero, .katalog-giris, .iletisim-giris');
  const kaydirmaDurumu = () => ustSerit.classList.toggle('is-scrolled', koyuBant
    ? koyuBant.getBoundingClientRect().bottom <= ustSerit.offsetHeight + 24
    : window.scrollY > 24);
  window.addEventListener('scroll', kaydirmaDurumu, { passive: true });
  window.addEventListener('resize', kaydirmaDurumu, { passive: true });
  kaydirmaDurumu();
}

atlamaBaglantisi?.addEventListener('click', () => {
  anaIcerik?.focus({ preventScroll: true });
});

// Aynı bağlantı listesi masaüstünde ve mobilde kullanılır.
const menuDugmesi = document.querySelector('.menu-toggle');
const menuPaneli = document.getElementById('primary-navigation');

if (menuDugmesi && menuPaneli) {
  const baslik = menuDugmesi.closest('.site-header');
  const menuEtiketi = menuDugmesi.querySelector('.menu-etiket');
  const mobilGenislik = window.matchMedia('(max-width: 980px)');

  function setOpen(open) {
    const acik = mobilGenislik.matches && open;
    menuDugmesi.hidden = !mobilGenislik.matches;
    menuDugmesi.setAttribute('aria-expanded', String(acik));
    menuEtiketi.textContent = acik ? 'Kapat' : 'Menü';
    menuPaneli.hidden = mobilGenislik.matches && !acik;
  }

  const menuAcikMi = () => menuDugmesi.getAttribute('aria-expanded') === 'true';

  menuDugmesi.addEventListener('click', () => setOpen(!menuAcikMi()));

  document.addEventListener('keydown', (olay) => {
    if (olay.key !== 'Escape' || olay.defaultPrevented || !menuAcikMi()) return;
    olay.preventDefault();
    setOpen(false);
    menuDugmesi.focus();
  });

  document.addEventListener('click', (olay) => {
    if (!menuAcikMi() || baslik.contains(olay.target)) return;
    const odakPanelde = menuPaneli.contains(document.activeElement);
    setOpen(false);
    if (odakPanelde) menuDugmesi.focus();
  });

  mobilGenislik.addEventListener('change', () => {
    const odakPanelde = menuPaneli.contains(document.activeElement);
    const odakDugmede = document.activeElement === menuDugmesi;
    setOpen(false);
    if (mobilGenislik.matches && odakPanelde) menuDugmesi.focus();
    if (!mobilGenislik.matches && odakDugmede) baslik.querySelector('.marka').focus();
  });

  setOpen(false);
}

// Video yalnızca uygun masaüstünde, fotoğraf ekrana çıktıktan sonra istenir.
const hero = document.querySelector('.home-hero');

if (hero) {
  const video = hero.querySelector('video');
  const videoDugmesi = hero.querySelector('.hero-video-dugmesi');
  const videoTercihi = window.matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)');
  let sayfaHazir = false;

  function videoDurumunuGuncelle() {
    videoDugmesi.setAttribute('aria-label', video.paused ? 'Videoyu oynat' : 'Videoyu durdur');
    videoDugmesi.toggleAttribute('data-oynuyor', !video.paused);
  }

  function ilkKareyiGoster() {
    if (videoTercihi.matches && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      hero.setAttribute('data-video-hazir', '');
      videoDugmesi.hidden = false;
      videoDurumunuGuncelle();
    }
  }

  function videoyuOynat() {
    video.play().catch(() => {
      // Otomatik oynatma engellenirse fotoğraf ve elle oynatma düğmesi kalır.
      if (!videoTercihi.matches || !video.hasAttribute('src') || video.error) return;
      videoDugmesi.hidden = false;
      videoDurumunuGuncelle();
    });
  }

  function videoKaynaginiGuncelle() {
    if (!videoTercihi.matches) {
      const odakVideoda = document.activeElement === videoDugmesi;
      hero.removeAttribute('data-video-hazir');
      videoDugmesi.hidden = true;
      if (odakVideoda) hero.querySelector('.hero-baglanti').focus();
      if (video.hasAttribute('src')) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      return;
    }

    if (!sayfaHazir || video.hasAttribute('src')) return;
    video.defaultMuted = true;
    video.muted = true;
    video.src = video.dataset.src;
    videoyuOynat();
  }

  video.addEventListener('playing', ilkKareyiGoster);
  video.addEventListener('pause', videoDurumunuGuncelle);
  video.addEventListener('error', () => {
    const odakVideoda = document.activeElement === videoDugmesi;
    hero.removeAttribute('data-video-hazir');
    videoDugmesi.hidden = true;
    if (odakVideoda) hero.querySelector('.hero-baglanti').focus();
  });

  videoDugmesi.addEventListener('click', () => {
    if (video.paused) videoyuOynat();
    else video.pause();
  });

  videoTercihi.addEventListener('change', videoKaynaginiGuncelle);

  // İki kare beklemek fotoğrafa ilk boyamayı, videoya daha sonra başlama olanağı verir.
  const baslangic = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    sayfaHazir = true;
    videoKaynaginiGuncelle();
  }));

  if (document.readyState === 'complete') baslangic();
  else window.addEventListener('load', baslangic, { once: true });
}

// Hikâye görünür alana ulaştığında bir kez hareket eder. İçerik varsayılan olarak görünürdür.
const hikaye = document.querySelector('.marka-hikayesi');
const hikayeHareketi = window.matchMedia('(prefers-reduced-motion: no-preference)');

if (hikaye && hikayeHareketi.matches && 'IntersectionObserver' in window) {
  const hikayeGozlemcisi = new IntersectionObserver((girisler) => {
    for (const giris of girisler) {
      if (!giris.isIntersecting) continue;
      giris.target.setAttribute('data-hikaye-gorundu', '');
      hikayeGozlemcisi.unobserve(giris.target);
    }
  }, { threshold: 0.16 });

  hikaye.querySelectorAll('.hikaye-gorsel, .hikaye-metin').forEach((oge) => hikayeGozlemcisi.observe(oge));
}

// Personel / CRM bağlantısı: /crm/ yüklenirken ekran donmuş görünmesin diye anında bir geçiş örtüsü gösterilir.
const crmBaglantilari = document.querySelectorAll('.footer-crm a, a[href="crm/"]');

if (crmBaglantilari.length) {
  let orttu = null;
  let yedekZamanlayici = 0;

  function orttuyuKaldir() {
    clearTimeout(yedekZamanlayici);
    orttu?.remove();
    orttu = null;
  }

  function orttuyuGoster() {
    if (orttu) return;
    orttu = document.createElement('div');
    orttu.className = 'crm-orttu';
    orttu.setAttribute('role', 'status');
    orttu.innerHTML = '<span class="crm-orttu-halka" aria-hidden="true"></span><p>Odak 10,5 · Personel Portalı açılıyor…</p>';
    document.body.append(orttu);
    // Gezinme iptal edilirse (Esc, ağ hatası) örtü sayfayı kilitli bırakmasın.
    yedekZamanlayici = setTimeout(orttuyuKaldir, 15000);
  }

  for (const baglanti of crmBaglantilari) {
    baglanti.addEventListener('click', (olay) => {
      const yeniSekme = olay.ctrlKey || olay.metaKey || olay.shiftKey || olay.altKey || olay.button !== 0
        || (baglanti.target && baglanti.target !== '_self') || baglanti.hasAttribute('download');
      if (olay.defaultPrevented || yeniSekme) return;
      orttuyuGoster();
    });
  }

  // Geri tuşuyla dönüşte sayfa bfcache'ten gelir; örtü DOM'da kalmış olabilir.
  window.addEventListener('pageshow', orttuyuKaldir);
}

if (document.querySelector('[data-contact-address]')) import('./contact-settings.js');

// Ana sayfa kat sahnesi: seçili kat fotoğrafı ve kartı eşler (tıklama + yukarı/aşağı ok).
const katSahne = document.querySelector('[data-kat-sahne]');
if (katSahne) {
  const ogeler = [...katSahne.querySelectorAll('.kat-secici-oge')];
  const kareler = katSahne.querySelectorAll('.kat-sahne-kare');
  const rozet = katSahne.querySelector('[data-kat-rozet]');
  const not = katSahne.querySelector('[data-kat-not]');

  function katSec(oge, odakla) {
    for (const o of ogeler) {
      const secili = o === oge;
      o.toggleAttribute('data-aktif', secili);
      o.querySelector('.kat-secici-dugme').setAttribute('aria-expanded', String(secili));
    }
    for (const kare of kareler) kare.toggleAttribute('data-pasif', kare.dataset.kat !== oge.dataset.kat);
    rozet.textContent = oge.dataset.rozet;
    not.textContent = oge.dataset.not;
    if (odakla) oge.querySelector('.kat-secici-dugme').focus();
  }

  for (const oge of ogeler) {
    const dugme = oge.querySelector('.kat-secici-dugme');
    dugme.addEventListener('click', () => katSec(oge, false));
    dugme.addEventListener('keydown', (olay) => {
      if (olay.key !== 'ArrowDown' && olay.key !== 'ArrowUp') return;
      olay.preventDefault();
      const yon = olay.key === 'ArrowDown' ? 1 : -1;
      katSec(ogeler[(ogeler.indexOf(oge) + yon + ogeler.length) % ogeler.length], true);
    });
  }
  katSahne.classList.add('hazir');
}

// ODAK AI uygulaması için yüzen giriş düğmesi ve küçük hızlı kart.
if (anaIcerik) {
  const kutu = document.createElement('div');
  kutu.className = 'odak-ai-giris';
  kutu.innerHTML = '<button type="button" class="odak-ai-dugme" aria-expanded="false" aria-controls="odak-ai-kart">'
    + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/></svg>'
    + '<span>ODAK AI<span class="odak-ai-ek"> · Uygulama</span></span></button>'
    + '<div class="odak-ai-kart" id="odak-ai-kart" role="dialog" aria-labelledby="odak-ai-baslik" aria-describedby="odak-ai-aciklama" hidden>'
    + '<p class="odak-ai-baslik" id="odak-ai-baslik">ODAK AI</p>'
    + '<p id="odak-ai-aciklama">Sesli/yazılı asistan, canlı müsaitlik, kafe siparişi ve şifreli dolap.</p>'
    + '<a class="odak-ai-ana" href="app/">ODAK AI Asistanı Aç</a>'
    + '<a class="odak-ai-kur" href="app/?yukle=1">Masaüstüne / Telefona Kur</a></div>';
  document.body.append(kutu);
  const dugme = kutu.querySelector('.odak-ai-dugme');
  const kart = kutu.querySelector('.odak-ai-kart');

  function kartiAyarla(acik) {
    kart.hidden = !acik;
    dugme.setAttribute('aria-expanded', String(acik));
    if (acik) kutu.classList.remove('yol-ver');
    olc();
  }
  dugme.addEventListener('click', () => {
    kartiAyarla(kart.hidden);
    if (!kart.hidden) kart.querySelector('a').focus();
  });
  document.addEventListener('keydown', (olay) => {
    if (olay.key !== 'Escape' || olay.defaultPrevented || kart.hidden) return;
    olay.preventDefault();
    kartiAyarla(false);
    dugme.focus();
  });
  document.addEventListener('pointerdown', (olay) => {
    if (!kutu.contains(olay.target)) kartiAyarla(false);
  });
  kutu.addEventListener('focusout', (olay) => {
    if (olay.relatedTarget && !kutu.contains(olay.relatedTarget)) kartiAyarla(false);
  });

  // Düğme bir bağlantının, form alanının veya altbilgi yazısının üstüne gelecekse önce yukarı kayar,
  // yer yoksa sağ kenarda dar bir sekmeye döner; o da sığmazsa odaklanana kadar gizlenir.
  let beklemede = false;
  function yerAc() {
    beklemede = false;
    kutu.classList.remove('kenar');
    kutu.style.removeProperty('--odak-ai-yukari');
    kutu.classList.remove('yol-ver');
    if (!kart.hidden) return;
    const ogeler = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, label, .footer-alt p, '
      + '.hero-slogan, .hero-medya-bilgisi, .hero-konsept, .hero-video-dugmesi')]
      .filter((oge) => !kutu.contains(oge))
      .map((oge) => oge.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.height < 120);
    const taban = innerHeight - parseFloat(getComputedStyle(kutu).bottom);
    const sag = document.documentElement.clientWidth;
    const bosYer = () => {
      const boy = dugme.offsetHeight;
      const sol = sag - parseFloat(getComputedStyle(kutu).right) - dugme.offsetWidth;
      return [0, 68, 136].find((yukari) => !ogeler.some((r) => r.right > sol - 2 && r.left < sol + dugme.offsetWidth + 2
        && r.bottom > taban - yukari - boy - 2 && r.top < taban - yukari + 2));
    };
    let yukari = bosYer();
    if (yukari === undefined) {
      kutu.classList.add('kenar');
      yukari = bosYer();
    }
    if (yukari === undefined) kutu.classList.add('yol-ver');
    else kutu.style.setProperty('--odak-ai-yukari', yukari + 'px');
  }
  const olc = () => {
    if (beklemede) return;
    beklemede = true;
    requestAnimationFrame(yerAc);
  };
  addEventListener('scroll', olc, { passive: true });
  addEventListener('resize', olc, { passive: true });
  addEventListener('load', olc, { once: true });
  new ResizeObserver(olc).observe(document.body);
  // Sonradan açılan düğmeler (ör. ana sayfa video denetimi) de hesaba katılır.
  new MutationObserver(olc).observe(anaIcerik, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  // Giriş animasyonu ve geç yüklenen yazı tipi öğeleri yerinden oynatır; yerleşim oturunca yeniden ölç.
  anaIcerik.addEventListener('animationend', olc);
  anaIcerik.addEventListener('transitionend', olc);
  document.fonts?.ready.then(olc);
  olc();
}
