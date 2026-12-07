#!/usr/bin/env node
// E-POSTA İLE GİRİŞ YOLU testleri (v3.115)
//
// ÖLÇÜLEN BOŞLUK: Google, gömülü tarayıcıda girişi kabul ETMİYOR. Ölçümler
// (bu makine, 2026-12-07):
//   A) ÜÇ kipte de RED: varsayılan (KİMLİKSİZ), ARENA_CHROME_TAKLIDI=1,
//      ARENA_SADE=1 → hepsi "Couldn't sign you in".
//   B) arena.ai erişimi her iki UA kipinde sorunsuz (bot duvarı YOK).
//   C) Clerk modalı "Continue with Google" VE "Continue with email" düğmelerini
//      İKİSİNİ birden içeriyor → e-posta yolu ÇALIŞIYOR.
//   D) Doğrudan URL yok (/sign-in, /sign-up, ?sign-in=true, ?modal=sign-in →
//      dördü de ölü) → modal yalnız "Log In" tıklamasıyla açılıyor.
//
// SORUN: uygulama kullanıcıyı Google'ın ölü ucuna sürüklüyor; çalışan yol
// (e-posta) uygulama içinden açılamıyor. Daha kötüsü: Google reddi anında
// kullanıcıya HİÇBİR çıkış yolu gösterilmiyordu (rehber sayfası üretimde
// açılmıyordu — sadece selftest'te).
//
// Bu test, düğme bulma/tıklama mantığını SAHTE BİR DOM üzerinde GERÇEKTEN
// koşturarak ölçer (metin taraması değil): hangi düğmenin tıklandığı sayılır.
'use strict';
const ky = require('./kaynak-yardimci.js');

