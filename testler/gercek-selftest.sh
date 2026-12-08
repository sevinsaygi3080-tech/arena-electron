#!/bin/bash
# =============================================================================
#  GERÇEK ELECTRON SELFTEST (v3.48)
#
#  NEDEN: bu depodaki diğer testler kodun KAYNAĞINI ayrıştırır. Hiçbiri gerçek
#  Electron'u çalıştırmaz. v3.46'da bu boşluk yüzünden yanlış eşik koydum ve
#  kullanıcının makinesinde GEÇERLİ bir derleme düştü.
#
#  Bu betik gerçekten Electron'u başlatır, --selftest koşar ve:
#    1. SONUC: BASARILI olmalı
#    2. koşan kontrol sayısı beyan edilen sınırın altına düşmemeli
#    3. koda kasıtlı bir hata eklenince GERÇEKTEN BAŞARISIZ olmalı (bozma kanıtı)
#
#  Docker GEREKMEZ. Gereken: electron npm paketi + Xvfb.
#  Xvfb yoksa test ATLANIR (başarısız sayılmaz) — uyarı verir.
#
#  Kullanım:  ./testler/gercek-selftest.sh
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
KOK=$(pwd)
GECICI=$(mktemp -d /tmp/arena-gercek-XXXXXX)
trap 'if [ -n "${SUNUCU_PID:-}" ]; then kill "$SUNUCU_PID" 2>/dev/null || true; fi; if [ -n "${XVFB_PID:-}" ]; then kill "$XVFB_PID" 2>/dev/null || true; fi; rm -rf "$GECICI"; rm -f /tmp/.X77-lock' EXIT

