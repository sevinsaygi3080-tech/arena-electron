// =============================================================================
//  Arena AI — preload (güvenli köprü)
//
//  contextIsolation açık, nodeIntegration kapalı. Burada yalnızca sürüm
//  bilgisi gibi zararsız veriler paylaşılıyor; sayfaya Node erişimi VERİLMEZ.
// =============================================================================

const { contextBridge, ipcRenderer } = require('electron');

// ---- Kullanıcı GERÇEKTEN girişe tıkladı mı? ------------------------------
// Ana pencere kendiliğinden giriş akışına kaçarsa bunu ayırt edebilmek için yalnızca
// "giriş öğesine gerçek tıklama oldu" bilgisini (kişisel veri YOK) iletiyoruz.
//
// Ölçüt sıkı:
//   • olay gerçek kullanıcıdan gelmeli (isTrusted) — script ile üretilenler elenir
//   • tıklanan öğenin metni/etiketi girişe işaret etmeli (Google, giriş, sign in…)
// Sayfanın kendi yönlendirmesi, fare hareketi veya rastgele bir tıklama sayılmaz.
(function girisTiklamasiIzle() {
  const GIRIS_KELIMELERI = /^(google|google ile|giri[şs] yap|oturum a[çc]|sign[\s-]?in|log[\s-]?in|continue with (google|email)|e-?posta)/i;
  const TIKLANABILIR = 'button, a, [role="button"], input[type="submit"], input[type="button"], label';

  // Yalnizca tiklanan ogenin KENDISI veya en yakin tiklanabilir ust ogesi sayilir.
  // Metin kisa olmali (<= 60 karakter) — sayfanin tum metnini kapsayan kap elenir.
  function girisOgesiMi(hedef) {
    let oge = hedef;
    for (let d = 0; oge && d < 3; d++) {
      try {
        const tiklanabilir = oge.matches && oge.matches(TIKLANABILIR);
        const metin = [
          oge.innerText, oge.value,
          oge.getAttribute && oge.getAttribute('aria-label'),
          oge.getAttribute && oge.getAttribute('title'),
          oge.getAttribute && oge.getAttribute('data-provider'),
        ].filter(Boolean).join(' ').trim();
        if (tiklanabilir && metin && metin.length <= 60 && GIRIS_KELIMELERI.test(metin)) return true;
        // tiklanabilir bir oge bulunduysa daha yukari cikma (kap degil)
        if (tiklanabilir) return false;
        oge = oge.parentElement;
      } catch { return false; }
    }
    return false;
  }

  window.addEventListener('click', (olay) => {
    try {
      if (!olay || !olay.isTrusted) return;
      if (!girisOgesiMi(olay.target)) return;
      ipcRenderer.send('arena:giris-tiklamasi');
    } catch { }
  }, { capture: true, passive: true });

  window.addEventListener('keydown', (olay) => {
    try {
      if (!olay || !olay.isTrusted || olay.key !== 'Enter') return;
      const oge = document.activeElement;
      if (oge && girisOgesiMi(oge.closest && oge.closest(TIKLANABILIR))) ipcRenderer.send('arena:giris-tiklamasi');
    } catch { }
  }, { capture: true, passive: true });
})();

// v3.50 — SÜRÜM SIZINTISI KAPATILDI.
// BULUNAN AÇIK (dış inceleme): `surum`, `bilgi().electron` ve `bilgi().node`
// sayfaya Electron/Node sürümünü veriyordu. Bu, sitenin "hangi CVE seti bende
// çalışır" sorusunu cevaplamasını kolaylaştırır (sürüm→açık eşlemesi).
// Sitenin bu API'ye ihtiyacı YOK.
contextBridge.exposeInMainWorld('arenaUygulama', {
  masaustu: true,
  platform: process.platform,
  // Sürüm bilgisi VERİLMEZ.
  bilgi: () => ({ masaustu: true }),
});

