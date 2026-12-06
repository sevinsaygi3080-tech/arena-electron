#!/bin/bash
# =============================================================================
#  BOZMA TESTİ (v3.43) — testler GERÇEKTEN ölçüyor mu?
#
#  Her turda koda kasıtlı bir açık eklenir, ilgili test koşulur, dosya geri
#  yüklenir. Açık yakalanmazsa test o açığı GÖRMÜYOR demektir → BAŞARISIZ.
#
#  Neden kalıcı: v3.41'de bir bozma kaçmıştı (regex aralık penceresi komşu
#  işleyicinin denetimini ödünç alıyordu), v3.43'te bir bozma daha kaçtı
#  (filtre fonksiyonu duruyordu ama sunucu onu çağırmıyordu). İkisi de elle
#  yapılan bozma turunda ortaya çıktı — artık otomatik.
# =============================================================================
cd "$(dirname "$0")/.." || exit 1
YEDEK=$(mktemp /tmp/arena-bozma-XXXXXX.js)
cp app/main.js "$YEDEK"
export SB_YEDEK=/tmp/arena-bozma-s.sh.bak
cp arena-ai-appimage.sh "$SB_YEDEK"
export PL_YEDEK=/tmp/arena-bozma-p.js.bak
cp app/preload.js "$PL_YEDEK"
export IY_YEDEK=/tmp/arena-bozma-i.js.bak
cp app/indirme-yonetici.js "$IY_YEDEK"
trap 'cp "$YEDEK" app/main.js; cp "$PL_YEDEK" app/preload.js 2>/dev/null; [ -f /tmp/arena-bozma-s.sh.bak ] && { cp /tmp/arena-bozma-s.sh.bak arena-ai-appimage.sh; rm -f /tmp/arena-bozma-s.sh.bak; }; cp "$IY_YEDEK" app/indirme-yonetici.js 2>/dev/null; rm -f /tmp/arena-bozma-p.js.bak' EXIT
kacti=0
denendi=0
HEDEF_DOSYA=app/main.js
dene() {
  local ad="$1"; local py="$2"; local test="${3:-cerez-test}"
  denendi=$((denendi+1))
  cp "$YEDEK" app/main.js
  cp "$PL_YEDEK" app/preload.js
  cp "$IY_YEDEK" app/indirme-yonetici.js
  # SB_YEDEK boşsa DOSYAYI BOŞALTMA — yalnızca varsa geri yükle
  if [ -n "${SB_YEDEK:-}" ] && [ -f "$SB_YEDEK" ]; then cp "$SB_YEDEK" arena-ai-appimage.sh; else echo "  !! SB_YEDEK YOK"; kacti=$((kacti+1)); return; fi
  python3 -c "$py" 2>/dev/null
  # DEĞİŞİKLİK YOK = TEST O AÇIĞI GÖRMÜYOR. Eskiden bu sessizce atlanıyordu
  # ve "DOĞRU" sayılıyordu → SAHTE YEŞİL. Artık KAÇTI sayılır.
  if cmp -s app/main.js "$YEDEK" && cmp -s arena-ai-appimage.sh "$SB_YEDEK" && cmp -s app/indirme-yonetici.js "$IY_YEDEK"; then
    echo "  ✘ KAÇTI (bozma uygulanamadı — desen eşleşmedi): $ad"
    kacti=$((kacti+1)); return
  fi
  local n; n=$(node "testler/$test.js" 2>&1 | grep -c "✘")
  if [ "$n" -gt 0 ]; then echo "  ✔ yakalandı ($n kontrol): $ad"; else echo "  ✘ KAÇTI: $ad"; kacti=$((kacti+1)); fi
}