# v3.104 — electron ADAYLARI genleşti.
# NEDEN: bu test yıllarca "ATLANDI" dedi çünkü electron yalnız node_modules'ta
# aranıyordu. Oysa ÜRETİLEN AppImage'ın içinde gerçek Electron ikilisi var
# (output/work/squashfs-root/.../electron) ve AppImage zaten derlenmiş durumda.
# Ek olarak ARENA_ELECTRON ile açıkça gösterilebilir.
ELECTRON_BIN=""
# ONEMLI (v3.104, OLCULDU): AppImage'ın İÇİNDEKİ electron ikilisi bu test için
# KULLANILAMAZ. Yanında resources/app olduğu için Electron O app'i açıyor;
# komut satırındaki yol process.argv'ye düşüyor. Sonuç: app/main.js'e
# uygulanan bozma KOŞAN KODA ULAŞMIYOR ve test "bozma yakalandı" derken
# aslında paketlenmiş kodu ölçüyor → YANLIŞ YEŞİL.
# Bu yüzden yalnız KENDİ app'i olmayan (npm electron gibi) ikililer kabul edilir.
electron_uygun_mu() {
  local b="$1" dizin
  dizin="$(dirname "$b")"
  if [ -e "$dizin/resources/app" ] || [ -e "$dizin/resources/app.asar" ]; then
    echo "  RED: $b yanında resources/app var → kendi paketli app'ini açar," >&2
    echo "       bu testin kaynak kodu sınanmaz (yanlış yeşil)." >&2
    return 1
  fi
  return 0
}
# v3.118 — ÖLÇÜLDÜ: bu test "ATLANDI" diyordu (electron yok) ve bu makinede
# hiç ölçüm yapmıyordu. Oysa çalışma zamanı güncellemesi electron'u kullanıcı
# dizinine açıyor: ~/.local/share/arena-ai/guncelleme/electron/<sürüm>/electron
# Bu kurulumda resources/app YOK (yalnız default_app.asar) → aşağıdaki
# electron_uygun_mu denetiminden GEÇER; yani bozma testinin ölçtüğü kod
# gerçekten koşar. En yeni sürüm önce denenir (sort -rV).
for aday in "${ARENA_ELECTRON:-}" \
            "$KOK/node_modules/electron/dist/electron" \
            "/tmp/etest/node_modules/electron/dist/electron" \
            $(ls -d "${XDG_DATA_HOME:-$HOME/.local/share}"/arena-ai/guncelleme/electron/*/electron 2>/dev/null | sort -rV); do
  [ -n "$aday" ] && [ -x "$aday" ] || continue
  electron_uygun_mu "$aday" || continue
  ELECTRON_BIN="$aday"; break
done
if [ -z "$ELECTRON_BIN" ]; then
  echo "  ATLANDI: electron bulunamadı (npm install electron, ya da AppImage'ı"
  echo "           --appimage-extract ile çıkarıp ARENA_ELECTRON=<yol> verin)"
  echo "SONUÇ: GERÇEK KOŞU ATLANDI"
  exit 0
fi

# v3.104 — OLCULMUZ TUZAK: ELECTRON_RUN_AS_NODE=1 ise electron ikilisi kendisini
# NODE sanir: "--no-sandbox" gibi secenekleri reddeder ("bad option") ve test
# "electron calismadi" gibi gorunen yanlis bir sonuca duser. Ajan/CALISMA ORTAMI
# bu degiskeni birakiyor — burada KESINLIKLE silinmeli.
if [ -n "${ELECTRON_RUN_AS_NODE:-}" ]; then
  echo "  not: ELECTRON_RUN_AS_NODE tanımlıydı — siliniyor (electron'u node yapar)"
  unset ELECTRON_RUN_AS_NODE
fi

XVFB=""
for aday in /usr/bin/Xvfb /tmp/root/usr/bin/Xvfb; do
  [ -x "$aday" ] && XVFB="$aday" && break
done
if [ -z "$XVFB" ]; then
  echo "  ATLANDI: Xvfb bulunamadı (apt install xvfb)"
  echo "SONUÇ: GERÇEK KOŞU ATLANDI"
  exit 0
fi

# --- uygulama kopyası ---
mkdir -p "$GECICI/app"
# v3.118 — ÖLÇÜLDÜ: main.js 'guncelleme-cekirdek.js' ve 'guncelleme-io.js'
# modüllerini require ediyor; test bunları kopyalamıyordu. Bu yüzden gerçek bir
# electron bulunduğunda app DAHA YÜKLENİRKEN düşüyordu:
#   "App threw an error during load — Cannot find module './guncelleme-cekirdek.js'"
# Ve stderr /dev/null'e gittiği için sebep görünmüyordu (yalnız "kanıt koşusu
# düştü"). Test bu makinede yıllarca ATLANDI olduğu için hiç ortaya çıkmadı.
# Build (arena-ai-appimage.sh:7253) aynı üç modülü paketliyor — aynı liste.
modulleri_kopyala() {
  cp app/preload.js app/indirme-yonetici.js app/blake2b.js \
     app/guncelleme-cekirdek.js app/guncelleme-io.js app/surum.js "$GECICI/app/" || return 1
}
modulleri_kopyala || { echo "  x moduller kopyalanamadi"; exit 1; }

# ÖNEMLİ (v3.53): asıl kaynak arena-ai-appimage.sh İÇİNDEKİ heredoc'tur.
# app/main.js depoda duran ESKİ bir kopyadır — onu koşmak testi KÖR bırakır
# (yeni kod hiç sınanmaz). Bu yüzden main.js heredoc'tan çıkarılır.
node "$KOK/testler/main-js-cikar.js" "$GECICI/app/main.js" \
  || { echo "  ✘ main.js heredoc'tan çıkarılamadı"; exit 1; }
cat > "$GECICI/app/package.json" <<'JSON'
{ "name": "arena-ai", "version": "0.0.0", "main": "main.js" }
JSON
[ -f arena-ai.png ] && cp arena-ai.png "$GECICI/app/"

# --- yerel test sunucusu (gerçek siteye bağımlı kalmasın) ---
cat > "$GECICI/sunucu.js" <<'JSON'
const http=require('node:http');
http.createServer((q,y)=>{y.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
y.end('<!doctype html><meta charset="utf-8"><title>Arena AI test</title>'
 +'<body><h1>Arena AI test sayfasi</h1>'
 +'<textarea id="q" style="width:500px;height:120px"></textarea></body>');
}).listen(8123,'127.0.0.1');
JSON
node "$GECICI/sunucu.js" & SUNUCU_PID=$!
sleep 1

# --- sanal ekran ---
if [ -e /tmp/.X77-lock ]; then
  echo "  hata: /tmp/.X77-lock var — başka Xvfb olabilir; otomatik öldürme yok" >&2
  echo "        ilgili Xvfb'yi kapatıp yeniden çalıştırın" >&2
  exit 1
fi
rm -f /tmp/.X77-lock
# proot PATH'te olmayabilir (/tmp/proot gibi) — açıkça ara.
PROOT=""
for aday in "$(command -v proot 2>/dev/null)" /tmp/proot /usr/bin/proot; do
  [ -n "$aday" ] && [ -x "$aday" ] && PROOT="$aday" && break
done

xvfb_baslat() {
  if [ -n "$PROOT" ] && [ -d /tmp/root ]; then
    "$PROOT" -r /tmp/root -b /proc -b /dev -b /sys -b /tmp/.X11-unix -w / \
      /usr/bin/Xvfb :77 -screen 0 1280x900x24 -nolisten tcp -noreset >> "$GECICI/xvfb.log" 2>&1 &
  else
    "$XVFB" :77 -screen 0 1280x900x24 -nolisten tcp -noreset >> "$GECICI/xvfb.log" 2>&1 &
  fi
}

xvfb_baslat
XVFB_PID=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do
  [ -e /tmp/.X11-unix/X77 ] && break
  sleep 1
done
# proot'suz deneme başarısız olduysa proot ile bir kez daha dene
if [ ! -e /tmp/.X11-unix/X77 ] && [ -n "$PROOT" ]; then
  kill "$XVFB_PID" 2>/dev/null
  sleep 1
  rm -f /tmp/.X77-lock
  "$PROOT" -r /tmp/root -b /proc -b /dev -b /sys -b /tmp/.X11-unix -w / \
    /usr/bin/Xvfb :77 -screen 0 1280x900x24 -nolisten tcp -noreset >> "$GECICI/xvfb.log" 2>&1 &
  XVFB_PID=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    [ -e /tmp/.X11-unix/X77 ] && break
    sleep 1
  done
fi

if [ ! -e /tmp/.X11-unix/X77 ]; then
  echo "  ATLANDI: sanal ekran açılamadı"
  echo "         (proot: ${PROOT:-yok}, Xvfb: $XVFB)"
  tail -3 "$GECICI/xvfb.log" 2>/dev/null | sed 's/^/         /'
  kill "$SUNUCU_PID" 2>/dev/null
  echo "SONUÇ: GERÇEK KOŞU ATLANDI"
  exit 0
fi

export DISPLAY=:77
export ARENA_URL=http://127.0.0.1:8123/

# v3.104 — LD_LIBRARY_PATH: proot'taki /tmp/liblist.sh HER ORTAMDA yok. O
# dosya yoksa ve electron AppImage'ın İÇİNDEN geliyorsa, yanındaki kütüphane
# dizini verilmeli; yoksa libffmpeg.so bulunamaz ve electron hiç açılmaz
# (test "koşan= boş" ile düşüyordu — ölçüldü).
if [ -z "${LD_LIBRARY_PATH:-}" ] && [ -x /tmp/liblist.sh ]; then
  export LD_LIBRARY_PATH=$(/tmp/liblist.sh)
fi
case "$ELECTRON_BIN" in
  */squashfs-root/*)  # (electron_uygun_mu bunu reddeder; yedek olarak kalsin)
    _SR="$(dirname "$(dirname "$(dirname "$(dirname "$ELECTRON_BIN")")")")"
    if [ -d "$_SR/usr/lib" ]; then
      export LD_LIBRARY_PATH="$_SR/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
    fi
    ;;
esac

# v3.104 — Yazılamaz HOME (salt-okunur / agent sandbox): Electron userData
# yazamazsa pencere hiç açılmıyor ve test "electron çalışmadı" gibi görüyor.
# HOME yazılamıyorsa geçici bir HOME verilir — testin ölçtüğü şey bozulmaz,
# yalnızca izole olur.
if ! ( mkdir -p "${HOME:-/tmp}/.config" 2>/dev/null && [ -w "${HOME:-/tmp}/.config" ] ); then
  HOME_ISOLATE="$GECICI/home"
  mkdir -p "$HOME_ISOLATE/.config" "$HOME_ISOLATE/.cache" \
           "$HOME_ISOLATE/.local/share" "$HOME_ISOLATE/.local/state"
  export HOME="$HOME_ISOLATE"
  export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
  export XDG_DATA_HOME="$HOME/.local/share" XDG_STATE_HOME="$HOME/.local/state"
  echo "  not: HOME yazılamıyordu — test geçici HOME ile koşuyor ($HOME_ISOLATE)"
fi

# v3.56 — MINISIGN'SIZ KOŞU: kullanıcının Docker konteynerinde minisign YOK.
# v3.55'te bu yüzden 15 kontrol hiç koşmadı ("EKSIK OLCUM: 136 < 151") ve
# paketleme 6. adımda düştü. Artık sabit imza seti kullanılıyor; bu test
# "minisign PATH'te YOK" durumunu BİREBİR taklit eder.
MINISIGN_YOK=0
kos() {
  # ÖNEMLİ: her koşuda GÜNCEL main.js kopyalanır. v3.48'de bu yoktu:
  # bozma app/main.js'e uygulanıyordu ama test baştaki ESKİ kopyayı koşuyordu
  # → bozma hiç sınanmamış, test yanlışlıkla "yakalanmadı" demişti.
  # main.js HER KOŞUDA heredoc'tan YENİDEN çıkarılır (güncel kod),
  # sonra varsa bozma dosyası uygulanır.
  node "$KOK/testler/main-js-cikar.js" "$GECICI/app/main.js" > /dev/null || return 1
  # v3.118 — OLCULDU: bozma yalniz app/main.js'e uygulanabiliyordu. Guncelleme
  # dogrulamasi (sha256) v3.105'te guncelleme-io.js'e TASINDI; eski bozma hedefi
  # ("if (sha !== manifest.sha256) {") main.js'te ARTIK YOK -> bozma
  # "hedef bulunamadi" ile dusuyor ve test kirmizi kaliyordu (bu makinede test
  # yillarca ATLANDI oldugu icin gorunmedi). Artik bozma hedef dosyasi secilir:
  # BOZMA_HEDEF (varsayilan main.js). Moduller her kosuda YENIDEN kopyalanir,
  # yoksa bozulan modul sonraki kosulara sizardi.
  modulleri_kopyala || return 1
  if [ -f "$GECICI/bozma.txt" ]; then
    node "$KOK/testler/bozma-uygula.js" "$GECICI/app/${BOZMA_HEDEF:-main.js}" "$GECICI/bozma.txt" || return 1
  fi
  if [ "$MINISIGN_YOK" -eq 1 ]; then
    # SAHTE minisign PATH'in BASINA konur: her çağrı başarısız olur.
    # (PATH'i tümden kısmak Electron'u hiç başlatmıyordu — ölçüldü.)
    PATH="$GECICI/minisignsiz:$PATH" timeout 180 "$ELECTRON_BIN" --no-sandbox "$GECICI/app" --selftest 2>"$GECICI/electron-hata.log"
  else
    timeout 180 "$ELECTRON_BIN" --no-sandbox "$GECICI/app" --selftest 2>"$GECICI/electron-hata.log"
  fi
}

# --- 0) KANIT KOŞUSU: bozma KOŞAN koda ulaşıyor mu? ---
# Bu olmadan test "bozma yakalandı" derken aslında başka bir kodu ölçebilir
# (v3.104'te AppImage electron'u ile tam bu oldu: 152/152 yeşil, bozma görünmez).
KOSANMain="$GECICI/app/main.js"
node "$KOK/testler/main-js-cikar.js" "$KOSANMain" > /dev/null 2>&1
BEKLENEN_AD='pencere oluştu'
cat > "$GECICI/bozma.txt" <<'BOZMA'
kontrol('pencere oluştu', !!pencere);
===KOY===
kontrol('pencere oluştu', false);
BOZMA
KANIT=$(kos)
if ! printf '%s\n' "$KANIT" | grep -q '^\[selftest\] HATA .*pencere oluştu'; then
  echo "  ✘ KANIT KOŞUSU DÜŞTÜ: app/main.js'e uygulanan bozma KOŞAN koda ulaşmadı."
  printf '%s\n' "$KANIT" | grep -E '^SONUC' | tail -1 | sed 's/^/      /'
  echo "      NEDEN ADAYI: koşan electron ikilisi başka bir app taşıyor olabilir"
  echo "      (bkz. electron_uygun_mu) — test bu koşumda GERÇEK YEŞİL ÜRETEMEZ."
  # v3.118 — ÖLÇÜLDÜ: stderr /dev/null'e gidiyordu; proof koşusu düştüğünde
  # SEBEP görünmüyordu ("bad option: --no-sandbox" gibi). Artık son satırlar
  # basılır — sessiz düşüş yok.
  if [ -s "$GECICI/electron-hata.log" ]; then
    echo "      electron stderr (son 5):"
    tail -5 "$GECICI/electron-hata.log" | sed 's/^/        /'
  fi
  echo "SONUÇ: GERÇEK KOŞU GÜVENİLMEZ (bozma koşan kodlara ulaşmıyor)"
  exit 1
fi
echo "  ✔ kanıt: bozma koşan koda ulaştı ($BEKLENEN_AD → HATA)"
rm -f "$GECICI/bozma.txt"

hata=0
kk() { if [ "${2:-1}" -eq 0 ]; then echo "  ✔ $1"; else echo "  ✘ $1  ${3:-}"; hata=$((hata+1)); fi; }

echo "  --- 1) düzgün kod BAŞARILI olmalı ---"
CIKTI=$(kos)
SONUC=$(printf '%s\n' "$CIKTI" | grep -E '^SONUC:' | tail -1)
printf '%s\n' "$CIKTI" | grep -q '^SONUC: BASARILI' ; kk "selftest BAŞARILI" $? "$SONUC"

KOSAN=$(printf '%s\n' "$CIKTI" | grep -oE '\([0-9]+/[0-9]+\)' | tail -1 | grep -oE '[0-9]+' | head -1)
SINIR=$(grep -oE 'const SELFTEST_EN_AZ_KONTROL = [0-9]+' "$GECICI/app/main.js" | grep -oE '[0-9]+' | head -1)
[ -n "$KOSAN" ] && [ -n "$SINIR" ] && [ "$KOSAN" -ge "$SINIR" ]
kk "koşan kontrol ($KOSAN) ≥ sınır ($SINIR)" $? "koşan=$KOSAN sınır=$SINIR"

printf '%s\n' "$CIKTI" | grep -q 'EKSİK ÖLÇÜM' && EKSIK=1 || EKSIK=0
[ "$EKSIK" -eq 0 ]; kk "eksik ölçüm uyarısı YOK" $?

# --- 2) bozma: gerçekten yakalıyor mu ---
echo "  --- 2) bozma yakalanmalı ---"
# BOZMA 1: bir güvenlik kontrolünün sonucunu false yap
rm -f "$GECICI/bozma.txt"
cat > "$GECICI/bozma.txt" <<'BOZMA'
kontrol('webview kancası: kayıtlı (modül seviyesi)',
          app.listenerCount('web-contents-created') > 0);
===KOY===
kontrol('webview kancası: kayıtlı (modül seviyesi)', false);
BOZMA
BOZUK=$(kos)
printf '%s\n' "$BOZUK" | grep -q '^SONUC: BASARISIZ' ; kk "bozulmuş kod BAŞARISIZ oldu" $? "$(printf '%s\n' "$BOZUK" | grep -E '^SONUC:' | tail -1)"

# BOZMA 2 (v3.53): GÜNCELLEME doğrulamasını boz → test yakalamalı.
# Bu, yeni özelliğin gerçekten ölçüldüğünü kanıtlar.
# v3.118 — HEDEF DOSYA guncelleme-io.js: sha256 dogrulamasi v3.105'te oraya
# tasindi. Bozulunca "yanlis sha256 GERCEK AKISTA REDDEDILDI" kontrolu duser
# (imza reddi sha256 nedeni tasimaz) -> bozmanin olculdugu kanitlanir.
BOZMA_HEDEF=guncelleme-io.js
cat > "$GECICI/bozma.txt" <<'BOZMA'
if (sha !== manifest.sha256) {
===KOY===
if (false) {
BOZMA
BOZUK2=$(kos)
printf '%s\n' "$BOZUK2" | grep -q '^SONUC: BASARISIZ' ; kk "GÜNCELLEME bozması yakalandı (sha256)" $? "$(printf '%s\n' "$BOZUK2" | grep -E '^SONUC:' | tail -1)"

rm -f "$GECICI/bozma.txt"
BOZMA_HEDEF=main.js

# --- 2b) v3.56: MINISIGN YOK iken de TÜM kontroller koşmalı ---
# Kullanıcının konteynerinde minisign yok; v3.55'te bu 15 kontrolü atlıyordu.
echo "  --- 2b) minisign YOK (kullanıcının konteyneri) ---"
mkdir -p "$GECICI/minisignsiz"
# SAHTE minisign: her zaman başarısız (konteynerde hiç yokmuş gibi).
printf '#!/bin/sh\nexit 127\n' > "$GECICI/minisignsiz/minisign"
chmod +x "$GECICI/minisignsiz/minisign"
MINISIGN_YOK=1
CIDDI=$(kos)
MINISIGN_YOK=0
if command -v minisign >/dev/null 2>&1; then
  # gerçekten görünmediğini doğrula
  if PATH="$GECICI/minisignsiz:$PATH" minisign -v >/dev/null 2>&1; then
    echo "  UYARI: sahte minisign başarılı oldu (düzenek zayıf)"
  fi
fi
printf '%s\n' "$CIDDI" | grep -q '^SONUC: BASARILI' ; kk "minisign YOKKEN de BAŞARILI" $? \
  "$(printf '%s\n' "$CIDDI" | grep -E '^SONUC:' | tail -1)"
KOSAN2=$(printf '%s\n' "$CIDDI" | grep -oE '\([0-9]+/[0-9]+\)' | tail -1 | grep -oE '[0-9]+' | head -1)
[ -n "$KOSAN2" ] && [ "$KOSAN2" -ge "$SINIR" ]
kk "minisign YOKKEN koşan kontrol ($KOSAN2) ≥ sınır ($SINIR)" $? "koşan=$KOSAN2"
printf '%s\n' "$CIDDI" | grep -q 'EKSİK ÖLÇÜM' && E2=1 || E2=0
[ "$E2" -eq 0 ]; kk "minisign YOKKEN eksik ölçüm uyarısı YOK" $? \
  "$(printf '%s\n' "$CIDDI" | grep 'EKSİK ÖLÇÜM' | head -1)"
# güncelleme imza kontrolleri GERÇEKTEN koştu mu (isimle)
printf '%s\n' "$CIDDI" | grep -q 'OK   güncelleme: GERÇEK paket imzası doğrulandı'
kk "minisign YOKKEN imza doğrulama kontrolleri KOŞTU" $? ""

# --- 3) geri yükleme sonrası yine geçmeli ---
echo "  --- 3) geri yükleme ---"
SON=$(kos)
printf '%s\n' "$SON" | grep -q '^SONUC: BASARILI' ; kk "geri yüklenen kod yine BAŞARILI" $?

kill "$SUNUCU_PID" 2>/dev/null
kill "$XVFB_PID" 2>/dev/null

echo ""
if [ "$hata" -eq 0 ]; then
  echo "SONUÇ: GERÇEK ELECTRON KOŞUSU DOĞRU ($((8-hata))/8)"
  exit 0
fi
echo "SONUÇ: $hata HATA"
exit 1