// =============================================================================
//  v3.62 — MINİ İNDİRME YÖNETİCİSİ (sayfa içi indirme çubuğu)
//  İndirme başladığında sayfanın altında bir çubuğ açar:
//   - dosya adı, boyut, ilerleme çubuğu
//   - "Konumu Seç" → sistem kaydet iletişim kutusu
//   - "İptal" → indirmeyi durdurur
//   - Tamamlandığında "Klasörü Aç" / "Dosyayı Aç"
// =============================================================================
contextBridge.exposeInMainWorld('arenaIndirme', {
  konumSec: (id) => { try { ipcRenderer.send('arena:indirme-konum-sec', Number(id)); } catch { } },
  iptal: (id) => { try { ipcRenderer.send('arena:indirme-iptal', Number(id)); } catch { } },
  klasorAc: (id) => { try { ipcRenderer.send('arena:indirme-klasor-ac', Number(id)); } catch { } },
  // v3.75 — dosya yolu yerine indirme id'si gonderilir (ana surecte cozulur)
  dosyaAc: (id) => { try { ipcRenderer.send('arena:indirme-dosya-ac', Number(id)); } catch { } },
});

(function indirmeListesi() {
  let panel = null;
  let indirimler = new Map();   // id -> { id, dosyaAdi, onerilenYol, mevcut, toplam, yuzde, durum, yol }

  function olustur() {
    if (panel) return;
    panel = document.createElement('div');
    panel.id = '__arena_indirme_liste';
    panel.style.cssText = 'all:initial; position:fixed; right:12px; bottom:12px; z-index:2147483647;' +
      'background:#1a1a1e; color:#e9e9ef; border:1px solid #333; border-radius:10px; font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 8px 28px rgba(0,0,0,.45); padding:10px; box-sizing:border-box; min-width:320px; max-width:520px;' +
      'display:none;';
    panel.innerHTML =
      '<div style="display:flex; align-items:center; gap:8px; margin-bottom:8px; padding-bottom:6px; border-bottom:1px solid #2a2a33;">' +
      '  <div style="font-weight:600; flex:1;">İndirmeler</div>' +
      '  <button id="__arena_indirme_kapat" style="all:unset; cursor:pointer; padding:4px 8px; border-radius:6px; font:12px/1 system-ui,sans-serif; color:#e9e9ef; background:#2a2a33; border:1px solid #3a3a45;">✕</button>' +
      '</div>' +
      '<div id="__arena_indirme_bos" style="font-size:12px; color:#a9a9b8; padding:8px;">Aktif indirme yok.</div>' +
      '<div id="__arena_indirme_icerik" style="display:flex; flex-direction:column; gap:8px;"></div>';
    document.documentElement.appendChild(panel);

    panel.querySelector('#__arena_indirme_kapat').addEventListener('click', () => { gizle(); });
  }

  function düğme(etiket, klas, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = etiket;
    b.className = klas;
    b.style.cssText = 'all:unset; cursor:pointer; padding:3px 8px; border-radius:5px; font:11px/1 system-ui,sans-serif; color:#e9e9ef; background:#2a2a33; border:1px solid #3a3a45;';
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    b.addEventListener('mouseenter', () => { b.style.background = '#383846'; });
    b.addEventListener('mouseleave', () => { b.style.background = '#2a2a33'; });
    return b;
  }

  function formatBoyut(b) {
    if (!b || b < 1024) return (b || 0) + ' B';
    const kb = b / 1024;
    if (kb < 1024) return kb.toFixed(1) + ' KB';
    const mb = kb / 1024;
    if (mb < 1024) return mb.toFixed(1) + ' MB';
    return (mb / 1024).toFixed(1) + ' GB';
  }

  function durumMetni(d) {
    return d === 'indiriliyor' ? 'İndiriliyor'
      : d === 'tamamlandi' ? 'Tamamlandı'
      : d === 'hata' ? 'Hata'
      : d === 'iptal' ? 'İptal'
      : d === 'durduruldu' ? 'Durduruldu'
      : 'Hazırlanıyor';
  }

  // Dosya adı innerHTML içine yazılıyor; IPC verisine güvenilmez.
  function htmlKacir(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
  }

  function goster() {
    if (!panel) olustur();
    panel.style.display = 'block';
    try { ipcRenderer.send('arena:indirme-liste-iste'); } catch { }
    guncelleGorunum();
  }

  function gizle() {
    if (panel) panel.style.display = 'none';
  }

  function guncelleGorunum() {
    if (!panel) return;
    const bos = panel.querySelector('#__arena_indirme_bos');
    const icerik = panel.querySelector('#__arena_indirme_icerik');
    if (!bos || !icerik) return;

    const aktifler = [];
    const tamamlanmis = [];
    for (const [id, k] of indirimler) {
      if (k.durum === 'indiriliyor' || k.durum === 'hazirlaniyor' || k.durum === 'durduruldu') {
        aktifler.push(k);
      } else {
        tamamlanmis.push(k);
      }
    }

    if (aktifler.length === 0 && tamamlanmis.length === 0) {
      bos.style.display = 'block';
      icerik.innerHTML = '';
      return;
    }
    bos.style.display = 'none';
    icerik.innerHTML = '';

    const sira = [...aktifler, ...tamamlanmis];
    for (const k of sira) {
      const sat = document.createElement('div');
      sat.style.cssText = 'border:1px solid #2a2a33; border-radius:7px; padding:6px 8px; background:#222229;';
      // v3.92 — tamamlanan indirmede toplam=0 gelebilir; yüzdeyi duruma göre
      // zorla %100 yapmazsak "Tamamlandı" yanında 0% görünüyordu.
      const yuzde = k.durum === 'tamamlandi' ? 100
        : k.toplam > 0 ? Math.round((k.mevcut / k.toplam) * 100)
          : (k.yuzde || 0);

      sat.innerHTML =
        '<div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + htmlKacir(k.dosyaAdi || 'İndirme') + '</div>' +
        '<div style="height:5px; background:#2a2a33; border-radius:3px; margin-top:3px; overflow:hidden;">' +
        '  <div id="__arena_bar_' + k.id + '" style="width:' + yuzde + '%; height:100%; background:#4f8ef7; transition:width 0.2s;"></div>' +
        '</div>' +
        '<div style="font-size:11px; color:#a9a9b8; margin-top:2px; display:flex; justify-content:space-between;">' +
        '  <span>' + (k.toplam > 0 ? formatBoyut(k.mevcut) + ' / ' + formatBoyut(k.toplam) : formatBoyut(k.mevcut)) + '  ·  ' + yuzde + '%</span>' +
        '  <span>' + durumMetni(k.durum) + '</span>' +
        '</div>' +
        '<div id="__arena_dugmeler_' + k.id + '" style="display:flex; gap:5px; margin-top:5px;"></div>';

      // v3.92 — 'div:last-child' ilk olarak İÇ progress bar div'ini buluyordu;
      // butonlar 5px yüksekliğindeki çubuğun içine (overflow:hidden) giriyordu.
      const dugmeler = sat.querySelector('#__arena_dugmeler_' + k.id);

      if (k.durum === 'indiriliyor' || k.durum === 'hazirlaniyor' || k.durum === 'durduruldu') {
        dugmeler.appendChild(düğme('Konumu Seç', 'sec', () => { try { ipcRenderer.send('arena:indirme-konum-sec', k.id); } catch { } }));
        dugmeler.appendChild(düğme('İptal', 'iptal', () => { try { ipcRenderer.send('arena:indirme-iptal', k.id); } catch { } }));
      } else if (k.durum === 'tamamlandi') {
        dugmeler.appendChild(düğme('Klasörü Aç', 'klasor', () => { try { ipcRenderer.send('arena:indirme-klasor-ac', k.id); } catch { } }));
        // contextBridge ile açığa çıkarılan arenaIndirme isolated world'de yok;
        // panel aynı IPC kanalına doğrudan gönderiyor (sözleşme değişmedi).
        dugmeler.appendChild(düğme('Dosyayı Aç', 'ac', () => { try { ipcRenderer.send('arena:indirme-dosya-ac', k.id); } catch { } }));
        dugmeler.appendChild(düğme('Kaldır', 'kaldir', () => { indirimler.delete(k.id); guncelleGorunum(); }));
      } else {
        dugmeler.appendChild(düğme('Kaldır', 'kaldir', () => { indirimler.delete(k.id); guncelleGorunum(); }));
      }

      // v3.92 — ASIL HATA: satır hiçbir zaman listeye eklenmiyordu. Panel
      // açılıyor, "Aktif indirme yok" satırı gizleniyor, ama içerik boş kalıyordu.
      icerik.appendChild(sat);
    }
  }

  ipcRenderer.on('arena:indirme-basladi', (_o, v) => {
    try {
      indirimler.set(v.id, {
        id: v.id, dosyaAdi: v.dosyaAdi || 'İndirme', onerilenYol: v.onerilenYol,
        mevcut: 0, toplam: 0, yuzde: 0, durum: 'hazirlaniyor', yol: ''
      });
      goster(); // goster() içinde guncelleGorunum() zaten çağrılıyor
    } catch { }
  });

  ipcRenderer.on('arena:indirme-guncelle', (_o, v) => {
    try {
      const k = indirimler.get(v.id);
      if (!k) return;
      k.mevcut = v.mevcut;
      k.toplam = v.toplam;
      k.yuzde = v.yuzde;
      k.durum = v.durum;
      guncelleGorunum();
    } catch { }
  });

  ipcRenderer.on('arena:indirme-konum-secildi', (_o, v) => {
    try {
      const k = indirimler.get(v.id);
      if (k) { k.yol = v.yol; guncelleGorunum(); }
    } catch { }
  });

  ipcRenderer.on('arena:indirme-bitti', (_o, v) => {
    try {
      if (!v) return;
      const k = indirimler.get(v.id);
      if (k) {
        k.durum = v.durum;
        k.yol = v.yol;
        k.yuzde = 100;
        guncelleGorunum();
        // Tamamlandıysa 10 saniye sonra otomatik kaldır
        if (v.durum === 'tamamlandi') {
          setTimeout(() => { indirimler.delete(v.id); guncelleGorunum(); }, 10000);
        }
      }
    } catch { }
  });

  // v3.71 — ana islemden gelen tum indirme listesini al ve guncelle
  ipcRenderer.on('arena:indirme-liste', (_o, liste) => {
    try {
      indirimler.clear();
      for (const item of liste || []) {
        indirimler.set(item.id, {
          id: item.id,
          dosyaAdi: item.dosyaAdi || 'İndirme',
          onerilenYol: item.onerilenYol,
          secilenYol: item.secilenYol || item.onerilenYol,
          mevcut: item.mevcut || 0,
          toplam: item.toplam || 0,
          durum: item.durum || 'hazirlaniyor',
          yuzde: item.yuzde || 0,
        });
      }
      guncelleGorunum();
    } catch { }
  });

  // ESC tuşu ile paneli kapat
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel && panel.style.display !== 'none') gizle();
  }, { capture: true, passive: true });

  // Menüden "İndirmeleri Göster" tıklandığında paneli aç/kapa (v3.64)
  ipcRenderer.on('arena:indirme-cububu-goster', () => {
    try {
      if (panel && panel.style.display !== 'none') gizle(); else goster();
    } catch { }
  });

  // v3.92 — ÜSTTEKİ dinleyiciler zaten bu olayların tamamını kapsıyordu.
  // Aynı kanalın iki kez dinlenmesi her IPC olayında çift DOM yeniden çizimi
  // ve "ikinci gelen veri kazansın" türü tutarsızlıklar yaratıyordu. Kaldırıldı.
})();