# Dosyadan uygulanan bozma: bash kaçış katmanı yok, python dosyayı okur.
dene_dosyadan() {
  local ad="$1"; local py="$2"; local test="${3:-cerez-test}"
  denendi=$((denendi+1))
  cp "$YEDEK" app/main.js
  cp "$PL_YEDEK" app/preload.js
  cp "$IY_YEDEK" app/indirme-yonetici.js
  if [ ! -f "$SB_YEDEK" ]; then echo "  !! SB_YEDEK YOK"; kacti=$((kacti+1)); return; fi
  cp "$SB_YEDEK" arena-ai-appimage.sh
  python3 "$py" 2>/dev/null
  if cmp -s app/main.js "$YEDEK" && cmp -s arena-ai-appimage.sh "$SB_YEDEK" && cmp -s app/preload.js "$PL_YEDEK" && cmp -s app/indirme-yonetici.js "$IY_YEDEK"; then
    echo "  ✘ KAÇTI (bozma uygulanamadı — desen eşleşmedi): $ad"
    kacti=$((kacti+1)); return
  fi
  local n; n=$(node "testler/$test.js" 2>&1 | grep -c "✘")
  if [ "$n" -gt 0 ]; then echo "  ✔ yakalandı ($n kontrol): $ad"; else echo "  ✘ KAÇTI: $ad"; kacti=$((kacti+1)); fi
}