(async function ana() {

let gecen = 0, kalan = 0;
function kontrol(ad, kosul, ek) {
  if (kosul) { gecen += 1; console.log('  ✔ ' + ad); }
  else { kalan += 1; console.log('  ✘ ' + ad + (ek ? '  ' + ek : '')); }
}

// ---- Kaynaktan fonksiyonları ayır -------------------------------------------
const islevTik = ky.islev('tik_betigi', 'app/main.js');
const islevAkit = ky.islev('email_giris_ac', 'app/main.js');
if (!islevTik || !islevAkit) {
  console.log('  ✘ kaynaktan tik_betigi/email_giris_ac ayıklanamadı');
  console.log('SONUÇ: 1 HATA');
  process.exit(1);
}
kontrol('kaynaktan tik_betigi ve email_giris_ac ayıklanabiliyor', true);

const GIRIS_DUGMESI = ky.sabit('GIRIS_DUGMESI', 'app/main.js');
const EPOSTA_DUGMESI = ky.sabit('EPOSTA_DUGMESI', 'app/main.js');
kontrol('kaynaktan düğme desenleri var', !!GIRIS_DUGMESI && !!EPOSTA_DUGMESI);

const tikBetigi = new Function(islevTik + '; return tik_betigi;')();

// ---- Sahte DOM ---------------------------------------------------------------
function sahteDom(dugmeler) {
  const tiklenenler = [];
  const dugmeListesi = dugmeler.map((d) => ({
    innerText: d.metin,
    click() { tiklenenler.push(d.metin); },
  }));
  return {
    tiklenenler,
    document: {
      querySelectorAll() { return dugmeListesi; },
    },
  };
}

// Betiği sahte DOM üzerinde koştur (tarayıcıda olduğu gibi)
function tikla(dom, desenler) {
  const sonuc = new Function('document', 'return ' + tikBetigi(desenler))(dom.document);
  return { sonuc: sonuc === true, tiklenenler: dom.tiklenenler };
}

console.log('1) Düğme seçimi (sahte DOM üzerinde gerçek tıklama)');
{
  // Sabitler kaynaktan GERÇEK değerleriyle alınır (JSON.parse değil: kaynakta
  // tek tırnaklı dizi var).
  const desenlerGiris = new Function(GIRIS_DUGMESI + '; return GIRIS_DUGMESI;')();
  const desenlerEposta = new Function(EPOSTA_DUGMESI + '; return EPOSTA_DUGMESI;')();
  kontrol('desenler dizi mi', Array.isArray(desenlerGiris) && Array.isArray(desenlerEposta));

  const dom1 = sahteDom([
    { metin: 'Log In' }, { metin: 'Continue with Google' }, { metin: 'Continue with email' },
    { metin: 'New Chat' }, { metin: 'Leaderboard' },
  ]);
  const r1 = tikla(dom1, desenlerGiris);
  kontrol('"Log In" düğmesi tıklanır', r1.sonuc === true && r1.tiklenenler.length === 1 && r1.tiklenenler[0] === 'Log In',
    JSON.stringify(r1.tiklenenler));
  kontrol('yanlış düğme tıklanmaz (Continue with Google DEĞİL)', !r1.tiklenenler.includes('Continue with Google'));

  const dom2 = sahteDom([
    { metin: 'Log In' }, { metin: 'Continue with Google' }, { metin: 'Continue with email' },
  ]);
  const r2 = tikla(dom2, desenlerEposta);
  kontrol('"Continue with email" düğmesi tıklanır', r2.sonuc === true && r2.tiklenenler[0] === 'Continue with email',
    JSON.stringify(r2.tiklenenler));
  kontrol('Google düğmesi TIKLANMAZ', !r2.tiklenenler.includes('Continue with Google'));

  const dom3 = sahteDom([{ metin: 'New Chat' }, { metin: 'Leaderboard' }]);
  const r3 = tikla(dom3, desenlerGiris);
  kontrol('eşleşen düğme yoksa false döner (sessiz "oldu" yok)', r3.sonuc === false && r3.tiklenenler.length === 0);

  const dom4 = sahteDom([{ metin: '' }, { metin: '   ' }]);
  kontrol('boş metinli düğmeler atlanır', tikla(dom4, desenlerEposta).sonuc === false);

  // Büyük/küçük harf ve Türkçe karşılıklar
  const dom5 = sahteDom([{ metin: 'log in' }]);
  kontrol('küçük harf "log in" de eşleşir', tikla(dom5, desenlerGiris).sonuc === true);
  const dom6 = sahteDom([{ metin: 'E-posta ile devam et' }]);
  kontrol('Türkçe "E-posta ile devam" eşleşir', tikla(dom6, desenlerEposta).sonuc === true);
}

console.log('2) Akış sırası: önce Log In, sonra Continue with email');
{
  // email_giris_ac'i sahte webContents ile koştur: çağrı sırası ÖLÇÜLÜR.
  const cagrilanlar = [];
  const sahteWc = {
    isDestroyed: () => false,
    getURL: () => 'https://arena.ai/',
    executeJavaScript: async (kod) => {
      cagrilanlar.push(kod);
      // 1. çağrı "Log In" desenleriyle, 2. çağrı "email" desenleriyle
      const emailTuru = cagrilanlar.length >= 2;
      return emailTuru ? true : true;
    },
  };
  const sahtePencere = {
    isDestroyed: () => false,
    isVisible: () => true,
    show() { },
    webContents: sahteWc,
  };
  // Pencerenin global'e bağlanması gerekiyor → fonksiyonu sandbox'ta çalıştır
  const govde = ky.islev('sayfa_dugme_tikla', 'app/main.js');
  const yeniPencere = 'var gl = function(){};\n' + GIRIS_DUGMESI + '\n' + EPOSTA_DUGMESI + '\n' +
    'var pencere = { isDestroyed: () => false, isVisible: () => true, show() {}, webContents: { isDestroyed: () => false, getURL: () => "https://arena.ai/", executeJavaScript: async (kod) => { globalThis.__cagrilanlar.push(kod); return true; } } };';
  globalThis.__cagrilanlar = cagrilanlar;
  // async: email_giris_ac async bir fonksiyon (await içeriyor)
  const kod = yeniPencere + '\n' + islevTik + '\n' + govde + '\n' + islevAkit +
    '\n; return email_giris_ac();';
  const akis = new Function('return (async () => {' + kod + '})();')();
  const sonuc = await akis;
  kontrol('akış "acildi" ile biter', sonuc && sonuc.durum === 'acildi', JSON.stringify(sonuc));
  kontrol('en az iki tıklama denendi (Log In + email)', cagrilanlar.length >= 2, String(cagrilanlar.length));
  const ilk = cagrilanlar[0] || '';
  const ikinci = cagrilanlar[1] || '';
  kontrol('ilk deneme giriş düğmesini arar', /log \?in|log \?in/i.test(ilk), ilk.slice(0, 90));
  kontrol('ikinci deneme e-posta düğmesini arar', /continue with email/i.test(ikinci), ikinci.slice(0, 90));
  const kod2 = 'var gl = function(){};\n' + GIRIS_DUGMESI + '\n' + EPOSTA_DUGMESI + '\n' +
    'var pencere = null; ' + islevTik + '\n' + ky.islev('sayfa_dugme_tikla', 'app/main.js') +
    '\n' + islevAkit + '\n; return email_giris_ac();';
  const sonuc2 = await new Function('return (async () => {' + kod2 + '})();')();
  kontrol('pencere yoksa "bulunamadi" döner (sessiz başarısızlık yok)',
    sonuc2 && sonuc2.durum === 'bulunamadi', JSON.stringify(sonuc2));
}

console.log('3) Kullanıcıya çıkış yolu var mı? (üretimde erişilebilirlik)');
{
  const kaynak = ky.hepsi();
  kontrol('çekmece menüsünde "E-posta ile giriş" ETKİN bir öğe var',
    /label: 'E-posta ile giriş', click: \(\) =>/.test(kaynak));
  kontrol('menü öğesi devre dışı bırakılmamış (enabled: false YOK)',
    !/label: 'E-posta ile giriş'[^\n]*enabled: false/.test(kaynak));
  const etkinSayi = (kaynak.match(/label: 'E-posta ile giriş', click: \(\) =>/g) || []).length;
  kontrol('HEM çekmece hem Yardım menüsünde etkin öğe var (en az 2)',
    etkinSayi >= 2, 'bulunan: ' + etkinSayi);
  kontrol('menüdeki eylem email_giris_ac çağırıyor',
    /E-posta ile giriş[\s\S]{0,400}email_giris_ac\(/.test(kaynak));
  kontrol('rehber sayfasında "E-posta ile giriş" düğmesi var',
    /arena-yardim:eposta/.test(kaynak));
  kontrol('protokol işleyicisi eposta komutunu biliyor',
    /ne === 'eposta'/.test(kaynak));
  kontrol('Google reddinde kullanıcıya bildirim veriliyor (sessiz çıkmaz sokak yok)',
    /Google girişi kabul edilmedi/.test(kaynak));
  kontrol('bildirim çalışan yolu söylüyor',
    /E-posta ile giriş/.test(kaynak.split('Google girişi kabul edilmedi')[1] || ''));
  kontrol('bulunamazsa açıkça bildiriliyor (sessiz hata yok)',
    /E-posta ile giriş açılamadı/.test(kaynak));
}

console.log('');
console.log(gecen + '/' + (gecen + kalan) + ' geçti');
if (kalan > 0) { console.log('SONUÇ: ' + kalan + ' HATA'); process.exit(1); }
console.log('SONUÇ: E-POSTA İLE GİRİŞ YOLU DOĞRU ÖLÇÜLÜYOR');
})().catch((e) => { console.error('✘ test çöktü: ' + ((e && e.stack) || e)); process.exit(1); });