// =============================================================================
//  v3.33 — SAYFADA BUL ŞERİDİ (Ctrl+F)
//
//  Neden preload: ayrı bir bul penceresi açmak "tek pencere" kuralını bozardı.
//  Neden Shadow DOM: arena.ai'nin kendi CSS'i şeridi bozmasın, bizim CSS'imiz
//  de siteyi etkilemesin. Konumlandırma fixed; sayfa düzenine dokunulmaz.
//  Ana süreç gerçek aramayı webContents.findInPage ile yapar.
// =============================================================================
(function bulSeridi() {
  let kok = null, kutu = null, sayac = null, girdi = null, kapatDugme = null;
  let sonMetin = '';

  function gonder(islem, ek) {
    try { ipcRenderer.send('arena:bul-sonuc', Object.assign({ islem, metin: sonMetin }, ek || {})); } catch { }
  }

  function kur() {
    if (kok) return;
    kok = document.createElement('div');
    kok.id = '__arena_bul';
    // Sayfa kendi CSS'iyle gizlemesin
    kok.style.cssText = 'all:initial; position:fixed; z-index:2147483647; top:0; left:0;';
    const golge = kok.attachShadow({ mode: 'open' });
    golge.innerHTML = `
      <style>
        :host { all: initial; }
        .serit {
          position: fixed; top: 10px; right: 14px;
          display: flex; align-items: center; gap: 6px;
          background: #1b1b21; color: #f2f2f5;
          border: 1px solid #3a3a45; border-radius: 10px;
          padding: 7px 9px; box-shadow: 0 8px 28px rgba(0,0,0,.45);
          font: 13px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
          direction: ltr;
        }
        input {
          all: unset; box-sizing: border-box;
          width: 210px; padding: 6px 8px;
          background: #0f0f13; color: #f2f2f5;
          border: 1px solid #414150; border-radius: 7px;
          font: inherit;
        }
        input:focus { border-color: #7c5cff; }
        .sayac { min-width: 58px; text-align: center; color: #b9b9c6; font-variant-numeric: tabular-nums; }
        button {
          all: unset; cursor: pointer; user-select: none;
          padding: 5px 8px; border-radius: 7px;
          background: #2a2a34; color: #e8e8f0; font: inherit;
        }
        button:hover { background: #383846; }
        button:focus-visible { outline: 2px solid #7c5cff; }
        .kapat { font-weight: 700; padding: 5px 9px; }
      </style>
      <div class="serit" role="search">
        <input type="text" placeholder="Sayfada bul…" aria-label="Sayfada bul" spellcheck="false">
        <span class="sayac" aria-live="polite">0/0</span>
        <button class="onceki" title="Önceki (Shift+Enter)">↑</button>
        <button class="sonraki" title="Sonraki (Enter)">↓</button>
        <button class="kapat" title="Kapat (Esc)">✕</button>
      </div>`;
    document.documentElement.appendChild(kok);
    girdi = golge.querySelector('input');
    sayac = golge.querySelector('.sayac');
    kapatDugme = golge.querySelector('.kapat');

    girdi.addEventListener('input', () => { sonMetin = girdi.value; gonder('ara'); });
    girdi.addEventListener('keydown', (o) => {
      if (o.key === 'Enter') { o.preventDefault(); gonder(o.shiftKey ? 'onceki' : 'sonraki'); }
      else if (o.key === 'Escape') { o.preventDefault(); gizle(); }
    });
    golge.querySelector('.sonraki').addEventListener('click', () => gonder('sonraki'));
    golge.querySelector('.onceki').addEventListener('click', () => gonder('onceki'));
    kapatDugme.addEventListener('click', () => gizle());
  }

  function gizle() {
    try {
      gonder('kapat');
      if (kok) kok.remove();
    } catch { }
    kok = null; girdi = null; sayac = null;
  }

  ipcRenderer.on('arena:bul-ac', (_o, metin) => {
    try {
      kur();
      if (typeof metin === 'string' && metin) { girdi.value = metin; sonMetin = metin; gonder('ara'); }
      girdi.focus();
      girdi.select();
    } catch { }
  });

  ipcRenderer.on('arena:bul-durum', (_o, d) => {
    try {
      if (!sayac || !d) return;
      sayac.textContent = (d.toplam > 0 ? (d.aktif || 1) : 0) + '/' + (d.toplam || 0);
    } catch { }
  });

  // İndirme bitince küçük bir bildirim (sessiz kaybolmasın)
  ipcRenderer.on('arena:indirme-bitti', (_o, v) => {
    try {
      if (!v) return;
      const d = document.createElement('div');
      d.style.cssText = 'all:initial; position:fixed; right:16px; bottom:16px; z-index:2147483647;' +
        'background:#16351f; color:#d8ffe4; border:1px solid #2f6b42; border-radius:10px;' +
        'padding:10px 14px; font:13px system-ui,sans-serif; box-shadow:0 8px 24px rgba(0,0,0,.4)';
      d.textContent = 'İndirildi: ' + (v.dosyaAdi || v.ad || 'dosya');
      document.documentElement.appendChild(d);
      setTimeout(() => { try { d.remove(); } catch { } }, 6000);
    } catch { }
  });
})();