echo "=== bozma testi (v3.44) ==="
dene "alan adı süzgeci gevşetildi (endsWith yerine içerir)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"if (a === kok || a.endsWith('.' + kok)) return true;\",\"if (a.indexOf(kok) >= 0) return true;\")
open('app/main.js','w',encoding='utf-8').write(s)"
dene "anahtar 4 bayta düşürüldü" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"randomBytes(32)\",\"randomBytes(4)\")
open('app/main.js','w',encoding='utf-8').write(s)"
dene "anahtar karşılaştırması sabit zamanlı değil" "
s=open('app/main.js',encoding='utf-8').read()
import re
s=re.sub(r'function anahtar_gecerli_mi.*?\n\}\n', '''function anahtar_gecerli_mi(gelen, beklenen) {
  return String(gelen) === String(beklenen);
}
''', s, count=1, flags=re.S)
open('app/main.js','w',encoding='utf-8').write(s)"
dene "CORS yeniden '*'" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"'Access-Control-Allow-Origin', koken\",\"'Access-Control-Allow-Origin', '*'\")
open('app/main.js','w',encoding='utf-8').write(s)"
dene "Host denetimi kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"if (!cerez_host_uygun_mu(istek.headers.host, AKTARMA_PORTU)) {\",\"if (false) {\")
open('app/main.js','w',encoding='utf-8').write(s)"
dene "sunucuda alan adı süzgeci kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"if (!cerez_alani_uygun_mu(alan)) continue;\",\"\")
open('app/main.js','w',encoding='utf-8').write(s)"
# ---------- v3.44: pencere / kanca bozmaları ----------
dene "alt pencerede emniyet kemeri kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('    gorunurluk_emniyeti_kur(y);','    y.once(\'ready-to-show\', () => y.show());')
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

dene "yardım penceresinde emniyet kemeri kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('    gorunurluk_emniyeti_kur(yardim_penceresi);','    yardim_penceresi.once(\'ready-to-show\', () => yardim_penceresi.show());')
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

dene "emniyet kemerinden zaman aşımı kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('    setTimeout(goster, GORUNURLUK_EMNIYET_MS);','')
s=s.replace('    if (kod !== -3) {   // -3 = ERR_ABORTED (kullanıcı iptal etti, normal)','    if (false) {')
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

dene "web-contents-created geri app.whenReady içine taşındı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"app.on('web-contents-created', (_e, wc) => {\",\"app.whenReady().then(() => { app.on('web-contents-created', (_e, wc) => {\",1)
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

dene "kanca kuyruğu boşaltılmıyor" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('  kanca_kuyrugunu_bosalt();','')
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

dene "kuyruk patlayan kancada duruyor" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"try { g.islev(); } catch (e) { gl('kanca kuyruğu hatası (' + g.ad + '): ' + ((e && e.message) || e)); }\",'g.islev();')
open('app/main.js','w',encoding='utf-8').write(s)" pencere-test

# ---------- v3.45: çıkış / çerez yazımı ----------
dene "flushStore yeniden await edilmiyor" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('    return Promise.resolve(session.defaultSession.cookies.flushStore())','    session.defaultSession.cookies.flushStore(); return Promise.resolve(true)')
open('app/main.js','w',encoding='utf-8').write(s)" cikis-test

dene "çıkışı erteleme (preventDefault) kaldırıldı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('      try { olay.preventDefault(); } catch { }','')
open('app/main.js','w',encoding='utf-8').write(s)" cikis-test

dene "zaman aşımı kaldırıldı (takılırsa kilitlenir)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('      setTimeout(() => devam(\'zaman aşımı \' + CIKIS_YAZMA_ZAMAN_ASIMI_MS + \' ms\'), CIKIS_YAZMA_ZAMAN_ASIMI_MS);','')
open('app/main.js','w',encoding='utf-8').write(s)" cikis-test

dene "menüden çıkış yazmayı beklemiyor" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('    cikista_cerezleri_yaz().then(bitir).catch(bitir);','    bitir();')
open('app/main.js','w',encoding='utf-8').write(s)" cikis-test

dene "tek seferlik bayrak kaldırıldı (sonsuz döngü)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('      if (cikis_yazimi_tamam) return;      // ikinci çağrı: geç','')
open('app/main.js','w',encoding='utf-8').write(s)" cikis-test

# ---------- v3.46: selftest'in kendisi ----------
dene "selftest'te bir kontrol sessizce silindi" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"kontrol('webview kancası: kayıtlı (modül seviyesi)',\n          app.listenerCount('web-contents-created') > 0);\",'')
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

dene "selftest eksik ölçümü görmezden geliyor" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('const eksik = sonuc.length < SELFTEST_EN_AZ_KONTROL;','const eksik = false;')
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

dene "selftest'te zayıf typeof kontrolü geri geldi" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('kontrol(\x27sertifika kancası: kayıtlı\x27',\"kontrol('zayif', typeof sag_tik_bagla === 'function'); kontrol('sertifika kancası: kayıtlı'\")
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

dene "ana yolda tekrar eden kontrol adı" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"kontrol('ana pencere ekranda (0 boyut değil)',\",\"kontrol('ana pencere görünür', true); kontrol('ana pencere ekranda (0 boyut değil)',\")
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

# ---------- v3.47: selftest eşiği ----------
dene "eşik yanlış hesaplandı (statik sayı kullanıldı)" "
s=open('app/main.js',encoding='utf-8').read()
s=open('app/main.js',encoding='utf-8').read()
i=s.index('const SELFTEST_EN_AZ_KONTROL = '); j=s.index(';', i)
s=s[:i]+'const SELFTEST_EN_AZ_KONTROL = 999'+s[j:]
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

dene "eşik koruması kaldırıldı (çok gevşek)" "
s=open('app/main.js',encoding='utf-8').read()
s=open('app/main.js',encoding='utf-8').read()
i=s.index('const SELFTEST_EN_AZ_KONTROL = '); j=s.index(';', i)
s=s[:i]+'const SELFTEST_EN_AZ_KONTROL = 10'+s[j:]
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

dene "kopya kontrol geri eklendi (ana yolda aynı iş)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"kontrol('çıkış: zaman aşımı 1500 ms'\",\"kontrol('çıkış: yazma çağrısı await edilebilir söz döndürüyor', true); kontrol('çıkış: zaman aşımı 1500 ms'\")
open('app/main.js','w',encoding='utf-8').write(s)" selftest-test

cp "$YEDEK" app/main.js
# DİKKAT: burada eskiden `rm -f /tmp/arena-bozma-s.sh.bak` vardı. O satır, v3.50
# bozmaları eklendiğinde YEDEĞİ SİLİYORDU ve sonraki tüm bozmalar
# "!! SB_YEDEK YOK" diyerek sahte kırmızı üretiyordu. Kaldırıldı.
# --- v3.49: dış incelemeden gelen 3 açık geri konursa yakalanıyor mu? ---
dene "harici_ac() şema denetimi kaldırıldı (file:/smb: yine açılır)" "
s=open('app/main.js',encoding='utf-8').read()
import re
yeni='''function harici_ac(adres, neden) {
  try { shell.openExternal(adres); return true; } catch (e) { return false; }
}
'''
s=re.sub(r'function harici_ac\(.*?\n\}\n', yeni, s, count=1, flags=re.S)
open('app/main.js','w',encoding='utf-8').write(s)" tuzak-test

dene "giris yol kurali yine HER host icin gecerli" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('''if (arena_adresi_mi(adres) &&
        (u.pathname.includes('/sign-in/google')''','''if ((u.pathname.includes('/sign-in/google')''')
open('app/main.js','w',encoding='utf-8').write(s)" tuzak-test

# (AppRun ve preload bozmalari asagida, dosyadan uygulanir)
dene "ARENA_URL denetimi kaldirildi" "
s=open('app/main.js',encoding='utf-8').read()
import re
s=re.sub(r'const VARSAYILAN_URL.*?\}\)\(\);', \"const URL_HEDEF = process.env.ARENA_URL || 'https://arena.ai';\", s, count=1, flags=re.S)
open('app/main.js','w',encoding='utf-8').write(s)" v350-test

dene "indirme cakismasi kaldirildi (uzerine yazar)" "
s=open('app/indirme-yonetici.js',encoding='utf-8').read()
s=s.replace('const onerilenYol = benzersizYol(dizin, ad);','const onerilenYol = dizin + \"/\" + ad;')
open('app/indirme-yonetici.js','w',encoding='utf-8').write(s)" indirme-yonetici-test

dene "cokme dongusu siniri kaldirildi (sinirsiz kurtarma)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('return COKME_KAYITLARI.length < COKME_KURTARMA_SINIRI;','return true;')
open('app/main.js','w',encoding='utf-8').write(s)" v350-test

# Dosyadan uygulanan bozmalar: bash kaçış katmanı '$' ve '\' desenlerini bozuyordu.
dene_dosyadan "AppRun cokmede --no-sandbox ile yeniden baslatiyor" testler/bozma/apprun-sandbox.py tuzak-test
dene_dosyadan "preload surum sizintisi geri geldi" testler/bozma/preload-surum.py v350-test
dene_dosyadan "paketle.sh APP_URL varsayilani kaldirildi (unbound variable)" testler/bozma/paketle-appurl.py paketle-test
dene_dosyadan "paketle.sh python3 kullaniyor (command not found)" testler/bozma/paketle-python.py paketle-test

dene "gunluk izni kaldirildi (0644)" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace('try { fs.chmodSync(GUNLUK_YOL, GUNLUK_IZIN); } catch { }','')
open('app/main.js','w',encoding='utf-8').write(s)" v350-test

dene "cerez kalinti temizligi kaldirildi" "
s=open('app/main.js',encoding='utf-8').read()
s=s.replace(\"process.on('exit', () => { try { gecici_cerez_kopyalarini_temizle(); } catch { } });\",'')
open('app/main.js','w',encoding='utf-8').write(s)" v350-test

dene "appimagetool continuous + dogrulamasiz" "
s=open('arena-ai-appimage.sh',encoding='utf-8').read()
import re
s=re.sub(r'ARG APPIMAGETOOL_SURUM=\d+\.\d+\.\d+', 'ARG APPIMAGETOOL_SURUM=continuous', s, count=1)
s=re.sub(r'    echo \"\\\$\{APPIMAGETOOL_SHA256\}  /app/appimagetool\" \| sha256sum -c - \\\\\n        \|\| \{ echo \"HATA: appimagetool sha256 UYUSMUYOR[^\n]*\n','',s,count=1)
open('arena-ai-appimage.sh','w',encoding='utf-8').write(s)" v350-test

dene "usermod -aG docker onerisi geri geldi" "
s=open('arena-ai-appimage.sh',encoding='utf-8').read()
s=s.replace('         1)  sudo systemctl start docker','       Kalıcı izin:  sudo usermod -aG docker \$USER  (oturumu kapatıp açın)\n         1)  sudo systemctl start docker',1)
open('arena-ai-appimage.sh','w',encoding='utf-8').write(s)" v350-test

cp "$YEDEK" app/main.js
echo "=== geri yüklendi ==="
if [ "$kacti" -eq 0 ]; then
  echo "SONUÇ: BOZMA TESTİ DOĞRU ($denendi/$denendi açık yakalandı)"
  exit 0
fi
echo "SONUÇ: $kacti BOZMA KAÇTI — testler o açıkları görmüyor"
exit 1
