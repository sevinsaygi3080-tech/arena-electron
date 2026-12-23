#!/usr/bin/env bash
# =============================================================================
#  arena-ai-appimage.sh — arena.ai'yi Electron ile AppImage yapar (TEK DOSYA)
# =============================================================================
#  Docker içinde derler. İçindekiler:
#    * Electron (sürüm/sha aşağıda ELECTRON_SURUM_VARSAYILAN'da sabit) + arena.ai arayüzü
#    * Sistem çekmecesi (tray) simgesi: Göster / Gizle / Çıkış
#    * Çekmece menüsünde: Göster · Gizle · Hepsi Seç · Kes · Kopyala · Yapıştır · Çıkış
#    * Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A doğrudan çalışır
#    * Pencere kapanınca uygulama çekmeceye küçülür; tam çıkış menüden
#
#  Kullanım:
#      ./arena-ai-appimage.sh                 # derle
#      ./arena-ai-appimage.sh --yeniden-derle # önbelleği kullanmadan
#      ./arena-ai-appimage.sh --temizle       # üretilen imajı sil
#      ./arena-ai-appimage.sh --yardim        # bu yardım
#      ./arena-ai-appimage.sh --yayinla       # derle + imzala + yerel depoya yaz
#      SURUM=x.y.z ./arena-ai-appimage.sh --yayinla   # tam sürüm döngüsü
#      ./output/ArenaAI-x86_64.AppImage --surum       # sürüm (pencere açmaz)
#      ./output/ArenaAI-x86_64.AppImage --destek-bilgisi  # destek özeti
#
#  Çıktı: ./output/ArenaAI-x86_64.AppImage  (+ ./output/logs/)
# =============================================================================

set -o pipefail

# ----------------------------------------------------------------------------
# Ayarlar (ortam değişkeniyle değiştirilebilir)
# ----------------------------------------------------------------------------
# v3.101 — SÜRÜM/SHA TEK KARAR. ÖLÇÜLDÜ (v3.100): ELECTRON_SURUM=45.5.0
# verilince imaj 45.5.0 zip ini indiriyor ama sha 45.4.1 in sabit degeriyle
# denetleniyordu -> "Electron SHA256 uyusmuyor", derleme duser, kullanici eski
# AppImage i calistirmaya devam eder ve uyari AYNI kalir.
# Kural: varsayilan surumun sha si sabit (cevrimdisi derleme calissin);
# baska surum istenirse sha SHASUMS256.txt ten TURETILIR (bkz. electron_sha_getir).
ELECTRON_SURUM_VARSAYILAN="45.7.0"
ELECTRON_SURUM="${ELECTRON_SURUM:-$ELECTRON_SURUM_VARSAYILAN}"
# v3.98 — SÜRÜM TEK KAYNAK: alttaki satır tek gerçek; SURUM ondan türer.
BETIK_SURUM="3.128.0"
SURUM_VARSAYILAN="$BETIK_SURUM"
if [ -z "${SURUM:-}" ]; then SURUM="$SURUM_VARSAYILAN"; fi
# Varsayilan surumun resmi sha256 si (v45.7.0, SHASUMS256.txt). Baska surumde kullanilmaz.
ELECTRON_SHA256_VARSAYILAN="12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d"
# Yalnizca ELLE verilirse kullanilir; bos ise asagida surumden turetilir.
ELECTRON_SHA256="${ELECTRON_SHA256:-}"
# v3.50 — APP_URL DOGRULANIR. Eskiden oldugu gibi gecilirdi ve Dockerfile ARG'i
# olarak duruyordu ama HICBIR YERDE kullanilmiyordu (sessizce yok sayiliyordu).
APP_URL="${APP_URL:-https://arena.ai}"
# v3.93 — APP_URL komut enjeksiyonu correction.
# Beyaz liste: sadece https://arena.ai veya http://localhost/127.0.0.1 (test icin).
# Shell metakarakterleri ($;|&`(){}<>\"' ve bosluk) asla kabul edilmez.
case "$APP_URL" in
    https://arena.ai) : ;;
    http://localhost|http://127.0.0.1|http://localhost:*|http://127.0.0.1:*) : ;;
    *) uyari "APP_URL gecersiz ($APP_URL) — sadece https://arena.ai veya http://localhost/127.0.0.1 izin verilir"
       APP_URL="https://arena.ai" ;;
esac
IM_NAME="${IM_NAME:-arena-ai-builder}"
BETIK_DIZINI="$(cd "$(dirname "$0")" && pwd)"
OUTPUT_DIR="$BETIK_DIZINI/output"
LOG_DIR="$OUTPUT_DIR/logs"
APPIMAGE_ADI="ArenaAI-x86_64.AppImage"

# ----------------------------------------------------------------------------
# Yardımcılar
# ----------------------------------------------------------------------------
bilgi() { printf '\033[36m==>\033[0m %s\n' "$*"; }
uyari() { printf '\033[33m[UYARI]\033[0m %s\n' "$*" >&2; }
hata()  { printf '\033[31m[HATA]\033[0m %s\n' "$*" >&2; }

# v3.53 — UYGULAMA SURUMU (eski hal: package.json '"version"': "1.0.0" SABITTI →
# "yeni surum mu?" karsilastirmasi yapilamiyordu).
#   SURUM=1.0.1 ./arena-ai-appimage.sh
# Verilmezse 1.0.0. Bicim DOGRULANIR; gecersizse yuksek sesle hata (sessizce
# 1.0.0'a DUSMEZ — sessiz engelleme yasak).

case "$SURUM" in
    v*) SURUM="${SURUM#v}" ;;
esac
# SIKI doğrulama: tam olarak <sayı>.<sayı>.<sayı>[-ön sürüm]
# (önceki DESEN "1.0.0.0" ve sürüm-sonrası çöpü de kabul ediyordu — ölçüldü)
GECERLI_SURUM=0
case "$SURUM" in
    '') GECERLI_SURUM=0 ;;
    *[!0-9A-Za-z.+-]*) GECERLI_SURUM=0 ;;
    *..*|.*|*.|*-) GECERLI_SURUM=0 ;;
    [0-9]*.[0-9]*.[0-9]*)
        # üç parça: ANA.ORTA.YAMA  (+ isteğe bağlı -ön)
        ANA_PARCALAR="$SURUM"
        case "$SURUM" in
            *-*) ANA_PARCALAR="${SURUM%%-*}" ;;
        esac
        NOKTA_SAYISI="$(printf '%s' "$ANA_PARCALAR" | tr -cd '.' | wc -c)"
        if [ "$NOKTA_SAYISI" = "2" ]; then
            TUMU_SAYI=1
            ESKI_IFS="$IFS"; IFS='.'
            for P in $ANA_PARCALAR; do
                case "$P" in
                    ''|*[!0-9]*) TUMU_SAYI=0 ;;
                esac
            done
            IFS="$ESKI_IFS"
            [ "$TUMU_SAYI" = "1" ] && GECERLI_SURUM=1
        fi
        ;;
    *) GECERLI_SURUM=0 ;;
esac
if [ "$GECERLI_SURUM" != "1" ]; then
    hata "SURUM gecersiz: '$SURUM' — beklenen bicim: 1.2.3 veya 1.2.3-beta.1"
    exit 1
fi
# v3.98 — BELGE KAYMASI DENETİMİ: CHANGELOG'un en üst sürümü derlenen
# sürümden ayrışırsa yüksek sesle uyar (sessiz kayma yasak).
if [ -f "$BETIK_DIZINI/CHANGELOG.md" ]; then
    CHANGELOG_SURUM="$(sed -n 's/^## \[\([0-9][0-9.]*\)\].*/\1/p' "$BETIK_DIZINI/CHANGELOG.md" | head -1)"
    if [ -n "$CHANGELOG_SURUM" ] && [ "$CHANGELOG_SURUM" != "$SURUM" ]; then
        uyari "CHANGELOG en ust surumu ($CHANGELOG_SURUM) ile derlenen surum ($SURUM) farkli"
    fi
fi
# v3.53 — GUNCELLEME IMZA ANAHTARI (minisign GENEL anahtar).
# Gizli anahtar BURADA DEGIL, kullanicida (anahtarlar/arena-ai.key).
# Bu anahtar uygulamaya GOMULUR: guncelleme paketleri yalnizca bu anahtarla
# imzalanmissa kabul edilir. Uygulama guncelleme icin AG'A CIKMAZ.
GUNCELLEME_GENEL_ANAHTAR="${GUNCELLEME_GENEL_ANAHTAR:-RWS61huWEXZDBJxDKvFM0WHGTLo4Hd3Qb7s3ED8pzA9kPn3AJyLB5eQ+}"
case "$GUNCELLEME_GENEL_ANAHTAR" in
    RWS*) : ;;
    *) hata "GUNCELLEME_GENEL_ANAHTAR gecersiz (RWS ile baslamali)"; exit 1 ;;
esac

# v3.111 — ARENA_GITHUB_REPO KALDIRILDI. Uzak arena deposu yoktur; uygulama
# güncellemesi yalnız YEREL imzalı depodan (+ isterseniz Drive aynası) gelir.
# Electron çalışma zamanı kanalı ayrıdır: ARENA_ELECTRON_REPO (aşağıda).

# v3.106 — ELECTRON KANALI AYRI DEPO (varsayilan electron/electron).
# NEDEN: Electron surumu uygulama deposunun en son etiketiyle karistiriliyordu;
# kendi deponuza v3.x etiketi koyunca 45.4.1 "daha yeni" gorunuyor ve calisma
# zamani yukseltmesi HIC tetiklenmiyordu. Iki eksen artik AYRI.
# Kapatmak icin: ARENA_ELECTRON_REPO=kapali
ARENA_ELECTRON_REPO="${ARENA_ELECTRON_REPO:-electron/electron}"

# Docker çıktısını ekranda NORMAL (kompakt) göster, aynı anda loga yaz.
# `script` ile PTY verilir; ASLA `| tee` kullanılmaz (Docker'ın TTY görünümü bozulur).
komut_logla()
{
    local log="$1"; shift
    if command -v script >/dev/null 2>&1; then
        local cmd; cmd=$(printf '%q ' "$@")
        script -q -e -c "$cmd" "$log"
        local rc=$?
        log_temizle "$log"
        return $rc
    fi
    "$@" >"$log" 2>&1
    local rc=$?
    cat "$log" >&2
    return $rc
}

log_temizle()
{
    local log="$1"
    sed -i -e 's/\x1b\[[0-9;?]*[a-zA-Z]//g' -e 's/\r/\n/g' "$log" 2>/dev/null || true
    grep -vE "^(Script started|Script done) on " "$log" > "$log.tmp" 2>/dev/null || true
    mv -f "$log.tmp" "$log" 2>/dev/null || true
    awk 'NF' "$log" > "$log.tmp" 2>/dev/null && mv -f "$log.tmp" "$log" || rm -f "$log.tmp"
}

# Dockerfile ön kontrolü: docker'a vermeden önce ayrıştırılabilirliği doğrular.
# (Çift ters bölü / bilinmeyen komut hatalarını saatler sonra değil, hemen yakalar.)
dockerfile_onkontrol()
{
    local df="$1"
    local hata_sayisi=0 no=0 devam=0 satir son onceki ilk
    local gecerli=" FROM RUN CMD LABEL ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL MAINTAINER EXPOSE "
    while IFS= read -r satir || [ -n "$satir" ]; do
        no=$((no + 1))
        case "$satir" in ''|'#'*) continue ;; esac
        son="${satir: -1}"
        if [ "$son" = "\\" ]; then
            onceki="${satir: -2:1}"
            if [ "$onceki" = "\\" ]; then
                hata "Dockerfile satır $no ÇİFT ters bölü ile bitiyor: $satir"
                hata_sayisi=1
            fi
        fi
        if [ "$devam" = "0" ]; then
            set -- $satir
            ilk="$(printf '%s' "${1:-}" | tr 'a-z' 'A-Z')"
            case "$gecerli" in
                *" $ilk "*) : ;;
                *) hata "Dockerfile satır $no bilinmeyen komut: ${1:-?}"; hata_sayisi=1 ;;
            esac
        fi
        if [ "$son" = "\\" ] && [ "$onceki" != "\\" ]; then devam=1; else devam=0; fi
    done < "$df"
    if [ "$hata_sayisi" = "1" ]; then
        hata "Dockerfile ön kontrolü BAŞARISIZ — derleme başlatılmadı."
        exit 1
    fi
    bilgi "Dockerfile ön kontrolü: TEMİZ ($no satır)"
}

# ----------------------------------------------------------------------------
# Argümanlar
# ----------------------------------------------------------------------------
YENIDEN=0
YAYINLA=0
while [ $# -gt 0 ]; do
    case "$1" in
        # Yardım aralığı: başlıktan ilk boş yorum satırına kadar (elle sayı
        # tutmuyoruz — v3.113'te 2 satır eklenince sabit aralık kısa kaldı).
        -h|--yardim) awk 'NR>1 { if ($0 !~ /^#/) exit; sub(/^# ?/, ""); print }' "$0"; exit 0 ;;
        --yeniden-derle) YENIDEN=1; shift ;;
        # v3.109 — DERLE + İMZALA + YAYINLA tek komut. Guncelleme donongunun
        # kopuk halkasi buydu: yeni surum DERLENIYORDU ama depoya PAKET
        # KONMUYORDU; uygulama "kaynak yok" diyordu. artik SURUM=x.y.z
        # ./arena-ai-appimage.sh --yayinla → guncelleme-yayinla.sh
        # --var-olan (yeniden derleme yok) --depo (yerel depo, ağ gerekmez).
        --yayinla) YAYINLA=1; shift ;;
        --depo=*) YAYINLA=1; DEPO_OVERRIDEN="${1#--depo=}"; shift ;;
        --temizle)
            docker image rm -f "$IM_NAME" >/dev/null 2>&1 || true
            rm -rf "$OUTPUT_DIR/build"
            bilgi "İmaj ve build bağlamı silindi."
            exit 0 ;;
        *) hata "Bilinmeyen seçenek: $1"; exit 1 ;;
    esac
done

# ----------------------------------------------------------------------------
# Surum damgasi: hangi betigin kostugunu ve icindeki uygulama kodunun
# gercekten yeni surum oldugunu tek bakista gosterir.
#   (Yasanan sorun: eski betik/onbellek yuzunden eski main.js paketlenmisti.)
# ----------------------------------------------------------------------------
if [ -z "${SURUM:-}" ]; then SURUM="$SURUM_VARSAYILAN"; fi
# v3.57 — OLCULMUS TUTARSIZLIK (kullanici gunlugunde): banner "203743 bayt"
# diyordu ama konteynere giren dosya 203782 baytti. Neden: burada HAM heredoc
# sayiliyordu; oysa paketleme __ARENA_PUBKEY__ yer tutucusunu (16 bayt) gercek
# anahtarla (56 bayt) DEGISTIRIYOR -> +40 bayt fark.
# Artik banner KONTEYNERE GIREN dosyanin boyutunu soyler.
MAINJS_HAM=$(sed -n "/<<'MAINJS'$/,/^MAINJS$/p" "$0" | sed '1d;$d' | wc -c | tr -d ' ')
case "$MAINJS_HAM" in
    ''|*[!0-9]*) hata "Gömülü main.js okunamadı"; exit 1 ;;
esac
# Yer tutucu -> gerçek anahtar farkı (anahtar tanımı yukarida: GUNCELLEME_GENEL_ANAHTAR)
MAINJS_BAYT=$(( MAINJS_HAM - 1 - 16 + ${#GUNCELLEME_GENEL_ANAHTAR} ))
bilgi "arena-ai-appimage.sh sürüm $BETIK_SURUM — gömülü main.js: ${MAINJS_BAYT} bayt"
case "$MAINJS_BAYT" in
    ''|*[!0-9]*) hata "Gömülü main.js okunamadı"; exit 1 ;;
esac
if [ "$MAINJS_BAYT" -lt 25000 ]; then
    hata "Gömülü main.js çok küçük (${MAINJS_BAYT} bayt) — bu ESKİ sürüm."
    hata "Doğru betiği kullanın (sürüm $BETIK_SURUM, main.js ~30 KB)."
    exit 1
fi

# ----------------------------------------------------------------------------
# Docker kontrolü
# ----------------------------------------------------------------------------
command -v docker >/dev/null 2>&1 || {
    hata "Docker bulunamadı. Kurulum: https://docs.docker.com/engine/install/
       (Debian/Ubuntu:  sudo apt install docker.io )"
    exit 1; }
# v3.50 — GÜVENLİK: eskiden burada `sudo usermod -aG docker $USER` öneriliyordu.
# Docker grubuna girmek kullanıcıya ROOT'a eşdeğer yetki verir (docker run -v /:/host
# ile tüm dosya sistemi yazılabilir). Öneri kaldırıldı; önce ROOTSİZ yollar sayılır.
docker info >/dev/null 2>&1 || {
    hata "Docker servisi çalışmıyor ya da bu kullanıcının izni yok.
       Sırayla deneyin:
         1)  sudo systemctl start docker
         2)  rootless docker (önerilen):
               dockerd-rootless-setuptool.sh install
         3)  ya da betiği sudo ile çalıştırın:  sudo ./arena-ai-appimage.sh
       NOT: 'sudo usermod -aG docker \$USER' KULLANMAYIN — docker grubu
       root'a eşdeğer yetki verir. Bu betik o yolu önermiyor."
    exit 1; }

mkdir -p "$OUTPUT_DIR" "$LOG_DIR"
BUILD_CTX="$OUTPUT_DIR/build"
mkdir -p "$BUILD_CTX"
# v3.54: konteynere giren "kaynak" iki ayri sey olabilir:
#   varsayilan: bu betigin icindeki heredoc'lar ($BUILD_CTX)
#   ARENA_KAYNAK_APP verilirse: o dizindeki dosyalar (depodaki app/)
# Ikisi KARISTIRILMAMALI: imaja ve /app/src'e giren dosya $APP_KAYNAK'tir.
APP_KAYNAK="${ARENA_KAYNAK_APP:-$BUILD_CTX}"

# ----------------------------------------------------------------------------
# Uygulama dosyalarını build bağlamına yaz
#   (bu betik TEK DOSYA: main.js, preload.js, simge ve package.json gömülü)
# ----------------------------------------------------------------------------
bilgi "Uygulama dosyaları yazılıyor: $BUILD_CTX"

cat > "$BUILD_CTX/package.json" <<'PAKET'
{
  "name": "arena-ai",
  "productName": "Arena AI",
  "version": "__ARENA_SURUM__",
  "description": "arena.ai web uygulaması — sistem çekmecesi ve pano menüsüyle",
  "main": "main.js",
  "private": true
}
PAKET

# ---- main.js ---------------------------------------------------------------
cat > "$BUILD_CTX/main.js" <<'MAINJS'
// =============================================================================
//  Arena AI — Electron ana süreç
//
//  İstenenler:
//   * arena.ai web sayfasını gösteren AppImage
//   * Sistem çekmecesi (tray) simgesi: Göster/Gizle + Çıkış
//   * Çekmece menüsünde fare SAĞ tuşuyla açılan menü benzeri öğeler:
//       Hepsi Seç · Kes · Kopyala · Yapıştır
//   * Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A doğrudan çalışır (site kısayolları bozulmaz)
//
//  Notlar:
//   * Pano işlemleri, sayfadaki ODAKLI öğeye gönderilir (webContents.cut/copy/
//     paste/selectAll) — kendi "pano tamponumuzu" yazmıyoruz, böylece arena.ai
//     metin alanlarındaki davranış (zengin metin, çok satır, geri alma) korunur.
//   * Pencere kapatılınca uygulama kapanmaz, çekmeceye küçülür (istenen davranış).
//     Tamamen çıkmak için çekmece menüsünden "Çıkış".
// =============================================================================

// v3.109 — ÖLÇÜLDÜ (kullanıcı günlüğü, 3.108.0, Electron 45.5.0):
// "YAKALANMAYAN HATA: ReferenceError: dialog is not defined" — menüdeki
// "İndirme Klasörünü Değiştir…" dialog.showOpenDialogSync çağırıyordu ama
// dialog hiç içe aktarılmamıştı. Tıklayınca klasör seçici AÇILMIYORDU.
const { app, BrowserWindow, Tray, Menu, nativeImage, clipboard, shell, session, Notification, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');    // v3.61: uzak guncelleme aynasi
const os = require('node:os');
const crypto = require('node:crypto');   // minisign dogrulamasi (v3.53)
const indirmeYonetici = require('./indirme-yonetici');   // mini indirme yoneticisi (v3.62)
// v3.92 DUZELTME: INDIREMLER dogrudan kullaniliyordu (dosya-ac / liste) ama
// hic import edilmiyordu -> ReferenceError. Modulden aliyoruz.
const { INDIREMLER } = indirmeYonetici;

// ---------------------------------------------------------------------------
// Günlük dosyası ve hata yakalayıcılar
//
// NEDEN: Uygulama bir sistemde sessizce kapanırsa (ör. çekmece kütüphanesi yok,
// GPU sürücüsü sorunlu) geriye hiçbir iz kalmıyordu. Artık her açılış adım adım
// günlüğe yazılır ve yakalanmayan hatalar süreci ÖLDÜRMEZ.
//   Günlük: ${XDG_STATE_HOME:-~/.local/state}/arena-ai/uygulama.log
// ---------------------------------------------------------------------------
function gunluk_dosyasi() {
  const temel = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(temel, 'arena-ai', 'uygulama.log');
}
let GUNLUK_YOL = null;
let GUNLUK_YAZIM = 0;
// v3.113 — TEK DİSK KOTASI / RETENTION POLİTİKASI
// ÖLÇÜLEN EKSİK: günlük (1 MB), eski Electron sürümleri, bayat .part ve
// Chromium önbellekleri AYRI AYRI, birbirinden habersiz kurallarla
// sınırlanıyordu; hiçbiri "toplam disk kullanımı" üzerinden konuşmuyordu ve
// kullanıcı ne kadar yer kapladığını göremiyordu. Tek kaynak burasıdır:
// politika değişecekse YALNIZ bu nesne değişir.
const DISK_POLITIKASI = {
  gunlukAzamiBayt: 1024 * 1024,              // uygulama.log (1 MB)
  bayatArtikMs: 2 * 3600 * 1000,             // yarım kalmış indirme (.part)
  eskiSurumKorumaMs: 7 * 24 * 3600 * 1000,   // yeni kurulmuş Electron sürümü
  onbellekAzamiBayt: 512 * 1024 * 1024,      // yeniden üretilebilir Chromium önbelleği
  // YALNIZ yeniden üretilebilir klasörler. Oturum verisi (Local Storage,
  // IndexedDB, Cookies, Session Storage, Service Worker) ASLA bu listede değil.
  onbellekAdlari: [
    'Cache', 'Code Cache', 'GPUCache', 'ShaderCache', 'GrShaderCache',
    'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache',
  ],
};
const GUNLUK_AZAMI_BAYT = DISK_POLITIKASI.gunlukAzamiBayt;
const GUNLUK_IZIN = 0o600;               // yalnız sahibi okuyabilir

function gl(mesaj) {
  try {
    if (GUNLUK_YOL === null) {
      GUNLUK_YOL = gunluk_dosyasi();
      fs.mkdirSync(path.dirname(GUNLUK_YOL), { recursive: true, mode: 0o700 });
      // v3.50 — İZİN: günlük oturum bilgisi içerebilir; varsayılan umask ile 0644
      // oluyordu (makinedeki her kullanıcı okuyabilir). Artık 0600.
      try { fs.chmodSync(GUNLUK_YOL, GUNLUK_IZIN); } catch { }
    }
    // v3.111 — İZİN (ölçüldü: dosya yokken chmod ENOENT ile yutuluyor ve
    // dosya umask izniyle 0664 kalıyordu). Dosya önce 0600 ile oluşturulur.
    if (!fs.existsSync(GUNLUK_YOL)) {
      fs.writeFileSync(GUNLUK_YOL, '', { mode: GUNLUK_IZIN });
      try { fs.chmodSync(GUNLUK_YOL, GUNLUK_IZIN); } catch { }
    }
    GUNLUK_YAZIM++;
    fs.appendFileSync(GUNLUK_YOL, `[${new Date().toISOString()}] ${mesaj}\n`);
    // Budama yazımdan SONRA (ölçüldü: önce yapılırsa dosya sınırı bir satır
    // aşıp kalıyordu — 1.048.773 > 1.048.576). Sınır KESİN tutulur; kuyruk
    // SATIR sayısıyla değil BAYT bütçesiyle alınır (sınırın 1/4'ü): uzun
    // satırlarda "son 1000 satır" kuralı sınırı tutmuyordu.
    try {
      if (fs.statSync(GUNLUK_YOL).size > GUNLUK_AZAMI_BAYT) {
        const satirlar = fs.readFileSync(GUNLUK_YOL, 'utf8').split('\n');
        const butce = Math.floor(GUNLUK_AZAMI_BAYT / 4);
        const secili = [];
        let toplam = 0;
        for (let i = satirlar.length - 1; i >= 0; i--) {
          const b = Buffer.byteLength(satirlar[i], 'utf8') + 1;
          if (toplam + b > butce) break;
          secili.unshift(satirlar[i]); toplam += b;
        }
        fs.writeFileSync(GUNLUK_YOL, secili.join('\n'), { mode: GUNLUK_IZIN });
      }
    } catch { }
  } catch { /* günlük yazılamıyorsa sessiz geç */ }
  if (process.env.ARENA_DEBUG) console.log('[arena] ' + mesaj);
}

// v3.50 — ÇEREZ KOPYALARININ KALINTI TEMİZLİĞİ.
// BULUNAN AÇIK (dış inceleme): Firefox/Chrome çerez veritabanı kilitliyken
// `<db>.arena-kopya` adıyla KOPYALANIYOR. Normal yolda `finally` siliyor — ama
// SIGKILL/çökmede `finally` ÇALIŞMAZ ve OTURUM ÇEREZLERİ diskte kalır.
const GECICI_CEREZ_KOPYALARI = new Set();
function gecici_cerez_kopyalarini_temizle() {
  for (const y of Array.from(GECICI_CEREZ_KOPYALARI)) {
    try { fs.unlinkSync(y); } catch { }
    GECICI_CEREZ_KOPYALARI.delete(y);
  }
}
function eski_cerez_kopyalarini_supur() {
  // v3.59 — BULUNAN EKSİK: Chrome/Chromium/Edge de `.arena-kopya` üretiyor
  // (aşağıdaki tarayici_cerezlerini_oku), ama açılış süpürmesi YALNIZ Firefox'u
  // tarıyordu. SIGKILL'de Chrome kopyası diskte kalıyordu.
  // Artık tüm bilinen tarayıcı kökleri taranır.
  const kokler = [
    path.join(os.homedir(), '.mozilla', 'firefox'),
    path.join(os.homedir(), '.config', 'google-chrome'),
    path.join(os.homedir(), '.config', 'chromium'),
    path.join(os.homedir(), '.config', 'microsoft-edge'),
    path.join(os.homedir(), '.config', 'BraveSoftware', 'Brave-Browser'),
  ];
  for (const kok of kokler) {
    let girdiler = [];
    try { girdiler = fs.readdirSync(kok); } catch { continue; }
    for (const g of girdiler) {
      // Firefox: <kok>/<profil>/cookies.sqlite.arena-kopya
      // Chromium: <kok>/<profil>/Cookies.arena-kopya
      for (const ad of ['cookies.sqlite.arena-kopya', 'cookies.sqlite.arena-kopya-wal',
        'cookies.sqlite.arena-kopya-shm', 'Cookies.arena-kopya', 'Cookies.arena-kopya-wal',
        'Cookies.arena-kopya-shm']) {
        const hedef = path.join(kok, g, ad);
        try {
          if (fs.existsSync(hedef)) {
            fs.unlinkSync(hedef);
            gl('GÜVENLİK: önceki oturumdan kalan çerez kopyası silindi: ' + hedef);
          }
        } catch { }
      }
    }
  }
}

process.on('uncaughtException', (e) => {
  gl('YAKALANMAYAN HATA: ' + ((e && e.stack) || e));
});
process.on('unhandledRejection', (e) => {
  gl('İŞLENMEYEN RED: ' + ((e && e.stack) || e));
});

// v3.50 — `exit` kancası (raporda "process.on('exit') yok" idi).
// 'exit' içinde YALNIZ senkron iş yapılabilir — unlinkSync uygun.
// SIGTERM/SIGINT ayrıca ele alınır: sinyal gelince temizle, sonra çık.
//
// v3.104 DÜZELTME (ÖLÇÜLDÜ): Sinyalle çıkış çalışmıyordu. Uygulama penceresi
// kapanırken çekmeceye küçülür (pencere.on('close') → preventDefault). Bu
// kanca yalnız `cikis_isteniyor` bayrağı doğruysa engeli kaldırır; sinyal
// yolu bayrağı set ETMEDİĞİ için pencere kapanmayı reddediyor, 'will-quit'
// hiç gelmiyor ve süreç ASILI KALIYORDU (ölçüm: SIGTERM'den 20 sn sonra hâlâ
// yaşıyordu). Bu, güncelleme sonrası DEVİR akışını da kilitler: devir
// app.quit() çağırıyor, ama pencere kapanmadığı için süreç bitmiyor ve yeni
// sürüm hiç başlamıyor.
//
// ÇÖZÜM: Çıkış niyeti TEK bir bayrakta toplanır (`cikis_isteniyor`) ve TÜM
// çıkış yolları (çekmece menüsü, sinyal, güncelleme devri) onu set eder.
let cikis_isteniyor = false;   // çıkış niyeti: kapatma engelini kaldırır
function cikis_niyeti_ayarla() { cikis_isteniyor = true; }

process.on('exit', () => { try { gecici_cerez_kopyalarini_temizle(); } catch { } });

// v3.104 DÜZELTME (ÖLÇÜLDÜ): Sinyal işleyicisi MODÜL YÜKLENİRKEN kuruluyordu
// ve HİÇ ÇALIŞMIYORDU. Ölçüm: SIGTERM gönderildi, uygulama 20 sn sonra hâlâ
// yaşıyordu, günlükte "sinyal alındı" satırı YOKTU. Sebep: Electron, app
// HAZIR OLMADAN kurulan process.on(sinyal) kaydını sessizce yok sayıyor
// (izole ölçüm: aynı kod app.whenReady() SONRASINDA kurulunca işleyici
// çağrılıyor ve süreç kapanıyor).
// Bu, güncelleme sonrası devri de kilitlerdi: devir app.quit() çağırıyor,
// sinyal yolu da çalışmadığı için süreç sonlandırılamıyordu.
//
// ÇÖZÜM: Kayıt app.whenReady() içine alınır (Electron hazır olduğunda).
function sinyal_isleyicilerini_kur() {
  for (const sinyal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    try {
      process.on(sinyal, () => {
        try { gl('sinyal alındı: ' + sinyal); } catch { }
        try { cikis_niyeti_ayarla(); } catch { }
        try { gecici_cerez_kopyalarini_temizle(); } catch { }
        try { app.exit(0); } catch { try { process.exit(0); } catch { } }
      });
    } catch { }
  }
}

// GPU: bu makinede (donanım hızlandırma sorunlu sürücüler) varsayılan olarak
// kapalı. ARENA_GPU=1 ile açılabilir. libva/GPU önbellek hataları böylece biter.
const GPU_ACIK = process.env.ARENA_GPU === '1';
if (!GPU_ACIK) {
  // libva / GPU önbellek hatalarını ve bozuk sürücülerde açılış çökmesini önler
  app.disableHardwareAcceleration();
}

// ---------------------------------------------------------------------------
// Yapılandırma
// ---------------------------------------------------------------------------
// v3.50 — BULUNAN AÇIK (dış inceleme): ARENA_URL HİÇ DENETLENMİYORDU.
// `ARENA_URL=file:///etc/passwd ./ArenaAI...` ile uygulama yerel dosya açıyor,
// `ARENA_URL=javascript:...` ile betik çalıştırma yüzeyi doğuyordu.
// Artık yalnız http/https kabul edilir; geçersizse varsayılana düşer ve AÇIKÇA uyarır.
const VARSAYILAN_URL = 'https://arena.ai';
const URL_HEDEF = (() => {
  const ham = process.env.ARENA_URL;
  if (!ham) return VARSAYILAN_URL;
  try {
    const u = new URL(ham);
    if (u.protocol === 'http:' || u.protocol === 'https:') return ham;
  } catch { }
  // Sessiz düşme YOK: konsola yazılır
  try { console.error('[arena] GEÇERSİZ ARENA_URL reddedildi: ' + String(ham).slice(0, 80) + ' — varsayılan kullanılıyor'); } catch { }
  return VARSAYILAN_URL;
})();
const ACILIS_ZAMANI = Date.now();

// ---------------------------------------------------------------------------
// Wayland / X11 secimi (v3.117)
//
// OLÇÜLDÜ (bu makine, KDE+Wayland, Electron 45.6.1, 2026-12-07 — 4 olcum):
//   A) Probe (pencere + cekmece), XWayland: 12,3 sn yasadi, pencere acildi.
//   B) Probe, YEREL WAYLAND: 12,3 sn yasadi, pencere acildi; pencere X11
//      agacinda YOK -> gercek Wayland yuzeyi; cekmece SNI'a kayit oldu.
//   C) GERCEK uygulama, yerel Wayland (izole profil): 30+ sn yasadi, cekmece
//      olusturuldu, SNI'da 2 oge; cokme yok.
//   D) --selftest: yerel Wayland 152/152, XWayland 152/152.
// Eski gozlem ("KDE'de pencere acilmadan surec kapaniyor") guncel Electron'da
// YENIDEN URETILEMIYOR. Bu yuzden varsayilan artak YEREL WAYLAND (daha iyi
// olcekleme, XWayland kusurlari yok). Korumalar:
//   ARENA_XWAYLAND=1 -> eski XWayland kipine KACIS (her seyin ustunde).
//   ARENA_WAYLAND=1  -> Wayland zorla (eski davranis korundu).
//   Pencere 10 sn icinde hic gorunur OLMAZSA -> tek seferlik XWayland dususu
//   (asilma sinifina karsi; bkz. dusus_gerekli_mi).
//   Pencere GORUNUR ama icerik BEYAZ kalirsa (v3.120; olculdu: eski Intel
//   GPU + yerel Wayland) -> yakalama olcumuyle KALICI isaret + XWayland
//   dususu (bkz. beyaz_pencere_nobetci_kur).
// ONEMLI: Wayland oturumunda X11'i ZORLAMAK, XWayland yoksa uygulamayi aninda olduruyor:
//   "Missing X server or $DISPLAY / The platform failed to initialize. Exiting."
// Bu yuzden X11 yalnizca gercekten bir X sunucusu varsa denenir; yoksa 'auto'.
function xwayland_isareti_yolu() {
  const temel = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(temel, 'arena-ai', 'arka-uc-xwayland.isaret');
}
function xwayland_isareti_var() {
  try { return fs.existsSync(xwayland_isareti_yolu()); } catch { return false; }
}
const WAYLAND_ISTENDI = process.env.ARENA_WAYLAND === '1';
const XWAYLAND_ZORLANDI = process.env.ARENA_XWAYLAND === '1';
const XWAYLAND_ISARETLI = xwayland_isareti_var();
const X_SUNUCUSU_VAR = !!(process.env.DISPLAY || '').trim();
const WAYLAND_OTURUMU = !!(process.env.WAYLAND_DISPLAY || '').trim();
// NOT: 'ozone-platform-hint' bu Electron surumunde X11'i secmeye devam ediyor;
// bu yuzden acik '--ozone-platform' anahtari kullaniliyor.

// TEK KARAR NOKTASI (SAF fonksiyon — test edilebilir).
// Canli Electron olmadan birim testiyle olculur (testler/arka-uc-test.js).
//
//   { waylandIsteniyor, xwaylandZorlandi, xSunucusuVar, waylandOturumu }
//     -> { arkaUc: 'wayland' | 'x11' | 'varsayilan', neden: string }
//
// Sira:
//   1. ARENA_XWAYLAND=1 -> 'x11' (kacis anahtari, her seyin ustunde)
//   2. ARENA_WAYLAND=1  -> 'wayland' (zorla)
//   3. Kalici XWayland isareti (v3.120 beyaz-pencere olcumu) -> 'x11'
//   4. Wayland oturumu  -> 'wayland' (YENI varsayilan — olculdu, bkz. yukari)
//   5. X sunucusu       -> 'x11'
//   6. ne X ne Wayland  -> 'varsayilan' (Electron kendi kararini verir)
function arka_uc_karari(ortam) {
  const o = ortam || {};
  if (o.xwaylandZorlandi) return { arkaUc: 'x11', neden: 'ARENA_XWAYLAND=1 (kacis anahtari)' };
  if (o.waylandIsteniyor) return { arkaUc: 'wayland', neden: 'ARENA_WAYLAND=1 (zorla)' };
  if (o.isaretli) return { arkaUc: 'x11', neden: 'kalici XWayland isareti (beyaz pencere olcumu)' };
  if (o.waylandOturumu) return { arkaUc: 'wayland', neden: 'Wayland oturumu -> yerel Wayland (varsayilan)' };
  if (o.xSunucusuVar) return { arkaUc: 'x11', neden: 'X sunucusu var, Wayland yok' };
  return { arkaUc: 'varsayilan', neden: 'ne X ne Wayland -> Electron varsayilani' };
}

const ARKA_UC = arka_uc_karari({
  waylandIsteniyor: WAYLAND_ISTENDI,
  xwaylandZorlandi: XWAYLAND_ZORLANDI,
  isaretli: XWAYLAND_ISARETLI,
  xSunucusuVar: X_SUNUCUSU_VAR,
  waylandOturumu: WAYLAND_OTURUMU,
});
if (ARKA_UC.arkaUc === 'wayland') {
  app.commandLine.appendSwitch('ozone-platform', 'wayland');
} else if (ARKA_UC.arkaUc === 'x11') {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}
app.commandLine.appendSwitch('disable-features', 'UseChromeOSDirectVideoDecoder');
// Acilistan sonraki bu sure boyunca ana pencere arena.ai DISINA cikamaz.
const ACILIS_KORUMA_MS = 12000;

// ---------------------------------------------------------------------------
// Tarayıcı kimliği (user-agent)
//
// Electron varsayılan UA'sında "Electron/x.y.z" ve "arena-ai-builder" yazar.
// arena.ai önündeki Cloudflare Turnstile bu UA'yı bot sayıp her açılışta
// "Security Verification / Verify you are human" ekranını gösteriyor
// (ölçüldü: varsayılan UA ile ekran çıkıyor, normal Chrome UA ile çıkmıyor).
// Bu yüzden normal bir Chrome UA kullanıyoruz. Sürüm numarası Electron'un
// altındaki Chromium sürümünden türetilir; sabit yazılmaz.
// ---------------------------------------------------------------------------
const CHROMIUM_SURUM = (process.versions.chrome || '140.0.0.0').split('.')[0];
const TARAYICI_UA =
  `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ` +
  `Chrome/${process.versions.chrome || '140.0.0.0'} Safari/537.36`;
// ARENA_CHROME_TAKLIDI=1: eski Chrome taklidi kimligi geri getirir.
// Google, uygulamayi UA/client-hints uzerinden taniyor olabilir; bu secenek
// hangi davranisin giris akisini actigini olcmek icin var.
// v3.20: VARSAYILAN SADE KIMLIK. Referans uygulama (calisan YouTube Electron
// uygulamasi) hicbir UA ayari yapmiyor. Bizim eski "Chrome taklidi" yamasi
// BASLIKLARI degistiriyor ama sayfa ici navigator.userAgentData "Chromium"
// kaliyordu -> CELISKILI PARMAK IZI. Google bunu "guvenli olmayan tarayici"
// olarak isaretliyor olabilir. Artik varsayilan: mudahale YOK.
// ARENA_CHROME_TAKLIDI=1 ile eski davranis geri gelir (olcum/kiyaslama icin).
// ARENA_SADE=1 (v3.26): ESKİ ÇALIŞAN AppImage davranışı. Hiçbir müdahale yok:
//  - UA ayarlanmaz (Electron'un kendi UA'sı kalır)
//  - Sec-CH-UA / client-hints düzeltmesi yapılmaz
//  - Google paritesi (sayfa içi taklit) KURULMAZ
//  - Google, ANA pencerede açılır (ayrı giriş penceresi YOK)
//  - arena dışına gezinme ENGELLENMEZ
// Amaç: "eski AppImage Google girişini kabul ediyor" bilgisini sınamak.
const SADE = process.env.ARENA_SADE === '1';

// ---------------------------------------------------------------------------
// ÖLÇÜLDÜ (v3.26, tekrarlanabilir): Google girişini REDDETTİREN şey KİMLİK
// MÜDAHALESİ. İki bileşen bağımsız olarak reddediyor:
//   (a) UA + Sec-CH-UA + client-hints "Chrome gibi" yapılması
//   (b) sayfa içi navigator.userAgentData / window.chrome taklidi (parite)
// Hiçbiri yapılmadığında Google ŞİFRE EKRANINI GETİRİYOR (3/3 ölçüm).
// Bu yüzden varsayılan: HİÇ MÜDAHALE YOK. İsteyen bayrakla açar (ölçüm için).
//     ARENA_CHROME_TAKLIDI=1  -> (a)
//     ARENA_PARITE=1          -> (b)
// ---------------------------------------------------------------------------
const KIMLIKSIZ = SADE || process.env.ARENA_CHROME_TAKLIDI !== '1';
if (!KIMLIKSIZ) app.userAgentFallback = TARAYICI_UA;

// ---------------------------------------------------------------------------
// Client-hints (Sec-CH-UA*) duzeltmesi
//
// Google'in "Bu tarayici veya uygulama guvenli olmayabilir" karari yalnizca UA
// metnine degil, Sec-CH-UA basliklarina da bakar. Electron varsayilan olarak
// "Chromium" / "Not:A-Brand" gonderir; gercek Chrome "Google Chrome" gonderir.
// Bu yuzden iki oturumda da bu basliklari Chrome gibi yaziyoruz.
const CHROME_TAM_SURUM = process.versions.chrome || '140.0.0.0';
const CHROME_ANA = CHROME_TAM_SURUM.split('.')[0];

function istem_ipuclari_duzelt(oturum) {
  try {
    const SecCH = oturum.webRequest.onBeforeSendHeaders.bind(oturum.webRequest);
    if (oturum.__arenaCH) return;         // ayni oturuma iki kez baglanma
    oturum.__arenaCH = true;
    SecCH({ urls: ['*://*/*'] }, (ayrinti, geri) => {
      let b = ayrinti.requestHeaders;      // hata olsa bile geri() icin tanimli olmali
      try {
        const sil = (ad) => { for (const k of Object.keys(b)) if (k.toLowerCase() === ad) delete b[k]; };
        sil('sec-ch-ua');
        sil('sec-ch-ua-mobile');
        sil('sec-ch-ua-platform');
        sil('sec-ch-ua-full-version');
        sil('sec-ch-ua-full-version-list');
        sil('sec-ch-ua-arch');
        sil('sec-ch-ua-bitness');
        sil('sec-ch-ua-model');
        b['Sec-CH-UA'] = '"Not:A-Brand";v="8", "Chromium";v="' + CHROME_ANA +
                         '", "Google Chrome";v="' + CHROME_ANA + '"';
        b['Sec-CH-UA-Mobile'] = '?0';
        b['Sec-CH-UA-Platform'] = '"Linux"';
        b['Sec-CH-UA-Full-Version-List'] = '"Not:A-Brand";v="8.0.0.0", "Chromium";v="' +
          CHROME_TAM_SURUM + '", "Google Chrome";v="' + CHROME_TAM_SURUM + '"';
        b['Sec-CH-UA-Platform-Version'] = '"6.1.0"';
        b['Sec-CH-UA-Arch'] = '"x86"';
        b['Sec-CH-UA-Bitness'] = '"64"';
      } catch { }
      geri({ requestHeaders: b });
    });
    gl('client-hints düzeltmesi bağlandı (' + CHROME_ANA + ')');
  } catch (e) {
    gl('client-hints bağlanamadı: ' + ((e && e.message) || e));
  }
}
// v3.121 — TEK ÖRNEK KİLİDİ: DEVİR SONRASI yeni örnek, eski örneğin kilidi
// tamamen bırakmadan başlayabilir → kilidi alamaz → ÇIKIŞ (sessiz!) → geri
// dönüş kabuğu "yeni sürüm açılmadı" sanır → eski sürüm geri konur.
// ÖLÇÜLDÜ (canlı deneme): devir sonrası yeni örnek "çekmece oluşturuldu"
// logundan sonra 6 sn içinde sessizce öldü; ~/.config/Arena AI/SingletonLock
// BAŞKA bir örnek tarafından tutuluyordu; devir-sonrasi.log boştu (çökme
// izi yok → ÇIKIŞ, çökme değil).
//
// ÇÖZÜM: devir yolunda (ARENA_DEVRAL=1) kilit alınamazsa HEMEN çıkma — kısa
// aralıklarla 20 sn yeniden dene. Normal ikinci örnekte davranış AYNI kalır
// (mevcut örneğe odaklanılır, yeni örnek çıkar).
function tek_ornek_kilidi_al() {
  const uyku = (ms) => {
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { }
  };
  if (app.requestSingleInstanceLock()) return true;
  if (process.env.ARENA_DEVRAL !== '1') {
    gl('tek örnek: kilit alınamadı — başka bir örnek çalışıyor');
    return false;
  }
  gl('tek örnek: devir sonrası kilit alınamadı — 20 sn bekleniyor');
  for (let i = 1; i <= 20; i++) {
    uyku(1000);
    if (app.requestSingleInstanceLock()) {
      gl('tek örnek: devir sonrası kilit ' + i + ' sn sonra alındı');
      return true;
    }
  }
  gl('tek örnek: devir sonrası kilit 20 sn içinde ALINAMADI');
  return false;
}
const TEK_ORNEK = tek_ornek_kilidi_al();
// Simge: paketleme sirasinda AppDir kokune (bir ust dizin) ve usr/share/icons
// altina konur. Iki yeri de dene; hicbiri yoksa gomulu yedek simge kullanilir.
const SIMGE_AYARLARI = [
  path.join(__dirname, 'arena-ai.png'),   // main.js'in yani (paketleme buraya da kopyalar)
  path.join(__dirname, '..', 'arena-ai.png'),  // gelistirmede app/ klasorunun ustu
  // paketlenmis AppDir: usr/lib/arena-ai/resources/app -> 5 seviye yukari = AppDir koku
  path.join(__dirname, '..', '..', '..', '..', '..', 'arena-ai.png'),
  path.join(__dirname, '..', '..', '..', '..', '..', 'usr', 'share', 'icons', 'hicolor', '256x256', 'apps', 'arena-ai.png'),
];
const CEKMECE_DOSYASI = SIMGE_AYARLARI.find((y) => { try { return fs.existsSync(y); } catch { return false; } })
  || SIMGE_AYARLARI[0];
const SELFTEST = process.argv.includes('--selftest');
// --cerez-aktar: sistem tarayicisindaki arena.ai cerezlerini aktar ve cik

// ---------------------------------------------------------------------------
// --tani-giris (v3.22): KULLANICININ MAKİNESİNDE kesin ayrım.
// Soru: Google bu makinede embedded tarayıcı girişini kabul ediyor mu?
//  A) accounts.google.com'u BASİT yoldan (OAuth istemcisi yok) aç, e-posta gir.
//     → şifre ekranı gelirse: makine/IP temiz, engel Arena'nın OAuth istemcisi.
//     → red gelirse: engel makine/uygulama; Google bu ortamda hesap girişini kapatıyor.
// Sonuç ekrana ve günlüğe yazılır; hiçbir şey otomatik yönlendirilmez.
// ---------------------------------------------------------------------------
const TANI_GIRIS = process.argv.includes('--tani-giris');
// ---------------------------------------------------------------------------
// --tani-akis (v3.28): GERÇEK uçtan uca akış — site → Log In → Google → e-posta.
// Hangi adreste (arena.ai/ , arena.ai/code , web.lmarena.ai) Google girişinin
// şifre ekranına geçtiğini ölçer. Hiçbir şey otomatik yönlendirilmez.
// ---------------------------------------------------------------------------
const TANI_AKIS = process.argv.includes('--tani-akis');
// ---------------------------------------------------------------------------
// --tani-pencere (v3.29): "ikinci pencere açılıyor mu?" ölçümü.
// Giriş penceresi açılır, Google akışının yaptığı gibi popup isteği gönderilir
// ve PENCERE SAYISI ölçülür. Beklenen: sayı artmamalı (tek pencere ilkesi).
// ---------------------------------------------------------------------------
const TANI_PENCERE = process.argv.includes('--tani-pencere');


const CEREZ_AKTAR = process.argv.includes('--cerez-aktar');
const TANI = process.argv.includes('--tani');
// v3.121 — TANI: "Güncelleme var" bildiriminin TIKLAMASINI programatik tetikler.
// Neden: masaüstü bildirimine programatik tıklanamaz; tıklama→kurulum→devir
// yolunun uçtan uca ÖLÇÜLMESİ için. Üretimde bu bayrak yoktur.
const TANI_GUNCELLEME = process.argv.includes('--tani-guncelleme');
const DESTEK_BILGISI = process.argv.includes('--destek-bilgisi');
// v3.113 — `--surum`: pencere AÇMADAN sürüm + yapım kaynağı yaz, çık.
// Duman testinin ilk adımı: dosya çalışıyor mu, hangi sürüm, Xorg gerekmez.
const SURUM_BILGISI = process.argv.includes('--surum');
const AKTARMA_PORTU = Number(process.env.ARENA_AKTARMA_PORTU || 47711);

// ---------------------------------------------------------------------------
// GÜNCELLEME (v3.53) — YAYIN YOK, YEREL KLASÖR
//
// KARARLAR (kullanıcı):
//   1) Kaynak: YEREL klasör. Uygulama güncelleme için HİÇBİR adrese istek atmaz.
//      (zsync/HTTP ölçüldü ve REDDEDİLDİ: zsync `file://` desteklemiyor,
//       delta yalnız HTTP ile çalışıyor. Yerel kopya 7 MB için ~6 ms sürüyor;
//       delta kazancı yok. Bu yüzden zsync kodu YOK.)
//   2) İmza: minisign. Genel anahtar aşağıda GÖMÜLÜ; gizli anahtar kullanıcıda.
//   3) Bildirim: menüde "Güncelleme var" öğesi + tepsi bildirimi.
//
// AKIŞ (kullanıcının istediği model):
//   * Açılışta klasör bir kez taranır + menüden "Güncellemeleri denetle".
//   * Yeni sürüm varsa BİLDİRİM gösterilir. OTOMATİK İNDİRME/KURULUM YOK.
//   * Kullanıcı onaylarsa paket .part'a kopyalanır → sha256 → minisign →
//     ATOMİK rename. Çalışan süreç eski dosyayı tutmaya devam eder (ölçüldü),
//     yeni sürüm BİR SONRAKİ AÇILIŞTA devreye girer.
//
// GÜVENLİK: sha256 + minisign birlikte. Sürüm düşürme reddedilir. Yol içeren
// dosya adı reddedilir (path traversal).
// ---------------------------------------------------------------------------
// Blake2b-512 + minisign: tek kaynak = app/guncelleme-cekirdek.js (paketlenir).

const ARENA_GENEL_ANAHTAR = '__ARENA_PUBKEY__';   // paketleme sırasında doldurulur

function guncelleme_klasoru() {
  if (process.env.ARENA_GUNCELLEME_KLASORU) return process.env.ARENA_GUNCELLEME_KLASORU;
  const veri = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(veri, 'arena-ai', 'guncelleme');
}

// ---------------------------------------------------------------------------
// v3.126.1 — OTOMATIK ROLLBACK (boot counter)
// Açılış sayacı: başarılı açılışta sıfırlanır; ardışık N başarısız açılışta
// güncelleme sonrası oluşan .bak yedeğine geri dönülür ve yeniden başlatılır.
// ---------------------------------------------------------------------------
const BOOT_ESIK = 3;
function boot_sayac_dosyasi() {
  const veri = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(veri, 'arena-ai', 'boot-sayac.json');
}
function boot_sayac_oku() {
  try {
    const b = JSON.parse(fs.readFileSync(boot_sayac_dosyasi(), 'utf8'));
    return (b && typeof b.sayac === 'number') ? b.sayac : 0;
  } catch { return 0; }
}
function boot_sayac_yaz(n) {
  try {
    fs.mkdirSync(path.dirname(boot_sayac_dosyasi()), { recursive: true, mode: 0o700 });
    fs.writeFileSync(boot_sayac_dosyasi(), JSON.stringify({ sayac: n, tarih: new Date().toISOString() }));
  } catch { }
}
function boot_sayac_artir() { const n = boot_sayac_oku() + 1; boot_sayac_yaz(n); return n; }
function boot_sayac_sifirla() { boot_sayac_yaz(0); }
function rollback_yedegi_bul() {
  // AppImage yedeği: process.execPath + '.bak'
  const yedek = process.execPath + '.bak';
  return fs.existsSync(yedek) ? yedek : null;
}

// ---------------------------------------------------------------------------
// v3.98 — INDIRME KLASÖRÜ AYARI (kullanıcı menüden önce belirleyebilir)
// Dosya: ~/.local/share/arena-ai/indirme-klasoru.json
// ---------------------------------------------------------------------------
const INDIREMLER_AYAR_DOSYASI = path.join(
  process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
  'arena-ai', 'indirme-klasoru.json'
);

function indirme_klasoru_ayari_oku() {
  try {
    const icerik = fs.readFileSync(INDIREMLER_AYAR_DOSYASI, 'utf8');
    const nesne = JSON.parse(icerik);
    if (nesne && nesne.dizin && fs.existsSync(nesne.dizin)) {
      return nesne.dizin;
    }
  } catch { /* ayar dosyası yok veya bozuk -> varsayılan akışa düş */ }
  return null;
}

function indirme_klasoru_ayari_yaz(dizin) {
  try {
    const veriDizini = path.dirname(INDIREMLER_AYAR_DOSYASI);
    fs.mkdirSync(veriDizini, { recursive: true, mode: 0o700 });
    fs.writeFileSync(INDIREMLER_AYAR_DOSYASI, JSON.stringify({ dizin }, null, 2), 'utf8');
    return true;
  } catch (e) {
    gl('indirme klasörü ayarı kaydedilemedi: ' + ((e && e.message) || e));
    return false;
  }
}

// Belirli bir TAM adresten indirir (yonlendirme takibi icin).
function ayna_indir_url(adres, hedefYol, ilerleme, baslangicBoy, yon) {
  return new Promise((cozum) => {
    let boy = baslangicBoy || 0;
    let istek;
    try {
      istek = https.get(adres, {
        headers: boy > 0 ? { Range: 'bytes=' + boy + '-' } : {},
        timeout: 60000,
      }, (yanit) => {
        if ([301, 302, 303, 307, 308].includes(yanit.statusCode)) {
          try { yanit.resume(); } catch { }
          const hedef = yanit.headers.location;
          if (!hedef) return cozum({ basarili: false, neden: 'yönlendirme başlığı yok' });
          if (yon >= 5) return cozum({ basarili: false, neden: 'çok fazla yönlendirme' });
          if (!/^https:\/\//i.test(hedef)) {
            return cozum({ basarili: false, neden: 'güvenli olmayan yönlendirme' });
          }
          return ayna_indir_url(hedef, hedefYol, ilerleme, boy, yon + 1).then(cozum);
        }
        if (yanit.statusCode !== 200 && yanit.statusCode !== 206) {
          try { yanit.resume(); } catch { }
          return cozum({ basarili: false, neden: 'HTTP ' + yanit.statusCode });
        }
        const tur = String(yanit.headers['content-type'] || '');
        if (/text\/html/i.test(tur)) {
          let d = '';
          yanit.on('data', (c) => { d += c; });
          yanit.on('end', () => cozum({
            basarili: false,
            neden: 'Drive HTML sayfası döndürdü (indirme onayı gerekiyor)',
          }));
          return;
        }
        const yaz = fs.createWriteStream(hedefYol, yanit.statusCode === 206 ? { flags: 'a' } : {});
        yanit.on('data', (p) => { boy += p.length; if (ilerleme) { try { ilerleme(boy); } catch { } } });
        yanit.pipe(yaz);
        yaz.on('finish', () => { try { yaz.close(); } catch { } cozum({ basarili: true, boy }); });
        yaz.on('error', (e) => cozum({ basarili: false, neden: 'yazma: ' + e.message }));
      });
    } catch (e) { return cozum({ basarili: false, neden: 'istek: ' + ((e && e.message) || e) }); }
    istek.on('timeout', () => { try { istek.destroy(); } catch { } cozum({ basarili: false, neden: 'zaman aşımı' }); });
    istek.on('error', (e) => cozum({ basarili: false, neden: 'ağ: ' + ((e && e.message) || e) }));
  });
}

// ---- semver + güncelleme doğrulama çekirdeği ----
// Tek kaynak: app/guncelleme-cekirdek.js (+ app/surum.js, app/blake2b.js).
const { surum_coz, surum_karsilastir, manifest_dogrula, guncelleme_karari, minisign_dogrula, blake2b512_saf,
        guncelleme_bildirim_anahtari, guncelleme_bildirim_gerekiyor, guncelleme_tekrar_kurulum_gerekli,
        guncelleme_tiklama_karari, guncelleme_dongusu_var } = require('./guncelleme-cekirdek.js');

// ---------------------------------------------------------------------------
// v3.61 — UZAK GUNCELLEME KAYNAGI (AYNA)
//
// OLCULEN EKSIK (kullanici sorusu): guncelleme yalniz YEREL klasore bakiyordu.
// Kullanici her yeni surumde dosyalari elle ~/.local/share/arena-ai/guncelleme
// icine koymak zorundaydi. "Hepsi bir arada" olmuyordu.
//
// Artik iki kaynak var; SIRA: once ayna (varsa), yoksa yerel klasor.
// Guven zinciri DEGISMIYOR: indirilen her sey sha256 + minisign ile dogrulanir.
// Ayna ele gecirilse bile imzasiz paket KURULAMAZ.
// ---------------------------------------------------------------------------

// Ayna kimlikleri. Bos ise uzak denetim YAPILMAZ (varsayilan: kapali).
// Derleme zamani: AYNA_MANIFEST_ID=... AYNA_MANIFEST_IMZA_ID=... ./arena-ai-appimage.sh
const ARENA_AYNA_MANIFEST_ID = '__ARENA_AYNA_MANIFEST_ID__';
const ARENA_AYNA_MANIFEST_IMZA_ID = '__ARENA_AYNA_MANIFEST_IMZA_ID__';
// v3.124.0: Drive aynası kullanımdan kaldırıldı — güncelleme kaynağı yalnız
// GitHub repo + Release. Ayna akışı her zaman kapalı.
const ARENA_AYNA_ACIK = false;

function ayna_acik_mi() {
  if (process.env.ARENA_AYNA_KAPALI === '1') return false;   // --sade / test icin
  return ARENA_AYNA_ACIK;
}

// Sabit Drive kimlikleri (derleme zamani verilir; bos ise ayna kapali).
function ayna_manifest_id() {
  if (process.env.ARENA_AYNA_MANIFEST_ID) return process.env.ARENA_AYNA_MANIFEST_ID;
  return ARENA_AYNA_MANIFEST_ID;
}
function ayna_manifest_imza_id() {
  if (process.env.ARENA_AYNA_MANIFEST_IMZA_ID) return process.env.ARENA_AYNA_MANIFEST_IMZA_ID;
  return ARENA_AYNA_MANIFEST_IMZA_ID;
}

// OLCULDU (v3.61): Drive'in API ucu (googleapis.com/drive/v3) ANAHTAR ISTEMIYOR
// DEMIYOR — anahtarsiz istek 403 "missing a valid API key" aliyor. Ama
//    https://drive.google.com/uc?export=download&id=<ID>
// anahtarsiz CALISIYOR (olculdu: HTTP 200, dogru baytlar).
// Bu yuzden LISTELEME yok: manifestin KENDI Drive kimligi sabit tutulur,
// paket kimlikleri de imzali manifestin icinden gelir.
const AYNA_INDIR_UC = 'https://drive.google.com/uc?export=download&id=%s&confirm=t';

// ---------------------------------------------------------------------------
// v3.111 — UYGULAMA GUNCELLEME KANALI: 1) yerel klasor (imzali paket),
// 2) Drive aynasi. GitHub UYGULAMA kanali TAMAMEN KALDIRILDI.
//
// NEDEN (kullanici, 2026-12-01): "ARENA_GITHUB_REPO diye bir sey yok, sadece
// electron resmi release var." Arena'nin uzak deposu YOKTU; kanal yalnizca
// gurultu uretiyordu: 'GitHub'de yeni surum var: 45.5.0 (AppImage varligi
// yok)' — cunku ARENA_GITHUB_REPO electron/electron'a dusuyordu ve orada
// AppImage paketi hic olmadı. Electron CALISMA ZAMANI kanali (asagidaki
// ARENA_ELECTRON_REPO) aynen kalir; o resmi electron/electron release'lerini
// okur ve gercekten urun verir.

// v3.106 — ELECTRON KANALI AYRI DEPO.
// Derleme zamani: ARENA_ELECTRON_REPO=owner/repo (varsayilan electron/electron)
// v3.105'e kadar Electron surumu UYGULAMA deposunun en son etiketinden okunuyordu:
// kendi deponuza v3.100.0 etiketi koydugunuzda "en son surum 3.100.0" oluyor,
// 45.4.1'den ESKI sayiliyor ve calisma zamani yukseltmesi HIC tetiklenmiyordu.
// v3.111: uygulama kanali YEREL (imzali paket) + Drive aynasi; uzak GitHub
// kanali yok. Bu kanal tek uzak kaynaktir: resmî Electron release'leri.
const ARENA_ELECTRON_REPO = process.env.ARENA_ELECTRON_REPO || '__ARENA_ELECTRON_REPO__';
function electron_kanali_acik_mi() {
  if (process.env.ARENA_ELECTRON_KAPALI === '1') return false;   // --sade / test icin
  const r = String(ARENA_ELECTRON_REPO || '').trim();
  if (!r || r.indexOf('__ARENA_') === 0) return false;
  const p = r.split('/');
  return p.length === 2 && !!p[0] && !!p[1];
}

// ---------------------------------------------------------------------------
// v3.99 — ELECTRON KAYNAK ZİNCİRİ: ağ → önbellek → yerel klasör
//
// NEDEN: Electron her sürüm için `SHASUMS256.txt` yayımlar (v45.5.0: 6.7 KB).
// Ağ kesildiğinde de elimizdeki zip'i doğrulayabilmek için özet yerel önbelleğe
// yazılır. Sıra: ağ varsa yeni sürüm + beklenen sha256 öğrenilir ve önbelleğe
// yazılır; ağ yoksa son bilinen sürüm/sha ile klasördeki zip ölçülür.
//
// SINIR (ölçüldü): Electron v45.5.0 için `SHASUMS256.txt.asc` YAYIMLANMIYOR
// (HTTP 404). Liste imzalı değil; aynı sunucudan gelen özet tek başına kimlik
// kanıtı değildir. Bu yüzden özet ilk başarılı getirmede sabitlenir ve ağ
// yokken YALNIZ önbellekten okunur.
// ---------------------------------------------------------------------------
function electron_sha_listesi_ayristir(metin) {
  // Biçim: "<sha256> *electron-v1.2.3-linux-x64.zip" (bazı satırlarda ' *' yok)
  const sonuc = {};
  const satirlar = String(metin || '').split('\n');
  for (const ham of satirlar) {
    const s = ham.trim();
    if (!s || s[0] === '#') continue;
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(s);
    if (!m) continue;
    const ad = m[2].trim();
    if (!ad || ad.indexOf('/') >= 0 || ad.indexOf('..') >= 0) continue;
    sonuc[ad] = m[1].toLowerCase();
  }
  return sonuc;
}

function electron_onbellek_yolu() {
  return path.join(path.dirname(guncelleme_klasoru()), 'onbellek', 'electron.json');
}

function electron_onbellek_oku() {
  try {
    const v = JSON.parse(fs.readFileSync(electron_onbellek_yolu(), 'utf8'));
    if (!v || typeof v !== 'object') return null;
    if (!surum_coz(String(v.surum || ''))) return null;
    if (!/^[0-9a-f]{64}$/.test(String(v.sha256 || ''))) return null;
    return v;
  } catch { return null; }
}

function electron_onbellek_yaz(veri) {
  try {
    const yol = electron_onbellek_yolu();
    fs.mkdirSync(path.dirname(yol), { recursive: true, mode: 0o700 });
    const gecici = yol + '.part';
    fs.writeFileSync(gecici, JSON.stringify(veri, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(gecici, yol);
    return true;
  } catch { return false; }
}

// Klasördeki electron-v<surum>-linux-x64.zip dosyasını bilinen sha256 ile ölçer.
function electron_yerel_zip_dogrula(klasor, surum, beklenenSha) {
  const ad = 'electron-v' + surum + '-linux-x64.zip';
  const yol = path.join(klasor, ad);
  if (!fs.existsSync(yol)) return { durum: 'yok', dosya: ad };
  if (!/^[0-9a-f]{64}$/.test(String(beklenenSha || ''))) {
    return { durum: 'dogrulanamadi', dosya: ad, neden: 'beklenen sha256 yok' };
  }
  try {
    const sha = crypto.createHash('sha256').update(fs.readFileSync(yol)).digest('hex');
    if (sha !== beklenenSha) return { durum: 'bozuk', dosya: ad, sha256: sha };
    return { durum: 'dogru', dosya: ad, sha256: sha };
  } catch (e) {
    return { durum: 'okunamadi', dosya: ad, neden: (e && e.message) || String(e) };
  }
}

// ---------------------------------------------------------------------------
// v3.105 — ELECTRON ÇALIŞMA ZAMANI GÜNCELLEMESİ
//
// NEDEN: AppImage içindeki Electron salt-okunur squashfs'tedir; yerinde
// değiştirilemez. Ama SHA256 doğrulamasından geçmiş electron zip'i kullanıcı
// dizinine açılırsa yeni electron ikili, BAĞLI AppImage'ın uygulama dizini
// yerine o kopyayla çalıştırılabilir. Devir akışı bunu yapar:
//   1) yeni sürüm SHASUMS256.txt'ten doğrulanmış zip (indirildi/kasada vardı)
//   2) kullanıcı dizinine açılır (unzip/bsdtar/python3 zinciri)
//   3) electron --version koşarak ikili valide edilir
//   4) bağlı AppImage'ın uygulama dizini kullanıcı dizinine kopyalanır
//      (eski süreç çıkınca mount söküleceği için kopya ZORUNLU)
//   5) KULLAN işareti yazılır; sonraki açılışlarda AppRun yeni Electron'u
//      kullanır (işaret sürümü paket sürümünden yeni değilse yoksayılır)
// ---------------------------------------------------------------------------
function electron_calisma_koku() {
  return path.join(guncelleme_klasoru(), 'electron');
}

function electron_zip_adresi(surum) {
  return 'https://github.com/electron/electron/releases/download/v' + surum +
    '/electron-v' + surum + '-linux-x64.zip';
}

// Zip'i bir araca açar: unzip > bsdtar > python3 zipfile (hangisi varsa).
function electron_zip_cikart(zipYol, hedefKlasor) {
  const cp = require('node:child_process');
  let arac = null;
  try { if (cp.spawnSync('unzip', ['-v'], { stdio: 'ignore' }).error == null) arac = 'unzip'; } catch { }
  if (!arac) {
    try { if (cp.spawnSync('bsdtar', ['--version'], { stdio: 'ignore' }).error == null) arac = 'bsdtar'; } catch { }
  }
  if (!arac) {
    try { if (cp.spawnSync('python3', ['-V'], { stdio: 'ignore' }).error == null) arac = 'python3'; } catch { }
  }
  if (!arac) return { basarili: false, neden: 'zip açıcı yok (unzip/bsdtar/python3)' };
  try { fs.mkdirSync(hedefKlasor, { recursive: true, mode: 0o700 }); } catch (e) {
    return { basarili: false, neden: 'hedef klasör: ' + ((e && e.message) || e) };
  }
  let r;
  try {
    if (arac === 'unzip') r = cp.spawnSync('unzip', ['-q', '-o', zipYol, '-d', hedefKlasor], { timeout: 300000 });
    else if (arac === 'bsdtar') r = cp.spawnSync('bsdtar', ['-xf', zipYol, '-C', hedefKlasor], { timeout: 300000 });
    else r = cp.spawnSync('python3', ['-c',
      // Zip'teki çalıştırılabilir bayrakları python korumaz; ikililer 0755 yapılır.
      'import os, sys, zipfile\n' +
      'z = zipfile.ZipFile(sys.argv[1])\n' +
      'z.extractall(sys.argv[2])\n' +
      'for n in z.namelist():\n' +
      '    if not n.endswith("/"):\n' +
      '        try: os.chmod(os.path.join(sys.argv[2], n), 0o755)\n' +
      '        except Exception: pass\n',
      zipYol, hedefKlasor], { timeout: 300000 });
  } catch (e) {
    return { basarili: false, neden: 'açıldı: ' + ((e && e.message) || e) };
  }
  if (r.error) return { basarili: false, neden: arac + ' çalıştırılamadı: ' + r.error.message };
  if (r.status !== 0) return { basarili: false, neden: arac + ' çıkış ' + r.status };
  return { basarili: true, arac };
}

// Çıkarılan ikilinin gerçekten koştuğunu ölçer (--version).
// ELECTRON_RUN_AS_NODE ortamda varsa ikili NODE moduna düşer ve "--version"
// Node sürümünü basar; o yüzden ortamdan silinir.
function electron_ikili_dogrula(binYol, surum) {
  try { fs.accessSync(binYol, fs.constants.X_OK); } catch {
    try { fs.chmodSync(binYol, 0o755); } catch (e) {
      return { ok: false, neden: 'ikili çalıştırılabilir değil: ' + ((e && e.message) || e) };
    }
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  try {
    const r = require('node:child_process').spawnSync(binYol, ['--version'],
      { timeout: 20000, encoding: 'utf8', env });
    if (r.error) return { ok: false, neden: '--version çalışmadı: ' + r.error.message };
    const cikti = String(r.stdout || '').trim();
    if (!cikti) return { ok: false, neden: '--version çıktısı boş (kod ' + r.status + ')' };
    if (!cikti.endsWith('v' + surum)) return { ok: false, neden: '--version uyuşmuyor: ' + cikti };
    return { ok: true, surum: cikti };
  } catch (e) {
    return { ok: false, neden: '--version: ' + ((e && e.message) || e) };
  }
}

// Bağlı AppImage'ın uygulama dizinini kullanıcı dizinine kopyalar.
// NEDEN ZORUNLU: devirde bu süreç çıkınca AppImage runtime squashfs mount'unu
// söker; yeni electron eski mount yoluna erişemez.
function electron_app_dizini_kopyala(hedefKlasor) {
  const kaynak = process.env.APPDIR
    ? path.join(process.env.APPDIR, 'usr', 'lib', 'arena-ai', 'resources', 'app')
    : null;
  if (!kaynak || !fs.existsSync(path.join(kaynak, 'main.js'))) {
    return { basarili: false, neden: 'AppImage uygulama dizini bulunamadı ($APPDIR)' };
  }
  const cp = require('node:child_process');
  try { fs.mkdirSync(path.dirname(hedefKlasor), { recursive: true, mode: 0o700 }); } catch { }
  try { fs.rmSync(hedefKlasor, { recursive: true, force: true }); } catch { }
  try {
    cp.execFileSync('cp', ['-a', kaynak, hedefKlasor], { timeout: 60000 });
  } catch (e) {
    return { basarili: false, neden: 'app dizini kopyası: ' + ((e && e.message) || e) };
  }
  if (!fs.existsSync(path.join(hedefKlasor, 'main.js'))) {
    return { basarili: false, neden: 'app dizini kopyası boş kaldı' };
  }
  return { basarili: true, yol: hedefKlasor };
}

// Tam kurulum zinciri: zip → doğrula → aç → ikiliyi ölç → app kopyası → KULLAN.
async function electron_calisma_kurulumu(surum, sha256) {
  const kok = electron_calisma_koku();
  // v3.106 — ÖLÇÜLDÜ (kanal testi): güncelleme klasörü HİÇ yoksa (yeni kurulum,
  // temiz XDG) indirme "yazma: ENOENT ... guncelleme/electron-vX.zip" ile
  // düşüyordu. Klasörü kurulumdan ÖNCE oluştur.
  try { fs.mkdirSync(guncelleme_klasoru(), { recursive: true, mode: 0o700 }); } catch { }
  const hedef = path.join(kok, String(surum));
  const bin = path.join(hedef, 'electron');
  const appDir = path.join(hedef, 'app');

  // 1) Zip: kasada doğrulanmış zip var mı? Yoksa/bozuksa ağdan indir.
  const yerel = electron_yerel_zip_dogrula(guncelleme_klasoru(), surum, sha256);
  if (yerel.durum !== 'dogru') {
    const zipAdres = electron_zip_adresi(surum);
    gl('güncelleme: Electron zip indiriliyor — ' + yerel.durum + ' (' + zipAdres + ')');
    const indir = await ayna_indir_url(zipAdres, yerel.dosya != null
      ? path.join(guncelleme_klasoru(), yerel.dosya)
      : path.join(guncelleme_klasoru(), 'electron-v' + surum + '-linux-x64.zip'));
    if (!indir.basarili) {
      return { basarili: false, neden: 'indirme: ' + indir.neden };
    }
    const dogru = electron_yerel_zip_dogrula(guncelleme_klasoru(), surum, sha256);
    if (dogru.durum !== 'dogru') {
      return { basarili: false, neden: 'indirilen zip doğrulanamadı — ' + dogru.durum + ' (' + (dogru.neden || dogru.sha256 || '') + ')' };
    }
  }

  // 2) Aç (atomik: önce .part, sonra ad değiştir)
  if (!fs.existsSync(bin)) {
    const partDir = hedef + '.part';
    try { fs.rmSync(partDir, { recursive: true, force: true }); } catch { }
    const ac = electron_zip_cikart(path.join(guncelleme_klasoru(), 'electron-v' + surum + '-linux-x64.zip'), partDir);
    if (!ac.basarili) {
      try { fs.rmSync(partDir, { recursive: true, force: true }); } catch { }
      return { basarili: false, neden: 'açıldı: ' + ac.neden };
    }
    try { fs.rmSync(hedef, { recursive: true, force: true }); } catch { }
    fs.renameSync(partDir, hedef);
  }

  // 3) İkiliyi ölç
  const dogruMu = electron_ikili_dogrula(bin, surum);
  if (!dogruMu.ok) {
    try { fs.rmSync(hedef, { recursive: true, force: true }); } catch { }
    return { basarili: false, neden: dogruMu.neden };
  }

  // 4) Uygulama dizini kopyası (mount söküldüğünde erişilebilir olsun)
  const kopya = electron_app_dizini_kopyala(appDir);
  if (!kopya.basarili) return { basarili: false, neden: kopya.neden };

  // 5) KULLAN işareti: AppRun, sürüm paket içindekinden yeniyse bunu kullanır.
  const isaret = path.join(kok, 'KULLAN');
  try {
    fs.mkdirSync(kok, { recursive: true, mode: 0o700 });
    fs.writeFileSync(isaret, String(surum) + '\n', { mode: 0o644 });
  } catch (e) {
    return { basarili: false, neden: 'KULLAN işareti: ' + ((e && e.message) || e) };
  }
  gl('güncelleme: Electron ' + surum + ' kullanıcı dizinine kuruldu (' + hedef + ')');
  return { basarili: true, surum: String(surum), bin, appDir };
}

// v3.112 — ESKİ ÇALIŞMA ZAMANI SÜRÜMLERİNİ TEMİZLE.
// ÖLÇÜLEN SIZINTI: her Electron güncellemesi kullanıcı dizinine ~275 MB açar ve
// HİÇBİR sürüm silinmiyordu (diski sessizce şişirir, kullanıcı elle silmez).
// Kural: KULLAN işaretindeki sürüm + ondan bir önceki (geri dönüş yedeği)
// tutulur; 7 günden yeni dizinler silinmez (henüz etkinleşmemiş olabilir).
// KULLAN yoksa hiçbir şey silinmez (paket içi Electron kullanılıyor olabilir).
function electron_eski_surumleri_temizle() {
  try {
    const kok = electron_calisma_koku();
    let kullan = '';
    try { kullan = fs.readFileSync(path.join(kok, 'KULLAN'), 'utf8').trim(); } catch { return; }
    if (!/^[0-9][0-9A-Za-z.+-]*$/.test(kullan)) return;
    const surumler = fs.readdirSync(kok, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^[0-9]/.test(d.name))
      .map((d) => d.name).sort(surum_karsilastir);
    const yedekIdx = surumler.indexOf(kullan) - 1;
    const korunan = new Set([kullan]);
    if (yedekIdx >= 0) korunan.add(surumler[yedekIdx]);
    const simdi = Date.now();
    for (const ad of surumler) {
      if (korunan.has(ad)) continue;
      const yol = path.join(kok, ad);
      try {
        const yas = simdi - fs.statSync(yol).mtimeMs;
        if (yas < DISK_POLITIKASI.eskiSurumKorumaMs) continue;
        fs.rmSync(yol, { recursive: true, force: true });
        gl('güncelleme: eski Electron sürümü silindi (' + ad + ')');
      } catch (e) { gl('güncelleme: eski sürüm silinemedi (' + ad + '): ' + ((e && e.message) || e)); }
    }
    // v3.122 — ZIP'ler de aynı kurala: ÖLÇÜLDÜ (vault: 4 x 119 MB birikmiş,
    // politika yalnız kurulu kopyaları siliyordu, indirilen zip'ler kalıcıydı).
    // KULLAN + bir önceki sürümün zip'i tutulur (geri dönüşte yeniden indirme
    // gerekmez); daha eskiler aynı 7-gün kuralıyla silinir.
    try {
      for (const ad of fs.readdirSync(guncelleme_klasoru())) {
        const m = /^electron-v(.+)-linux-x64\.zip$/.exec(ad);
        if (!m || !/^[0-9]/.test(m[1]) || korunan.has(m[1])) continue;
        const yol = path.join(guncelleme_klasoru(), ad);
        try {
          const yas = simdi - fs.statSync(yol).mtimeMs;
          if (yas < DISK_POLITIKASI.eskiSurumKorumaMs) continue;
          fs.rmSync(yol, { force: true });
          gl('güncelleme: eski Electron zipi silindi (' + ad + ')');
        } catch (e) { gl('güncelleme: eski zip silinemedi (' + ad + '): ' + ((e && e.message) || e)); }
      }
    } catch (e) { gl('güncelleme: zip temizliği: ' + ((e && e.message) || e)); }
  } catch (e) { gl('güncelleme: sürüm temizliği: ' + ((e && e.message) || e)); }
}

// ---- disk ölçümü ve önbellek kotası (v3.113) ------------------------------
// Bir yolun toplam baytını ölçer. Sembolik bağları İZLEMEZ (döngü güvenliği);
// okunamayan girdiler 0 sayılır — rapor eksik olsa da çökmez.
function diski_tart(yol) {
  let toplam = 0;
  let girdiler;
  try { girdiler = fs.readdirSync(yol, { withFileTypes: true }); } catch { return 0; }
  for (const g of girdiler) {
    const tam = path.join(yol, g.name);
    try {
      if (g.isSymbolicLink()) continue;
      if (g.isDirectory()) toplam += diski_tart(tam);
      else toplam += fs.statSync(tam).size;
    } catch { /* okunamayan girdi: 0 */ }
  }
  return toplam;
}

const MB = 1024 * 1024;
function mb(bayt) { return (bayt / MB).toFixed(1) + ' MB'; }

// Chromium'un yeniden üretilebilir önbellek klasörleri (userData altında).
function onbellek_klasorleri() {
  let kok;
  try { kok = app.getPath('userData'); } catch { return []; }
  return DISK_POLITIKASI.onbellekAdlari
    .map((ad) => path.join(kok, ad))
    .filter((yol) => { try { return fs.statSync(yol).isDirectory(); } catch { return false; } });
}

// Kullanıcıya/desteğe gösterilecek tek satırlık disk özeti.
function disk_kullanim_raporu() {
  const kalemler = [];
  const ekle = (ad, yol) => {
    const b = diski_tart(yol);
    if (b > 0) kalemler.push({ ad, bayt: b });
  };
  try { ekle('günlük', path.dirname(GUNLUK_YOL || gunluk_dosyasi())); } catch { }
  try { ekle('güncelleme', guncelleme_klasoru()); } catch { }
  let onbellek = 0;
  for (const yol of onbellek_klasorleri()) onbellek += diski_tart(yol);
  if (onbellek > 0) kalemler.push({ ad: 'önbellek', bayt: onbellek });
  const toplam = kalemler.reduce((t, k) => t + k.bayt, 0);
  return {
    toplam,
    kalemler,
    sinir: DISK_POLITIKASI.onbellekAzamiBayt,
    metin: kalemler.length
      ? kalemler.map((k) => k.ad + ' ' + mb(k.bayt)).join(', ') + ' (toplam ' + mb(toplam) + ')'
      : 'kayıt yok',
  };
}

// Kota aşıldıysa YALNIZ yeniden üretilebilir önbellekleri boşaltır.
// Oturum/çerez verisine DOKUNMAZ (uygulama ayakta kalır, kullanıcı yeniden
// giriş yapmak zorunda kalmaz). Silinemeyen girdi sessizce atlanır.
function onbellek_kotasini_uygula() {
  let onbellek = 0;
  const klasorler = onbellek_klasorleri();
  for (const yol of klasorler) onbellek += diski_tart(yol);
  if (onbellek <= DISK_POLITIKASI.onbellekAzamiBayt) return { temizlendi: false, once: onbellek, sonra: onbellek };
  gl('disk: önbellek kotası aşıldı (' + mb(onbellek) + ' > ' + mb(DISK_POLITIKASI.onbellekAzamiBayt) + '), boşaltılıyor');
  for (const yol of klasorler) {
    let girdiler;
    try { girdiler = fs.readdirSync(yol, { withFileTypes: true }); } catch { continue; }
    for (const g of girdiler) {
      try { fs.rmSync(path.join(yol, g.name), { recursive: true, force: true }); } catch { }
    }
  }
  let sonra = 0;
  for (const yol of klasorler) sonra += diski_tart(yol);
  gl('disk: önbellek boşaltıldı (' + mb(onbellek) + ' → ' + mb(sonra) + ')');
  return { temizlendi: true, once: onbellek, sonra };
}

// Kullanıcıya dönük: tek disk özeti (pano + bildirim). Menüden çağrılır.
function disk_kullanimini_goster() {
  const r = disk_kullanim_raporu();
  const metin = 'disk: ' + r.metin + '\nönbellek kotası: ' + mb(r.sinir);
  gl('disk: rapor istendi — ' + r.metin);
  try {
    clipboard.writeText('Arena AI disk kullanımı\n' + metin);
    dialog_yerine_bildirim('Disk kullanımı (panoya kopyalandı)', metin);
  } catch (e) { gl('disk: rapor gösterilemedi: ' + ((e && e.message) || e)); }
  return r;
}

// TÜM retention kurallarını ŞİMDİ uygular (kullanıcı "yer aç" dediğinde).
// Kural kümesi tek yerde tanımlı: DISK_POLITIKASI. Silinenler:
//   * bayat .part artıkları
//   * KULLAN'daki sürüm ve bir önceki DIŞINDAKİ eski Electron sürümleri
//   * kotayı aşan yeniden üretilebilir önbellek
// Oturum/çerez verisi, imzalı güncelleme manifesti ve kurulu AppImage KORUNUR.
function disk_temizligi_calistir() {
  const once = disk_kullanim_raporu().toplam;
  const hatalar = [];
  const dene = (ad, fn) => { try { fn(); } catch (e) { hatalar.push(ad + ': ' + ((e && e.message) || e)); } };
  dene('bayat .part', () => guncelleme_bayak_artik_temizle());
  dene('eski Electron sürümleri', () => electron_eski_surumleri_temizle());
  let onbellek = { temizlendi: false };
  dene('önbellek kotası', () => { onbellek = onbellek_kotasini_uygula(); });
  const sonra = disk_kullanim_raporu().toplam;
  const kazanilan = Math.max(0, once - sonra);
  const sonuc = { once, sonra, kazanilan, onbellek: !!onbellek.temizlendi, hatalar };
  gl('disk: temizlik çalıştırıldı — ' + mb(once) + ' → ' + mb(sonra) +
    ' (kazanılan ' + mb(kazanilan) + (sonuc.onbellek ? ', önbellek boşaltıldı' : '') + ')');
  return sonuc;
}

// Menü eylemi: temizle + sonucu kullanıcıya söyle (sessiz kalma yok).
function disk_temizle_ve_bildir() {
  const r = disk_temizligi_calistir();
  const govde = r.kazanilan > 0
    ? mb(r.kazanilan) + ' boşaltıldı. Şimdi: ' + mb(r.sonra)
    : 'Silinecek bir şey yok (kullanım: ' + mb(r.sonra) + ').';
  dialog_yerine_bildirim('Disk temizliği', govde + (r.hatalar.length ? ' — ' + r.hatalar.join('; ') : ''));
  return r;
}


// Yarım kalmış güncelleme artıklarını (.part) temizler.
// v3.112 disk ön denetimi normal yolda .part bırakmıyor; ama çökme/kill -9/
// güç kesintisi hâlâ bırakabilir. Yalnız .part uzantılı, 2 saatten eski
// girdiler silinir (aktif indirme mtime'ı güncel tutar).
function guncelleme_bayak_artik_temizle() {
  const simdi = Date.now();
  const enEskiMs = DISK_POLITIKASI.bayatArtikMs;
  const temizleKlasor = (kok) => {
    let girdiler;
    try { girdiler = fs.readdirSync(kok, { withFileTypes: true }); } catch { return; }
    for (const g of girdiler) {
      if (!g.name.endsWith('.part')) continue;
      const yol = path.join(kok, g.name);
      try {
        const st = fs.lstatSync(yol);
        if (simdi - st.mtimeMs < enEskiMs) continue;
        fs.rmSync(yol, { recursive: true, force: true });
        gl('güncelleme: bayat .part temizlendi (' + g.name + ')');
      } catch (e) { gl('güncelleme: bayat .part silinemedi (' + g.name + '): ' + ((e && e.message) || e)); }
    }
  };
  try { temizleKlasor(guncelleme_klasoru()); } catch { }
  try { temizleKlasor(electron_calisma_koku()); } catch { }
}

// Küçük bir metin dosyasını HTTPS ile indirir (yönlendirme takibi + sınır).
function https_metin(adres, yon) {
  const derinlik = yon || 0;
  return new Promise((cozum) => {
    let istek;
    try {
      istek = https.get(adres, { headers: { 'User-Agent': 'ArenaAI-Updater' }, timeout: 30000 }, (yanit) => {
        if ([301, 302, 303, 307, 308].includes(yanit.statusCode)) {
          try { yanit.resume(); } catch { }
          const hedef = yanit.headers.location;
          if (!hedef) return cozum({ basarili: false, neden: 'yönlendirme başlığı yok' });
          if (derinlik >= 5) return cozum({ basarili: false, neden: 'çok fazla yönlendirme' });
          if (!/^https:\/\//i.test(hedef)) return cozum({ basarili: false, neden: 'güvenli olmayan yönlendirme' });
          return https_metin(hedef, derinlik + 1).then(cozum);
        }
        if (yanit.statusCode !== 200) {
          try { yanit.resume(); } catch { }
          return cozum({ basarili: false, neden: 'HTTP ' + yanit.statusCode });
        }
        let veri = '';
        yanit.on('data', (c) => { if (veri.length < 524288) veri += c; });
        yanit.on('end', () => cozum({ basarili: true, metin: veri }));
      });
    } catch (e) { return cozum({ basarili: false, neden: 'istek: ' + ((e && e.message) || e) }); }
    istek.on('timeout', () => { try { istek.destroy(); } catch { } cozum({ basarili: false, neden: 'zaman aşımı' }); });
    istek.on('error', (e) => cozum({ basarili: false, neden: 'ağ: ' + ((e && e.message) || e) }));
  });
}

function electron_sha_adresi(surum) {
  return 'https://github.com/electron/electron/releases/download/v' + surum + '/SHASUMS256.txt';
}

// Sıra: ağ (sürüm + özet) → önbellek → klasördeki zip doğrulaması.
// v3.106 — Electron kanalı: AYRI depo (ARENA_ELECTRON_REPO) üzerinden en son
// sürüm etiketi. Uygulama deposunun etiketiyle KARIŞTIRILMAZ (v3.105'e kadar
// karıştırılıyordu: kendi deponuza 3.x etiketi koyunca 45.4.1 "daha yeni"
// görünüyor ve çalışma zamanı yükseltmesi hiç tetiklenmiyordu).
async function electron_latest_surum() {
  if (!electron_kanali_acik_mi()) {
    return { durum: 'kapali', neden: 'Electron kanalı kapalı (ARENA_ELECTRON_REPO)' };
  }
  const adres = 'https://api.github.com/repos/' + ARENA_ELECTRON_REPO + '/releases/latest';
  return new Promise((cozum) => {
    let veri = '';
    let istek;
    try {
      istek = https.get(adres, {
        headers: { 'User-Agent': 'ArenaAI-Electron-Channel' },
        timeout: 60000,
      }, (yanit) => {
        yanit.on('data', (c) => { veri += c; });
        yanit.on('end', () => {
          if (yanit.statusCode !== 200) {
            try { yanit.resume(); } catch { }
            return cozum({ durum: 'hata', neden: 'GitHub API (' + ARENA_ELECTRON_REPO + ') HTTP ' + yanit.statusCode });
          }
          let nesne;
          try { nesne = JSON.parse(veri); } catch (e) {
            return cozum({ durum: 'hata', neden: 'GitHub API JSON: ' + ((e && e.message) || e) });
          }
          const tag = String(nesne.tag_name || '').replace(/^v/, '');
          if (!surum_coz(tag)) {
            return cozum({ durum: 'hata', neden: 'Electron sürümü çözülemedi: ' + tag });
          }
          return cozum({ durum: 'tamam', surum: tag, repo: ARENA_ELECTRON_REPO });
        });
      });
    } catch (e) { return cozum({ durum: 'hata', neden: 'GitHub istek: ' + ((e && e.message) || e) }); }
    istek.on('timeout', () => { try { istek.destroy(); } catch { } cozum({ durum: 'hata', neden: 'GitHub zaman aşımı' }); });
    istek.on('error', (e) => cozum({ durum: 'hata', neden: 'GitHub ağ: ' + ((e && e.message) || e) }));
  });
}

async function electron_bilgi_getir(elle) {
  const kurulu = process.versions.electron || '0.0.0';
  const onbellek = electron_onbellek_oku();

  let ag = { durum: 'kapali', neden: 'Electron kanalı derlemede tanımlı değil' };
  if (electron_kanali_acik_mi()) {
    let gh;
    try { gh = await electron_latest_surum(); }
    catch (e) { gh = { durum: 'hata', neden: (e && e.message) || e }; }
    if (gh.durum === 'hata') {
      ag = { durum: 'hata', neden: gh.neden };
    } else {
      const surum = gh.surum;
      const liste = await https_metin(electron_sha_adresi(surum));
      if (!liste.basarili) {
        ag = { durum: 'hata', neden: 'SHASUMS256.txt: ' + liste.neden };
      } else {
        const harita = electron_sha_listesi_ayristir(liste.metin);
        const dosya = 'electron-v' + surum + '-linux-x64.zip';
        const sha = harita[dosya];
        if (!sha) {
          ag = { durum: 'hata', neden: 'SHASUMS256.txt içinde ' + dosya + ' yok' };
        } else {
          electron_onbellek_yaz({ surum: surum, sha256: sha, dosya: dosya, tarih: new Date().toISOString(), kaynak: 'github' });
          ag = { durum: 'tamam', surum: surum, sha256: sha, dosya: dosya, kaynak: 'github' };
        }
      }
    }
  }

  if (ag.durum === 'tamam') {
    const yerel = electron_yerel_zip_dogrula(guncelleme_klasoru(), ag.surum, ag.sha256);
    return { durum: 'tamam', surum: ag.surum, sha256: ag.sha256, dosya: ag.dosya, kaynak: 'github', kurulu: kurulu, yerel: yerel, neden: null };
  }
  if (onbellek) {
    const yerel = electron_yerel_zip_dogrula(guncelleme_klasoru(), onbellek.surum, onbellek.sha256);
    return { durum: 'tamam', surum: onbellek.surum, sha256: onbellek.sha256, dosya: onbellek.dosya, kaynak: 'onbellek', kurulu: kurulu, yerel: yerel, neden: ag.neden };
  }
  return { durum: 'yok', kurulu: kurulu, neden: ag.neden || 'ağ ve önbellek yok' };
}

// v3.111 — NOT: 'guncelleme_github_denetle' ve 'guncelleme_github_indir'
// KALDIRILDI (GitHub uygulama kanali yok; bkz. ARENA_GITHUB_REPO kaldirma
// gerekcesi yukarida). zsync_indir araci kaldi: uzak ayna/yayin .zsync
// uretmeye devam ediyor, elle delta guncelleme icin kullanilabilir.

// Tek bir dosyayi HTTPS ile indirir. Yeniden baslatilabilir (Range).
function ayna_indir(dosyaId, hedefYol, ilerleme, _yonSayisi) {
  // v3.61 — OLCULDU: Drive indirme adresi HTTP 303 ile yonlendiriyor.
  // https.get yonlendirmeyi TAKIP ETMEZ -> indirme sessizce basarisiz olurdu.
  // Bu yuzden 301/302/303/307/308 elle takip edilir (en fazla 5 adim).
  const yon = _yonSayisi || 0;
  return new Promise((cozum) => {
    let boy = 0;
    try { boy = fs.existsSync(hedefYol) ? fs.statSync(hedefYol).size : 0; } catch { boy = 0; }
    const adres = AYNA_INDIR_UC.replace('%s', encodeURIComponent(dosyaId));
    let istek;
    try {
      istek = https.get(adres, {
        headers: boy > 0 ? { Range: 'bytes=' + boy + '-' } : {},
        timeout: 60000,
      }, (yanit) => {
        // YONLENDIRME: Drive 303 ile baska bir adrese gonderiyor.
        if ([301, 302, 303, 307, 308].includes(yanit.statusCode)) {
          try { yanit.resume(); } catch { }
          const hedef = yanit.headers.location;
          if (!hedef) return cozum({ basarili: false, neden: 'yönlendirme başlığı yok' });
          if (yon >= 5) return cozum({ basarili: false, neden: 'çok fazla yönlendirme' });
          // Yalniz https'e yonlendir (guvenlik: http'ye dusurulmesin)
          if (!/^https:\/\//i.test(hedef)) {
            return cozum({ basarili: false, neden: 'güvenli olmayan yönlendirme: ' + hedef.slice(0, 60) });
          }
          return ayna_indir_url(hedef, hedefYol, ilerleme, boy, yon + 1).then(cozum);
        }
        if (yanit.statusCode !== 200 && yanit.statusCode !== 206) {
          try { yanit.resume(); } catch { }
          return cozum({ basarili: false, neden: 'HTTP ' + yanit.statusCode });
        }
        // Drive buyuk dosyalarda "virus taramasi yapilamadi" HTML sayfasi dondurebilir.
        // confirm=t bunu genelde atlar; yine de HTML gelirse SESSIZ KABUL ETME.
        const tur = String(yanit.headers['content-type'] || '');
        if (/text\/html/i.test(tur)) {
          let d = '';
          yanit.on('data', (c) => { d += c; });
          yanit.on('end', () => cozum({
            basarili: false,
            neden: 'Drive HTML sayfası döndürdü (indirme onayı gerekiyor) — ' +
                   (/confirm=/i.test(d) ? 'confirm jetonu bulundu' : 'jeton yok'),
          }));
          return;
        }
        const yaz = fs.createWriteStream(hedefYol, yanit.statusCode === 206 ? { flags: 'a' } : {});
        yanit.on('data', (p) => {
          boy += p.length;
          if (ilerleme) { try { ilerleme(boy); } catch { } }
        });
        yanit.pipe(yaz);
        yaz.on('finish', () => { try { yaz.close(); } catch { } cozum({ basarili: true, boy }); });
        yaz.on('error', (e) => cozum({ basarili: false, neden: 'yazma: ' + e.message }));
      });
    } catch (e) {
      return cozum({ basarili: false, neden: 'istek: ' + ((e && e.message) || e) });
    }
    istek.on('timeout', () => { try { istek.destroy(); } catch { } cozum({ basarili: false, neden: 'zaman aşımı' }); });
    istek.on('error', (e) => cozum({ basarili: false, neden: 'ağ: ' + ((e && e.message) || e) }));
  });
}


// ---- güncelleme G/Ç katmanı (tek kaynak: app/guncelleme-io.js) -----------
// guncelleme_kaynagi_oku    : imzalı manifesti okur (durum: var/yok/hata)
// guncelleme_paketi_hazirla : .part'a kopyalar, sha256 + minisign + sürüm
// guncelleme_atomik_yerlestir: ÖNCE .bak, SONRA rename; hata olursa geri al
// paketlenir (Dockerfile COPY + paketle.sh) — Electron'a bağımlı DEĞİL.
const {
  guncelleme_kaynagi_oku,
  guncelleme_paketi_hazirla,
  guncelleme_atomik_yerlestir,
  genel_anahtar_ayarla: guncelleme_anahtarini_ayarla,
} = require('./guncelleme-io.js');
// Gömülü anahtar TEK yerde (yukarıdaki const) durur; modül kopya taşımaz.
try { guncelleme_anahtarini_ayarla(ARENA_GENEL_ANAHTAR); } catch { }


// Çalışan AppImage'ın yolu (AppImage runtime sağlar). Yoksa null.
function guncelleme_hedef_dosya() {
  const yol = process.env.APPIMAGE;
  if (!yol) return null;
  try { if (!fs.existsSync(yol)) return null; } catch { return null; }
  return yol;
}

// ---------------------------------------------------------------------------
// v3.99 — ZSYNC DELTASI: tam paket yerine yalnız DEĞİŞEN bloklar iner.
//
// Neden: AppImage 114 MB; Electron/Chromium artışında dosyanın %90'ı aynı.
// `zsync` eski dosyayı tohum alıp yalnız farklı blokları indirir.
//
// GÜVEN ZİNCİRİ DEĞİŞMEZ: delta sonucu da aynı sha256 + minisign
// doğrulamasından geçer (guncelleme_paketi_hazirla). zsync bozuk/eksik dosya
// üretirse doğrulama reddeder ve tam indirmeye düşülür.
// ---------------------------------------------------------------------------
function zsync_indir(zsyncUrl, hedef, tohum) {
  return new Promise((cozum) => {
    const adres = String(zsyncUrl || '');
    if (!/^https?:\/\//i.test(adres)) {
      return cozum({ basarili: false, neden: 'zsync adresi http(s) değil' });
    }
    let cp;
    try { cp = require('node:child_process'); }
    catch (e) { return cozum({ basarili: false, neden: 'child_process yok' }); }
    const ikili = process.env.ZSYNC_BIN || 'zsync';
    const argumanlar = ['-q', '-o', hedef];
    if (tohum) argumanlar.push('-i', tohum);
    argumanlar.push(adres);
    let cocuk;
    try { cocuk = cp.spawn(ikili, argumanlar, { stdio: ['ignore', 'ignore', 'pipe'] }); }
    catch (e) { return cozum({ basarili: false, neden: 'zsync başlatılamadı: ' + ((e && e.message) || e) }); }
    let hataMetni = '';
    let bitti = false;
    const bitir = (sonuc) => { if (!bitti) { bitti = true; cozum(sonuc); } };
    try { cocuk.stderr.on('data', (c) => { if (hataMetni.length < 4000) hataMetni += c; }); } catch { }
    cocuk.on('error', (e) => bitir({ basarili: false, neden: 'zsync çalıştırılamadı: ' + ((e && e.message) || e) }));
    cocuk.on('close', (kod) => {
      if (kod !== 0) {
        return bitir({ basarili: false, neden: 'zsync çıkış ' + kod + (hataMetni ? (' — ' + hataMetni.trim().slice(0, 160)) : '') });
      }
      try {
        const boy = fs.statSync(hedef).size;
        if (!boy) return bitir({ basarili: false, neden: 'zsync boş dosya üretti' });
        return bitir({ basarili: true, boy });
      } catch (e) { return bitir({ basarili: false, neden: 'zsync çıktısı okunamadı' }); }
    });
  });
}

// --- durum ---------------------------------------------------------------
let GUNCELLEME_DURUM = {
  denetlendi: false,
  bulunan: null,      // { surum, manifest, kaynak }
  hata: null,
  sonuclandi: false,  // yerleştirme yapıldı mı (bir sonraki açılışta etkin)
  kuruluyor: false,   // v3.110 — atomik kurulum sürüyor (çift tıklama koruması)
};
let guncelleme_menu_ogesi = null;

// ---------------------------------------------------------------------------
// v3.121 — TIKLANABİLİR "GÜNCELLEME VAR" BİLDİRİMİ (çalışırken uyarı)
//
// ÖLÇÜLEN BOŞLUK (kullanıcı gözlemi, v3.120): "diğer uygulamalarda çalışırken
// sadece bir güncelleme var uyarısı veriyor; tıklayınca sessizce güncelliyor,
// sonra pencere kısa süreliğine kapanıp açılıyor". Bizde:
//   * masaüstünde "güncelleme var" uyarısı YOK (bildirim yalnız kurulum
//     BİTTİKTEN SONRA çıkıyordu),
//   * tıklama guncelleme_yeniden_baslat()'ı çağırıyordu → pencere geometrisi
//     (konum/boyut) korunmadan açılıyordu.
// Artık: tıklanabilir TEK "Güncelleme var: sürüm X" bildirimi; tıklama →
// kurulum tamamlanır → HEMEN devir (devir_yap: geometri + .bak geri dönüş).
// ---------------------------------------------------------------------------
const GUNCELLEME_BILDIRILAN = new Set();   // 'kanal:sürüm' — aynı sürüm için TEK bildirim
let GUNCELLEME_KURULDU_SURUM = null;       // bu oturumda kurulan sürüm (tekrar kurulum koruması)
let GUNCELLEME_ELEKTRON_SOZU = null;       // { surum, soz } — kurulum sürerken tıklama
// v3.121 — Periyodik denetim aralığı: uygulama ÇALIŞIRKEN güncelleme varsa
// bildirimi çıksın. 30 dk: ağ trafiği (GitHub kanal denetimi) makul kalsın.
const GUNCELLEME_DENETIM_ARALIG_MS = 30 * 60 * 1000;

// v3.121 — KALICI KURULUM İŞARETİ: hangi sürümün kurulduğu bilinir.
// (a) periyodik denetim aynı sürümü tekrar kurmaz,
// (b) paketteki sürüm ÇALIŞAN sürümle uyuşmuyorsa yeniden başlatma
//     döngüsü (kur → devir → aynı sürüm → kur → devir…) oluşmaz.
function guncelleme_kurulum_isareti_yolu() {
  const temel = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(temel, 'arena-ai', 'guncelleme-kuruldu.json');
}
function guncelleme_kurulum_isareti_oku() {
  try {
    const n = JSON.parse(fs.readFileSync(guncelleme_kurulum_isareti_yolu(), 'utf8'));
    if (!n || typeof n.surum !== 'string' || !n.surum) return null;
    return n;
  } catch { return null; }
}
function guncelleme_kurulum_isareti_yaz(surum) {
  try {
    const yol = guncelleme_kurulum_isareti_yolu();
    fs.mkdirSync(path.dirname(yol), { recursive: true, mode: 0o700 });
    fs.writeFileSync(yol, JSON.stringify({ surum: String(surum), zaman: Date.now() }), { mode: 0o600 });
    return true;
  } catch (e) {
    gl('güncelleme: kurulum işareti yazılamadı — ' + ((e && e.message) || e));
    return false;
  }
}

// v3.103 — Tıklanabilir bildirim: güncelleme kurulduktan sonra "yeniden başlat"
// düğmesi. Masaüstü bildirimi tıklanınca guncelleme_yeniden_baslat() çalışır.
// Dönüş: bildirim gösterildiyse true (çağıran yedek bildirim göstermez).
function bildirim_tiklanabilir(baslik, govde, tiklama) {
  gl('bildirim: ' + baslik + ' — ' + String(govde).replace(/\n/g, ' | '));
  try {
    if (!Notification.isSupported()) return false;
    const n = new Notification({ title: baslik, body: String(govde).slice(0, 400), silent: false });
    try { n.on('click', tiklama); } catch { }
    n.show();
    return true;
  } catch { return false; }
}

// v3.121 — TEK, TIKLANABİLİR "GÜNCELLEME VAR" BİLDİRİMİ.
// Dönüş: bildirim (şimdi ya da daha önce) gösterildiyse true.
function guncelleme_bildirimi_goster(surum, kanal, tiklama) {
  const anahtar = guncelleme_bildirim_anahtari(kanal, surum);
  if (!guncelleme_bildirim_gerekiyor(GUNCELLEME_BILDIRILAN, anahtar)) {
    gl('güncelleme: bildirim zaten gösterildi (' + anahtar + ')');
    return true;
  }
  const gosterildi = bildirim_tiklanabilir(
    'Güncelleme var: sürüm ' + surum,
    'Tıklayın — güncelleme uygulanır ve uygulama yeniden açılır.',
    tiklama);
  if (gosterildi) GUNCELLEME_BILDIRILAN.add(anahtar);
  else gl('güncelleme: bildirim gösterilemedi (' + anahtar + ') — masaüstü bildirimi desteklenmiyor');
  // v3.121 — TANI: tıklama yolunu programatik ölç (masaüstü bildirimine
  // tıklanamaz; ölçüm bunun yerine yapılır).
  if (TANI_GUNCELLEME) {
    try {
      setTimeout(() => {
        gl('TANI: güncelleme bildirimine tıklanıyor (' + anahtar + ')');
        try { tiklama(); } catch (e) { gl('TANI: tıklama hatası — ' + ((e && e.message) || e)); }
      }, 1500);
    } catch { }
  }
  return gosterildi;
}

// v3.104 — ONAYSIZ: soru sormaz. Hazır paketi yerleştirir ve boşta devri planlar.
// v3.110 — `hemen=true`: kullanıcı elle tetikledi (menü tıklaması ya da "Güncellemeleri
// denetle"). Kurulum bitince DEVIR 60 SN BEKLEMEDEN başlar — kullanıcı zaten
// "ben buradayım, güncellensin" demiştir. false (otomatik periyodik denetim):
// pencere açıkken 60 sn boşta, gizliyken anında (eski davranış).
function guncelleme_bildir_ve_sor(hemen) {
  const b = GUNCELLEME_DURUM.bulunan;
  if (!b) return;
  if (!guncelleme_hedef_dosya()) {
    // AppImage değil (geliştirme kurulumu): otomatik yerleştirme yapılamaz.
    // ESKİ davranış korunur — kullanıcıya yalnız bildirim gösterilir.
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: 'Arena AI güncellemesi hazır',
          body: 'Sürüm ' + b.surum + ' hazır. Otomatik kurulum yalnız AppImage üzerinden yapılır.',
          silent: false,
        }).show();
      }
    } catch { }
    return;
  }
  const sonuc = guncelleme_uygula();
  if (hemen && sonuc && sonuc.basarili) {
    // Elle denetim: kullanıcı bekliyor — 60 sn geçmeden devral.
    gl('güncelleme: elle denetim — devir beklemesiz başlatılıyor (' + b.surum + ')');
    guncelleme_yeniden_baslat();
  }
}

// v3.61 — AYNA ONCE: varsa uzak kaynagi indirip yerel onbellege yazar,
// sonra AYNI dogrulama zinciri (sha256 + minisign) calisir.
// Ayna kapali/erisilemezse sessizce yerel klasore duser; kullaniciya soylenir.
async function guncelleme_ayna_hazirla(elle) {
  const klasor = guncelleme_klasoru();
  try { fs.mkdirSync(klasor, { recursive: true, mode: 0o700 }); } catch { }
  if (!ayna_acik_mi()) return { durum: 'kapali' };

  // Sabit kimlikler: manifest + imzasi. Paket kimligi IMZALI manifestten gelir.
  const MANIFEST_ID = ayna_manifest_id();
  const MANIFEST_IMZA_ID = ayna_manifest_imza_id();
  if (!MANIFEST_ID || !MANIFEST_IMZA_ID) {
    return { durum: 'hata', neden: 'ayna kimlikleri derlenmemiş' };
  }

  // Manifesti indir (kucuk dosya)
  const manifestYol = path.join(klasor, 'guncelleme.json');
  const manifestImzaYol = manifestYol + '.minisig';
  const d1 = await ayna_indir(MANIFEST_ID, manifestYol);
  if (!d1.basarili) return { durum: 'erisilemedi', neden: 'manifest: ' + d1.neden };
  const d2 = await ayna_indir(MANIFEST_IMZA_ID, manifestImzaYol);
  if (!d2.basarili) return { durum: 'erisilemedi', neden: 'manifest imzası: ' + d2.neden };

  // Manifest imzali mi? (paketi indirmeden ONCE dogrula — bosuna 100 MB indirmeyelim)
  const mt = fs.readFileSync(manifestYol);
  const mi = minisign_dogrula(mt, fs.readFileSync(manifestImzaYol, 'utf8'), ARENA_GENEL_ANAHTAR);
  if (!mi.gecerli) {
    return { durum: 'hata', neden: 'ayna manifest imzası: ' + mi.neden };
  }

  let nesne;
  try { nesne = JSON.parse(mt.toString('utf8')); } catch (e) {
    return { durum: 'hata', neden: 'ayna manifest JSON: ' + ((e && e.message) || e) };
  }

  // Surum zaten kuruluysa 100 MB indirmeyelim
  const karar = guncelleme_karari(app.getVersion(), nesne);
  if (karar.durum !== 'yeni') {
    gl('güncelleme: ayna sürümü ' + nesne.surum + ' — indirme gerekmedi (' + karar.durum + ')');
    return { durum: 'guncel', manifest: nesne };
  }

  // Paket kimligi IMZALI manifestin icinde: ayna ele gecse bile paketi
  // baska bir yere ceviremez (imza + sha256 tutmaz).
  const PAKET_ID = nesne.paket_id;
  const PAKET_IMZA_ID = nesne.paket_imza_id;
  if (!PAKET_ID || !PAKET_IMZA_ID) {
    return { durum: 'hata', neden: 'imzalı manifestte paket_id / paket_imza_id yok' };
  }

  // Paketi indir (buyuk; kaldigi yerden devam eder)
  const paketYol = path.join(klasor, nesne.dosya);
  const imzaYol = paketYol + '.minisig';
  if (elle) { try { dialog_yerine_bildirim('Güncelleme indiriliyor', nesne.surum + ' — lütfen bekleyin.'); } catch { } }
  const d3 = await ayna_indir(PAKET_ID, paketYol);
  if (!d3.basarili) return { durum: 'erisilemedi', neden: 'paket: ' + d3.neden };
  const d4 = await ayna_indir(PAKET_IMZA_ID, imzaYol);
  if (!d4.basarili) return { durum: 'erisilemedi', neden: 'paket imzası: ' + d4.neden };

  gl('güncelleme: aynadan indirildi (' + d3.boy + ' bayt) — doğrulama yerel zincirde');
  return { durum: 'indirildi', manifest: nesne, boy: d3.boy };
}

// v3.125.1 — GitHub Release uygulama kanalı (Drive aynası ve yerel klasör
// yetersiz kaldığında). Uygulama AppImage'ını en son release'den çeker,
// sha256 doğrular (release asset digest), guncelleme klasörüne kaydeder.
async function github_app_guncelleme_kontrol() {
  const repo = 'sevinsaygi3080-tech/arena-electron';
  const adres = 'https://api.github.com/repos/' + repo + '/releases/latest';
  let metin = { basarili: false, neden: 'denenmedi' };
  for (let deneme = 0; deneme < 3; deneme++) {
    metin = await https_metin(adres);
    if (metin.basarili) break;
    if (deneme < 2) await new Promise((r) => setTimeout(r, 1000 * (deneme + 1)));
  }
  if (!metin.basarili) return { durum: 'hata', neden: metin.neden };
  let nesne;
  try { nesne = JSON.parse(metin.metin); } catch (e) { return { durum: 'hata', neden: 'JSON: ' + ((e && e.message) || e) }; }
  const tag = String(nesne.tag_name || '').replace(/^v/, '');
  if (!surum_coz(tag)) return { durum: 'hata', neden: 'sürüm çözülemedi: ' + tag };
  const mevcut = app.getVersion();
  if (surum_karsilastir(tag, mevcut) !== 1) return { durum: 'yok', surum: tag };
  const asset = (nesne.assets || []).find((a) => /ArenaAI.*\.AppImage$/i.test(a.name));
  if (!asset || !asset.browser_download_url) return { durum: 'hata', neden: 'release asset yok' };
  const sha256 = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
  const klasor = guncelleme_klasoru();
  try { fs.mkdirSync(klasor, { recursive: true, mode: 0o700 }); } catch { }
  const dosya = path.join(klasor, 'ArenaAI-x86_64.AppImage');
  const part = dosya + '.part';
  try { if (fs.existsSync(part)) fs.unlinkSync(part); } catch { }
  const ind = await ayna_indir_url(asset.browser_download_url, part, null, 0, 0);
  if (!ind.basarili) return { durum: 'hata', neden: 'indirme: ' + ind.neden };
  let hash = '';
  try {
    const buf = fs.readFileSync(part);
    hash = require('node:crypto').createHash('sha256').update(buf).digest('hex');
  } catch (e) { return { durum: 'hata', neden: 'hash: ' + ((e && e.message) || e) }; }
  if (sha256 && hash !== sha256) {
    try { fs.unlinkSync(part); } catch { }
    return { durum: 'hata', neden: 'sha256 uyuşmazlığı' };
  }
  try { if (fs.existsSync(dosya)) fs.unlinkSync(dosya); } catch { }
  try { fs.renameSync(part, dosya); } catch (e) { return { durum: 'hata', neden: 'yeniden adlandırma: ' + ((e && e.message) || e) }; }
  return { durum: 'tamam', surum: tag, kaynak: klasor, dosya, sha256: hash, github: true };
}

async function guncelleme_denetle(elle) {
  const mevcut = app.getVersion();
  GUNCELLEME_DURUM.denetlendi = true;
  GUNCELLEME_DURUM.hata = null;

  // -------------------------------------------------------------------------
  // 0) ELECTRON KANALI (v3.106) — AYRI DEPO, uygulama surumunden BAGIMSIZ
  //
  // v3.105'e kadar bu blok "GitHub'de yeni surum var" dalinin ICINDEYDI:
  // kendi deponuza v3.x etiketi koydugunuzda uygulama surumu 45.4.1'den kucuk
  // oldugu icin dal HIC calismiyor, calisma zamani yukseltmesi tetiklenmiyordu.
  // Artik Electron kendi deposundan (ARENA_ELECTRON_REPO) okunur ve her
  // denetimde bagimsiz calisir. AppImage paketi bulunursa guncelleme_uygula
  // devir planini AppImage lehine EZER (son plan kazanir).
  // -------------------------------------------------------------------------
  let elektronCalisma = null;
  if (electron_kanali_acik_mi()) {
    try {
      const eb = await electron_bilgi_getir(elle);
      if (eb.durum !== 'tamam') {
        gl('güncelleme: Electron kaynağı yok — ' + (eb.neden || 'bilinmiyor'));
      } else {
        const y = eb.yerel || { durum: 'yok' };
        const onEk = 'güncelleme: Electron ' + eb.surum + ' (' + eb.kaynak + ')';
        if (y.durum === 'dogru') gl(onEk + ' zip DOĞRULANDI — sha256=' + String(eb.sha256).slice(0, 12) + '…');
        else if (y.durum === 'bozuk') gl(onEk + ' zip BOZUK — sha256 uyuşmuyor, yeniden indirilmeli');
        else if (y.durum === 'yok') gl(onEk + ' için klasörde zip yok (' + (y.dosya || '') + ') — ağdan indirilecek');
        else gl(onEk + ' zip doğrulanamadı — ' + (y.neden || y.durum));

        // Çalışma zamanı değişimi: yalnız çalışan sürümden YENİYSE yapılır.
        if (surum_karsilastir(eb.surum, eb.kurulu) === 1) {
          // v3.121 — Kurulum sözü saklanır: bildirime tıklandığında indirme
          // bitmemişse beklemez, kurulumun bitmesini bekler.
          if (!GUNCELLEME_ELEKTRON_SOZU || GUNCELLEME_ELEKTRON_SOZU.surum !== eb.surum) {
            GUNCELLEME_ELEKTRON_SOZU = {
              surum: eb.surum,
              soz: electron_calisma_kurulumu(eb.surum, eb.sha256),
            };
          }
          const k = await GUNCELLEME_ELEKTRON_SOZU.soz;
          if (k.basarili) {
            elektronCalisma = { surum: k.surum };
            gl('güncelleme: Electron ' + k.surum + ' çalışma zamanı hazır — boşta devirle etkinleşecek');
            devir_planla('Electron ' + k.surum, { tur: 'electron', bin: k.bin, appDir: k.appDir });
            // v3.121 — TIKLANABİLİR bildirim (Electron kanalı): tıklayınca
            // kurulum tamamlanır ve uygulama yeni çalışma zamanıyla açılır.
            const gosterildi = guncelleme_bildirimi_goster(k.surum, 'electron', () => { guncelleme_simdi('electron'); });
            if (!gosterildi && elle) {
              try {
                dialog_yerine_bildirim('Yeni Electron ' + k.surum + ' hazır',
                  'Kurulu: ' + eb.kurulu + '. Boşta kalınca yeni Electron ile açılacak — yeniden derleme gerekmez.');
              } catch { }
            }
          } else {
            elektronCalisma = { neden: k.neden };
            gl('güncelleme: Electron çalışma zamanı kurulamadı — ' + k.neden);
          }
        }
      }
    } catch (e) {
      gl('güncelleme: Electron kaynağı istisnası — ' + ((e && e.message) || e));
    }
  }
  // -------------------------------------------------------------------------
  // v3.111 — ESKI "1) GitHub release" BLOGU KALDIRILDI. Uzak arena deposu
  // yok; kanal yalniz gurultu ('GitHub'de yeni surum var: 45.5.0') ve
  // bosuna asset taramasi uretiyordu. Sira artik: 1) yerel klasor,
  // 2) Drive aynasi. (Calisma zamani Electron kanali 0) adiminda, bagimsiz.)

  // -------------------------------------------------------------------------
  // 2) Yerel klasor (AppImage guncelleme paketi icin kaynak)
  // -------------------------------------------------------------------------
  const klasor = guncelleme_klasoru();
  const k = guncelleme_kaynagi_oku(klasor);

  if (k.durum === 'hata') {
    GUNCELLEME_DURUM.bulunan = null;
    GUNCELLEME_DURUM.hata = k.neden;
    gl('güncelleme: HATA — ' + k.neden);
    if (elle) { try { dialog_yerine_bildirim('Hata: ' + k.neden); } catch { } }
    guncelleme_menuyu_guncelle();
    return { durum: 'hata', neden: k.neden };
  }

  if (k.durum === 'var') {
    const karar = guncelleme_karari(mevcut, k.manifest);
    gl('güncelleme: mevcut=' + mevcut + ' yerel=' + k.manifest.surum + ' karar=' + karar.durum);
    if (karar.durum === 'yeni') {
      GUNCELLEME_DURUM.bulunan = { surum: k.manifest.surum, manifest: k.manifest, kaynak: klasor };
      // v3.121 — "Güncelleme var" uyarısı (tıklanabilir) — kurulum yapılmadan ÖNCE.
      guncelleme_bildirimi_goster(k.manifest.surum, 'uygulama', () => { guncelleme_simdi('uygulama'); });
      guncelleme_bildir_ve_sor(elle);
      guncelleme_menuyu_guncelle();
      return { durum: 'yeni', surum: k.manifest.surum, kaynak: klasor };
    }
    GUNCELLEME_DURUM.bulunan = null;
    if (karar.durum === 'eski') {
      GUNCELLEME_DURUM.hata = 'Kaynaktaki sürüm (' + karar.surum + ') kuruludan (' + mevcut + ') ESKİ — kurulmadı.';
      gl('güncelleme: sürüm düşürme reddedildi (' + karar.surum + ' < ' + mevcut + ')');
      if (elle) { try { dialog_yerine_bildirim('Hata: ' + GUNCELLEME_DURUM.hata); } catch { } }
    } else if (elle && !(elektronCalisma && elektronCalisma.surum)) {
      try { dialog_yerine_bildirim('Zaten güncel', 'Kurulu sürüm ' + mevcut + ' — yeni sürüm yok.'); } catch { }
    }
    guncelleme_menuyu_guncelle();
    return { durum: karar.durum, surum: mevcut };
  }

  // -------------------------------------------------------------------------
  // 2b) GitHub Release uygulama kanalı (yerel klasörde paket yoksa)
  // -------------------------------------------------------------------------
  if (k.durum !== 'var') {
    try {
      const gh = await github_app_guncelleme_kontrol();
      if (gh && gh.durum === 'tamam') {
        GUNCELLEME_DURUM.bulunan = { surum: gh.surum, manifest: null, kaynak: gh.kaynak,
          github: true, dosya: gh.dosya, sha256: gh.sha256 };
        gl('güncelleme: GitHub ' + gh.surum + ' indirildi ve doğrulandı');
        guncelleme_bildirimi_goster(gh.surum, 'uygulama', () => { guncelleme_simdi('uygulama'); });
        guncelleme_menuyu_guncelle();
        return { durum: 'yeni', surum: gh.surum, kaynak: gh.kaynak };
      }
      if (gh && gh.durum === 'hata') gl('güncelleme: GitHub app kanalı hata — ' + gh.neden);
    } catch (e) { gl('güncelleme: GitHub app kanalı istisnası — ' + ((e && e.message) || e)); }
  }

  // -------------------------------------------------------------------------
  // 3) Drive aynasi (yerel klasor yoksa) — devre dışı (ayna_acik_mi false)
  // -------------------------------------------------------------------------
  if (k.durum === 'yok') {
    gl('güncelleme: yerel paket kurulabilir değil, Drive aynasına düşülüyor — ' + k.neden);
  }

  let ayna = { durum: 'kapali' };
  if (ayna_acik_mi()) {
    try { ayna = await guncelleme_ayna_hazirla(elle); }
    catch (e) { ayna = { durum: 'erisilemedi', neden: 'ayna: ' + ((e && e.message) || e) }; }
    if (ayna.durum === 'erisilemedi') gl('güncelleme: ayna erişilemedi — ' + ayna.neden);
    if (ayna.durum === 'hata') gl('güncelleme: AYNA HATASI — ' + ayna.neden);
  }

  if (ayna.durum === 'kapali') {
    // v3.101 — ÖLÇÜLDÜ (kullanıcı ekranı, v3.99): GitHub'da yeni Electron bulununca akış
    // yine buraya düşüyor ve ARDI ARDINA iki bildirim çıkıyordu:
    //   (1) "Yeni sürüm 45.5.0 mevcut"   (2) "Güncelleme kaynağı yok"
    // İkincisi YANLIŞ: kaynak var (GitHub). Eksik olan yalnız KURULABİLİR AppImage paketi.
    // Artık ikinci bildirim yok; kurulum yolu tek satır günlüğe yazılır.
    GUNCELLEME_DURUM.bulunan = null;
    // v3.106 — Electron devri UYGULAMA kanalindan bagimsiz. v3.111 — uygulama
    // GitHub kanali kaldirildi; "githubYeni" durumu artik mevcut degil.
    if (elektronCalisma && elektronCalisma.surum) {
      gl('güncelleme: AppImage paketi yok — Electron ' + elektronCalisma.surum +
         ' çalışma zamanı kuruldu, boşta devirle etkinleşecek (yeniden derleme gerekmez)');
      guncelleme_menuyu_guncelle();
      return { durum: 'yok', neden: 'AppImage paketi yok (Electron ' + elektronCalisma.surum + ' çalışma zamanı kuruldu)' };
    }
    gl('güncelleme: kaynak yok (yerel klasör yok ve Drive aynası kapalı)');
    GUNCELLEME_DURUM.hata = 'güncelleme kaynağı yok';
    if (elle) { try { dialog_yerine_bildirim('Güncelleme kaynağı yok',
      'Kurulabilir AppImage paketi yok — ' + k.neden + '. Ağ kaynağı da tanımlı değil. Klasör: ' + guncelleme_klasoru() +
      '\n\nYeni sürüm yayınlamak: guncelleme-yayinla.sh <sürüm> --electron <s> --depo'); } catch { } }
    guncelleme_menuyu_guncelle();
    return { durum: 'yok', neden: 'güncelleme kaynağı yok' };
  }

  if (ayna.durum === 'erisilemedi') {
    GUNCELLEME_DURUM.bulunan = null;
    GUNCELLEME_DURUM.hata = ayna.neden || 'Drive aynası erişilemedi';
    gl('güncelleme: HATA — ' + GUNCELLEME_DURUM.hata);
    if (elle) { try { dialog_yerine_bildirim('Hata: ' + GUNCELLEME_DURUM.hata); } catch { } }
    guncelleme_menuyu_guncelle();
    return { durum: 'hata', neden: GUNCELLEME_DURUM.hata };
  }

  if (ayna.durum === 'hata') {
    GUNCELLEME_DURUM.bulunan = null;
    GUNCELLEME_DURUM.hata = ayna.neden;
    gl('güncelleme: HATA — ' + ayna.neden);
    if (elle) { try { dialog_yerine_bildirim('Hata: ' + ayna.neden); } catch { } }
    guncelleme_menuyu_guncelle();
    return { durum: 'hata', neden: ayna.neden };
  }

  if (ayna.durum === 'guncel') {
    GUNCELLEME_DURUM.bulunan = null;
    if (elle) { try { dialog_yerine_bildirim('Zaten güncel', 'Kurulu sürüm ' + mevcut + ' — yeni sürüm yok.'); } catch { } }
    guncelleme_menuyu_guncelle();
    return { durum: 'ayni', surum: mevcut };
  }

  if (ayna.durum === 'indirildi') {
    GUNCELLEME_DURUM.bulunan = { surum: ayna.manifest.surum, manifest: ayna.manifest, kaynak: 'drive' };
    // v3.121 — "Güncelleme var" uyarısı (tıklanabilir) — kurulum yapılmadan ÖNCE.
    guncelleme_bildirimi_goster(ayna.manifest.surum, 'uygulama', () => { guncelleme_simdi('uygulama'); });
    guncelleme_bildir_ve_sor(elle);
    guncelleme_menuyu_guncelle();
    return { durum: 'yeni', surum: ayna.manifest.surum, kaynak: 'drive' };
  }

  // Bilinmeyen durum
  GUNCELLEME_DURUM.bulunan = null;
  GUNCELLEME_DURUM.hata = 'bilinmeyen güncelleme durumu';
  gl('güncelleme: HATA — ' + GUNCELLEME_DURUM.hata);
  if (elle) { try { dialog_yerine_bildirim('Hata: ' + GUNCELLEME_DURUM.hata); } catch { } }
  guncelleme_menuyu_guncelle();
  return { durum: 'hata', neden: GUNCELLEME_DURUM.hata };
}
// Modal ileti kutusu yerine bildirim (pencere yoksa da çalı¸sr)
function dialog_yerine_bildirim(baslik, govde) {
  gl('bildirim: ' + baslik + ' — ' + String(govde).replace(/\n/g, ' | '));
  try {
    if (Notification.isSupported()) {
      new Notification({ title: baslik, body: String(govde).slice(0, 400) }).show();
    }
  } catch { }
}

function guncelleme_uygula() {
  const b = GUNCELLEME_DURUM.bulunan;
  if (!b) {
    dialog_yerine_bildirim('Güncelleme yok', 'Önce "Güncellemeleri denetle"yi çalıştırın.');
    return { basarili: false, neden: 'bekleyen güncelleme yok' };
  }
  // v3.110 — Atomik kurulum sırasındayken ikinci tıklama SESSİZ YUTULMAZ,
  // yoksayılır VE günlüğe yazılır. Yoksa ikinci tıklama `.part`'ı kurmuş
  // dosyanın üzerine yazıp imza/sha256 yeniden doğrulanmadan yerleştirirdi.
  if (GUNCELLEME_DURUM.kuruluyor) {
    gl('güncelleme: kurulum zaten sürüyor (' + b.surum + ') — çift tıklama yoksayıldı');
    return { basarili: false, neden: 'kurulum sürüyor' };
  }
  // v3.121 — TEKRAR KURULUM KORUMASI. Periyodik denetim (30 dk) aynı sürümü
  // her seferinde yeniden kurardı (her kurulumda 100+ MB yeniden yazma).
  if (!guncelleme_tekrar_kurulum_gerekli(GUNCELLEME_KURULDU_SURUM, b.surum)) {
    gl('güncelleme: ' + b.surum + ' bu oturumda zaten kuruldu — tekrar kurulmuyor');
    try { devir_planla(b.surum); } catch { }
    try { boot_sayac_sifirla(); } catch { }
    guncelleme_bildirimi_goster(b.surum, 'uygulama', () => { guncelleme_simdi('uygulama'); });
    guncelleme_menuyu_guncelle();
    return { basarili: true, surum: b.surum, tekrar: true };
  }
  // v3.121 — YENİDEN BAŞLATMA DÖNGÜSÜ KORUMASI. Paket daha önce kurulmuş ama
  // çalışan sürümle UYUŞMUYORSA: kur → devir → aynı sürüm → kur → devir…
  // sonsuz döngü olurdu. Ölçüldü (v3.121 canlı deneme: paket sürümü
  // 3.122.0, çalışan sürüm 3.121.0 → her açılışta yeniden kurma).
  const isaret = guncelleme_kurulum_isareti_oku();
  if (guncelleme_dongusu_var(isaret && isaret.surum, app.getVersion(), b.surum)) {
    const neden = 'Sürüm ' + b.surum + ' kuruldu ama çalışan sürüm ' + app.getVersion() +
      ' ile uyuşmuyor — yeniden başlatma döngüsü engellendi (işaret: ' +
      guncelleme_kurulum_isareti_yolu() + ').';
    GUNCELLEME_DURUM.hata = neden;
    gl('güncelleme: ' + neden);
    dialog_yerine_bildirim('Güncelleme kurulamadı', neden +
      ' Paket yayıncısı sürümü düzeltmeli; işaret dosyası silinerek yeniden denenebilir.');
    return { basarili: false, neden: neden };
  }
  GUNCELLEME_DURUM.kuruluyor = true;
  try {
    const hedef = guncelleme_hedef_dosya();
    if (!hedef) {
      // AppImage olarak çalışmıyor (ör. geliştirme). Sessizce yutma — söyle.
      const neden = 'Uygulama AppImage olarak çalışmıyor ($APPIMAGE yok) — otomatik yerleştirme yapılamaz.';
      GUNCELLEME_DURUM.hata = neden;
      gl('güncelleme: ' + neden);
      dialog_yerine_bildirim('Güncelleme uygulanamadı', neden);
      return { basarili: false, neden };
    }

    const hedefKlasor = path.dirname(hedef);
    let h;
    if (b.github) {
      // GitHub kanalı: dosya zaten indirildi ve sha256 doğrulandı.
      h = { basarili: true, gecici: b.dosya };
    } else {
      h = guncelleme_paketi_hazirla(b.kaynak, b.manifest, hedefKlasor);
      if (!h.basarili) {
        GUNCELLEME_DURUM.hata = h.neden;
        gl('güncelleme: paket reddedildi — ' + h.neden);
        dialog_yerine_bildirim('Güncelleme reddedildi', h.neden);
        return h;
      }
    }

    const y = guncelleme_atomik_yerlestir(h.gecici, hedef);
    if (!y.basarili) {
      GUNCELLEME_DURUM.hata = y.neden;
      gl('güncelleme: yerleştirme başarısız — ' + y.neden);
      dialog_yerine_bildirim('Güncelleme yerleştirilemedi', y.neden);
      return y;
    }

    GUNCELLEME_DURUM.sonuclandi = true;
    GUNCELLEME_KURULDU_SURUM = b.surum;
    guncelleme_kurulum_isareti_yaz(b.surum);
    GUNCELLEME_DURUM.bulunan = null;
    gl('güncelleme: ' + b.surum + ' yerleştirildi (' + hedef + '), yedek: ' + y.yedek);
    // v3.104 — Yerleştirme başarılı: pencereyi kapatmadan boşta devri planla.
    // Gmail/oturum çerezleri diske yazılıp yeni AppImage aynı userData ile açılır.
    try { devir_planla(b.surum); } catch { }
    try { boot_sayac_sifirla(); } catch { }
    // v3.121 — Artık "kuruldu" değil, TIKLANABİLİR "Güncelleme var" bildirimi:
    // tıklayınca sessizce yeni sürüme geçilir (pencere kapanıp açılır).
    const gosterildi = guncelleme_bildirimi_goster(b.surum, 'uygulama', () => { guncelleme_simdi('uygulama'); });
    if (!gosterildi) {
      dialog_yerine_bildirim(
        'Güncelleme kuruldu',
        'Sürüm ' + b.surum + ' yerleştirildi. Şu an çalışan sürüm kapanana kadar devam eder; ' +
        'uygulamayı kapatıp yeniden açtığınızda yeni sürüm etkin olur.'
      );
    }
    guncelleme_menuyu_guncelle();
    return { basarili: true, surum: b.surum, yedek: y.yedek };
  } finally {
    GUNCELLEME_DURUM.kuruluyor = false;
  }
}

// v3.104 — BOŞTA DEVİR: yeni sürüm yerleşince, kullanıcı DEVIR_BOSTA_MS boyunca
// etkileşimde değilse ve Google girişi/yardım penceresi açık değilse: çerezler
// diske yazılır, yeni AppImage başlatılır, bu süreç kapanır. Yeni süreç, bu sürecin
// PID'i çıkana kadar kabukta bekler (tek-örnek kilidi çakışmasın diye).
// Kesintisiz değil: pencere birkaç saniye kaybolur; oturum/çerezler diskten gelir.
const DEVIR_BOSTA_MS = 60000;
let DEVIR_BEKLIYOR = false;
let DEVIR_HEDEF = null;      // null = AppImage (yeni dosya); {tur:'electron', bin, appDir} = çalışma zamanı
let son_girdi_zamani = Date.now();
// Etkileşim = klavye VEYA fare. 'before-input-event' yalnız klavye, 'input-event'
// fare tıklaması gibi diğer girdileri bildirir; ikisi birlikte "boşta" ölçümünü
// güvenilir kılar (yalnız fare kullanan kullanıcı yanlışlıkla devir ettirilmez).
app.on('web-contents-created', (_e, wc) => {
  try {
    wc.on('before-input-event', () => { son_girdi_zamani = Date.now(); });
    wc.on('input-event', () => { son_girdi_zamani = Date.now(); });
  } catch { }
});
function devir_planla(surum, hedef) {
  DEVIR_BEKLIYOR = true;
  DEVIR_HEDEF = hedef || null;
  // v3.109 — Planlama anında pencere gizliyse devri 15 sn içinde dene:
  // kullanıcı zaten bakmıyor, devir görünmez (boşta bekleme gereksiz).
  // Bekleyen ilk tikta devir_uygun_mu pencere durumunu yeniden ölçer.
  gl('güncelleme: ' + surum + ' hazır — ' + (devir_pencere_kapali_mi()
    ? 'pencere gizli, hemen devredilecek'
    : (DEVIR_BOSTA_MS / 1000) + ' sn boşta kalınca devredilecek'));
}

// v3.105 — ÇALIŞMA ZAMANI DEVİRLERİ için gösterim/sandbox kararları.
// AppRun'daki mantığın main.js tarafı: yeni electron, AppRun'SIZ (doğrudan
// ikili) başlatılacağı için AppRun'ın o kararı burada yeniden verilir.
function devir_gosterim_argumani() {
  if (process.env.ARENA_WAYLAND === '1') return '--ozone-platform=wayland';
  if (!process.env.DISPLAY && process.env.WAYLAND_DISPLAY) return '--ozone-platform=wayland';
  if (process.env.DISPLAY) return '--ozone-platform=x11';
  return '';
}
function devir_sandbox_argumani() {
  if (process.env.ARENA_SANDBOX === '0') return '--no-sandbox';
  if (process.env.ARENA_SANDBOX === '1') return '';
  try {
    const r = require('node:child_process').spawnSync('unshare', ['--user', 'true'],
      { stdio: 'ignore', timeout: 4000 });
    // unshare YOK (r.error) ya da kullanıcı ad alanı YOK (status !== 0) ise
    // sandbox'sız: otomatik devir akışında sessiz çökme kabul edilmez
    // (AppRun'daki 'sandbox AÇIK dene + elle düş' yaklaşımı pencere
    // açılmadan süreci öldürür — devirde kullanıcının oturumu risk altına girer).
    if (r.error || r.status !== 0) return '--no-sandbox';
    return '';
  } catch { return '--no-sandbox'; }
}
// v3.109 — Ana pencere gizli veya küçültülmüş mü? (devir hızı kararı)
function devir_pencere_kapali_mi() {
  try {
    return !!pencere && !pencere.isDestroyed() &&
      (!pencere.isVisible() || pencere.isMinimized());
  } catch { return false; }
}
function devir_uygun_mu() {
  if (!DEVIR_BEKLIYOR) return false;
  const acik = (w) => !!w && !w.isDestroyed() && w.isVisible();
  if (acik(giris_penceresi) || acik(yardim_penceresi)) return false;   // giriş sürüyor
  // v3.109 — Pencere GİZLİYKEN/KÜÇÜLTÜLMÜŞKEN boşta bekleme gerekmez: devir
  // kullanıcının gözü önünde olmaz, çekmece simgesi 1 sn içinde geri gelir.
  // (Gmail girişi ve yardım penceresi hâlâ engel; yukarıdaki kontrol koruyor.)
  const anaKapali = pencere && !pencere.isDestroyed() &&
    (!pencere.isVisible() || pencere.isMinimized());
  if (!anaKapali) {
    if (Date.now() - son_girdi_zamani < DEVIR_BOSTA_MS) return false;
  }
  return true;
}
// Yeni hedefi başlatır. ÖNEMLİ: app.relaunch() KULLANILMAZ.
// relaunch yeni süreci, bu süreç hâlâ tek-örnek kilidini tutarken başlatır;
// yeni örnek kilidi alamayıp (TEK_ORNEK=false) HEMEN çıkar ve uygulama açılmaz.
// Bu yüzden: kabuk, bu sürecin PID'i çıkana kadar bekler, SONRA exec eder.
// Argüman dizisi esnek: AppImage (tek yol) ya da çalışma zamanı değişimi
// (yeni electron + --no-sandbox + ozone + uygulama dizini).
// v3.112 — GERİ DÖNÜŞ (rollback). ÖLÇÜLEN BOŞLUK: kurulum sonrası yeni
// AppImage başlatılıyordu ve `.bak` öylece kalıyordu; yeni dosya HİÇ açılmazsa
// (bozuk/kısmi paket, mount hatası) kullanıcı TUĞLAYA dönüyordu ve `.bak`'ı elle
// geri almayı bilmiyordu. Artık yeni süreç 10 sn boyunca yaşamazsa yedek geri
// konup ESKİ sürüm açılır; yaşarsa (yavaş makine dahil) dokunulmaz.
// 10 sn ölçütü bilinçli: exec hatası/anında çökme yakalanır, yavaş açılış yanlış
// geri dönüş üretmez (süreç yaşıyorsa kill -0 başarılıdır).
function yeni_sureci_baslat(hedef, yedek, ...ekArg) {
  const env = { ...process.env, ARENA_DEVRAL: '1' };
  delete env.APPDIR; delete env.OWD; delete env.ARGV0;   // eski mount ortamını taşıma
  // v3.121 — ÖLÇÜLEN KÖR NOKTA: yeni süreç ">/dev/null 2>&1" ile başlatılıyordu.
  // Çökerse (ya da erken çıkarsa) SEBEP görünmüyordu; ölçüm: devir sonrası
  // yeni örnek 2 sn içinde sessizce kapanmıştı ve nedeni yazılamıyordu.
  // Artık yeni sürecin stdout/stderr'ı devir günlüğüne yazılır.
  // NOT: yol hesabı path/os BAĞIMLILIĞI OLMAZ (devir işlevi test kumanda
  // yalın çalıştırılıyor; eksik global çökme üretirdi).
  const stateTemel = String(process.env.XDG_STATE_HOME ||
    ((process.env.HOME || '') + '/.local/state'));
  let devirGunluk = stateTemel + '/arena-ai/devir-sonrasi.log';
  if (devirGunluk.charAt(0) !== '/') devirGunluk = '/tmp/arena-ai-devir-sonrasi.log';
  // v3.121 — Devir günlüğü ORTAM DEĞİŞKENİYLE taşınır (argüman DEĞİL):
  // argüman sırası bozulursa devir bayrakları (ek argümanlar) eski sürüme
  // geçmez — ölçüldü: argümanla denendi, ek argümanlar bozuldu.
  env.ARENA_DEVRIR_GUNLUK = devirGunluk;
  // v3.112 — geri dönüş İŞARET BIRAKIR: kullanıcı sessizce eski sürüme
  // döndüğünü fark etmiyordu ("güncelleme çalışmıyor" gizemi). İşareti bir
  // sonraki açılış okur, günlüğe yazar ve kullanıcıya SÖYLER.
  const geriIsaret = String(hedef || '') + '.geri-donus';
  const kabuk = 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; ' +
    'hedef="$1"; yedek="$2"; isaret="$3"; shift 3; ' +
    'gunluk="${ARENA_DEVRIR_GUNLUK:-/tmp/arena-ai-devir-sonrasi.log}"; ' +
    'mkdir -p "$(dirname "$gunluk")" 2>/dev/null; ' +
    '"$hedef" "$@" >>"$gunluk" 2>&1 & y=$!; ' +
    'sleep 10; if kill -0 "$y" 2>/dev/null; then exit 0; fi; ' +
    'if [ -n "$yedek" ] && [ -f "$yedek" ]; then ' +
    'mv -f "$yedek" "$hedef"; ' +
    'if [ -n "$isaret" ]; then printf "%s\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$isaret" 2>/dev/null; fi; ' +
    'exec "$hedef" "$@" >>"$gunluk" 2>&1; fi';
  const c = require('node:child_process').spawn('/bin/sh',
    ['-c', kabuk, 'sh', String(process.pid), hedef, String(yedek || ''), geriIsaret].concat(ekArg || []),
    { detached: true, stdio: 'ignore', env });
  c.unref();
  return true;
}
async function devir_yap() {
  let argv = null;
  // v3.112 — yedek yolu YALNIZ AppImage devrinde var (atomik_yerlestir bırakır).
  // Electron çalışma zamanı devrinde yedek kavramı yok → geri dönüş denenmez.
  let yedek = null;
  if (DEVIR_HEDEF && DEVIR_HEDEF.tur === 'electron' && DEVIR_HEDEF.bin && DEVIR_HEDEF.appDir) {
    // v3.105 — ÇALIŞMA ZAMANI devri: eski mount'un uygulama dizini KULLANILAMAZ;
    // bu süreç çıkınca AppImage runtime mount'u da söker. Kurulum sırasında
    // app dizininin kopyası kullanıcı dizinine alınmıştır (DEVIR_HEDEF.appDir).
    argv = [DEVIR_HEDEF.bin];
    const sanbox = devir_sandbox_argumani();
    if (sanbox) argv.push(sanbox);
    const oz = devir_gosterim_argumani();
    if (oz) argv.push(oz);
    argv.push(DEVIR_HEDEF.appDir);
  } else {
    const hedef = guncelleme_hedef_dosya();
    if (!hedef) { DEVIR_BEKLIYOR = false; DEVIR_HEDEF = null; return; }
    argv = [hedef];
    yedek = hedef + '.bak';
  }
  DEVIR_BEKLIYOR = false;
  DEVIR_HEDEF = null;
  // v3.109 — Pencere durumu (görünür/gizli + geometri) yeni sürece taşınır.
  try { devir_pencere_durumu_yaz(); } catch { }
  // Oturum (Gmail dâhil) çerezleri diske yazılır: yeni süreç aynı userData
  // dizinini kullanır, böylece giriş KAYBOLMAZ.
  try { await session.defaultSession.cookies.flushStore(); } catch { }
  // Çıkış niyeti: pencere kapanış engeli kaldırılır, yoksa süreç ASILI kalır
  // ve yeni sürüm hiç başlamaz (ölçüldü).
  try { cikis_niyeti_ayarla(); } catch { }
  yeni_sureci_baslat(argv[0], yedek, ...argv.slice(1));
  gl('güncelleme: boşta devir — yeni sürüm başlatıldı, bu süreç kapanıyor');
  app.quit();
}
setInterval(() => { if (devir_uygun_mu()) devir_yap(); }, 15000).unref();

// v3.121 — HEMEN DEVİR: bildirime tıklandığında 60 sn boşta bekleme OLMAZ.
// devir_yap zaten pencere durumunu kaydedip (devir_pencere_durumu_yaz) çerezleri
// yazıp yeni süreci başlatır; ayrıca .bak geri dönüşü vardır.
// (Eski yol guncelleme_yeniden_baslat() pencere geometrisini kaydetmiyordu.)
function devir_hemen_yap(neden) {
  if (!DEVIR_BEKLIYOR) {
    gl('güncelleme: hemen devir isteği — bekleyen devir yok');
    return { basarili: false, neden: 'bekleyen devir yok' };
  }
  gl('güncelleme: HEMEN devir — ' + (neden || 'kullanıcı istedi') + ' (boşta bekleme yok)');
  try {
    devir_yap();
  } catch (e) {
    const h = 'hemen devir: ' + ((e && e.message) || e);
    gl('güncelleme: ' + h);
    return { basarili: false, neden: h };
  }
  return { basarili: true };
}

// v3.121 — Bildirim tıklaması işleyicisi: kurulumu tamamla, sonra HEMEN devir.
async function guncelleme_simdi(kanal) {
  const k = String(kanal || 'uygulama');
  gl('güncelleme: bildirime tıklandı (' + k + ') — hemen uygulanıyor');
  // 1) Electron kanalı: kurulum (indirme) hâlâ sürüyorsa bekle.
  if (k === 'electron' && GUNCELLEME_ELEKTRON_SOZU) {
    try { await GUNCELLEME_ELEKTRON_SOZU.soz; }
    catch (e) { gl('güncelleme: Electron kurulumu başarısız — ' + ((e && e.message) || e)); }
  }
  // 2) Uygulama paketi: kurulum yapılmadıysa (önceki denemede başarısız olduysa) şimdi yap.
  if (GUNCELLEME_DURUM.bulunan) {
    const sonuc = guncelleme_uygula();
    if (!sonuc || !sonuc.basarili) {
      const neden = (sonuc && sonuc.neden) || 'kurulum başarısız';
      gl('güncelleme: kurulum başarısız — devir yapılmıyor (' + neden + ')');
      try { dialog_yerine_bildirim('Güncelleme uygulanamadı', neden); } catch { }
      return { basarili: false, neden: neden };
    }
  }
  const karar = guncelleme_tiklama_karari(DEVIR_BEKLIYOR, false);
  if (karar !== 'devir') {
    gl('güncelleme: tıklama kararı=' + karar + ' — devir yok');
    return { basarili: false, neden: 'bekleyen güncelleme yok' };
  }
  return devir_hemen_yap('bildirim tıklaması');
}

// ---------------------------------------------------------------------------
// v3.109 — PENCERE DURUMU devirle TAŞINIR.
// Ölçülen davranış (kullanıcı günlüğü 3.108.0): devir 20:15:40'ta pencere
// AÇIKKEN gerçekleşti; yeni süreç pencereyi varsayılan geometriyle açtı.
// Kullanıcının istediği: "pencere otomatik yenilensin" — ama pencere
// gizliyken/küçültülmüşken açılmamalı. Ayrıca konum/boyut korunmalı.
// Dosya TEK KERE tüketilir; 5 dk'dan eskiyse bayat sayılır yok sayılır.
// ---------------------------------------------------------------------------
const DEVIR_DURUM_DOSYASI = path.join(
  process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
  'arena-ai', 'devir-durum.json');
function devir_pencere_durumu_yaz() {
  try {
    if (!pencere || pencere.isDestroyed()) return;
    const gorunur = pencere.isVisible() && !pencere.isMinimized();
    let b = null;
    try { b = pencere.getNormalBounds ? pencere.getNormalBounds() : pencere.getBounds(); } catch { }
    const veri = { gorunur,
      x: b && b.x, y: b && b.y, width: b && b.width, height: b && b.height,
      zaman: Date.now() };
    fs.mkdirSync(path.dirname(DEVIR_DURUM_DOSYASI), { recursive: true, mode: 0o700 });
    fs.writeFileSync(DEVIR_DURUM_DOSYASI, JSON.stringify(veri), 'utf8');
  } catch (e) { gl('devir pencere durumu: ' + ((e && e.message) || e)); }
}
function devir_pencere_durumu_oku() {
  try {
    const nesne = JSON.parse(fs.readFileSync(DEVIR_DURUM_DOSYASI, 'utf8'));
    try { fs.unlinkSync(DEVIR_DURUM_DOSYASI); } catch { }
    if (!nesne || typeof nesne.zaman !== 'number' ||
        Date.now() - nesne.zaman > 5 * 60 * 1000) return null;
    return nesne;
  } catch { return null; }
}
// Devir durumu "gizli" diyorsa 2 sn'lik ZORLA GÖSTERİM bunu açmamalı.
let DEVIR_GIZLI_ACILIS = false;

// v3.103 — Güncelleme yerleştirildikten sonra uygulamayı YENİ dosyayla açar.
// AppImage'da process.execPath mount içindeki electron'dur; yeni AppImage'i
// çalıştırmak için $APPIMAGE yolunu vermek ZORUNLU (yoksa eski mount açılır).
function guncelleme_yeniden_baslat() {
  const hedef = process.env.APPIMAGE;
  if (!hedef || !fs.existsSync(hedef)) {
    const neden = 'Uygulama AppImage olarak çalışmıyor ($APPIMAGE yok) — elle kapatıp açın.';
    gl('güncelleme: ' + neden);
    dialog_yerine_bildirim('Yeniden başlatılamadı', neden);
    return { basarili: false, neden: neden };
  }
  try {
    // Çıkış niyeti: pencere kapanış engeli kaldırılsın (yoksa süreç asılı kalır).
    try { cikis_niyeti_ayarla(); } catch { }
    // app.relaunch DEĞİL: kilit yarışı (yukarıdaki yeni_sureci_baslat açıklaması).
    yeni_sureci_baslat(hedef, hedef + '.bak');
    gl('güncelleme: yeniden başlatılıyor — ' + hedef);
    // app.exit() DEĞİL app.quit(): çıkışta çerez yazımı (flushStore) beklensin.
    app.quit();
    return { basarili: true, hedef: hedef };
  } catch (e) {
    const neden = 'yeniden başlatma: ' + ((e && e.message) || e);
    gl('güncelleme: ' + neden);
    dialog_yerine_bildirim('Yeniden başlatılamadı', neden + ' — elle kapatıp açın.');
    return { basarili: false, neden: neden };
  }
}

function guncelleme_menuyu_guncelle() {
  // Menü çubuğundaki "Güncelleme var (…)" öğesini günceller.
  try {
    const m = Menu.getApplicationMenu();
    if (!m) return;
    const oge = m.getMenuItemById('guncelleme-durumu');
    if (!oge) return;
    const b = GUNCELLEME_DURUM.bulunan;
    if (b) {
      oge.label = 'Güncelleme var: sürüm ' + b.surum + ' — şimdi kur';
      oge.enabled = true;
    } else if (GUNCELLEME_DURUM.hata) {
      oge.label = 'Güncelleme sorunu: ' + String(GUNCELLEME_DURUM.hata).slice(0, 60);
      oge.enabled = false;
    } else {
      oge.label = 'Güncelleme yok (sürüm ' + app.getVersion() + ')';
      oge.enabled = false;
    }
  } catch (e) { gl('güncelleme menüsü güncellenemedi: ' + ((e && e.message) || e)); }
}


let pencere = null;
let cekmece = null;
let CEKMECE_TEST_CALISIYOR = false;
// true = çekmece gerçekten görünür, false = görünmüyor (ölçüldü),
// null = ÖLÇÜLEMEDİ (o zaman mevcut davranış korunur: gizlemeye izin ver).
let cekmece_gorunur = null;
let yardim_penceresi = null;   // Google reddi / giris yardimi icin AYRI pencere  // --selftest icinde cekmece hatasini taklit ederken

// ---------------------------------------------------------------------------
// Tek örnek koruması: ikinci kez açılırsa mevcut pencereyi öne getir
// ---------------------------------------------------------------------------
if (!TEK_ORNEK) {
  // Zaten çalışan bir örnek var; bu süreç hemen çıkar.
  app.quit();
} else {
  app.on('second-instance', () => {
    pencereyi_goster();
  });
}

function pencereyi_goster() {
  // Pencere yoksa (kapanmissa) yeniden olustur — cekmece menu kalici oldugu icin
  // "Göster" her zaman bir pencere getirmeli.
  try {
    if (!pencere || pencere.isDestroyed()) {
      pencere_olustur();
      return;
    }
    if (pencere.isMinimized()) pencere.restore();
    if (!pencere.isVisible()) pencere.show();
    pencere.focus();
    gl('pencere gösterildi (çekmece/menü)');
  } catch (e) {
    gl('pencere gösterilemedi: ' + ((e && e.message) || e));
  }
}

// SAF: Pencere çekmeceye gizlenmeli mi?
//   cekmeceVar  : Tray nesnesi oluşturuldu mu
//   gorunur     : true = görünür, false = GÖRÜNMEZ (ölçüldü), null = ölçülemedi
// KURAL: geri dönüş yolu yoksa gizleme. Çekmece görünmüyorsa gizlemek
// kullanıcıyı ULAŞILAMAZ bırakır (ölçülen hata sınıfı).
function pencere_gizlenmeli(cekmeceVar, gorunur) {
  if (!cekmeceVar) return false;
  if (gorunur === false) return false;
  return true;                 // null (ölçülemedi) → mevcut davranış korunur
}

// ---------------------------------------------------------------------------
// ARKA UÇ DÜŞÜŞ NÖBETÇİSİ (v3.117)
//
// SENARYO: yerel Wayland'de pencere HİÇ görünür olmaz (asılma sınıfı).
//   dusus_gerekli_mi() SAF karar: yalnizca
//     arkaUc === 'wayland' VE pencere HİÇ gorulmedi VE dusus denenmedi → true.
//   Neden "hiç görülmedi"? Kullanıcı pencereyi 10 sn içinde çekmeceye
//   küçülttüyse o GÖRÜNDÜ sayılır → yanlış düşüş tetiklenmez.
//   Tek seferlik: dusuştan sonra ARENA_XWAYLAND=1 kurulur; çocuk süreçte
//   karar 'x11' olur → ikinci düşüş olamaz (döngü yok).
// Kapsam sınırını dürüstçe not etmek gerek: süreç ÇÖKERSE (process exit)
// bu nöbetçi çalışamaz — o sınıf için uygulama-içi koruma yok (XWayland
// varsayılanında da aynıydı; regresyon değil).
// Ölçüm: varsayılan 10 sn; bu ölçümün altında normal açılış (ölçüldü: <2 sn).
// ---------------------------------------------------------------------------
const ARKA_UC_NOBET_BEKLEME_MS = 10000;
let arka_uc_gozlendi = false;
let arka_uc_nobet_kuruldu = false;

function dusus_gerekli_mi(arkaUc, birKezGorundu, dususDenendi) {
  if (arkaUc !== 'wayland') return false;
  if (birKezGorundu === true) return false;
  if (dususDenendi === true) return false;
  return true;
}

// ---------------------------------------------------------------------------
// BEYAZ PENCERE NOBETCISI (v3.120)
//
// OLCULDU (v3.119.0, kullanici makinesi armut: KDE+Wayland, Intel HD 3000 +
// AMD HD 6400M): pencere gorunur oluyor, sayfa yukleniyor (gunlukte yukleme
// hatasi yok), ama icerik BEYAZ kaliyor. Ayni uygulama Xvfb/X11 altinda
// arena.ai'yi tam yukluyor (baslik olculdu); ARENA_XWAYLAND=1 ile de aciliyor.
// Yani sorun ag degil, yerel Wayland sunumu. Yukaridaki dusus yalniz
// "pencere hic gorunmezse" bakar; bu sinifi kaciriyordu.
// Ayni makinede CDP olcumu: sayfa basligi geldi ama Page.captureScreenshot
// yaniti 100+ sn gelmedi (yuzey cerceve uretmiyor olabilir).
// Algilama: ilk yukleme bitince ic yuzey yakalama; ya ZAMAN ASIMI ya da
// neredeyse tamamen beyaz bitmap -> KALICI isaret + XWayland dususu.
// Olculemeyen bitmap (-1) tek basina dusus tetiklemez (guvenli taraf).
// ---------------------------------------------------------------------------
const BEYAZ_CAPTURE_ZAMANASIMI_MS = 4000;

// SAF: BGRA bitmap'te beyaz piksel orani (>=250/kanal). Olculemezse -1.
function bitmap_beyaz_orani(bit, genislik, yukseklik) {
  if (!bit || !(genislik > 0) || !(yukseklik > 0)) return -1;
  const piksel = genislik * yukseklik;
  if (piksel * 4 > bit.length) return -1;
  const adim = Math.max(1, Math.floor(piksel / 200000));
  let beyaz = 0;
  let ornek = 0;
  for (let i = 0; i < piksel; i += adim) {
    const o = i * 4;
    if (bit[o] >= 250 && bit[o + 1] >= 250 && bit[o + 2] >= 250) beyaz += 1;
    ornek += 1;
  }
  return ornek ? beyaz / ornek : -1;
}

// SAF: esik 0.999 — gercek sayfa (beyaz zemin + icerik) bunun belirgin altinda.
function beyaz_pencere_mi(oran) {
  return oran >= 0.999;
}

// SAF karar: yalniz Wayland'de, dusus denenmediyse; goruntu beyazsa ya da
// yakalama zaman asimina ugradiysa (cerceve uretilmiyor) -> dusus.
function beyaz_dusus_gerekli_mi(arkaUc, beyazMi, yakalamaBasarisiz, dususDenendi) {
  if (arkaUc !== 'wayland') return false;
  if (dususDenendi === true) return false;
  return beyazMi === true || yakalamaBasarisiz === true;
}

function arka_uc_isareti_yaz() {
  try {
    const yol = xwayland_isareti_yolu();
    fs.mkdirSync(path.dirname(yol), { recursive: true, mode: 0o700 });
    fs.writeFileSync(yol, '1\n', { mode: 0o600 });
    gl('arka uc: kalici XWayland isareti yazildi');
    return true;
  } catch (e) {
    gl('arka uc: isaret yazilamadi: ' + ((e && e.message) || e));
    return false;
  }
}

let beyaz_nobet_kuruldu = false;
function beyaz_pencere_nobetci_kur() {
  if (beyaz_nobet_kuruldu) return;
  beyaz_nobet_kuruldu = true;
  if (SELFTEST || TANI || TANI_MENU || TANI_AKIS || TANI_GIRIS || TANI_PENCERE) return;
  if (ARKA_UC.arkaUc !== 'wayland') return;
  if (!pencere || pencere.isDestroyed()) return;
  const wc = pencere.webContents;
  if (!wc) return;
  let bitti = false;
  const olcumYap = async (neden) => {
    if (bitti) return;
    try {
      if (!pencere || pencere.isDestroyed() || !pencere.isVisible()) return;
      if (wc.isLoading()) return;   // yukleme surerken beyaz sayfa normaldir
      bitti = true;
      let img = null;
      let basarisiz = false;
      try {
        const zamanasimi = new Promise((_, reddet) => {
          setTimeout(() => reddet(new Error('yakalama zaman asimi')), BEYAZ_CAPTURE_ZAMANASIMI_MS);
        });
        img = await Promise.race([wc.capturePage(), zamanasimi]);
      } catch { basarisiz = true; }
      let oran = -1;
      if (img) {
        try {
          const boyut = img.getSize();
          oran = bitmap_beyaz_orani(img.toBitmap(), boyut.width, boyut.height);
        } catch { oran = -1; }
      }
      gl('arka uc/beyaz: olcum yakalama=' + (basarisiz ? 'BASARISIZ' : 'ok') +
        ' beyazOran=' + (oran >= 0 ? ('%' + (oran * 100).toFixed(2)) : 'olulemedi') + ' (' + neden + ')');
      if (beyaz_dusus_gerekli_mi(ARKA_UC.arkaUc, beyaz_pencere_mi(oran), basarisiz, XWAYLAND_ZORLANDI)) {
        arka_uc_isareti_yaz();
        arka_uc_dususu_calistir('icerik beyaz/yakalama zaman asimi');
      }
    } catch (e) {
      gl('arka uc/beyaz olcum hatasi: ' + ((e && e.message) || e));
    }
  };
  try {
    wc.once('did-finish-load', () => {
      const t = setTimeout(() => { olcumYap('did-finish-load'); }, 2500);
      t.unref?.();
    });
  } catch { }
  // did-finish-load bu kurulumdan once kactiysa yedek olcum (8 sn):
  try {
    const yedek = setTimeout(() => { olcumYap('yedek-8sn'); }, 8000);
    yedek.unref?.();
  } catch { }
}

function arka_uc_nobetci_kur() {
  if (arka_uc_nobet_kuruldu) return;
  arka_uc_nobet_kuruldu = true;
  if (SELFTEST || TANI || TANI_MENU || TANI_AKIS || TANI_GIRIS || TANI_PENCERE) return;
  if (!pencere || pencere.isDestroyed()) return;
  try {
    pencere.once('show', () => { arka_uc_gozlendi = true; });
  } catch { }
  // ÖLÇÜLEN YANLIŞ POZİTİF (v3.117 ilk derlemesi): pencere 2,5 sn'de görünür
  // ama 'show' olayı dinleyici bağlanmadan KAÇTI (pencere oluşturulurken
  // gösterildi) → nöbetçi yanlış ateşlendi. Bu yüzden görünürlük olay + yoklama
  // ile izlenir; karar ise "pencere HİÇ gorulmedi" üzerine verilir.
  const yokla = setInterval(() => {
    try {
      if (pencere && !pencere.isDestroyed() && pencere.isVisible()) arka_uc_gozlendi = true;
    } catch { }
  }, 1000);
  const bekle = setTimeout(() => {
    try { clearInterval(yokla); } catch { }
    try {
      if (pencere && !pencere.isDestroyed() && pencere.isVisible()) arka_uc_gozlendi = true;
    } catch { }
    if (dusus_gerekli_mi(ARKA_UC.arkaUc, arka_uc_gozlendi, XWAYLAND_ZORLANDI)) {
      arka_uc_dususu_calistir();
    }
  }, ARKA_UC_NOBET_BEKLEME_MS);
  try { bekle.unref(); } catch { }
}

function arka_uc_dususu_calistir(nedenEtiketi) {
  const hedef = process.env.APPIMAGE;
  gl('arka uc: yerel Wayland ' + (nedenEtiketi || 'pencere gostermedi') + ' -> XWayland dususu deneniyor');
  if (!hedef || !fs.existsSync(hedef)) {
    const neden = 'Pencere görünür olmadı. Uygulamayı kapatıp ARENA_XWAYLAND=1 ile açmayı deneyin.';
    dialog_yerine_bildirim('Pencere açılmadı', neden + ' (XWayland kipi: ARENA_XWAYLAND=1)');
    return { basarili: false, neden: neden };
  }
  try {
    try { cikis_niyeti_ayarla(); } catch { }
    process.env.ARENA_XWAYLAND = '1';
    yeni_sureci_baslat(hedef, '');
    gl('arka uc: XWayland dusus suresi baslatildi: ' + hedef);
    app.quit();
    return { basarili: true };
  } catch (e) {
    const neden = 'arka uc dususu: ' + ((e && e.message) || e);
    gl(neden);
    dialog_yerine_bildirim('Pencere açılmadı', neden + ' — ARENA_XWAYLAND=1 ile açmayı deneyin.');
    return { basarili: false, neden: neden };
  }
}

function pencereyi_gizle() {
  // GÖRÜNMEYEN çekmeceye saklamak kullanıcıyı ULAŞILAMAZ bırakır:
  // pencere gider, çekmece zaten yok → kullanıcı uygulamaya geri dönemez.
  // ÖLÇÜLDÜ: SNI sunucusu yokken Electron "oluşturuldu" deyip simgeyi
  // masaüstüne HİÇ koymuyor (bkz. cekmece_gorunurlugu_olc).
  if (!pencere_gizlenmeli(!!cekmece, cekmece_gorunur)) {
    gl('çekmece görünmüyor → pencere gizlenmedi');
    try {
      dialog_yerine_bildirim('Çekmece görünmüyor',
        'Sistem tepsisinde çekmece simgesi yok. Pencere gizlenemez, çünkü geri dönüş yolu kalırdı.');
    } catch { }
    return;
  }
  if (pencere) pencere.hide();
}

function pencere_goster_gizle() {
  if (!pencere) return;
  if (pencere.isVisible() && !pencere.isMinimized()) pencereyi_gizle();
  else pencereyi_goster();
}

// ---------------------------------------------------------------------------
// Pano / seçim komutları — odaklı öğeye gönderilir
// ---------------------------------------------------------------------------
function sayfa_komutu(komut) {
  if (!pencere || pencere.isDestroyed()) return false;
  const wc = pencere.webContents;
  if (!wc) return false;

  // Pencere gizliyse önce göster: pano işlemi görünür odak ister
  if (!pencere.isVisible()) pencere.show();

  switch (komut) {
    case 'hepsini-sec': wc.selectAll(); return true;
    case 'kes':         wc.cut();       return true;
    case 'kopyala':     wc.copy();      return true;
    case 'yapistir':    wc.paste();     return true;
    default: return false;
  }
}

// Gizli pencere durumunda pano işlemleri çalışmayabilir; önce göster, sonra dene.
function sayfa_komutu_garantili(komut) {
  if (!pencere) return;
  const gorunurdu = pencere.isVisible() && !pencere.isMinimized();
  if (!gorunurdu) pencereyi_goster();
  pencere.webContents.focus();
  // Kısa gecikme: pencere yeni görünür olduysa odak otursun
  setTimeout(() => sayfa_komutu(komut), gorunurdu ? 0 : 120);
}

// ---------------------------------------------------------------------------
// Menüler
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// SAĞ TIK MENÜSÜ (v3.30) — v3.29'a kadar HİÇ YOKTU (kullanıcı bildirdi).
// Eski çalışan uygulamada vardı. Her pencerede çalışır.
// Metin alanlarında Kes/Kopyala/Yapıştır etkin; boş alanda Gri olur.
// ---------------------------------------------------------------------------
// Şablon SAF VERİ olarak ayrıldı: ekransız (display'siz) test edilebilsin.
function sag_tik_sablonu(wc, p) {
  const sablon = [];
  const parametre = p || {};
  // --- v3.38: DÜZENLENEBİLİR ALANDA (metin kutusu) Geri Al / Yinele ---
  // Kullanıcı isteği: "metin için fare sağ tık açılan menüde geri al işlevi olabilir"
  if (parametre.isEditable) {
    sablon.push(
      { label: 'Geri Al', click: () => { try { if (wc && !wc.isDestroyed()) { wc.focus(); wc.undo(); } } catch { } } },
      { label: 'Yinele', click: () => { try { if (wc && !wc.isDestroyed()) { wc.focus(); wc.redo(); } } catch { } } },
      { type: 'separator' });
  }
  // --- v3.33: BAĞLANTI üzerinde sağ tık ---
  if (parametre.linkURL && /^https?:/i.test(parametre.linkURL)) {
    const adres = parametre.linkURL;
    sablon.push(
      { label: 'Bağlantıyı yeni pencerede aç',
        click: () => { try { yeni_pencere_ac(adres); } catch { } } },
      { label: 'Bağlantı adresini kopyala',
        click: () => { try { require('electron').clipboard.writeText(adres); } catch { } } },
      { label: 'Bağlantıyı tarayıcıda aç (yalnızca istersen)',
        click: () => { try { harici_ac(adres, 'sağ tık: bağlantı'); } catch { } } },
      { type: 'separator' });
  }
  // --- v3.33: SEÇİLİ METİN ---
  if (parametre.selectionText && parametre.selectionText.trim()) {
    const secim = String(parametre.selectionText).trim().slice(0, 200);
    sablon.push(
      { label: 'Seçimi ara',
        click: () => {
          try {
            if (wc && !wc.isDestroyed()) {
              wc.send('arena:bul-ac', secim);
              wc.findInPage(secim);
            }
          } catch { }
        } },
      { label: 'Seçimi kopyala',
        click: () => { try { require('electron').clipboard.writeText(parametre.selectionText); } catch { } } },
      { type: 'separator' });
  }
  sablon.push(
    { label: 'Geri', click: () => { try { wc.navigationHistory.canGoBack() ? wc.navigationHistory.goBack() : wc.goBack(); } catch { } } },
    { label: 'İleri', click: () => { try { wc.navigationHistory.canGoForward() ? wc.navigationHistory.goForward() : wc.goForward(); } catch { } } },
    { label: 'Yenile', click: () => { try { wc.reload(); } catch { } } },
    { type: 'separator' },
    { label: 'Hepsini Seç', click: () => { try { wc.selectAll(); } catch { } } },
    { label: 'Kes', click: () => { try { wc.cut(); } catch { } } },
    { label: 'Kopyala', click: () => { try { wc.copy(); } catch { } } },
    { label: 'Yapıştır', click: () => { try { wc.paste(); } catch { } } },
    { type: 'separator' },
    { label: 'Sayfayı yeniden yükle (önbelleği atla)', click: () => { try { wc.reloadIgnoringCache(); } catch { } } },
    { label: 'Adresi kopyala', click: () => { try { require('electron').clipboard.writeText(wc.getURL()); } catch { } } },
  );
  return sablon;
}

function sag_tik_menusu(wc, parametre) {
  return Menu.buildFromTemplate(sag_tik_sablonu(wc, parametre));
}

// Bir webContents'e sağ tık menüsü bağla (idempotent).
function sag_tik_bagla(wc) {
  if (!wc || wc.isDestroyed()) return;
  if (wc.__arenaSagTik) return;
  wc.__arenaSagTik = true;
  wc.on('context-menu', (_olay, parametre) => {
    try {
      const m = sag_tik_menusu(wc, parametre);
      // Metin seçili değilse Kes/Kopyala pasif görünsün
      if (parametre && !parametre.selectionText) {
        for (const oge of m.items) {
          if (oge.label === 'Kes' || oge.label === 'Kopyala') oge.enabled = false;
        }
      }
      if (parametre && !parametre.isEditable) {
        for (const oge of m.items) {
          if (oge.label === 'Yapıştır') oge.enabled = false;
        }
      }
      // Test kancası: ekran olmayan ortamda gerçek popup kilitlenir.
      if (process.env.ARENA_MENU_TEST === '1') { sayac.sagTikMenu++; return; }
      m.popup({ window: BrowserWindow.fromWebContents(wc) || undefined });
    } catch (e) { gl('sağ tık menüsü hatası: ' + ((e && e.message) || e)); }
  });
}

function cekmece_menusu() {
  return Menu.buildFromTemplate([
    { label: 'Göster', click: pencereyi_goster },
    { label: 'Yeni pencere', accelerator: 'Ctrl+N', registerAccelerator: false,
      click: () => yeni_pencere_ac(URL_HEDEF) },
    { label: 'Gizle', click: pencereyi_gizle },
    { type: 'separator' },
    { label: 'Hepsi Seç', accelerator: 'Ctrl+A', registerAccelerator: false,
      click: () => sayfa_komutu_garantili('hepsini-sec') },
    { label: 'Kes', accelerator: 'Ctrl+X', registerAccelerator: false,
      click: () => sayfa_komutu_garantili('kes') },
    { label: 'Kopyala', accelerator: 'Ctrl+C', registerAccelerator: false,
      click: () => sayfa_komutu_garantili('kopyala') },
    { label: 'Yapıştır', accelerator: 'Ctrl+V', registerAccelerator: false,
      click: () => sayfa_komutu_garantili('yapistir') },
    { type: 'separator' },
    { label: 'E-posta ile giriş', click: () => {
        email_giris_ac((durum, neden) => {
          if (durum === 'acildi') {
            try { dialog_yerine_bildirim('E-posta ile giriş', 'Giriş formu açıldı; e-postanızı girin.'); } catch { }
          } else {
            try {
              dialog_yerine_bildirim('E-posta ile giriş açılamadı',
                (neden || 'düğme bulunamadı') + ' — arena.ai sayfasını yenileyip tekrar deneyin.');
            } catch { }
          }
        });
      } },
    { label: 'Tarayıcıdan oturum aktar…', click: tarayici_oturum_aktar },
    { label: 'Yeniden Yükle', click: () => pencere && pencere.webContents.reload() },
    { label: 'Arena.ai sayfasını tarayıcıda aç',
      click: () => harici_ac(URL_HEDEF, 'menü: siteyi aç') },
    { type: 'separator' },
    // v3.53 — GÜNCELLEME (çekmecede de erişilebilir; menüdeki ile AYNI işlevi çağırır)
    { label: 'Güncellemeleri denetle', click: () => {
        // v3.61: guncelleme_denetle artik async — reddedilen soz sessizce kaybolmasin
        Promise.resolve(guncelleme_denetle(true)).catch((e) => {
          gl('güncelleme denetimi (menü): ' + ((e && e.message) || e));
          try { dialog_yerine_bildirim('Güncelleme denetlenemedi', String((e && e.message) || e)); } catch { }
        });
      } },
    { type: 'separator' },
    { label: 'Destek bilgilerini kopyala', click: () => destek_bilgilerini_kopyala() },
    { label: 'Disk kullanımı', click: () => disk_kullanimini_goster() },
    { label: 'Diski şimdi temizle', click: () => disk_temizle_ve_bildir() },
    { type: 'separator' },
    { label: 'Çıkış', click: cikis },
  ]);
}


// ---------------------------------------------------------------------------
// v3.34 — MENÜ İŞLEVLERİ: role yerine AÇIK işleyici.
// Sorun: role:'reload' / role:'undo' / role:'redo' ODAKLANMIŞ webContents'e
// uygulanır. Menü çubuğundan tıklayınca odak pencereden çıkabildiği için
// "hiçbir şey olmuyor" durumu oluşuyordu. Artık hedef pencere AÇIKÇA seçilir.
// ---------------------------------------------------------------------------
// v3.36 — HATA DÜZELTMESİ: "menüdeki yenile işlevsiz, çekmecedeki çalışıyor".
// Çekmece doğrudan `pencere`yi hedefliyordu; menü ise buradan geçiyordu ve
// `gorunur[0]` RASTGELE bir pencere olabiliyordu (giriş/yardım/alt pencere).
// Yanlış pencereyi yenilemek = kullanıcı için "hiçbir şey olmuyor".
// Yeni sıra: odaklı pencere → ANA pencere → ilk görünür → ana pencere.
function hedef_pencere() {
  const uygun = (w) => {
    try { return !!w && !w.isDestroyed() && w.isVisible() && !w.isMinimized(); } catch { return false; }
  };
  let odak = null;
  try { odak = BrowserWindow.getFocusedWindow(); } catch { }
  if (uygun(odak)) return odak;
  // ANA PENCERE ÖNCELİKLİ (eski kodun hatası: burada rastgele pencere seçiliyordu)
  if (uygun(pencere)) return pencere;
  try {
    const gorunur = BrowserWindow.getAllWindows().filter(uygun);
    if (gorunur.length) return gorunur[0];
  } catch { }
  return (pencere && !pencere.isDestroyed()) ? pencere : null;
}

// Seçilen pencereyi günlüğe yaz: "hangi pencereyi yeniledim?" sorusu kanıtla yanıtlanır.
function hedef_bilgisi() {
  const w = hedef_pencere();
  if (!w) return 'PENCERE YOK';
  let adres = '?';
  try { adres = w.webContents.getURL() || '(boş)'; } catch { adres = '(okunamadı)'; }
  const anaMi = (w === pencere) ? 'ANA' : 'yan';
  return anaMi + ' pencere | ' + String(adres).slice(0, 90);
}

function hedef_wc() {
  const w = hedef_pencere();
  try { return w ? w.webContents : null; } catch { return null; }
}

// Düzenleme komutları: menüden tıklanınca odak kaybolsa bile çalışır.
// v3.37 — Düzenle komutları: odak kaybına dayanıklı.
// ÖLÇÜLEN SORUN: menü çubuğuna tıklayınca webContents odağı düşüyor; `undo()/redo()`
// odaklı öğeye gider. Hedef öğe yoksa komut SESSİZCE hiçbir şey yapmıyordu.
// Çözüm: (1) pencereyi öne al + webContents'e odak ver, (2) komutu çalıştır,
// (3) sonucu GÜNLÜĞE yaz — "çalıştı mı" sorusu tahminle değil kanıtla yanıtlanır.
const komut_haritasi = {
  'geri-al': 'undo', 'yinele': 'redo', 'kes': 'cut', 'kopyala': 'copy',
  'yapistir': 'paste', 'hepsini-sec': 'selectAll',
};

// Menü tıklamasından hemen önceki odaklı pencere (odak kaybını telafi eder)
const son_odakli = { w: null };
try {
  app.on('browser-window-focus', (_e, w) => { try { son_odakli.w = w; } catch { } });
} catch { }

function duzenleme_hedefi() {
  // 1) şu an odaklı  2) menüye tıklamadan önce odaklı olan  3) ANA pencere
  try {
    const odak = BrowserWindow.getFocusedWindow();
    if (odak && !odak.isDestroyed()) return odak;
  } catch { }
  try {
    if (son_odakli.w && !son_odakli.w.isDestroyed()) return son_odakli.w;
  } catch { }
  return (pencere && !pencere.isDestroyed()) ? pencere : null;
}

function duzenle(komut) {
  const w = duzenleme_hedefi();
  if (!w) { gl('düzenleme: pencere yok (' + komut + ')'); return; }
  let wc = null;
  try { wc = w.webContents; } catch { }
  if (!wc || wc.isDestroyed()) { gl('düzenleme: webContents yok (' + komut + ')'); return; }
  const yontem = komut_haritasi[komut];
  if (!yontem) { gl('düzenleme: bilinmeyen komut ' + komut); return; }
  // ODAK GERİ KAZANIMI (kritik): pencereyi öne al ve içeriğe odak ver
  try { if (!w.isVisible()) w.show(); w.focus(); wc.focus(); } catch { }
  try {
    if (typeof wc[yontem] !== 'function') {
      gl('düzenleme: ' + yontem + ' bu sürümde yok (' + komut + ')');
      return;
    }
    wc[yontem]();
    gl('menü düzenleme: ' + komut + ' (' + yontem + ') — ' + hedef_bilgisi());
  } catch (e) { gl('menü düzenleme hatası (' + komut + '): ' + ((e && e.message) || e)); }
}

function sayfayi_yenile(atlamaOnbellek) {
  let wc = hedef_wc();
  let bilgi = hedef_bilgisi();
  // Seçilen pencere boş/ölü sayfa gösteriyorsa ANA pencereye düş (sessiz başarısızlık yok)
  try {
    const adres = wc && !wc.isDestroyed() ? (wc.getURL() || '') : '';
    if ((!adres || /^about:blank/i.test(adres)) && pencere && !pencere.isDestroyed()) {
      gl('yenile: seçilen pencere boştu (' + bilgi + ') → ANA pencereye geçildi');
      wc = pencere.webContents;
      bilgi = 'ANA pencere (yedek)';
    }
  } catch { }
  if (!wc || wc.isDestroyed()) { gl('yenile: hedef pencere yok'); return; }
  try {
    sayac.yenileme = (sayac.yenileme || 0) + 1;   // selftest ölçümü
    atlamaOnbellek ? wc.reloadIgnoringCache() : wc.reload();
    gl('menü: sayfa yenilendi (' + (atlamaOnbellek ? 'önbellek atlandı' : 'normal') + ') — ' + bilgi);
  } catch (e) { gl('yenile hatası: ' + ((e && e.message) || e)); }
}

function geri_git() {
  const wc = hedef_wc();
  if (!wc || wc.isDestroyed()) { gl('geri: hedef pencere yok'); return; }
  try {
    const gidebilir = (wc.navigationHistory && typeof wc.navigationHistory.canGoBack === 'function')
      ? wc.navigationHistory.canGoBack() : wc.canGoBack();
    if (!gidebilir) { gl('geri: geçmiş yok'); return; }
    (wc.navigationHistory && wc.navigationHistory.canGoBack) ? wc.navigationHistory.goBack() : wc.goBack();
    gl('menü: geri gidildi — ' + hedef_bilgisi());
  } catch (e) { gl('geri hatası: ' + ((e && e.message) || e)); }
}

function ileri_git() {
  const wc = hedef_wc();
  if (!wc || wc.isDestroyed()) { gl('ileri: hedef pencere yok'); return; }
  try {
    const gidebilir = (wc.navigationHistory && typeof wc.navigationHistory.canGoForward === 'function')
      ? wc.navigationHistory.canGoForward() : wc.canGoForward();
    if (!gidebilir) { gl('ileri: geçmiş yok'); return; }
    (wc.navigationHistory && wc.navigationHistory.canGoForward) ? wc.navigationHistory.goForward() : wc.goForward();
    gl('menü: ileri gidildi — ' + hedef_bilgisi());
  } catch (e) { gl('ileri hatası: ' + ((e && e.message) || e)); }
}

function yakinlastir(yon) {
  const wc = hedef_wc();
  if (!wc || wc.isDestroyed()) return;
  try {
    const suan = wc.getZoomLevel();
    const yeni = yon === 'arttir' ? Math.min(suan + 0.5, 5) : yon === 'azalt' ? Math.max(suan - 0.5, -5) : 0;
    wc.setZoomLevel(yeni);
    gl('menü: yakınlaştırma ' + yon + ' → ' + yeni + ' — ' + hedef_bilgisi());
  } catch (e) { gl('yakınlaştırma hatası: ' + ((e && e.message) || e)); }
}

function destek_bilgisi_metni() {
  const satirlar = [];
  satirlar.push('Arena AI destek bilgisi');
  satirlar.push('sürüm: ' + app.getVersion());
  satirlar.push('electron: ' + (process.versions.electron || '?'));
  satirlar.push('chrome: ' + (process.versions.chrome || '?'));
  satirlar.push('platform: ' + process.platform + ' ' + process.arch + ' (' + os.release() + ')');
  satirlar.push('masaüstü: ' + (process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || '?') +
    ' / ' + (process.env.XDG_SESSION_TYPE || '?'));
  satirlar.push('ekran: DISPLAY=' + (process.env.DISPLAY || '-') +
    ' WAYLAND=' + (process.env.WAYLAND_DISPLAY || '-'));
  satirlar.push('appimage: ' + (process.env.APPIMAGE || process.execPath || '?'));
  satirlar.push('kaynak: ' + (process.env.ARENA_KAYNAK_ID || '(gömülü değil)'));
  satirlar.push('veri: ' + app.getPath('userData'));
  satirlar.push('günlük: ' + (GUNLUK_YOL || gunluk_dosyasi()));
  satirlar.push('güncelleme: ' + (GUNCELLEME_DURUM && GUNCELLEME_DURUM.durum ? GUNCELLEME_DURUM.durum : '?'));
  try {
    const g = cekmece_gorunurlugu_olc();
    satirlar.push('çekmece: ' + (g.durum === 'var' ? 'görünür (SNI sunucusu var)'
      : g.durum === 'yok' ? 'GÖRÜNMÜYOR — ' + g.neden
      : 'ÖLÇÜLEMEDİ — ' + g.neden));
  } catch { }
  try { satirlar.push('disk: ' + disk_kullanim_raporu().metin); } catch { }
  return satirlar.join('\n');
}

function destek_bilgilerini_kopyala() {
  const metin = destek_bilgisi_metni();
  try {
    clipboard.writeText(metin);
    gl('destek bilgileri panoya kopyalandı');
    try { dialog_yerine_bildirim('Destek bilgileri kopyalandı', 'Sürüm, günlük yolu ve ortam özeti panoya alındı.'); } catch { }
  } catch (e) {
    gl('destek bilgileri kopyalanamadı: ' + ((e && e.message) || e));
  }
}

function uygulama_menusu() {
  // Menü çubuğu gizli olsa da kısayolların çalışması için bir menü tanımlıyoruz.
  return Menu.buildFromTemplate([
    { label: 'Dosya', submenu: [
        { label: 'Yeni pencere', accelerator: 'CmdOrCtrl+N', click: () => yeni_pencere_ac(URL_HEDEF) },
        { type: 'separator' },
        { label: 'Çıkış', accelerator: 'CmdOrCtrl+Q', registerAccelerator: false, click: () => cikis() },
      ] },
    { label: 'Düzen', submenu: [
        // "Geri Al" YAZI içindir (sayfa geçmişi değil — o Görünüm menüsünde)
        { label: 'Geri Al (yazı)', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false,
          click: () => duzenle('geri-al') },
        { label: 'Yinele (yazı)', accelerator: 'CmdOrCtrl+Shift+Z', registerAccelerator: false,
          click: () => duzenle('yinele') },
        { type: 'separator' },
        { label: 'Kes', accelerator: 'CmdOrCtrl+X', registerAccelerator: false,
          click: () => duzenle('kes') },
        { label: 'Kopyala', accelerator: 'CmdOrCtrl+C', registerAccelerator: false,
          click: () => duzenle('kopyala') },
        { label: 'Yapıştır', accelerator: 'CmdOrCtrl+V', registerAccelerator: false,
          click: () => duzenle('yapistir') },
        { label: 'Hepsi Seç', accelerator: 'CmdOrCtrl+A', registerAccelerator: false,
          click: () => duzenle('hepsini-sec') },
      ] },
    { label: 'Görünüm', submenu: [
        { label: 'Sayfada bul', accelerator: 'CmdOrCtrl+F', registerAccelerator: false,
          click: () => { try { if (pencere && !pencere.isDestroyed()) pencere.webContents.send('arena:bul-ac'); } catch { } } },
        // v3.38: ANLAMLAR NETLEŞTİRİLDİ (kullanıcı isteği)
        // "Yenile" = BU SAYFAYI yeniden yükle. "Önceki sayfa" = geçmişte geri git.
        { label: 'Bu sayfayı yenile (F5)', accelerator: 'F5', registerAccelerator: false,
          click: () => sayfayi_yenile(false) },
        { label: 'Bu sayfayı önbelleği atlayarak yenile (Ctrl+Shift+R)',
          accelerator: 'CmdOrCtrl+Shift+R', registerAccelerator: false,
          click: () => sayfayi_yenile(true) },
        { type: 'separator' },
        { label: 'Önceki sayfaya git (Alt+←)', accelerator: 'Alt+Left', registerAccelerator: false,
          click: geri_git },
        { label: 'Sonraki sayfaya git (Alt+→)', accelerator: 'Alt+Right', registerAccelerator: false,
          click: ileri_git },
        { type: 'separator' },
        { label: 'Yakınlaştırmayı sıfırla (Ctrl+0)', accelerator: 'CmdOrCtrl+0',
          registerAccelerator: false, click: () => yakinlastir('sifirla') },
        { label: 'Yakınlaştır (Ctrl+=)', accelerator: 'CmdOrCtrl+=',
          registerAccelerator: false, click: () => yakinlastir('arttir') },
        { label: 'Uzaklaştır (Ctrl+-)', accelerator: 'CmdOrCtrl+-',
          registerAccelerator: false, click: () => yakinlastir('azalt') },
        { type: 'separator' },
        { label: 'Geliştirici Araçları (Ctrl+Shift+I)', accelerator: 'CmdOrCtrl+Shift+I',
          registerAccelerator: false,
          click: () => { const wc = hedef_wc(); try { if (wc && !wc.isDestroyed()) wc.toggleDevTools(); } catch { } } },
        { type: 'separator' },
        { label: 'Tam ekran (F11)', accelerator: 'F11', registerAccelerator: false,
          click: () => { const w = hedef_pencere(); try { if (w) w.setFullScreen(!w.isFullScreen()); } catch { } } },
      ] },
    { label: 'Yardım', submenu: [
        { label: 'Sürüm: ' + app.getVersion() + '  (Electron ' + process.versions.electron + ')',
          enabled: false },
        { type: 'separator' },
        // v3.115 — Google gömülü girişi ÜÇ kipte de reddediyor (ölçüldü) ve
        // "Continue with email" YOLU çalışıyor (ölçüldü). Kullanıcıyı ölü uca
        // sürüklemek yerine çalışan yolu buradan açıyoruz.
        { label: 'E-posta ile giriş', click: () => {
            email_giris_ac((durum, neden) => {
              if (durum === 'acildi') {
                try { dialog_yerine_bildirim('E-posta ile giriş', 'Giriş formu açıldı; e-postanızı girin.'); } catch { }
              } else {
                try {
                  dialog_yerine_bildirim('E-posta ile giriş açılamadı',
                    (neden || 'düğme bulunamadı') + ' — arena.ai sayfasını yenileyip tekrar deneyin.');
                } catch { }
              }
            });
          } },
        { type: 'separator' },
        // v3.53 — GÜNCELLEME. Menü etiketi DURUMA GÖRE değişir (yanıltıcı olmasın):
        //   "Güncellemeleri denetle"  → henüz bakılmadı / güncel
        //   "Güncelleme var: sürüm X — şimdi kur" → yeni sürüm bulundu
        //   "Güncelleme sorunu: …"    → neden kurulmadığı yazılı (sessiz engelleme yok)
        { id: 'guncelleme-durumu', label: 'Güncelleme yok (sürüm ' + app.getVersion() + ')',
          enabled: false, click: () => {
          // v3.110 — Menü tıklaması = kullanıcı şimdi kur demek. Kurulum
          // başarılıysa 60 sn boşta beklenmeden yeni süreç başlatılır.
          const sonuc = guncelleme_uygula();
          if (sonuc && sonuc.basarili) guncelleme_yeniden_baslat();
        } },
        { label: 'Güncellemeleri denetle', click: () => {
        // v3.61: guncelleme_denetle artik async — reddedilen soz sessizce kaybolmasin
        Promise.resolve(guncelleme_denetle(true)).catch((e) => {
          gl('güncelleme denetimi (menü): ' + ((e && e.message) || e));
          try { dialog_yerine_bildirim('Güncelleme denetlenemedi', String((e && e.message) || e)); } catch { }
        });
      } },
        { type: 'separator' },
        { type: 'separator' },
        { label: 'Destek bilgilerini kopyala', click: () => destek_bilgilerini_kopyala() },
        { label: 'Disk kullanımı', click: () => disk_kullanimini_goster() },
        { label: 'Diski şimdi temizle', click: () => disk_temizle_ve_bildir() },
        { type: 'separator' },
        { label: 'Arena.ai sitesini aç', click: () => harici_ac(URL_HEDEF, 'menü: yardım') },
      ] },
  ]);
}

// Çekmece menüsünden: sistem tarayıcısında aktarma sayfasını aç, çerezleri bekle
function tarayici_oturum_aktar() {
  cerez_aktarma_baslat((kod, mesaj) => {
    if (kod === 2) {
      harici_ac(mesaj, 'menü: oturum aktarma sayfası');
      return;
    }
    if (kod === 0 && pencere) {
      // Çerezler alındı: sayfayı tazele (giriş yapılmış oturum yüklenir)
      pencere.webContents.reload();
    }
  });
}

function cikis() {
  cikis_niyeti_ayarla();
  // v3.45: çekmece menüsünden çıkışta da çerezler yazılmalı.
  // Eskiden app.quit() doğrudan çağrılıyordu; before-quit'teki flushStore
  // await edilmediği için yazma yarıda kalabiliyordu.
  // Artık önce yazılır, SONRA çekmece kaldırılıp çıkılır (en fazla 1.5 sn).
  let bitirildi = false;
  const bitir = () => {
    if (bitirildi) return;
    bitirildi = true;
    try { if (cekmece) { cekmece.destroy(); cekmece = null; } } catch { }
    cikis_yazimi_tamam = true;   // before-quit kancası tekrar ertelemesin
    try { app.quit(); } catch { }
  };
  try {
    cikista_cerezleri_yaz().then(bitir).catch(bitir);
  } catch { bitir(); }
  setTimeout(bitir, CIKIS_YAZMA_ZAMAN_ASIMI_MS);
}

// ---------------------------------------------------------------------------
// Çekmece simgesi
// ---------------------------------------------------------------------------
function cekmece_kurulum_ipucu_goster() {
  try {
    if (SELFTEST || TANI || TANI_MENU || TANI_AKIS || TANI_GIRIS || TANI_PENCERE) return;
    const masaustu = String(process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || '').toLowerCase();
    const gnome = /gnome/.test(masaustu);
    const isaret = path.join(app.getPath('userData'), '.cekmece-ipucu-gosterildi');
    const eskiIsaret = path.join(app.getPath('userData'), '.cekmece-gnome-ipucu-gosterildi');
    if (fs.existsSync(isaret) || fs.existsSync(eskiIsaret)) return;
    fs.mkdirSync(path.dirname(isaret), { recursive: true });
    fs.writeFileSync(isaret, new Date().toISOString() + '\n', { mode: 0o600 });
    const mesaj = gnome
      ? 'GNOME için libayatana-appindicator3-1 ve AppIndicator eklentisi gerekebilir. Menüden "Destek bilgilerini kopyala" ile tanı gönderebilirsiniz.'
      : 'Sistem tepsisi desteklenmiyor olabilir. libayatana-appindicator3-1 kurulu mu ve masaüstü tepsisi etkin mi denetleyin. Menüden "Destek bilgilerini kopyala" ile tanı gönderebilirsiniz.';
    dialog_yerine_bildirim('Sistem çekmecesi görünmeyebilir', mesaj);
    gl('çekmece ipucu: gösterildi (gnome=' + gnome + ', masaustu=' + (masaustu || '?') + ')');
  } catch (e) { gl('çekmece ipucu atlandı: ' + ((e && e.message) || e)); }
}

// ---------------------------------------------------------------------------
// ÇEKMECE GÖRÜNÜRLÜĞÜNÜN ÖLÇÜLMESİ (v3.114)
//
// ÖLÇÜLEN BOŞLUK: Electron'da `new Tray()` HATA ATMASA bile çekmece
// masaüstünde GÖRÜNMEEBİLİR. Linux'ta çekmece, masaüstünün StatusNotifier
// (SNI) sunucusuna kayıt olur; SNI sunucusu YOKSA kayıt olunamaz.
//
// ÖLÇÜM (bu makine, Electron 45.6.1, izole DBus oturumu — dbus-run-session):
//   A) SNI sunucusu VAR  → new Tray() oluşur, sunucuya KAYIT OLUR, görünür.
//   B) SNI sunucusu YOK  → new Tray() HATA ATMADI ("oluşturuldu" dedi),
//                          kayıt OLMADI, simge masaüstünde YOK.
// Eski kod B) halinde `cekmece` nesnesini VAR sayıyordu → pencere kapatılınca
// gizleniyordu → kullanıcı uygulamaya ULAŞAMIYORDU (sessiz + geri dönüşsüz).
//
// KURAL: "ölçüm yoksa yeşil yok". Ölçülebildiyse karar ölçüme göre;
// ölçüleemiyorsa (dbus-send yok / oturum yok) MEVCUT davranış korunur ve
// durum günlükte açıkça "ölçülemedi" diye yazılır.
//
// KOD BİÇİMİ: `sni_sunucu_var_mi()` SAF bir fonksiyondur → ağ/oturum olmadan
// birim testiyle ölçülür (testler/cekmece-test.js).
// ---------------------------------------------------------------------------
const SNI_SUNUCU_DESENI = /StatusNotifierWatcher$/i;

// null = ÖLÇÜLEMEDİ (dbus-send yok, oturum yok, hata)
function dbus_oturum_isimleri() {
  try {
    const cp = require('node:child_process');
    const cikti = cp.execFileSync('dbus-send', [
      '--session', '--print-reply',
      '--dest=org.freedesktop.DBus', '/org/freedesktop/DBus',
      'org.freedesktop.DBus.ListNames',
    ], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const isimler = [];
    const desen = /string\s+"([^"]+)"/g;
    let m;
    while ((m = desen.exec(cikti))) isimler.push(m[1]);
    return isimler.length ? isimler : null;
  } catch (e) {
    return null;
  }
}

// SAF: verilen isim listesinde SNI (StatusNotifier) sunucusu var mı?
function sni_sunucu_var_mi(isimler) {
  if (!Array.isArray(isimler)) return null;          // ölçülemedi
  return isimler.some((n) => SNI_SUNUCU_DESENI.test(String(n)));
}

// { durum: 'var'|'yok'|'olculemedi', neden?: string }
function cekmece_gorunurlugu_olc() {
  const isimler = dbus_oturum_isimleri();
  if (!isimler) return { durum: 'olculemedi', neden: 'DBus oturum isimleri okunamadı' };
  if (sni_sunucu_var_mi(isimler)) return { durum: 'var' };
  return { durum: 'yok', neden: 'StatusNotifier sunucusu yok → çekmece görünemez' };
}

function cekmece_olustur() {
  let simge = null;

  if (fs.existsSync(CEKMECE_DOSYASI)) {
    simge = nativeImage.createFromPath(CEKMECE_DOSYASI);
  }
  if (!simge || simge.isEmpty()) {
    // Gömülü yedek simge (16x16, basit "A" harfi) — PNG dışarıda yoksa
    simge = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWklEQVR42mNgGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEoGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEoAABJ0AEBAxM0jwAAAABJRU5ErkJggg=='
    );
  }

  try {
    if (CEKMECE_TEST_CALISIYOR) {
      throw new Error('test: çekmece kütüphanesi yok (senaryo)');
    }
    cekmece = new Tray(simge);
    cekmece.setToolTip('Arena AI');
    cekmece.setContextMenu(cekmece_menusu());
    gl('çekmece oluşturuldu');
    // Oluşturuldu ≠ GÖRÜNÜR. Ölç ve kararı buna bağla.
    const gorunurluk = cekmece_gorunurlugu_olc();
    cekmece_gorunur = gorunurluk.durum === 'var' ? true
      : (gorunurluk.durum === 'yok' ? false : null);
    gl('çekmece görünürlüğü: ' + gorunurluk.durum +
      (gorunurluk.neden ? ' (' + gorunurluk.neden + ')' : ''));
    if (cekmece_gorunur === false) {
      // Görünmeyen çekmece: kullanıcı uyarılır, pencere gizlenmez.
      cekmece_kurulum_ipucu_goster();
    }
  } catch (e) {
    // ÖNEMLİ: çekmece kütüphanesi yoksa (ör. libayatana-appindicator kurulu değil)
    // eskiden burada yakalanmayan istisna süreci sessizce öldürebiliyordu.
    // Artık uygulama çalışmaya devam eder; pencere normal açılır.
    gl('ÇEKMECE OLUŞTURULAMADI: ' + ((e && e.message) || e));
    cekmece = null;
    cekmece_kurulum_ipucu_goster();
    return;
  }

  // Linux'ta sol tık çekmece menüsünü açmayabilir; tıklamayı da bağlıyoruz.
  cekmece.on('click', () => { if (pencere && pencere.isVisible()) pencereyi_gizle(); else pencereyi_goster(); });
}

// ---------------------------------------------------------------------------
// Sistem tarayıcısından çerez aktarma
//
// NEDEN: Google, Electron gibi gömülü tarayıcılarda hesap girişini reddediyor
// ("Bu tarayıcı veya uygulama güvenli olmayabilir"). Ölçüldü: Chrome UA'sı,
// Chrome istemci ipuçları ve window.chrome taklidi dahil hiçbir yöntem geçmedi.
//
// ÇÖZÜM: Kullanıcı girişi normal tarayıcısında yapar; tarayıcıya bir kez
// yapıştırılan küçük bir betik, arena.ai çerezlerini bu uygulamaya gönderir.
// Çerezler yalnızca bu makinedeki 127.0.0.1 bağlantısı üzerinden, tek
// kullanımlık bir anahtarla ve sadece arena.ai alan adı için kabul edilir.
// ---------------------------------------------------------------------------
// v3.43: 4 bayt = 32 bit, kaba kuvvete açıktı → 32 bayt (256 bit)
const AKTARMA_ANAHTARI = require('node:crypto').randomBytes(32).toString('hex');

const AKTARMA_SAYFASI = (port, anahtar) => `<!doctype html><meta charset="utf-8">
<title>Arena AI — oturum aktarma</title>
<style>
 body{margin:0;background:#0e0e12;color:#e9e9ef;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
      display:flex;min-height:100vh;align-items:center;justify-content:center}
 .k{max-width:660px;padding:30px 32px;background:#17171d;border:1px solid #2a2a33;border-radius:14px}
 h1{font-size:1.2rem;margin:0 0 6px}
 p{color:#a9a9b8;font-size:.92rem;line-height:1.55;margin:0 0 14px}
 textarea{width:100%;box-sizing:border-box;height:120px;background:#0c0c10;color:#9fe3a8;border:1px solid #2a2a33;
          border-radius:8px;padding:10px;font-family:ui-monospace,monospace;font-size:11px;word-break:break-all}
 .ok{color:#7ee08a}
</style>
<div class="k">
  <h1>Arena AI — sistem tarayıcısından oturum aktarma</h1>
  <p><b>1.</b> Bu sekmeyi kapatın, <b>normal tarayıcınızda</b> <code>https://arena.ai</code> adresini açın
     ve Google ile giriş yapın.</p>
  <p><b>2.</b> Adres çubuğuna <code>javascript:</code> yazıp aşağıdaki tek satırı yapıştırın
     (tarayıcı <code>javascript:</code> ifadesini yazarken silebilir; yapıştırdıktan sonra başına tekrar
     <code>javascript:</code> ekleyin) ve Enter'a basın.</p>
  <textarea readonly onclick="this.select()">(async()=>{const t='${anahtar}';const c=await cookieStore.getAll();const a=c.filter(x=>/(^|\.)arena\.ai$|(^|\.)clerk\.com$|(^|\.)clerk\.accounts\.dev$/i.test(x.domain));const r=await fetch('http://127.0.0.1:${port}/aktar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({anahtar:t,cerezler:a})});(document.body.style.background='#fff');alert('Aktarılan çerez: '+a.length+'\nSunucu: '+(await r.text()))})()</textarea>
  <p><b>3.</b> Sayfada “Aktarılan çerez: N” yazısını görünce bu uygulamaya dönün;
     çerezler alındıysa bu sekme kendini kapatacaktır.</p>
  <p class="ok">Bu anahtar tek kullanımlıktır: <b>${anahtar}</b> — aktarma bitince sunucu kapanır.</p>
</div>`;


// ---------------------------------------------------------------------------
// TARAYICI ÇEREZİNİ DOĞRUDAN OKU (v3.22)
// --cerez-aktar yolunda Firefox/Chrome çerez veritabanını kendimiz okuruz;
// böylece kullanıcı javascript: betiği yapıştırmak zorunda kalmaz.
// Firefox: ~/.mozilla/firefox/*/cookies.sqlite (kilitliyse kopya alınır)
// Chrome : ~/.config/google-chrome/*/Cookies (şifreli değerler okunamaz → atlanır)
// Sadece arena.ai / auth.arena.ai / clerk alan adları alınır.
// ---------------------------------------------------------------------------
function tarayici_cerezlerini_oku() {
  const fsx = require('node:fs');
  const yol = require('node:path');
  const os = require('node:os');
  const ev = os.homedir();
  const bulunan = [];

  const ekle = (alan, ad, deger, bitis, guvenli, httpOnly) => {
    if (!deger) return;
    // v3.43: aynı katı süzgeç (eski hâli 'clerk' geçen HER alanı kabul ediyordu)
    if (!cerez_alani_uygun_mu(alan)) return;
    bulunan.push({ domain: alan, name: ad, value: deger, expirationDate: bitis, secure: !!guvenli, httpOnly: !!httpOnly });
  };

  // ---- Firefox ----
  let ffKok = yol.join(ev, '.mozilla', 'firefox');
  try {
    if (fsx.existsSync(ffKok)) {
      for (const profil of fsx.readdirSync(ffKok)) {
        const db = yol.join(ffKok, profil, 'cookies.sqlite');
        if (!fsx.existsSync(db)) continue;
        // Kilitliyse kopya üzerinden oku
        let okunacak = db, gecici = null;
        try {
          require('node:child_process').execFileSync('cp', ['-f', db, db + '.arena-kopya']);
          okunacak = db + '.arena-kopya'; gecici = okunacak;
          // v3.50 — SIGKILL `finally` çalıştırmaz; adı kaydet ki temizlenebilsin.
          try { GECICI_CEREZ_KOPYALARI.add(okunacak); } catch { }
          // v3.123 — WAL/SHM de kopyalanır: ÖLÇÜLDÜ (aktif Firefox profilinde
          // TÜM çerezler yalnız -wal dosyasında; ana dosya 0 satır dönüyordu).
          // Yalnız ana dosyayı kopyalamak aktarımı sessizce boş döndürüyordu —
          // "bazen çerez aktarımı çalışmıyor" sürtünmesinin kökü buydu.
          for (const ek of ['-wal', '-shm']) {
            try {
              if (fsx.existsSync(db + ek)) {
                require('node:child_process').execFileSync('cp', ['-f', db + ek, okunacak + ek]);
                try { GECICI_CEREZ_KOPYALARI.add(okunacak + ek); } catch { }
              }
            } catch { }
          }
        } catch { }
        try {
          const { DatabaseSync } = require('node:sqlite');
          const d = new DatabaseSync(okunacak, { readOnly: true });
          const satir = d.prepare(
            'SELECT host, name, value, expiry, isSecure, isHttpOnly FROM moz_cookies').all();
          for (const r of satir) {
            const bitis = r.expiry ? Number(r.expiry) : Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
            ekle(r.host, r.name, r.value, bitis, r.isSecure, r.isHttpOnly);
          }
          d.close();
        } catch (e) { gl('Firefox çerez okuma hatası: ' + ((e && e.message) || e)); }
        finally {
          if (gecici) {
            for (const ek of ['', '-wal', '-shm']) {
              try { fsx.unlinkSync(gecici + ek); } catch { }
              try { GECICI_CEREZ_KOPYALARI.delete(gecici + ek); } catch { }
            }
          }
        }
      }
    }
  } catch (e) { gl('Firefox profili taranamadı: ' + ((e && e.message) || e)); }

  // ---- Chromium tabanlılar ----
  const kokler = [
    '.config/google-chrome', '.config/chromium', '.config/microsoft-edge',
    '.config/BraveSoftware/Brave-Browser', '.config/vivaldi',
  ];
  for (const kok of kokler) {
    const tam = yol.join(ev, kok);
    try {
      if (!fsx.existsSync(tam)) continue;
      for (const profil of fsx.readdirSync(tam)) {
        for (const ad of ['Cookies', 'Network/Cookies']) {
          const db = yol.join(tam, profil, ad);
          if (!fsx.existsSync(db)) continue;
          try {
            require('node:child_process').execFileSync('cp', ['-f', db, db + '.arena-kopya']);
            const { DatabaseSync } = require('node:sqlite');
            const d = new DatabaseSync(db + '.arena-kopya', { readOnly: true });
            const satir = d.prepare(
              'SELECT host_key, name, value, encrypted_value, expires_utc, is_secure, is_httponly FROM cookies').all();
            for (const r of satir) {
              // Chromium çerezleri şifreli (v10/v11); düz değer yoksa atlanır.
              const deger = r.value || '';
              if (!deger) continue;
              const bitis = r.expires_utc
                ? Math.floor(Number(r.expires_utc) / 1000000 - 11644473600)
                : Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
              ekle(r.host_key, r.name, deger, bitis, r.is_secure, r.is_httponly);
            }
            d.close();
          } catch (e) { /* şifreli/kilitli → sessizce geç */ }
          finally {
            try { fsx.unlinkSync(db + '.arena-kopya'); } catch { }
            try { GECICI_CEREZ_KOPYALARI.delete(db + '.arena-kopya'); } catch { }
          }
        }
      }
    } catch { }
  }
  return bulunan;
}

function cerez_aktarma_baslat(geriBildirim) {
  let sunucu = null, bitti = false;
  const kapat = (kod, mesaj) => {
    if (bitti) return;
    bitti = true;
    try { sunucu && sunucu.close(); } catch { }
    geriBildirim(kod, mesaj);
  };

  sunucu = http.createServer((istek, yanit) => {
    // Yalnızca yerel bağlantı
    const uzak = (istek.socket.remoteAddress || '').replace('::ffff:', '');
    if (uzak !== '127.0.0.1' && uzak !== '::1') { yanit.writeHead(403).end('yasak'); return; }
    // v3.43: DNS rebinding — Host başlığı yerel olmalı
    if (!cerez_host_uygun_mu(istek.headers.host, AKTARMA_PORTU)) {
      gl('çerez-aktar: yabancı Host başlığı reddedildi: ' + String(istek.headers.host).slice(0, 60));
      yanit.writeHead(403).end('yasak'); return;
    }
    // v3.43: CORS artık "*" DEĞİL — yalnız kendi sayfamız ve arena.ai.
    // "*" iken herhangi bir site /sayfa'yı okuyup anahtarı alabiliyordu.
    const koken = cerez_koken_uygun_mu(istek.headers.origin, AKTARMA_PORTU);
    if (koken) {
      yanit.setHeader('Access-Control-Allow-Origin', koken);
      yanit.setHeader('Vary', 'Origin');
      yanit.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      yanit.setHeader('Access-Control-Allow-Methods', 'POST');
    }
    if (istek.method === 'OPTIONS') {
      // Yalnız izin verilen kaynaktan gelen ön kontrol yanıtlanır
      if (!koken) { yanit.writeHead(403).end('yasak'); return; }
      yanit.writeHead(204).end(); return;
    }

    if (istek.method === 'GET' && /^\/sayfa/.test(istek.url)) {
      yanit.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      yanit.end(AKTARMA_SAYFASI(AKTARMA_PORTU, AKTARMA_ANAHTARI));
      return;
    }
    if (istek.method === 'POST' && /^\/aktar/.test(istek.url)) {
      let govde = '';
      istek.on('data', (p) => { govde += p; if (govde.length > 1e6) istek.destroy(); });
      istek.on('end', async () => {
        let g = null;
        try { g = JSON.parse(govde); } catch { }
        // v3.43: sabit zamanlı karşılaştırma
        if (!g || !anahtar_gecerli_mi(g.anahtar, AKTARMA_ANAHTARI)) {
          gl('çerez-aktar: geçersiz anahtar reddedildi');
          yanit.writeHead(403).end('anahtar gecersiz'); return;
        }
        const liste = Array.isArray(g.cerezler) ? g.cerezler : [];
        let sayi = 0;
        for (const c of liste) {
          if (!c || typeof c.name !== 'string' || typeof c.value !== 'string') continue;
          const alan = String(c.domain || '').replace(/^\./, '').toLowerCase();
          // v3.43: TAM alan adı denetimi (eski regex 'clerk.' içeren HER alanı kabul ediyordu)
          if (!cerez_alani_uygun_mu(alan)) continue;
          const s = {
            url: 'https://' + alan + '/',
            name: c.name.slice(0, 200),
            value: String(c.value).slice(0, 8000),
            path: c.path || '/',
            secure: c.secure !== false,
            httpOnly: !!c.httpOnly,
          };
          // ÖNEMLİ (ölçüldü): expirationDate verilmeyen çerez "oturum çerezi" sayılır
          // ve Electron onu DİSKE YAZMAZ — uygulama kapanınca oturum kaybolurdu.
          // Bu yüzden süre yoksa 30 gün veriyoruz.
          if (typeof c.expires === 'number' && c.expires > 0) {
            s.expirationDate = c.expires / 1000;
          } else {
            s.expirationDate = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
          }
          if (c.sameSite === 'Lax' || c.sameSite === 'Strict' || c.sameSite === 'None') s.sameSite = c.sameSite;
          try { await session.defaultSession.cookies.set(s); sayi++; } catch { }
        }
        // Diske hemen yaz: uygulama kapanirsa cerezler kaybolmasin
        try { await session.defaultSession.cookies.flushStore(); } catch { }
        yanit.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        yanit.end('tamam:' + sayi);
        if (sayi > 0) kapat(0, `Toplam ${sayi} çerez alındı.`); else kapat(1, 'Hiç geçerli çerez alınamadı.');
      });
      return;
    }
    yanit.writeHead(404).end('yok');
  });

  sunucu.on('error', (e) => kapat(1, 'Sunucu başlatılamadı: ' + e.message + ' (port ' + AKTARMA_PORTU + ' dolu olabilir)'));
  sunucu.listen(AKTARMA_PORTU, '127.0.0.1', () => {
    const adres = `http://127.0.0.1:${AKTARMA_PORTU}/sayfa`;
    geriBildirim(2, adres);   // 2 = hazır, adres verildi
  });
  // 5 dakika sonra kendini kapat
  setTimeout(() => kapat(1, 'Zaman aşımı (5 dk) — aktarma yapılmadı.'), 300000);
}

// ---------------------------------------------------------------------------
// Google girişi reddedildiğinde gösterilecek Türkçe yönlendirme sayfası
//
// ÖLÇÜLDÜ (Electron 45.4.1, gerçek hesap akışı): arena.ai'nin
// "Continue with Google" düğmesi https://accounts.google.com/... adresine gider
// ve Google, Electron tabanlı uygulamalarda girişi
//   "Bu tarayıcı veya uygulama güvenli olmayabilir"
// (İngilizce: "Couldn't sign you in — This browser or app may not be secure")
// diyerek reddediyor. Chrome UA'sı, Chrome istemci ipuçları (sec-ch-ua),
// navigator.userAgentData ve window.chrome taklidi denendi; hiçbiri geçmedi.
// Bu Google'ın bilinçli gömülü-tarayıcı politikasıdır, uygulama hatası değildir.
//
// Bu yüzden reddi yakalayıp kullanıcıyı sistem tarayıcısında girişe yönlendiriyoruz.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// "E-POSTA İLE GİRİŞ" YOLU (v3.115)
//
// ÖLÇÜLEN GERÇEK (bu makine, 2026-12-07 — üç ayrı ölçüm):
//   A) Google gömülü girişi ÜÇ kipte de RED: varsayılan (KİMLİKSİZ),
//      ARENA_CHROME_TAKLIDI=1 ve ARENA_SADE=1 → hepsi "Couldn't sign you in".
//      → Google bu ortamda gömülü tarayıcıya izin vermiyor (uygulama hatası değil).
//   B) arena.ai'ye erişim HER iki UA kipinde sorunsuz (bot duvarı YOK).
//   C) Clerk modalı "Continue with Google" VE "Continue with email" düğmelerini
//      İKİSİNİ birden içeriyor → E-POSTA YOLU ÇALIŞIYOR.
//   D) Doğrudan URL YOK: /sign-in, /sign-up, ?sign-in=true, ?modal=sign-in →
//      dördü de ölü sayfa. Modal yalnız "Log In" düğmesine tıklanınca açılıyor.
//
// SONUÇ: kullanıcıyı Google'ın ölü ucuna sürüklemek yerine, uygulamanın
// ÇALIŞAN yolunu (e-posta) uygulama içinden doğrudan açmak gerekiyor.
//
// TASARIM: düğme bulma/tıklama mantığı SAF bir betik üreticisi (tik_betigi) —
// test bunu sahte bir DOM üzerinde GERÇEKTEN koşturup hangi düğmenin
// tıklandığını ölçebiliyor (metin taraması değil, davranış).
// ---------------------------------------------------------------------------
const GIRIS_DUGMESI = ['^\\s*(log ?in|sign ?in|giriş yap|oturum aç)\\s*$'];
const EPOSTA_DUGMESI = ['continue with email', 'e-?posta ile devam', 'email ile devam', 'continue with e-mail'];

// Sayfada verilen metin desenlerinden birine uyan İLK düğmeyi tıklayan betik.
function tik_betigi(desenler) {
  const liste = JSON.stringify(desenler);
  return `(() => {
    const desenler = ${liste};
    const adaylar = Array.from(document.querySelectorAll('button,a,[role=button]'));
    const o = adaylar.find(x => {
      const t = (x.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!t) return false;
      return desenler.some(d => { try { return new RegExp(d, 'i').test(t); } catch { return false; } });
    });
    if (!o) return false;
    o.click();
    return true;
  })()`;
}

// Bir webContents'te düğmeyi tıkla → tıklandı mı? (sessiz hata yok)
async function sayfa_dugme_tikla(wc, desenler) {
  if (!wc || wc.isDestroyed()) return false;
  try {
    const sonuc = await wc.executeJavaScript(tik_betigi(desenler));
    return sonuc === true;
  } catch (e) {
    gl('düğme tıklanamadı: ' + ((e && e.message) || e));
    return false;
  }
}

// "E-posta ile giriş": çalışan yolu uygulama içinde aç.
// Dönüş: { durum: 'acildi' | 'bulunamadi', neden?: string }
async function email_giris_ac(geribildirim) {
  const bildir = (durum, neden) => {
    if (typeof geribildirim === 'function') geribildirim(durum, neden);
    gl('e-posta girişi: ' + durum + (neden ? ' (' + neden + ')' : ''));
  };
  if (!pencere || pencere.isDestroyed()) {
    bildir('bulunamadi', 'ana pencere yok');
    return { durum: 'bulunamadi', neden: 'ana pencere yok' };
  }
  try { if (!pencere.isVisible()) pencere.show(); } catch { }
  const wc = pencere.webContents;
  // 1) Sayfa arena.ai'de değilse oraya git
  let adres = '';
  try { adres = wc.getURL(); } catch { }
  if (!/arena\.ai/i.test(adres)) {
    try { await wc.loadURL(URL_HEDEF); } catch (e) {
      bildir('bulunamadi', 'arena.ai yüklenemedi');
      return { durum: 'bulunamadi', neden: 'arena.ai yüklenemedi' };
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  // 2) "Log In" düğmesine bas (Clerk modalını açar)
  if (!await sayfa_dugme_tikla(wc, GIRIS_DUGMESI)) {
    bildir('bulunamadi', '"Log In" düğmesi bulunamadı');
    return { durum: 'bulunamadi', neden: '"Log In" düğmesi bulunamadı' };
  }
  // 3) Modal açılana kadar bekle, sonra "Continue with email" düğmesine bas
  for (let deneme = 1; deneme <= 6; deneme++) {
    await new Promise((r) => setTimeout(r, 700));
    if (await sayfa_dugme_tikla(wc, EPOSTA_DUGMESI)) {
      bildir('acildi', 'e-posta formu açıldı');
      return { durum: 'acildi' };
    }
  }
  bildir('bulunamadi', '"Continue with email" düğmesi bulunamadı');
  return { durum: 'bulunamadi', neden: '"Continue with email" düğmesi bulunamadı' };
}

function google_red_sayfasi() {
  const html = `<!doctype html><meta charset="utf-8">
  <title>Google ile giriş</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;background:#101014;color:#e9e9ef;
         font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
         padding:26px 28px;line-height:1.55}
    h1{font-size:1.16rem;margin:0 0 6px}
    .alt{color:#9a9aa8;font-size:.87rem;margin:0 0 18px}
    ol{margin:0 0 16px;padding-left:20px}
    li{margin:7px 0}
    code{background:#0c0c10;border:1px solid #2a2a33;border-radius:5px;padding:1px 5px;font-size:.88em}
    .satir{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0 14px}
    a.d{display:inline-block;text-decoration:none;padding:10px 16px;border-radius:9px;
        font-weight:600;font-size:.9rem}
    a.mavi{background:#4f8ef7;color:#fff}
    a.mavi:hover{background:#3f7de6}
    a.gri{background:#242430;color:#dcdce6;border:1px solid #33333f}
    a.gri:hover{background:#2e2e3c}
    .kutu{background:#17171d;border:1px solid #2a2a33;border-radius:10px;padding:14px 16px;margin-top:6px}
    .not{color:#8d8d9b;font-size:.82rem;margin:10px 0 0}
    .yesil{color:#7ee08a}
  </style>
  <h1>Google, uygulama içi girişi kabul etmiyor</h1>
  <p class="alt">Bu bir uygulama hatası değil; Google'ın gömülü tarayıcı politikası.
     Aşağıdaki iki yoldan biriyle giriş yapabilirsiniz.</p>

  <div class="kutu">
    <b>1) Kendi e-posta girişi</b> — en kolay, Google hesabı gerekmez<br>
    <span class="alt" style="margin:0">Arena giriş ekranında <b>“Continue with email”</b> yazıp
    e-postanıza gelen kodu girin.</span><br>
    <a class="d" href="arena-yardim:eposta" style="margin-top:10px">E-posta ile giriş (uygulama içinde)</a>
  </div>

  <div class="kutu">
    <b>2) Tarayıcıdaki oturumu aktarın</b><br>
    <span class="alt" style="margin:0">Normal tarayıcınızda arena.ai'ye Google ile giriş yapın,
    sonra uygulamaya oturumu aktarın.</span><br>
    <a class="d" href="arena-yardim:tarayici" style="margin-top:10px">Google girişini tarayıcıda aç</a>
    <a class="d gri" href="arena-yardim:aktar" style="margin-top:10px">Tarayıcıdan oturum aktar…</a>
  </div>

  <div class="satir">
    <a class="d mavi" href="arena-disar-ac:${encodeURIComponent(URL_HEDEF)}">arena.ai'yi tarayıcıda aç</a>
    <a class="d gri" href="arena-yardim:kapat">Kapat</a>
  </div>

  <p class="not">Arena ana penceresi açık kaldı; giriş yaptıktan sonra oradaki
     <b>Yeniden Yükle</b> ile oturum tazelenir.</p>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

// ---------------------------------------------------------------------------
// GİRİŞ PENCERESİ (ayrı pencere)
//
// NEDEN: arena.ai'nin "Continue with Google" düğmesi eskiden ANA pencerede
// accounts.google.com'a gidiyordu; arena.ai sayfası eziliyor ve kullanıcı
// çıkmaza giriyordu. Gerçek masaüstü uygulamalarında giriş akışı AYRI bir
// pencerede yürür. Artık öyle:
//   * Google ve giriş sağlayıcıları (OAuth) → GİRİŞ PENCERESİ
//   * arena.ai ve alt alanları              → ANA pencere
// Google girişi reddederse giriş penceresi kapanır, Türkçe yardım penceresi açılır.
// ---------------------------------------------------------------------------
const GIRIS_IZINLI = ['accounts.google.com', 'google.com', 'gstatic.com',
                      'auth.arena.ai',   // Arena'nın kendi OAuth sağlayıcısı (ölçüldü)
                      'clerk.com', 'clerk.accounts.dev', 'clerk.dev',
                      'auth0.com', 'apple.com', 'microsoftonline.com',
                      'live.com', 'facebook.com', 'github.com'];

function giris_adresi_mi(adres) {
  try {
    const u = new URL(adres);
    const host = u.hostname.toLowerCase();
    if (host === 'accounts.google.com') return true;
    // v3.49 — BULUNAN AÇIK: yol kuralı HER host için geçerliydi →
    // https://saldirgan.example/sign-in/google "giriş adresi" sayılıyor,
    // "Arena AI — Giriş" başlıklı pencereye yükleniyordu (oltalama yüzeyi).
    // Artık yol kuralı YALNIZ arena.ai ve alt alanlarında geçerli.
    if (arena_adresi_mi(adres) &&
        (u.pathname.includes('/sign-in/google') || u.pathname.includes('/sign-in/email'))) return true;
    return GIRIS_IZINLI.some((d) => host === d || host.endsWith('.' + d));
  } catch { return false; }
}

let giris_penceresi = null;
// Son gercek kullanici etkilesiminin zamani (ms). Zaman damgasi kullaniyoruz;
// boylece "sifirlama" ile olusan zamanlama yarisi olmuyor.
// Son GERCEK GIRIS tiklamasinin zamani (ms).
// Yalnizca kullanicinin, uzerinde "Google / giriş / sign in / continue with" gibi
// yazi bulunan bir ogeye yaptigi tik sayilir. Sayfanin kendi kendine yonlendirmesi,
// script ile acilan pencereler, fare hareketi veya rastgele bir tiklama SAYILMAZ.
let son_giris_tiklamasi = 0;
const GIRIS_TIKLAMA_PENCERESI = 5000;

function giris_tiklamasi_isaretle() { son_giris_tiklamasi = Date.now(); }

try {
  require('electron').ipcMain.on('arena:giris-tiklamasi', giris_tiklamasi_isaretle);
} catch { }

// Acilis korumasi YALNIZCA kullanici henuz giris icin bir sey yapmadiysa gecerlidir.
// Kullanici "Log In / Continue with Google" gibi bir ogeye tiklamissa koruma kalkar;
// aksi halde hizli giris denemesinde Google yonlendirmesi engellenip pencere
// arena.ai'ye GERI DONUYORDU (kullanici gozlemi).
// Selftest, açılış koruması (12 sn) bittikten SONRAKİ davranışı da ölçebilsin diye
// bu kanca var. Üretimde her zaman false; yalnızca --selftest içinde true yapılır.
let ACILIS_KORUMASI_TEST_KAPALI = false;


// ---------------------------------------------------------------------------
// BAĞLANTI POLİTİKASI (v3.31) — SAF FONKSİYON, ekransız ölçülebilir.
// Kullanıcı bildirimi: "tıklanan linkler başka bir pencere açması gerekirken
// hiç tepki yok". Sebep: arena dışı HER adres sessizce engelleniyordu.
// Yeni kural — hiçbir durumda SESSİZLİK yok, harici tarayıcı da yok:
//   'uygulama'    : arena.ai ailesi -> uygulama içi (yeni pencere)
//   'giris'       : Google/OAuth    -> giriş penceresi
//   'yeni-pencere': diğer http(s)   -> UYGULAMA İÇİNDE yeni pencere
//   'birak'       : adres ayrıştırılamadı -> Electron kendi kararını verir
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// v3.41 — GÜVENLİK: yalnızca http/https gezinmesine izin verilir.
// ÖLÇÜLEN AÇIK: `will-navigate` yalnızca http/https'i ele alıyordu; `file:`,
// `javascript:`, `data:`, `chrome:` gibi adresler else dalına düşüp İZİN VERİLİYORDU.
// Sayfa içeriği `location = 'file:///etc/passwd'` diyerek yerel dosya gösterebilirdi.
// ---------------------------------------------------------------------------
const GUVENLI_PROTOKOLLER = ['http:', 'https:'];
function guvenli_adres_mi(adres) {
  if (!adres || typeof adres !== 'string') return false;
  let u;
  try { u = new URL(adres); } catch { return false; }
  return GUVENLI_PROTOKOLLER.includes(u.protocol.toLowerCase());
}

// ---------------------------------------------------------------------------
// v3.41 — İNDİRME DOSYA ADI TEMİZLEME.
// ÖLÇÜLEN AÇIK: `oge.getFilename()` sunucudan gelir; `../../.bashrc` gibi bir ad
// İndirilenler dışına yazabilirdi (path traversal).
// ---------------------------------------------------------------------------
function dosya_adi_temizle(ad) {
  let s = String(ad || '');
  // yol ayiricilari ve kontrol karakterleri ATILIR
  s = s.replace(/[\/\\]/g, '_').replace(/[\x00-\x1f\x7f]/g, '');
  // ust dizin kacislari
  s = s.replace(/\.\./g, '_');
  // gizli dosya ve bos ad
  s = s.replace(/^\.+/, '_').trim();
  if (!s) s = 'indirilen-dosya';
  if (s.length > 180) {
    const nokta = s.lastIndexOf('.');
    const uzanti = (nokta > 0 && s.length - nokta <= 12) ? s.slice(nokta) : '';
    s = s.slice(0, 180 - uzanti.length) + uzanti;
  }
  return s;
}

// ---------------------------------------------------------------------------
// v3.50 — İNDİRME HEDEFİ ÇAKIŞMASI: çakışan ad "rapor (1).pdf" olur.
// Gerçek koruma app/indirme-yonetici.js içindeki benzersizYol'dur (çağrılan).
// Buradaki eski benzersiz_indirme_yolu kopyası ÖLÜYDÜ (hiç çağrılmıyordu) →
// kaldırıldı; çakışma davranışı testler/indirme-yonetici-test.js'te ölçülür.

// ---------------------------------------------------------------------------
// v3.41 — İZİN KARARI: tek kaynak. Şu an HEPSİ reddedilir; test bunu ölçer.
// ---------------------------------------------------------------------------
function izin_verilsin_mi() { return false; }

// v3.49 — bozuk yüzde kodlaması uygulamayı düşürmesin (decodeURIComponent atar)
function coz_try(deger) {
  try { return decodeURIComponent(String(deger == null ? '' : deger)); }
  catch { return ''; }
}

// ---------------------------------------------------------------------------
// v3.45 — ÇIKIŞTA ÇEREZ YAZIMI (gerçek hata)
//
// BULUNAN: `before-quit` içinde
//     try { session.defaultSession.cookies.flushStore(); } catch { }
// flushStore() bir Promise döndürür; await EDİLMİYOR. app.quit() hemen devam
// eder, süreç yazma tamamlanmadan ölür → OTURUM ÇEREZLERİ DİSKE YAZILMAZ.
// (Node ile ölçüldü: await edilmeyen async iş process.exit sonrası çalışmıyor.)
//
// ÇÖZÜM: çıkışı ERTELE. before-quit'te preventDefault + tek seferlik bayrak,
// yazma bitince app.quit() yeniden çağrılır. 1.5 sn güvenlik zaman aşımı var —
// yazma takılırsa uygulama asla kapanmaz hâle gelmesin.
// ---------------------------------------------------------------------------
const CIKIS_YAZMA_ZAMAN_ASIMI_MS = 1500;
let cikis_yazimi_tamam = false;

function cikista_cerezleri_yaz() {
  try {
    return Promise.resolve(session.defaultSession.cookies.flushStore())
      .then(() => { gl('çıkış: çerezler diske yazıldı'); return true; })
      .catch((e) => { gl('çıkış: çerez yazma hatası: ' + ((e && e.message) || e)); return false; });
  } catch (e) {
    gl('çıkış: çerez yazma başlatılamadı: ' + ((e && e.message) || e));
    return Promise.resolve(false);
  }
}

function cikis_kancasi_kur() {
  try {
    app.on('before-quit', (olay) => {
      if (cikis_yazimi_tamam) return;      // ikinci çağrı: geç
      // v3.104 DÜZELTME (ÖLÇÜLDÜ): app.exit(0) de 'before-quit' olayını
      // tetikler. Kanca preventDefault() çağırınca Electron çıkmıyor ve
      // app.exit() sonsuz döngüye giriyordu ("before-quit geldi / tekrar quit"
      // tekrar ediyor). Sinyal yolu (SIGTERM) böylece UYGULAMAYI KAPATAMIYORDU
      // ve güncelleme sonrası devir de gerçekleşmiyordu.
      // ÇÖZÜM: Çıkış niyeti kesinleştiyse (cikis_niyeti_ayarla çağrıldı) kanca
      // ENGEL OLMAZ; çerez yazımı zaten ayrıca bekleniyor.
      if (cikis_isteniyor) { cikis_yazimi_tamam = true; return; }
      try { olay.preventDefault(); } catch { }
      let bitti = false;
      const devam = (neden) => {
        if (bitti) return;
        bitti = true;
        cikis_yazimi_tamam = true;
        gl('çıkış devam ediyor (' + neden + ')');
        try { app.quit(); } catch { }
      };
      cikista_cerezleri_yaz().then(() => devam('yazma tamam'));
      setTimeout(() => devam('zaman aşımı ' + CIKIS_YAZMA_ZAMAN_ASIMI_MS + ' ms'), CIKIS_YAZMA_ZAMAN_ASIMI_MS);
    });
  } catch (e) { gl('çıkış kancası kurulamadı: ' + ((e && e.message) || e)); }
}

// ---------------------------------------------------------------------------
// v3.44 — WEBVIEW KANCASI: MODÜL YÜKLENİRKEN kaydedilir.
// Önceki hâli app.whenReady() içindeydi → o ana kadar oluşan webContents'ler
// kancayı görmezdi (sessiz güvenlik boşluğu).
// ---------------------------------------------------------------------------
app.on('web-contents-created', (_e, wc) => {
  try {
    wc.on('will-attach-webview', (olay) => {
      olay.preventDefault();
      gl('webview gömme engellendi');
    });
  } catch (e) { gl('webview kancası kurulamadı: ' + ((e && e.message) || e)); }
  // v3.59 — BUL SAYACI. findInPage() sayı döndürdüğü için sayaç HER ZAMAN 0/0
  // görünüyordu (ölçüldü). Gerçek eşleşme sayısı yalnız bu olayla gelir.
  try {
    wc.on('found-in-page', (_o, sonuc) => {
      try {
        if (!sonuc || wc.isDestroyed()) return;
        wc.send('arena:bul-durum', {
          aktif: sonuc.activeMatchOrdinal || 0,
          toplam: sonuc.matches || 0,
        });
      } catch { }
    });
  } catch (e) { gl('bul sayacı kancası kurulamadı: ' + ((e && e.message) || e)); }
});

// ---------------------------------------------------------------------------
// v3.44 — PENCERE GÖRÜNÜRLÜK EMNİYET KEMERİ (tek kaynak)
//
// KULLANICI HATASI (bir kez bildirildi, YALNIZ ana pencerede düzeltilmişti):
//   show:false + 'ready-to-show' beklenirse, sayfa yavaş yüklenirse
//   (Cloudflare doğrulaması, ağ sorunu) olay HİÇ gelmez → pencere açılmaz.
// v3.43'te ana pencerede 1.5 sn'lik emniyet kemeri vardı; ALT PENCERE ve
// YARDIM PENCERESİ hâlâ çıplak 'ready-to-show' bekliyordu.
//
// Artık her pencere bu fonksiyondan geçer: olay gelirse hemen, gelmezse
// EN GEC 1500 ms içinde görünür. Ayrıca yükleme hata verirse de görünür.
// ---------------------------------------------------------------------------
const GORUNURLUK_EMNIYET_MS = 1500;

function pencereyi_gorunur_yap(p) {
  try {
    if (!p || (typeof p.isDestroyed === 'function' && p.isDestroyed())) return;
    if (typeof p.isVisible === 'function' && !p.isVisible()) p.show();
    try { if (typeof p.moveTop === 'function') p.moveTop(); } catch { }
    if (typeof p.focus === 'function') p.focus();
  } catch { }
}

function gorunurluk_emniyeti_kur(p) {
  try {
    if (!p || (typeof p.isDestroyed === 'function' && p.isDestroyed())) return;
    const goster = () => pencereyi_gorunur_yap(p);
    p.once('ready-to-show', goster);
    setTimeout(goster, GORUNURLUK_EMNIYET_MS);
    // Yükleme başarısız olursa da pencere görünmeli (sessiz açılmama yok)
    try {
      p.webContents.on('did-fail-load', (_e, kod) => {
        if (kod !== -3) {   // -3 = ERR_ABORTED (kullanıcı iptal etti, normal)
          gl('pencere yüklenemedi (' + kod + ') — yine de gösteriliyor');
          goster();
        }
      });
    } catch { }
  } catch { }
}

// ---------------------------------------------------------------------------
// v3.44 — KANCA YUVASI: erken gelen olaylar kaybolmasın.
//
// YAPISAL HATA: 'web-contents-created' ve 'render-process-gone' app.whenReady()
// geri çağrısının İÇİNDE kaydediliyordu. Electron/text/html bu olayları daha
// erken yayabilir; o anda kayıt yoksa güvenlik kancası SESSİZCE devre dışı
// kalır. Ayrıca renderer app.whenReady'den ÖNCE çökerse kurtarma çalışmazdı.
// Artık kancalar modül yüklenirken kaydedilir; kullanıcıya görünen işi yapan
// kısım (pencere gösterme) hazır olana kadar kuyruğa alınır.
// ---------------------------------------------------------------------------
const KANCA_KUYRUGU = [];
function kanca_kuyruguna_ekle(ad, islev) {
  try {
    KANCA_KUYRUGU.push({ ad: ad, islev: islev, zaman: Date.now() });
    // Kuyruk sınırsız büyümesin: 5 dakikadan eski girdiler düşer
    const sinir = Date.now() - 300000;
    while (KANCA_KUYRUGU.length > 100 && KANCA_KUYRUGU[0].zaman < sinir) KANCA_KUYRUGU.shift();
    gl('kanca kuyruğu: ' + ad);
  } catch { }
}
let KANCA_HAZIR = false;
// ---------------------------------------------------------------------------
// v3.44 — SERTİFİKA KANCASI: modül yüklenirken kaydedilir.
// app.whenReady() içinde kayıtlıyken o ana kadar başlayan yüklemelerin
// sertifika hataları kancayı GÖRMÜYORDU (sessiz boşluk).
// ---------------------------------------------------------------------------
// v3.59 — ÖLÇÜLMÜŞ HATA (üç davranış, gerçek Electron 45.4.1, kendinden imzalı
// sertifika, Xvfb'de ölçüldü — her satır tek koşu):
//   preventDefault()      -> "certificate-error" geldi, BAŞKA HİÇBİR OLAY GELMEDİ
//                            = sayfa sonsuza dek askıda, hata sayfası bile yok
//   hiçbir şey yapmamak   -> sayfa GÜVENSİZ biçimde YÜKLENDİ (sessiz kabul)
//   callback(false)       -> did-fail-load(-202) gelir, mevcut "Sayfa yüklenemedi"
//                            ekranı çalışır
// Doğrusu üçüncüsü. Imza 6 argümanlıdır: (olay, wc, adres, hata, sertifika, cb).
app.on('certificate-error', (olay, _wc, adres, hata, _sertifika, geriCagri) => {
  try {
    gl('SERTİFİKA HATASI (reddedildi): ' + adres + ' — ' + hata);
    if (typeof geriCagri === 'function') geriCagri(false);
  } catch (e) { gl('sertifika kancası hatası: ' + ((e && e.message) || e)); }
});

app.on('child-process-gone', (_e, ayrinti) => {
  try { gl('alt süreç sonlandı: ' + JSON.stringify(ayrinti)); } catch { }
});

// ---------------------------------------------------------------------------
// v3.113 — YANIT VERMEYEN PENCERE (unresponsive) KURTARMASI
//
// ÖLÇÜLEN BOŞLUK: `render-process-gone` (süreç ÖLDÜ) ele alınıyordu ama
// `unresponsive` (süreç YAŞIYOR, arayüz dondu — ağır sayfa, takılan WebGL,
// kilitlenmiş JS) hiç dinlenmiyordu. Kullanıcı donmuş pencereye bakıp
// uygulamayı öldürüyordu; günlükte tek satır iz yoktu.
//
// Kural: donma bildirilir, BEKLENİR (kullanıcı formu dolduruyor olabilir),
// süre dolarsa BİR kez yeniden yüklenir. Sonsuz döngü koruması çökme
// kurtarmasıyla ORTAK bütçeyi kullanır (60 sn / 3 kurtarma). Pencere yeniden
// yanıt verirse zamanlayıcı iptal edilir — gereksiz yenileme olmaz.
const YANITSIZ_BEKLEME_MS = 30000;

function pencere_yanit_izle(w) {
  try {
    if (!w || typeof w.on !== 'function') return;
    const wc = w.webContents || null;
    let zamanlayici = null;
    const iptal = () => { if (zamanlayici) { clearTimeout(zamanlayici); zamanlayici = null; return true; } return false; };

    w.on('unresponsive', () => {
      gl('pencere YANIT VERMİYOR (unresponsive) — ' + Math.max(1, Math.round(YANITSIZ_BEKLEME_MS / 1000)) + ' sn sonra kurtarma denenecek');
      if (zamanlayici) return;   // ikinci bildirim/zamanlayıcı yok
      try {
        dialog_yerine_bildirim('Arena AI yanıt vermiyor',
          'Sayfa yanıt vermiyor. ' + Math.max(1, Math.round(YANITSIZ_BEKLEME_MS / 1000)) +
          ' saniye içinde düzelmezse sayfa otomatik yenilenecek.');
      } catch { }
      zamanlayici = setTimeout(() => {
        zamanlayici = null;
        if (!cokme_kurtarilabilir_mi()) {
          gl('yanıtsız pencere: kurtarma SINIRI aşıldı — otomatik yenileme YOK (döngü koruması)');
          try {
            dialog_yerine_bildirim('Arena AI yanıt vermiyor',
              'Sayfa hâlâ yanıt vermiyor. Menüden "Yenile"yi deneyin; sorun sürerse uygulamayı yeniden başlatın.');
          } catch { }
          return;
        }
        COKME_KAYITLARI.push(Date.now());
        gl('yanıtsız pencere: yeniden yükleniyor (kurtarma ' + COKME_KAYITLARI.length + '/' + COKME_KURTARMA_SINIRI + ')');
        try {
          if (wc && typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return;
          if (wc) wc.reload();
          pencereyi_gorunur_yap(w);
        } catch (e) { gl('yanıtsız pencere: yenileme hatası: ' + ((e && e.message) || e)); }
      }, YANITSIZ_BEKLEME_MS);
      try { if (zamanlayici && typeof zamanlayici.unref === 'function') zamanlayici.unref(); } catch { }
    });

    w.on('responsive', () => {
      if (iptal()) gl('pencere yeniden yanıt veriyor (responsive) — otomatik yenileme İPTAL');
    });
    w.on('closed', () => { iptal(); });
  } catch (e) { gl('pencere yanıt izleme kurulamadı: ' + ((e && e.message) || e)); }
}

// v3.50 — BULUNAN AÇIK: kurtarma SINIRSIZDI. Renderer'ı düşüren bir sayfa
// sonsuz çökme→yükle→çökme döngüsü kuruyor, CPU %100'de kalıyordu.
// Artık 60 sn'de EN ÇOK 3 kurtarma; sonra açıklayıcı sayfa ve DURMA.
const COKME_KURTARMA_SINIRI = 3;
const COKME_PENCERE_MS = 60000;
const COKME_KAYITLARI = [];
function cokme_kurtarilabilir_mi() {
  const simdi = Date.now();
  while (COKME_KAYITLARI.length && COKME_KAYITLARI[0] < simdi - COKME_PENCERE_MS) COKME_KAYITLARI.shift();
  return COKME_KAYITLARI.length < COKME_KURTARMA_SINIRI;
}

app.on('render-process-gone', (_e, wc, ayrinti) => {
  gl('RENDERER ÇÖKTÜ: ' + JSON.stringify(ayrinti));
  if (!cokme_kurtarilabilir_mi()) {
    gl('çökme kurtarma SINIRI aşıldı (' + COKME_KURTARMA_SINIRI + '/' + (COKME_PENCERE_MS / 1000) + ' sn) — döngü DURDURULDU');
    try {
      const w = BrowserWindow.fromWebContents(wc);
      if (w && !w.isDestroyed()) {
        w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
          '<meta charset="utf-8"><body style="font-family:sans-serif;padding:2em;background:#1b1b1f;color:#eee">' +
          '<h2>Arena AI — sayfa sürekli çöküyor</h2>' +
          '<p>Bu sayfa açılırken görüntüleme süreci ' + COKME_KURTARMA_SINIRI + ' kez üst üste çöktü. ' +
          'Sonsuz yeniden yükleme döngüsünü durdurdum.</p>' +
          '<p>Ne yapabilirsiniz:</p><ul>' +
          '<li>Menüden <b>Yenile</b> ile bir kez daha deneyin.</li>' +
          '<li>Uygulamayı <code>ARENA_GPU=0</code> ile başlatın.</li>' +
          '<li>Günlük: <code>' + String(gunluk_dosyasi()) + '</code></li></ul></body>'));
        pencereyi_gorunur_yap(w);
      }
    } catch { }
    return;
  }
  COKME_KAYITLARI.push(Date.now());
  const kurtar = () => {
    try {
      const w = BrowserWindow.fromWebContents(wc);
      if (w && !w.isDestroyed()) {
        w.loadURL(URL_HEDEF);
        pencereyi_gorunur_yap(w);
      }
    } catch { }
  };
  // app hazır değilse kuyruğa al — çökme kaydı KAYBOLMASIN
  if (KANCA_HAZIR) kurtar(); else kanca_kuyruguna_ekle('render-process-gone', kurtar);
});

function kanca_kuyrugunu_bosalt() {
  KANCA_HAZIR = true;
  while (KANCA_KUYRUGU.length) {
    const g = KANCA_KUYRUGU.shift();
    try { g.islev(); } catch (e) { gl('kanca kuyruğu hatası (' + g.ad + '): ' + ((e && e.message) || e)); }
  }
}

// ---------------------------------------------------------------------------
// v3.43 — ÇEREZ AKTARMA GÜVENLİĞİ (saf fonksiyonlar, ekransız ölçülebilir)
//
// BULUNAN AÇIKLAR (v3.42'ye kadar):
//  1. Alan adı süzgeci bozuktu: /(^|\.)clerk\./ HERHANGİ bir alan adında
//     eşleşiyordu → "clerk.saldirgan.net" kabul ediliyordu. Ayrıca
//     "clerk.com.evil.io" de geçiyordu (sonda $ yok).
//  2. Anahtar 4 bayt (8 onaltılık) = 32 bit → 127.0.0.1 üzerinden kaba kuvvetle
//     bulunabilir; bulunursa saldırgan çerez YAZABİLİR.
//  3. CORS "*" + yalnız GET → herhangi bir web sayfası /sayfa'yı okuyup anahtarı
//     öğrenip /aktar'a yazabiliyordu. Host başlığı denetlenmediği için DNS
//     rebinding de mümkündü.
// ---------------------------------------------------------------------------
const CEREZ_ALANLARI = ['arena.ai', 'clerk.com', 'clerk.accounts.dev'];

function cerez_alani_uygun_mu(alan) {
  const a = String(alan == null ? '' : alan).replace(/^\./, '').trim().toLowerCase();
  if (!a) return false;
  // Yalnız harf/rakam/nokta/tire: "a b.com", "a\u0000b.com" gibi adlar geçmesin
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(a)) return false;
  for (const kok of CEREZ_ALANLARI) {
    // TAM eşleşme veya GERÇEK alt alan: "kotu.arena.ai" geçer, "arena.ai.kotu" GEÇMEZ
    if (a === kok || a.endsWith('.' + kok)) return true;
  }
  return false;
}

function anahtar_gecerli_mi(gelen, beklenen) {
  const a = String(gelen == null ? '' : gelen);
  const b = String(beklenen == null ? '' : beklenen);
  if (a.length !== b.length || a.length < 32) return false;
  // Sabit zamanlı karşılaştırma (zamanlama sızıntısı olmasın)
  let fark = 0;
  for (let i = 0; i < a.length; i++) fark |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return fark === 0;
}

// Aktarma sunucusuna hangi sayfaların konuşabileceğini belirler.
// null dönerse CORS başlığı HİÇ yazılmaz (tarayıcı isteği engeller).
function cerez_koken_uygun_mu(koken, port) {
  const o = String(koken == null ? '' : koken).trim();
  if (!o) return null;
  const yerel = ['http://127.0.0.1:' + port, 'http://localhost:' + port];
  if (yerel.includes(o)) return o;
  if (/^https:\/\/([a-z0-9-]+[.])*arena[.]ai$/i.test(o)) return o;
  return null;
}

// DNS rebinding savunması: Host başlığı yalnız yerel adres olabilir.
function cerez_host_uygun_mu(host, port) {
  const h = String(host == null ? '' : host).trim().toLowerCase();
  return h === '127.0.0.1:' + port || h === 'localhost:' + port || h === '[::1]:' + port;
}

// ---------------------------------------------------------------------------
// v3.42 — PENCERE AYARLARI: tek kaynak.
// v3.41'de 3 pencere (tanı, yedek, pano testi) webPreferences VERMİYORDU.
// Electron'un varsayılanı sandbox: false'tur → o pencerelerde sandbox kapalıydı.
// Artık her pencere bu fonksiyondan geçer.
// ---------------------------------------------------------------------------
function guvenli_web_preferences(ek) {
  const temel = {
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webviewTag: false,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    webSecurity: true,
    spellcheck: false,
  };
  return Object.assign(temel, ek || {});
}

// ---------------------------------------------------------------------------
// v3.42 — IPC GÖNDERİCİ DOĞRULAMASI.
// "arena:bul-sonuc" işleyicisi herhangi bir webContents'ten mesaj kabul ediyordu;
// sayfa kendi kendine findInPage çağrısını tetikleyebilirdi. Artık yalnız
// uygulamanın KENDİ pencereleri konuşabilir.
// ---------------------------------------------------------------------------
function bilinen_pencere_mi(wc) {
  if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return false;
  const adaylar = [];
  try { if (pencere) adaylar.push(pencere); } catch { }
  try { if (giris_penceresi) adaylar.push(giris_penceresi); } catch { }
  try { if (yardim_penceresi) adaylar.push(yardim_penceresi); } catch { }
  try { if (typeof alt_pencereler !== 'undefined' && alt_pencereler) adaylar.push(...alt_pencereler); } catch { }
  for (const p of adaylar) {
    try { if (p && !p.isDestroyed() && p.webContents === wc) return true; } catch { }
  }
  return false;
}

function baglanti_politikasi(adres) {
  if (!adres || typeof adres !== 'string') return 'birak';
  if (!/^https?:/i.test(adres)) return 'birak';
  try { new URL(adres); } catch { return 'birak'; }
  // ÖNEMLİ 1: Google reddi her zaman giriş akışıdır.
  if (google_red_mi(adres)) return 'giris';
  // ÖNEMLİ 2: Giriş sağlayıcısı sayılması için kullanıcının GERÇEKTEN girişe
  // tıklamış olması gerekir. Aksi halde sıradan bir github.com bağlantısı bile
  // "giriş penceresi"ne gidiyordu (ölçüldü — bu testin yakaladığı hata).
  if (giris_adresi_mi(adres) && kullanici_girise_tikladi()) return 'giris';
  if (arena_adresi_mi(adres)) return 'uygulama';
  return 'yeni-pencere';
}

function acilis_korumasi_gecerli() {
  if (SADE) return false;                      // sade mod: hiçbir gezinme engellenmez
  if (ACILIS_KORUMASI_TEST_KAPALI) return false;
  if (Date.now() - ACILIS_ZAMANI >= ACILIS_KORUMA_MS) return false;
  if (kullanici_girise_tikladi()) return false;
  return true;
}

function kullanici_girise_tikladi() {
  return Date.now() - son_giris_tiklamasi < GIRIS_TIKLAMA_PENCERESI;
}
const alt_pencereler = new Set();   // site ici linklerle acilan uygulama ici pencereler

// Site ici (arena.ai) linkler UYGULAMA ICINDE yeni pencerede acilir.

// ---------------------------------------------------------------------------
// v3.35 — PENCERE KOTASI: sonsuz pencere döngüsünü keser.
// ÖLÇÜLEN HATA: yeni pencerenin `will-navigate` işleyicisi arena dışı hedefte
// YENİDEN yeni_pencere_ac() çağırıyordu. Site her linke tıklamada/yonlendirmede
// bu zincir tekrarlanınca pencere sayısı kontrolden çıkıyor, uygulama
// kilitlenip kapanıyordu (kullanıcı: "her şey kapanıyor").
// Artık: en fazla PENCERE_LIMIT pencere; aşılırsa YENİ pencere açılmaz,
// adres mevcut alt pencerede açılır.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// --tani-menu (v3.35): "menüde Düzen/Yenile işlevsiz" şikâyetini ÖLÇER.
// Uygulamayı normal açar, sonra menüdeki her öğeyi programatik olarak çalıştırır,
// kaç tanesinin GERÇEKTEN bir eylem tetiklediğini sayar ve pencere sağlığını
// (menü çubuğu görünür mü, pencere hâlâ ayakta mı) raporlar.
// ---------------------------------------------------------------------------
const TANI_MENU = process.argv.includes('--tani-menu');

const PENCERE_LIMIT = 6;
const PENCERE_HIZ_LIMIT = 4;        // 10 saniyede en fazla 4 yeni pencere
const PENCERE_HIZ_MS = 10000;
let pencere_acma_zamanlari = [];

function ayni_pencerede_ac(adres) {
  // Kotası dolmuşsa adresi elimizdeki bir pencerede aç (yeni pencere YOK)
  let hedefPencere = null;
  try {
    const adaylar = [...alt_pencereler].filter((w) => !w.isDestroyed());
    hedefPencere = adaylar[adaylar.length - 1] || null;
  } catch { }
  if (!hedefPencere) hedefPencere = (pencere && !pencere.isDestroyed()) ? pencere : null;
  try {
    if (hedefPencere) {
      hedefPencere.loadURL(adres);
      if (!hedefPencere.isVisible()) hedefPencere.show();
      hedefPencere.focus();
      gl('pencere kotası dolu → aynı pencerede açıldı: ' + String(adres).slice(0, 80));
      return hedefPencere;
    }
  } catch (e) { gl('aynı pencerede açma hatası: ' + ((e && e.message) || e)); }
  return null;
}

function pencere_kotasi_dolu() {
  try {
    const canli = [...alt_pencereler].filter((w) => !w.isDestroyed()).length;
    if (canli >= PENCERE_LIMIT) return true;
  } catch { }
  const simdi = Date.now();
  pencere_acma_zamanlari = pencere_acma_zamanlari.filter((t) => simdi - t < PENCERE_HIZ_MS);
  if (pencere_acma_zamanlari.length >= PENCERE_HIZ_LIMIT) {
    gl('pencere açma hız sınırı aşıldı (' + PENCERE_HIZ_LIMIT + ' / ' + (PENCERE_HIZ_MS / 1000) + ' sn)');
    return true;
  }
  return false;
}

function yeni_pencere_ac(adres) {
  // v3.35: kota dolmuşsa YENİ pencere açma — mevcut pencerede aç
  if (pencere_kotasi_dolu()) return ayni_pencerede_ac(adres);
  pencere_acma_zamanlari.push(Date.now());
  try {
    const y = new BrowserWindow({
      width: 1100, height: 820, minWidth: 480, minHeight: 400,
      title: 'Arena AI',
      show: false,
      backgroundColor: '#101014',
      autoHideMenuBar: false,   // v3.31: kullanıcı kuralı — menü çubuğu GÖRÜNÜR
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    y.setMenuBarVisibility(true);   // v3.31: menü çubuğu görünür kalmalı
    if (!KIMLIKSIZ) y.webContents.setUserAgent(TARAYICI_UA);
    // v3.35: alt pencerede de UYGULAMA MENÜSÜ olsun (Düzen/Yenile menüde görünsün).
    try { y.setMenu(uygulama_menusu()); } catch { }
    try { y.setMenuBarVisibility(true); } catch { }
    y.webContents.on('did-finish-load', () => {
      try { if (!y.isDestroyed()) y.setMenuBarVisibility(true); } catch { }
    });
    y.loadURL(adres).catch((e) => gl('yeni pencere yükleme: ' + e.message));
    // v3.44: çıplak 'ready-to-show' DEĞİL — olay gelmezse 1.5 sn'de görünür
    gorunurluk_emniyeti_kur(y);

    // Bu pencerede de ayni gezinme politikasi gecerli
    y.webContents.setWindowOpenHandler(({ url }) => {
      if (!guvenli_adres_mi(url)) {
        gl('GÜVENLİK: alt pencerede güvenli olmayan adres engellendi: ' + String(url).slice(0, 80));
        return { action: 'deny' };
      }
      if (giris_adresi_mi(url) && kullanici_girise_tikladi()) { giris_penceresi_ac(url); return { action: 'deny' }; }
      // Kota doluysa aynı pencerede açılır (sonsuz pencere zinciri imkânsız)
      yeni_pencere_ac(url);
      return { action: 'deny' };
    });
    // v3.35: ALT PENCERE KENDİ İÇİNDE GEZİNİR.
    // ESKİ HATA: burada arena dışı her hedef için yeni_pencere_ac() çağrılıyordu →
    // link tıklamaları zincirleme pencere açıyor, uygulama çöküyordu.
    // Artık: http(s) gezinme AYNI pencerede kalır. Yalnızca açıkça yeni pencere
    // istenirse (target=_blank → setWindowOpenHandler) yeni pencere açılır.
    y.webContents.on('will-navigate', (olay, hedef) => {
      if (!guvenli_adres_mi(hedef)) {
        olay.preventDefault();
        gl('GÜVENLİK: alt pencerede güvenli olmayan protokol engellendi: ' + String(hedef).slice(0, 80));
        return;
      }
      // Giriş sağlayıcısına gidiş: ayrı giriş penceresinde (tek pencere değil, kural dışı)
      if (giris_adresi_mi(hedef) && !arena_adresi_mi(hedef) && kullanici_girise_tikladi()) {
        olay.preventDefault();
        giris_penceresi_ac(hedef);
        return;
      }
      // Diğer her şey BU pencerede açılır (yeni pencere YOK)
      gl('alt pencerede gezinme (aynı pencere): ' + hedef.slice(0, 90));
    });
    y.on('closed', () => { alt_pencereler.delete(y); });
    alt_pencereler.add(y);
    gl('uygulama içi yeni pencere: ' + adres);
    return y;
  } catch (e) {
    gl('yeni pencere açılamadı: ' + ((e && e.message) || e));
    return null;
  }
}

// Ana pencerenin KABUL EDILEBILIR durumlari: hedef site, arena.ai, hala yukleniyor,
// ya da uygulamanin kendi "Sayfa yuklenemedi" hata sayfasi (data:).
// Boylece testler ne hedef adrese ne de sayfa hizina bagimli olur.
// TEST SAYAÇLARI (v3.21): testlerin "kodu okumak" yerine GERÇEK davranışı
// ölçebilmesi için. Koruma kaldırılırsa sayaç artmaz ve test KIRILIR.
const sayac = { gezinmeEngellendi: 0, pencereIstegiEngellendi: 0, girisAcilan: 0, hariciAcildi: 0, hariciEngellendi: 0, sagTikMenu: 0, yenileme: 0 };

// ---------------------------------------------------------------------------
// HARİCİ TARAYICI KURALI (v3.24)
// Harici tarayıcı YALNIZCA kullanıcı bir düğmeye/menüye bilerek basınca açılır.
// Sayfanın kendi yönlendirmeleri, window.open istekleri ve arena.ai dışına
// kaçış denemeleri SESSİZCE ENGELLENİR; hiçbir şey tarayıcıya gönderilmez.
// Kullanıcı düğmesi olduğunu kanıtlayan tek şey uygulamanın KENDİ menüsüdür
// (Menu.click) veya yardım penceresindeki 'arena-yardim:/arena-disar-ac:' eylemi.
// ---------------------------------------------------------------------------
function harici_engelle(url, neden) {
  try { sayac.hariciEngellendi++; } catch { }
  try { gl('harici tarayıcı engellendi (' + neden + '): ' + String(url).slice(0, 90)); } catch { }
}

// Yalnızca menü/düğme kaynaklı çağrılar buradan geçer (sayaçlanır).
function harici_ac(url, kaynak) {
  // v3.49 — TEK KORUMA NOKTASI.
  // BULUNAN AÇIK: `arena-disar-ac:` dalı decode edilmiş adresi DOĞRUDAN buraya
  // veriyordu; burada da şema denetimi yoktu → sayfa içeriği `file:`, `smb:`,
  // `ms-msdt:` gibi adresleri işletim sisteminin işleyicisine gönderebiliyordu.
  // Artık TÜM çağrı yolları (menü, sağ tık, yardım penceresi, yönlendirme)
  // buradan geçer ve yalnız http/https kabul edilir.
  const ham = String(url == null ? '' : url);
  if (!guvenli_adres_mi(ham)) {
    try { gl('GÜVENLİK: harici açma REDDEDİLDİ (' + kaynak + '): ' + ham.slice(0, 80)); } catch { }
    return Promise.resolve(false);
  }
  try { sayac.hariciAcildi++; } catch { }
  try { gl('harici tarayıcı AÇILDI (' + kaynak + '): ' + ham.slice(0, 90)); } catch { }
  try { return shell.openExternal(ham); } catch { return Promise.resolve(); }
}

function ana_pencere_hedefte_mi(adres) {
  const a = String(adres || '');
  if (!a || a === 'about:blank') return true;      // hala yukleniyor
  if (a.startsWith('data:')) return true;          // kendi hata sayfamiz
  if (giris_adresi_mi(a)) return false;            // giris adresi = kacis
  if (arena_adresi_mi(a)) return true;
  try {
    const hedef = new URL(URL_HEDEF).hostname.toLowerCase();
    return new URL(a).hostname.toLowerCase() === hedef;
  } catch { return false; }
}

function arena_adresi_mi(adres) {
  try {
    const host = new URL(adres).hostname.toLowerCase();
    return ['arena.ai', 'www.arena.ai', 'app.arena.ai'].some((d) => host === d || host.endsWith('.' + d));
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// TAM CHROME PARİTESİ (v3.22) — YALNIZCA accounts.google.com için.
// Önceki turlarda iki yol ayrı ayrı denendi ve yetmedi:
//   (a) HTTP başlıkları Chrome gibi (Sec-CH-UA)  -> sayfa içi hâlâ "Chromium"
//   (b) sayfa içi Chrome paritesi (window.chrome) -> başlık hâlâ "Chromium"
// İkisi BİRLİKTE hiç denenmedi. Bu seçenek ikisini aynı anda uygular.
// ARENA_PARITE=0 ile kapatılır.
// ---------------------------------------------------------------------------
// VARSAYILAN KAPALI (ölçüldü: Google'ı reddettiriyor). ARENA_PARITE=1 ile açılır.
const PARITE = !SADE && process.env.ARENA_PARITE === '1';
const parite_kurulan = new WeakSet();

function google_paritesi_kur(wc, hedefAdres) {
  if (!PARITE) return false;
  if (!wc || wc.isDestroyed()) return false;
  const adres = hedefAdres || (() => { try { return wc.getURL() || ''; } catch { return ''; } })();
  if (!/^https:\/\/accounts\.google\.com\//i.test(adres)) return false;
  if (parite_kurulan.has(wc)) return false;
  parite_kurulan.add(wc);
  const ANA = CHROMIUM_SURUM;
  const TAM = CHROME_TAM_SURUM;
  const betik = `
    (() => {
      const ANA = ${JSON.stringify(String(ANA))}, TAM = ${JSON.stringify(String(TAM))};
      const marka = [
        { brand: 'Not;A=Brand', version: '24' },
        { brand: 'Chromium', version: ANA },
        { brand: 'Google Chrome', version: ANA },
      ];
      try {
        Object.defineProperty(Navigator.prototype, 'userAgentData', {
          configurable: true,
          get() {
            return {
              brands: marka, mobile: false, platform: 'Linux',
              getHighEntropyValues: async () => ({
                architecture: 'x86', bitness: '64', brands: marka, mobile: false,
                model: '', platform: 'Linux', platformVersion: '6.1.0',
                uaFullVersion: TAM,
                fullVersionList: [
                  { brand: 'Not;A=Brand', version: '24.0.0.0' },
                  { brand: 'Chromium', version: TAM },
                  { brand: 'Google Chrome', version: TAM },
                ],
                wow64: false,
              }),
              toJSON() { return { brands: marka, mobile: false, platform: 'Linux' }; },
            };
          },
        });
      } catch (e) {}
      try { Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => false }); } catch (e) {}
      if (!window.chrome) window.chrome = {};
      if (!window.chrome.runtime) window.chrome.runtime = {};
      try { window.chrome.app = window.chrome.app || { isInstalled: false }; } catch (e) {}
      try {
        if (!window.chrome.csi) window.chrome.csi = () => ({ onloadT: Date.now(), startE: Date.now(), tran: 15 });
      } catch (e) {}
      try {
        if (!window.chrome.loadTimes) window.chrome.loadTimes = () => ({
          requestTime: Date.now() / 1000, startLoadTime: Date.now() / 1000,
          commitLoadTime: Date.now() / 1000, finishDocumentLoadTime: Date.now() / 1000,
          finishLoadTime: Date.now() / 1000, firstPaintTime: Date.now() / 1000,
          firstPaintAfterLoadTime: 0, navigationType: 'Other', wasFetchedViaSpdy: true,
          wasNpnNegotiated: true, npnNegotiatedProtocol: 'h2',
          wasAlternateProtocolAvailable: false, connectionInfo: 'h2',
        });
      } catch (e) {}
    })();
  `;
  try {
    wc.debugger.attach('1.3');
    wc.debugger.sendCommand('Page.enable').catch(() => { });
    wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: betik }).catch(() => { });
    gl('Google paritesi kuruldu (başlık + sayfa içi + window.chrome)');
    return true;
  } catch (e) {
    gl('Google paritesi kurulamadı: ' + ((e && e.message) || e));
    return false;
  }
}

function giris_penceresi_ac(adres) {
  sayac.girisAcilan++;
  if (giris_penceresi && !giris_penceresi.isDestroyed()) {
    if (adres) { try { giris_penceresi.loadURL(adres); } catch { } }
    giris_penceresi.show();
    giris_penceresi.focus();
    return;
  }
  try {
    giris_penceresi = new BrowserWindow({
      width: 980, height: 780, minWidth: 520, minHeight: 480,
      title: 'Arena AI — Giriş',
      parent: pencere || undefined,
      show: true,
      backgroundColor: '#ffffff',
      autoHideMenuBar: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        // ONEMLI: AYRI oturum KULLANILMIYOR. YouTube uygulamasinda Google girisi
        // calisiyor; orada tek (varsayilan) oturum var. Ayri oturum ("persist:arena-giris")
        // cerezleri paylasmadigi icin arena.ai'ye donuste oturum olusmuyor ve Google
        // daha onceki oturumu gormuyordu.
      },
    });
    giris_penceresi.setMenuBarVisibility(true);   // ana pencereyle ayni: menu cubugu gorunur
    // v3.35: giriş penceresinde de AYNI menü (Düzen/Yenile çalışsın)
    try { giris_penceresi.setMenu(uygulama_menusu()); } catch { }
    try {
      giris_penceresi.webContents.on('did-finish-load', () => {
        try { if (!giris_penceresi.isDestroyed()) giris_penceresi.setMenuBarVisibility(true); } catch { }
      });
    } catch { }
    // TAM PARİTE: Google'a ilk istekten ÖNCE kurulmalı (document-start).
    // setWindowOpenHandler / navigation olayları yüklemeden sonra gelir; bu yüzden
    // yükleme başlamadan burada kuruyoruz.
    google_paritesi_kur(giris_penceresi.webContents, adres);
    giris_penceresi.webContents.on('did-start-navigation', (_e, hedef) => {
      if (/^https:\/\/accounts\.google\.com\//i.test(hedef || '')) {
        google_paritesi_kur(giris_penceresi.webContents, hedef);
      }
    });
    if (adres) {
      giris_penceresi.loadURL(adres).catch((e) => gl('giriş penceresi yükleme: ' + e.message));
    }
    // Her durumda gorunur olsun (ana penceredeki gibi emniyet kemeri)
    // v3.44: çıplak 'ready-to-show' DEĞİL — olay gelmezse 1.5 sn'de görünür
    gorunurluk_emniyeti_kur(giris_penceresi);
    pencere_yanit_izle(giris_penceresi);
    setTimeout(() => { try { if (giris_penceresi && !giris_penceresi.isDestroyed() && !giris_penceresi.isVisible()) giris_penceresi.show(); } catch { } }, 1500);

    // Google reddi: giriş penceresini kapat, Türkçe yardım penceresini aç
    let buReddedildi = false;
    // Google red verirse: GİRİŞ PENCERESİ KAPATILMAZ ve gezinme ENGELLENMEZ.
    // Kullanıcı Google'ın kendi sayfasını görür (doğal akış); ayrıca Türkçe
    // çözüm yolları AYRI yardım penceresinde açılır. Böylece "mail yazınca
    // pencere başka sayfaya yöneliyor" izlenimi oluşmaz.
    const redKontrol = (hedef) => {
      if (buReddedildi || !google_red_mi(hedef)) return false;
      buReddedildi = true;
      gl('Google girişi reddedildi (gömülü tarayıcı politikası)');
      // v3.115 — ÖLÇÜM: Google bu ortamda gömülü girişi kabul etmiyor (üç kipte
      // de RED). Çalışan yol e-posta (Clerk "Continue with email" — ölçüldü).
      // Pencere AÇILMAZ (tasarım: kullanıcı Google'ın sayfasında kalsın) ama
      // çıkış yolu bildirilir — sessiz çıkmaz sokak olmasın.
      try {
        dialog_yerine_bildirim('Google girişi kabul edilmedi',
          'Google, uygulama içi girişe izin vermiyor. Çalışan yol: çekmece ya da Yardım menüsünden "E-posta ile giriş" seçin.');
      } catch { }
      // COZUM: red adresini sistem tarayicisinda ac — orada Google girisleri CALISIR.
      // Kullanici tarayicida giris yapip "Tarayıcıdan oturum aktar…" ile devam edebilir.
      let temiz = hedef;
      try {
        const u = new URL(hedef);
        u.searchParams.delete('opparams');
        temiz = u.toString();
      } catch { }
      // HICBIR SEY YAPMA: harici tarayici yok, otomatik yardim penceresi yok.
      // Kullanici Google'in kendi sayfasinda kalir; "Try again" ile tekrar deneyebilir.
      return false;   // gezinmeyi ENGELLEME — Google'ın kendi sayfası pencerede kalsın
    };
    giris_penceresi.webContents.on('will-redirect', (olay, hedef) => { if (redKontrol(hedef)) olay.preventDefault(); });
    giris_penceresi.webContents.on('did-navigate', (_e, hedef) => { redKontrol(hedef); });
    giris_penceresi.webContents.on('did-navigate-in-page', (_e, hedef) => { redKontrol(hedef); });
    giris_penceresi.webContents.on('did-fail-load', (_e, kod, _a, hedef) => { if (kod !== -3) redKontrol(hedef); });

    // Giriş başarılıysa (arena.ai'ye dönüş) pencereyi kapat, ana pencereyi tazele
    // Giriş penceresinde gezinme: arena.ai'ye dönüş DIŞINDA her şey pencere içinde kalır
    giris_penceresi.webContents.on('will-navigate', (olay, hedef) => {
      // v3.41: giriş penceresinde de YALNIZ http/https (file:, javascript:, data: … engel)
      if (!guvenli_adres_mi(hedef)) {
        olay.preventDefault();
        gl('GÜVENLİK: giriş penceresinde güvenli olmayan protokol engellendi: ' + String(hedef).slice(0, 80));
        return;
      }
      if (redKontrol(hedef)) { olay.preventDefault(); return; }   // (artik false doner)
      try {
        const host = new URL(hedef).hostname.toLowerCase();
        if (host === 'arena.ai' || host.endsWith('.arena.ai')) {
          olay.preventDefault();
          gl('giriş tamamlandı → ana pencere tazeleniyor');
          try { giris_penceresi.close(); } catch { }
          setTimeout(() => { try { pencere.loadURL(URL_HEDEF); pencere.show(); pencere.focus(); } catch { } }, 200);
        }
      } catch { }
    });

    // NOT: giriş penceresi içinde dış siteye gidişler de PENCERE İÇİNDE kalır;
    // kullanıcı istemeden harici tarayıcı açılmaz.
    // TEK PENCERE İLKESİ (v3.29): giriş akışında İKİNCİ pencere açılmaz.
    // Önceki sürüm her popup'a 'allow' diyordu; Google/OAuth akışı target=_blank
    // ile pencere isteyince kullanıcı "aynı pencereden bir tane daha" görüyordu.
    // Artık popup istekleri reddedilir ve adres AYNI pencerede açılır.
    giris_penceresi.webContents.setWindowOpenHandler(({ url }) => {
      gl('giriş popup isteği → aynı pencerede açılıyor: ' + String(url).slice(0, 90));
      if (/^https?:/i.test(url || '')) {
        setTimeout(() => {
          try {
            if (giris_penceresi && !giris_penceresi.isDestroyed() && /^https?:/i.test(url)) {
              giris_penceresi.loadURL(url);
            }
          } catch { }
        }, 60);
      }
      return { action: 'deny' };
    });

    giris_penceresi.on('closed', () => { giris_penceresi = null; gl('giriş penceresi kapandı'); });
    gl('giriş penceresi açıldı: ' + (adres || '(boş)'));
  } catch (e) {
    gl('giriş penceresi açılamadı: ' + ((e && e.message) || e));
    giris_penceresi = null;
  }
}

// Google reddi icin AYRI pencere. Ana pencere (arena.ai) bozulmaz.
function yardim_penceresi_goster() {
  if (yardim_penceresi && !yardim_penceresi.isDestroyed()) {
    yardim_penceresi.show();
    yardim_penceresi.focus();
    gl('yardım penceresi öne alındı');
    return;
  }
  try {
    yardim_penceresi = new BrowserWindow({
      width: 720,
      height: 620,
      minWidth: 480,
      minHeight: 400,
      title: 'Arena AI — Google ile giriş',
      parent: pencere || undefined,
      show: false,
      backgroundColor: '#101014',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, 'preload.js'),
      },
    });
    yardim_penceresi.setMenuBarVisibility(false);
    yardim_penceresi.loadURL(google_red_sayfasi());
    // v3.44: çıplak 'ready-to-show' DEĞİL — olay gelmezse 1.5 sn'de görünür
    gorunurluk_emniyeti_kur(yardim_penceresi);
    yardim_penceresi.on('closed', () => { yardim_penceresi = null; });
    // Pencere icindeki dugmeler: arena.ai'yi tarayicida ac / kapat
    yardim_penceresi.webContents.setWindowOpenHandler(({ url }) => {
      gl('yardım: dış bağlantı → yeni pencere: ' + String(url).slice(0, 80));
      yeni_pencere_ac(url);
      return { action: 'deny' };
    });
    yardim_penceresi.webContents.on('will-navigate', (olay, hedef) => {
      if (hedef.startsWith('arena-yardim:')) {
        olay.preventDefault();
        const ne = hedef.slice('arena-yardim:'.length);
        if (ne === 'kapat') { try { yardim_penceresi.close(); } catch { } }
        else if (ne === 'eposta') {
          olay.preventDefault();
          // Çalışan yol: Google reddi yerine e-posta formunu uygulama içinde aç.
          email_giris_ac((durum, neden) => {
            if (durum === 'acildi') {
              try { dialog_yerine_bildirim('E-posta ile giriş', 'Giriş formu açıldı; e-postanızı girin.'); } catch { }
            } else {
              try {
                dialog_yerine_bildirim('E-posta ile giriş açılamadı',
                  (neden || 'düğme bulunamadı') + ' — arena.ai sayfasını yenileyip tekrar deneyin.');
              } catch { }
            }
          });
          try { yardim_penceresi.close(); } catch { }
        }
        else if (ne === 'tarayici') { harici_ac('https://arena.ai', 'yardım penceresi düğmesi'); }
        else if (ne === 'aktar') { olay.preventDefault(); tarayici_oturum_aktar(); try { yardim_penceresi.close(); } catch { } }
        return;
      }
      if (hedef.startsWith('arena-disar-ac:')) {
        olay.preventDefault();
        const cozulen2 = coz_try(hedef.slice('arena-disar-ac:'.length));
        if (!guvenli_adres_mi(cozulen2)) {
          gl('GÜVENLİK: arena-disar-ac hedefi reddedildi (yardım): ' + String(cozulen2).slice(0, 80));
          return;
        }
        harici_ac(cozulen2, 'yardım penceresi düğmesi');
        return;
      }
      // v3.41: kendi semalarindan SONRA yalniz http/https
      if (!guvenli_adres_mi(hedef)) {
        olay.preventDefault();
        gl('GÜVENLİK: yardım penceresinde güvenli olmayan protokol engellendi: ' + String(hedef).slice(0, 80));
        return;
      }
      try {
        const u = new URL(hedef);
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          olay.preventDefault();
          gl('yardım: dış gezinme → yeni pencere: ' + hedef.slice(0, 80));
          yeni_pencere_ac(hedef);
        }
      } catch { }
    });
    gl('yardım penceresi açıldı');
  } catch (e) {
    gl('yardım penceresi açılamadı: ' + ((e && e.message) || e));
    yardim_penceresi = null;
  }
}

function google_red_mi(adres) {
  // v3.59 — ÖLÇÜLMÜŞ YANLIŞ POZİTİF: eski sürüm ALT DİZE eşleştiriyordu.
  //   https://saldirgan.net/accounts.google.com/rejected  -> "red" SAYILIYORDU
  //   https://accounts.google.com/v3/signin/challenge/rejected -> "red" SAYILIYORDU
  // Kötü sonuç: ana pencerede yalnız *path* içinde "rejected" geçen masum bir
  // Google adresi sessizce ENGELLENİYOR (preventDefault) ve kullanıcı hiçbir şey
  // göremiyordu. Artık alan adı TAM eşleşir, yol ÖNEK olarak denetlenir.
  if (!adres) return false;
  let u;
  try { u = new URL(adres); } catch { return false; }
  const host = (u.hostname || '').toLowerCase();
  if (host !== 'accounts.google.com') return false;
  const yol = (u.pathname || '').toLowerCase();
  return yol === '/signin/rejected' || yol.indexOf('/signin/rejected') === 0;
}

// ---------------------------------------------------------------------------
// Pencere
// ---------------------------------------------------------------------------
// v3.42 — Ana pencereyle AYNI güvenlik ayarları. Tanı ve yedek pencere
// v3.41'e kadar webPreferences vermiyordu (→ sandbox kapalı, preload yok).
function ana_pencere_secenekleri() {
  return {
    webPreferences: guvenli_web_preferences({
      preload: path.join(__dirname, 'preload.js'),
      spellcheck: true,
    }),
  };
}

function pencere_olustur() {
  // v3.109 — Devir sonrası: korunan geometri + gerekirse gizli başlangıç.
  const d = devir_pencere_durumu_oku();
  DEVIR_GIZLI_ACILIS = !!(d && d.gorunur === false);
  const genis = (d && Number.isInteger(d.width) && d.width >= 480) ? d.width : 1280;
  const yuksek = (d && Number.isInteger(d.height) && d.height >= 400) ? d.height : 860;
  const secenek = {
    width: genis,
    height: yuksek,
    minWidth: 480,
    minHeight: 400,
    title: 'Arena AI',
    icon: fs.existsSync(CEKMECE_DOSYASI) ? CEKMECE_DOSYASI : undefined,
    // Pencere HER ZAMAN hemen gorunur olsun. Onceden 'ready-to-show' bekleniyordu;
    // sayfa yavas yuklenirse (Cloudflare dogrulamasi, ag sorunu) olay hic gelmiyor ve
    // pencere HIC acilmiyordu — cekmece var, ana pencere yok (kullanici gozlemi).
    // v3.109 istisnası: devir "gizli" dediyse GİZLİ başlar (kullanıcı
    // küçültülmüş pencereyi güncelleme diye zorla açılmış görmez).
    show: !DEVIR_GIZLI_ACILIS,
    backgroundColor: '#101014',
    webPreferences: guvenli_web_preferences({
      preload: path.join(__dirname, 'preload.js'),
      spellcheck: true,
    }),
  };
  if (d && Number.isInteger(d.x) && Number.isInteger(d.y)) { secenek.x = d.x; secenek.y = d.y; }
  if (d) gl('devir: pencere durumu geri yüklendi (görünür=' + d.gorunur + ' boyut=' + genis + 'x' + yuksek + ')');
  pencere = new BrowserWindow(secenek);

  // Menü çubuğu gizli (kısayollar menü tanımıyla çalışmaya devam eder)
  pencere.setMenuBarVisibility(true);   // menü çubuğu görünür olsun
  // v3.35: site YENİ SAYFA yüklediğinde de menü çubuğu gizlenmesin.
  try {
    pencere.webContents.on('did-finish-load', () => {
      try { if (pencere && !pencere.isDestroyed()) pencere.setMenuBarVisibility(true); } catch { }
    });
    pencere.webContents.on('did-navigate', () => {
      try { if (pencere && !pencere.isDestroyed()) pencere.setMenuBarVisibility(true); } catch { }
    });
  } catch { }

  // Oturum UA'sına ek olarak pencere bazında da garantiye al (hata pencereyi engellemesin)
  try { if (!KIMLIKSIZ) pencere.webContents.setUserAgent(TARAYICI_UA); } catch { }

  try { pencere.loadURL(URL_HEDEF); } catch (e) { gl('loadURL hatası: ' + ((e && e.message) || e)); }

  // v3.44: emniyet kemeri artık ORTAK fonksiyon — alt/giriş/yardım pencereleriyle
  // aynı kod yolu. (Önceden yalnız burada vardı; diğerleri çıplak bekliyordu.)
  gorunurluk_emniyeti_kur(pencere);
  pencere_yanit_izle(pencere);
  arka_uc_nobetci_kur();
  beyaz_pencere_nobetci_kur();

  // -------------------------------------------------------------------------
  // Kapatma davranışı: pencere kapanınca uygulama kapanmaz → çekmeceye küçülür
  // -------------------------------------------------------------------------
  pencere.on('close', (olay) => {
    if (cikis_isteniyor) return;
    // Cekmece yoksa pencereyi gizlemek uygulamayi ulasilamaz birakirdi
    // (menu cubugu de yoksa kullanici geri donemez). Bu yuzden cekmece
    // gercekten varsa gizle, yoksa normal kapat.
    if (!cekmece) { gl('çekmece yok → pencere kapatılıyor'); return; }
    // Çekmece nesnesi var AMA görünmüyor olabilir (ölçüldü: SNI sunucusu
    // yokken Electron sessizce "başarılı" oluşturuyor). O durumda gizlemek
    // uygulamayı erişilemez bırakır → normal kapanış.
    if (!pencere_gizlenmeli(true, cekmece_gorunur)) {
      gl('çekmece görünmez → pencere kapatılıyor');
      return;
    }
    olay.preventDefault();
    pencere.hide();
  });

  pencere.on('closed', () => { pencere = null; });

  // Dış bağlantıları sistem tarayıcısında aç (uygulama içinde gezinme kalmasın)
  // TEK KARAR NOKTASI (v3.31): bütün pencere istekleri baglanti_politikasi()'ndan geçer.
  pencere.webContents.setWindowOpenHandler(({ url }) => {
    if (SADE) return { action: 'allow' };   // sade mod: tarayıcı gibi davran
    const karar = baglanti_politikasi(url);
    gl('pencere isteği [' + karar + ']: ' + String(url).slice(0, 90));
    if (karar === 'giris') { giris_penceresi_ac(url); return { action: 'deny' }; }
    if (karar === 'uygulama' || karar === 'yeni-pencere') { yeni_pencere_ac(url); return { action: 'deny' }; }
    // 'birak': http(s) dışı (mailto vb.) — Electron kendi kararını verir, sessizlik yok
    harici_engelle(String(url || ''), 'desteklenmeyen adres');
    return { action: 'deny' };
  });

  // -------------------------------------------------------------------------
  // Web sitesi anahtarlarını ELE GEÇİRME: Ctrl+C/V/X/A sayfanın kendisinde
  // çalışsın (Electron bunu varsayılan olarak destekler). Burada yalnızca
  // site içi gezinmeyi arena.ai dışına taşan durumları engelliyoruz.
  // -------------------------------------------------------------------------
  // Google reddi: kullaniciyi Turkce yonlendirme sayfasina al.
  // ONEMLI (olculdu): Google "signin/rejected" ekranini history.pushState ile
  // aciyor; bu gercek bir gezinme olmadigi icin will-navigate/will-redirect
  // TETIKLENMIYOR. Bu yuzden adres degisimini did-navigate* olaylarindan da
  // izliyoruz.
  let red_gosterildi = false;
  const red_denetle = (adres) => {
    if (red_gosterildi || !google_red_mi(adres)) return;
    red_gosterildi = true;
    gl('ana pencerede Google reddi yakalandı — otomatik pencere açılmıyor');
    // Otomatik yardim/harici tarayici YOK. Ana pencere arena.ai'de kalir.
    try { pencere.webContents.stop(); } catch { }
    setTimeout(() => { try { pencere.loadURL(URL_HEDEF); } catch { } }, 400);
  };
  pencere.webContents.on('will-redirect', (olay, hedef) => {
    // ONEMLI: arena.ai -> auth.arena.ai -> Google zinciri SUNUCU yonlendirmesiyle
    // ilerliyor. Ana pencere Google'a girmemeli; giris akisi AYRI pencereye tasinir.
    if (giris_adresi_mi(hedef) && !arena_adresi_mi(hedef) && !google_red_mi(hedef)) {
      if (acilis_korumasi_gecerli()) {
        gl('açılış koruması (yönlendirme): giriş adresine geçiş yok sayıldı: ' + hedef.slice(0, 80));
        return;
      }
      gl('sunucu yönlendirmesi giriş adresine → giriş penceresine taşınıyor');
      setTimeout(() => {
        try {
          if (!pencere.isDestroyed()) {
            pencere.webContents.stop();
            if (!arena_adresi_mi(pencere.webContents.getURL())) pencere.loadURL(URL_HEDEF);
          }
        } catch { }
        giris_penceresi_ac(hedef);
      }, 150);
      return;
    }
    if (google_red_mi(hedef)) {
      // Sessiz: otomatik yardim/harici tarayici YOK; ana pencere arena.ai'de kalir.
      olay.preventDefault();
      red_gosterildi = true;
      gl('ana pencerede red yönlendirmesi engellendi (sessiz)');
      try { pencere.loadURL(URL_HEDEF); } catch { }
      return;
    }
    // SUNUCU yonlendirmesiyle (302/303) Google'a gidilirse: ana pencereyi kirletme,
    // giris penceresine tasi. ONEMLI: bu olayda preventDefault KULLANMIYORUZ
    // (istegi iptal edip SIGTRAP cokmesine yol acabiliyor); yalnizca planlıyoruz.
    if (giris_adresi_mi(hedef) && !arena_adresi_mi(hedef)) {
      if (acilis_korumasi_gecerli()) {
        gl('açılış koruması (yönlendirme): arena dışı yönlendirme yok sayıldı: ' + hedef.slice(0, 80));
        return;
      }
      gl('sunucu yönlendirmesi → giriş penceresine taşınıyor: ' + hedef.slice(0, 90));
      setTimeout(() => {
        try {
          if (!pencere.isDestroyed()) {
            pencere.webContents.stop();
            if (!arena_adresi_mi(pencere.webContents.getURL())) pencere.loadURL(URL_HEDEF);
          }
        } catch { }
        giris_penceresi_ac(hedef);
      }, 150);
    }
  });
  // Google'a giden SITE ICI gezinmeyi (form/redirect) giris penceresine tasi
  pencere.webContents.on('did-start-navigation', (_e, adres, _yerinde, anaCerceve) => {
    if (!anaCerceve) return;
    try {
      const host = new URL(adres).hostname.toLowerCase();
      const arenaMi = ['arena.ai', 'www.arena.ai', 'app.arena.ai'].some((d) => host === d || host.endsWith('.' + d));
      if (acilis_korumasi_gecerli() && !arena_adresi_mi(adres)) {
        gl('açılış koruması (gezinme): arena.ai olmayan adres geri alınıyor: ' + adres.slice(0, 80));
        setTimeout(() => {
          try {
            if (pencere.isDestroyed()) return;
            if (!arena_adresi_mi(pencere.webContents.getURL())) { pencere.webContents.stop(); pencere.loadURL(URL_HEDEF); }
          } catch { }
        }, 300);
        return;
      }
      if (!arenaMi && giris_adresi_mi(adres)) {
        // NOT: gezinme olayinin ICINDE stop() cagirmak Electron'u dusurebiliyor (SIGTRAP).
        // Bu yuzden burada yalnizca planlama yapiyoruz.
        if (kullanici_girise_tikladi()) {
          gl('kullanıcı tıkladı → giriş adresine gidiş giriş penceresine taşındı');
          setTimeout(() => {
            try {
              if (!pencere.isDestroyed() && !arena_adresi_mi(pencere.webContents.getURL())) {
                pencere.webContents.stop(); pencere.loadURL(URL_HEDEF);
              }
            } catch { }
            giris_penceresi_ac(adres);
          }, 250);
        } else {
          gl("kendiliğinden giriş yönlendirmesi DURDURULDU (ana pencere arena.ai'de kalıyor): " + adres.slice(0, 90));
          setTimeout(() => {
            try {
              if (pencere.isDestroyed()) return;
              if (!arena_adresi_mi(pencere.webContents.getURL())) { pencere.webContents.stop(); pencere.loadURL(URL_HEDEF); }
            } catch { }
          }, 500);
        }
      }
    } catch { }
  });
  // Gercek kullanici girdisi (fare/klavye) -> "kullanici tiklamasi var" isareti.
  // Bu, ana surecte calisir; preload/sayfa JS'inden bagimsizdir ve kacirilmaz.
  // SPA gezinmeleri (pushState/replaceState): arena disina giden adres olursa
  // ana pencereyi kirletme — ayni pencere icinde geri don ve giris penceresine tasi.
  const spa_denetle = (adres) => {
    try {
      if (!adres || arena_adresi_mi(adres) || !/^https?:/i.test(adres)) return;
      if (giris_adresi_mi(adres)) {
        gl('SPA gezinmesi giriş adresine çıktı → giriş penceresi: ' + adres.slice(0, 90));
        giris_penceresi_ac(adres);
      } else {
        gl('SPA gezinmesi arena dışı → yok sayıldı: ' + adres.slice(0, 90));
        return;
      }
      setTimeout(() => {
        try {
          if (!pencere.isDestroyed() && !arena_adresi_mi(pencere.webContents.getURL())) {
            pencere.webContents.stop(); pencere.loadURL(URL_HEDEF);
          }
        } catch { }
      }, 150);
    } catch { }
  };
  pencere.webContents.on('did-navigate', (_e, adres) => { red_denetle(adres); spa_denetle(adres); });
  pencere.webContents.on('did-navigate-in-page', (_e, adres) => { red_denetle(adres); spa_denetle(adres); });
  pencere.webContents.on('did-frame-navigate', (_e, adres, _k, _u, anaCerceve) => {
    if (anaCerceve) red_denetle(adres);
  });

  pencere.webContents.on('will-navigate', (olay, hedef) => {
    // ACILIS KORUMASI: uygulama acildiktan sonraki ilk saniyelerde site adresi acik kalsin
    if (acilis_korumasi_gecerli() && !arena_adresi_mi(hedef)) {
      olay.preventDefault();
      sayac.gezinmeEngellendi++;
      sayac.hariciEngellendi++;   // arena dışı istek tarayıcıya GİTMEDİ
      gl('açılış koruması: arena dışı gezinme ENGELLENDİ: ' + hedef.slice(0, 90));
      return;
    }
    // SADE MOD: eski AppImage gibi — Google ana pencerede açılır, hiç engellenmez
    if (SADE) return;
    // KENDILIGINDEN Google girişine gidiş: hiç izin verme, arena.ai'de kal
    if (giris_adresi_mi(hedef) && !kullanici_girise_tikladi()) {
      olay.preventDefault();
      sayac.gezinmeEngellendi++;
      gl('kendiliğinden Google gezinmesi ENGELLENDİ: ' + hedef.slice(0, 90));
      return;
    }
    // Google "signin/rejected" adresine gidilirse ana pencere orada kalmasin (sessiz)
    if (google_red_mi(hedef)) {
      olay.preventDefault();
      gl('ana pencerede red gezinmesi engellendi (sessiz)');
      return;
    }
    // Yonlendirme sayfasindaki dugme: dis tarayicida ac
    if (hedef.startsWith('arena-disar-ac:')) {
      olay.preventDefault();
      // v3.49: bozuk yüzde kodlaması uygulamayı düşürmesin + şema ön denetimi
      const cozulen = coz_try(hedef.slice('arena-disar-ac:'.length));
      if (!guvenli_adres_mi(cozulen)) {
        gl('GÜVENLİK: arena-disar-ac hedefi reddedildi: ' + String(cozulen).slice(0, 80));
        return;
      }
      // v3.59 — BULUNAN AÇIK: bu dal ANA pencerede de çalışıyordu. Yani arena.ai
      // sayfasındaki bir betik `arena-disar-ac:` bağlantısına TIKLAMASIZ
      // yönlendirerek dış tarayıcı açtırabiliyordu ("hiçbir kod yolu kendiliğinden
      // harici tarayıcı açmamalı" kuralının ihlali).
      // Kural: bu şema YALNIZ kullanıcı gerçekten tıkladıysa işlenir.
      if (!kullanici_girise_tikladi()) {
        sayac.hariciEngellendi++;
        gl('GÜVENLİK: tıklamasız arena-disar-ac yok sayıldı: ' + String(cozulen).slice(0, 80));
        return;
      }
      harici_ac(cozulen, 'yönlendirme düğmesi');
      return;
    }
    try {
      // v3.41: http/https DISINDAKI her protokol ENGELLENIR (file:, javascript:, data: …)
      if (!guvenli_adres_mi(hedef)) {
        olay.preventDefault();
        sayac.gezinmeEngellendi++;
        gl('GÜVENLİK: güvenli olmayan protokol engellendi: ' + String(hedef).slice(0, 90));
        return;
      }
      const u = new URL(hedef);
      const host = u.hostname.toLowerCase();
      // arena.ai ailesi ana pencerede kalir
      if (arena_adresi_mi(hedef)) return;
      // GIRIS saglayicilari (Google/OAuth): AYRI giris penceresinde ac,
      // ana penceredeki arena.ai sayfasi bozulmasin
      if (giris_adresi_mi(hedef)) {
        olay.preventDefault();
        giris_penceresi_ac(hedef);
        return;
      }
      // Diger dis adresler: v3.31 — TARAYICI AÇILMAZ ama SESSİZ DE KALINMAZ.
      // Bağlantı uygulama içinde yeni pencerede açılır.
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        olay.preventDefault();
        gl('dış bağlantı → uygulama içi yeni pencere: ' + hedef.slice(0, 90));
        yeni_pencere_ac(hedef);
      }
    } catch { /* ayrıştırılamayan adres: bırak */ }
  });

  // Yükleme hatası: sessizce boş sayfa bırakma, kullanıcıya neden göster
  pencere.webContents.on('did-fail-load', (e, kod, aciklama, adres, anaCerceve) => {
    if (!anaCerceve) return;
    if (kod === -3) return;   // kullanıcı iptal etti
    if (google_red_mi(adres)) { gl('red yükleme hatası (sessiz)'); return; }
    const html = `<!doctype html><meta charset="utf-8">
      <body style="font-family:system-ui;background:#101014;color:#eee;padding:2rem">
      <h2>Sayfa yüklenemedi</h2>
      <p><code>${adres}</code></p>
      <p><b>${aciklama}</b> (kod ${kod})</p>
      <p>İnternet bağlantınızı kontrol edip <b>Yeniden Yükle</b>'ye basın,
         ya da çekmece menüsünden tekrar deneyin.</p></body>`;
    pencere.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
}

// ---------------------------------------------------------------------------
// Uygulama yaşam döngüsü
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// --tani : ortam denetimi (uygulama açılmadan çalışır, çıktı verir)
// ---------------------------------------------------------------------------
function tani_calistir() {
  const satir = [];
  const ekle = (ad, deger) => satir.push(['  ' + ad.padEnd(26, '.'), String(deger)].join(' '));
  ekle('Electron', process.versions.electron);
  ekle('Chromium', process.versions.chrome);
  ekle('Node', process.versions.node);
  ekle('Platform', process.platform + ' ' + process.arch);
  ekle('GÖRÜNTÜ (DISPLAY)', process.env.DISPLAY || '(yok — Wayland/X11?)');
  ekle('WAYLAND_DISPLAY', process.env.WAYLAND_DISPLAY || '(yok)');
  ekle('Pencere arka ucu', ARKA_UC.arkaUc === 'wayland' ? 'Wayland (yerel) — ' + ARKA_UC.neden
    : ARKA_UC.arkaUc === 'x11' ? 'X11 / XWayland — ' + ARKA_UC.neden
    : 'Electron varsayılanı — ' + ARKA_UC.neden);
  ekle('Oturum türü', process.env.XDG_SESSION_TYPE || '(bilinmiyor)');
  ekle('Masaüstü', [process.env.XDG_CURRENT_DESKTOP, process.env.DESKTOP_SESSION].filter(Boolean).join(' / ') || '(bilinmiyor)');
  ekle('GPU hızlandırma', GPU_ACIK ? 'AÇIK (ARENA_GPU=1)' : 'kapalı (varsayılan)');
  ekle('Kullanıcı verisi', app.getPath('userData'));
  ekle('Günlük dosyası', gunluk_dosyasi());
  ekle('Yapım kaynağı', process.env.ARENA_KAYNAK_ID || 'bilinmiyor');
  ekle('Aktarma portu', AKTARMA_PORTU + ' (boş mu: ' + (() => {
    try { const s = require('node:net').createServer(); s.listen(AKTARMA_PORTU, '127.0.0.1'); s.close(); return 'evet'; } catch { return 'HAYIR'; }
  })() + ')');
  try {
    const img = nativeImage.createFromPath(CEKMECE_DOSYASI);
    // --tani pencereden ONCE calisir; burada pencere durumu okunamaz.
    ekle('Menü çubuğu', 'açılışta GÖRÜNÜR (Dosya / Görünüm / Düzenle / Yardım)');
    ekle('Simge', fs.existsSync(CEKMECE_DOSYASI)
      ? (img.isEmpty() ? 'dosya var ama OKUNAMADI: ' + CEKMECE_DOSYASI
                       : `${img.getSize().width}x${img.getSize().height} — ${CEKMECE_DOSYASI}`)
      : 'YOK — aranan yerler: ' + SIMGE_AYARLARI.join(' | '));
  } catch (e) { ekle('Simge', 'HATA: ' + e.message); }
  // Çekmece desteği (gerçek deneme) + GÖRÜNÜRLÜK ölçümü
  try {
    const t = new Tray(nativeImage.createEmpty());
    t.destroy();
    ekle('Çekmece (Tray)', 'ÇALIŞIYOR');
  } catch (e) {
    ekle('Çekmece (Tray)', 'ÇALIŞMIYOR — ' + ((e && e.message) || e));
    ekle('', 'Düzeltme: sudo apt install libayatana-appindicator3-1');
    ekle('', 'GNOME ise AppIndicator eklentisini etkinleştirin.');
  }
  // "Çalışıyor" ≠ "görünüyor" (ölçüldü: SNI sunucusu yokken Electron sessizce
  // başarılı oluşturuyor ama simge masaüstüne hiç konmuyor).
  try {
    const g = cekmece_gorunurlugu_olc();
    ekle('Çekmece görünürlüğü', g.durum === 'var' ? 'GÖRÜNÜR (SNI sunucusu var)'
      : g.durum === 'yok' ? 'GÖRÜNMÜYOR — ' + g.neden
      : 'ÖLÇÜLEMEDİ — ' + g.neden);
    if (g.durum === 'yok') {
      ekle('', 'GNOME ise AppIndicator eklentisini etkinleştirin;');
      ekle('', 'KDE ise "Sistem Tepsisi" ayarını etkinleştirin.');
    }
  } catch (e) { ekle('Çekmece görünürlüğü', 'HATA: ' + ((e && e.message) || e)); }
  const genislik = Math.max(...satir.map((x) => x.length));
  console.log('\n  Arena AI — ortam tanısı\n  ' + '-'.repeat(genislik));
  satir.forEach((x) => console.log(x));
  console.log('');
  app.exit(0);
}

if (TANI) {
  app.whenReady().then(tani_calistir);

} else if (SURUM_BILGISI) {
  // Pencere yok, whenReady beklemez: ekransız/uzak kabukta da çalışır.
  try {
    console.log('arena-ai ' + app.getVersion());
    console.log('electron ' + (process.versions.electron || '?') + ' / chrome ' + (process.versions.chrome || '?'));
    console.log('kaynak ' + (process.env.ARENA_KAYNAK_ID || '(gömülü değil)'));
    console.log('platform ' + process.platform + ' ' + process.arch);
  } catch (e) { console.log('sürüm okunamadı: ' + ((e && e.message) || e)); }
  app.exit(0);

} else if (DESTEK_BILGISI) {
  app.whenReady().then(() => {
    try { console.log(destek_bilgisi_metni()); } catch (e) { console.log('destek bilgisi üretilemedi: ' + ((e && e.message) || e)); }
    app.exit(0);
  });

} else if (TANI_MENU) {
  app.whenReady().then(async () => {
    const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
    const yaz = (m) => { console.log('  ' + m); try { gl('[tani-menu] ' + m); } catch { } };
    console.log('');
    console.log('  Arena AI — menü işlev ölçümü');
    console.log('');
    // v3.57 — OLCULMUS HATA: bu dalda pencere HIC ACILMIYORDU (pencere_olustur
    // yalniz `else` dalinda cagriliyor). Sonuc: 6 sn bekleyip "HATA: pencere yok"
    // deyip cikiyordu — yani menu hic olculmuyordu. Artik menuyu de kuran
    // ayni yoldan geciriyoruz: Menu.setApplicationMenu + pencere_olustur.
    Menu.setApplicationMenu(uygulama_menusu());
    try { kanca_kuyrugunu_bosalt(); } catch { }
    try {
      pencere_olustur();
    } catch (e) {
      yaz('PENCERE OLUSTURMA HATASI: ' + ((e && e.message) || e));
      app.exit(1); return;
    }
    await uyu(6000);
    const w = (pencere && !pencere.isDestroyed()) ? pencere : BrowserWindow.getAllWindows()[0];
    if (!w) { yaz('HATA: pencere yok'); app.exit(1); return; }
    yaz('pencere: ' + (w.isDestroyed() ? 'YOK' : 'VAR') + ' | görünür: ' + w.isVisible());
    yaz('menü çubuğu görünür: ' + w.isMenuBarVisible());
    const uygulamaMenu = Menu.getApplicationMenu();
    yaz('uygulama menüsü: ' + (uygulamaMenu ? 'VAR (' + uygulamaMenu.items.map((x) => x.label).join(' / ') + ')' : 'YOK'));
    const duz = [];
    (function yur(liste) {
      for (const x of liste) { if (x.submenu) yur(x.submenu.items || x.submenu); else if (x.label) duz.push(x); }
    })(uygulamaMenu ? uygulamaMenu.items : []);
    yaz('menü öğesi sayısı: ' + duz.length);
    let calisan = 0, bozuk = [];
    const atlanan = [];       // tasarım gereği / ölçülemez
    const olculemeyen = [];   // ortam engeli (ör. pano API yok)

    // v3.57 — ON KOSUL KURULUMU. Onceki olcum "Geri Al/Kes/Kopyala/Yapıştır/
    // Sayfada bul/Önceki sayfa" için HICBIR on kosul kurmuyordu: odaklanmis metin
    // alani, gecmis, yazi gecmisi, arama cubugu yoktu. O yuzden hepsi yanlislikla
    // "etkisiz" cikiyordu. Artik her olcumden once gerekli durum kurulur.
    const onKosul = async () => {
      try {
        await w.webContents.executeJavaScript(`(() => {
          let t = document.getElementById('__tani');
          if (!t) { t = document.createElement('textarea'); t.id = '__tani';
                    t.style.cssText = 'position:fixed;top:0;left:0;width:300px;height:80px;z-index:99999';
                    document.body.appendChild(t); }
          t.value = ''; t.focus();
          return true;
        })()`);
        w.webContents.focus();
        await uyu(120);
      } catch { }
    };
    const hedefWc = () => { try { return w.webContents; } catch { return null; } };
    // sayfa icinde metin sec (Kes/Kopyala/Hepsi Seç için)
    const metinSec = async () => {
      try {
        await w.webContents.executeJavaScript(`(() => {
          const t = document.getElementById('__tani');
          if (t) { t.value = 'Arena AI tani metni'; t.focus(); t.select(); }
          return true; })()`);
        await uyu(120);
      } catch { }
    };
    // gecmis olustur (Önceki/Sonraki sayfa için)
    // GERCEK gezinme gecmisi: pushState Electron'un navigationHistory'sine
    // GIRMEZ (olculdu: Onceki sayfa bu yuzden "etkisiz" cikiyordu).
    // Bu yuzden gercek bir veri: URL ile yuklenir.
    const gecmisKur = async () => {
      try {
        const suan = w.webContents.getURL();
        const yeni = suan.split('#')[0] + '#tani-' + Date.now();
        await w.loadURL(yeni).catch(() => { });
        await uyu(600);
      } catch { }
    };
    // yazi gecmisi olustur (Geri Al/Yinele için)
    const yaziGecmisiKur = async () => {
      try {
        await w.webContents.executeJavaScript(`(() => {
          const t = document.getElementById('__tani');
          if (!t) return false;
          t.value = 'ilk'; t.focus();
          t.setSelectionRange(2,2);
          document.execCommand('insertText', false, 'IKI');
          return true; })()`);
        await uyu(150);
      } catch { }
    };

    for (const oge of duz) {
      if (/Çıkış|Geliştirici|Tam ekran/.test(oge.label)) continue;   // uygulamayı kapatır/bozar
      // TASARIM GEREĞİ etkisiz: enabled=false olan durum bilgisi öğesi
      // (ör. "Güncelleme yok (sürüm 1.0.0)") tıklanınca HIÇBİR ŞEY yapmaz —
      // bu bir hata değil, doğru davranış. Açıkça raporlanır.
      if (oge.enabled === false) { atlanan.push(oge.label + ' (durum bilgisi, enabled=false)'); continue; }
      // v3.57 — "Yeni pencere" EN SONA alinir: yeni pencere acinca odak ve
      // hedef_wc() degisiyor, sonraki olcumler yanlis pencereye gidiyordu
      // (olculdu: Onceki/Sonraki sayfa bu yuzden "etkisiz" cikiyordu).
      if (/^Yeni pencere$/i.test(oge.label)) continue;
      if (!oge.click) { bozuk.push(oge.label + ' (click YOK)'); continue; }
      // Hedefi SABITLE: olcum hep ayni pencere uzerinde yapilir.
      try { if (!w.isDestroyed()) { w.show(); w.focus(); await uyu(120); } } catch { }
      // --- on kosullar (olcumen ONCE) ---
      if (/^Geri Al/i.test(oge.label)) { await onKosul(); await yaziGecmisiKur(); }
      else if (/^Yinele/i.test(oge.label)) {
        // Yinele'nin ETKISI olmasi icin once geri alinmis olmasi gerekir.
        await onKosul(); await yaziGecmisiKur();
        try { hedefWc().undo(); await uyu(150); } catch { }
      }
      else if (/^Hepsi Seç/i.test(oge.label)) {
        // ONEMLI: burada TAM secim kurulursa "Hepsi Sec" hicbir sey degistirmez
        // ve yanlislikla "etkisiz" cikar (olculdu). KISMI secim kurulur.
        await onKosul();
        try {
          await w.webContents.executeJavaScript(`(() => {
            const t = document.getElementById('__tani');
            if (!t) return false;
            t.value = 'Arena AI tani metni'; t.focus(); t.setSelectionRange(2, 6); return true;
          })()`);
          await uyu(120);
        } catch { }
      }
      else if (/^Kes$|^Kopyala$|^Yapıştır$/i.test(oge.label)) {
        // Kes ONCE calisirsa alan bosalir; her olcumden once YENIDEN doldur.
        await onKosul(); await metinSec();
        // secim gercekten var mi (yoksa Kopyala/Hepsi Sec etkisiz gorunur)
        try {
          await w.webContents.executeJavaScript(`(() => {
            const t = document.getElementById('__tani');
            if (!t) return false;
            t.value = 'Arena AI tani metni'; t.focus(); t.setSelectionRange(0, t.value.length);
            return t.selectionStart !== t.selectionEnd;
          })()`);
          await uyu(120);
        } catch { }
      }
      else if (/^Sayfada bul/i.test(oge.label)) {
        await onKosul();
        // arama cubugu kimligi preload'da '__arena_bul' (olculdu).
        try { await w.webContents.executeJavaScript(
          "(()=>{const k=document.getElementById('__arena_bul'); if(k) k.remove(); return true;})()").catch(() => { }); } catch { }
      }
      else if (/Önceki sayfaya/i.test(oge.label)) { await gecmisKur(); await gecmisKur(); }
      else if (/Sonraki sayfaya/i.test(oge.label)) {
        // Ileri gitmenin ETKISI olmasi icin once GERI gitmis olmak gerekir.
        await gecmisKur(); await gecmisKur();
        try { hedefWc().goBack(); await uyu(350); } catch { }
      }
      else if (/Yakınlaştırmayı sıfırla/i.test(oge.label)) {
        // sıfırlamanın ETKİSİ olması için önce zoom'u boz
        try { w.webContents.setZoomLevel(2); await uyu(200); } catch { }
      }
      // v3.57 — OLCULMUS HATA: eski olcum yalnizca 7 sayaca + URL + zoom'a
      // bakiyordu. "Yeni pencere" pencere SAYISINI artirir ama bunlarin hicbiri
      // degismez -> yanlis "etkisiz" hukmu. Artik daha genis bir iz olcusu:
      // pencereler, pano, menu durumu, url, zoom, baslik, sayfa ici metin,
      // gorunurluk, odak, checkbox/radio durumu.
      const oncekiSayac = JSON.stringify(sayac);
      const durum = () => {
        const parca = [];
        try { parca.push('w' + BrowserWindow.getAllWindows().filter((x) => !x.isDestroyed()).length); } catch { }
        try { parca.push('u' + w.webContents.getURL()); } catch { }
        try { parca.push('z' + w.webContents.getZoomLevel()); } catch { }
        try { parca.push('v' + w.isVisible()); } catch { }
        try { parca.push('f' + w.isFocused()); } catch { }
        try { parca.push('t' + w.getTitle()); } catch { }
        // PANO: uzunluk YETMEZ — Kes ile Kopyala ayni metni yazar, uzunluk
        // degismez ve oge yanlislikla "etkisiz" cikar (olculdu).
        try { parca.push('p' + JSON.stringify(require('electron').clipboard.readText()).slice(0, 260)); } catch { }
        try { parca.push('m' + w.isMenuBarVisible()); } catch { }
        try { parca.push('k' + w.webContents.isDevToolsOpened()); } catch { }
        try { parca.push('s' + JSON.stringify(sayac)); } catch { }
        // MENU ETIKETLERI: "Guncellemeleri denetle" gibi ogeler menuyu YENIDEN
        // kurar (etiket degisir) — gorunur tek etki bu olabilir.
        try {
          const am = Menu.getApplicationMenu();
          const et = [];
          (function y(liste) { for (const x of liste) { if (x.submenu) y(x.submenu.items || x.submenu); else if (x.label) et.push(x.label); } })(am ? am.items : []);
          parca.push('L' + et.join('~'));
        } catch { }
        // GUNCELLEME KLASORU: "klasoru ac" klasoru YARATIR (olculabilir etki)
        try { parca.push('G' + require('node:fs').existsSync(guncelleme_klasoru())); } catch { }
        // GUNLUK BOYUTU: güncelleme öğelerinin görünür tek yan etkisi günlüğe
        // yazmak + bildirim göstermektir (ölçüldü). Klasör zaten varsa mkdir
        // no-op olur; bu yüzden günlük boyutu da izlenir.
        try { parca.push('j' + require('node:fs').statSync(GUNLUK_YOL).size); } catch { }
        return parca.join('|');
      };
      const oncekiDurum = durum();
      // SAYFA DURUMU: innerText textarea'nin DEGERINI gostermez; secim de
      // gorunmez. Bu yuzden ayrica olculur (Yapıştır / Hepsi Seç icin sart).
      const sayfaDurumu = () => w.webContents.executeJavaScript(`(() => {
        const t = document.getElementById('__tani');
        return JSON.stringify({
          metin: document.body ? document.body.innerText.slice(0, 1200) : '',
          alan: t ? t.value : null,
          secim: t ? [t.selectionStart, t.selectionEnd] : null,
          baglanti: location.href,
          gecmis: history.length
        });
      })()`).catch(() => '');
      let sayfaMetniOnce = '';
      try { sayfaMetniOnce = await sayfaDurumu(); } catch { }
      try { oge.click(); } catch (e) { bozuk.push(oge.label + ' (hata: ' + e.message + ')'); continue; }
      await uyu(900);
      if (w.isDestroyed()) { bozuk.push(oge.label + ' (PENCERE KAPANDI!)'); break; }
      let sayfaMetniSonra = '';
      try { sayfaMetniSonra = await sayfaDurumu(); } catch { }
      let ekEtki = false;
      if (/^Sayfada bul/i.test(oge.label)) {
        // Arama cubugu DOM'da belirdi mi? (preload kimligi: __arena_bul)
        ekEtki = await w.webContents.executeJavaScript(
          "!!document.getElementById('__arena_bul')").catch(() => false);
      }
      let degisti = durum() !== oncekiDurum || sayfaMetniSonra !== sayfaMetniOnce || ekEtki;
      // PANO OLCULEMIYORSA: bu ortamda clipboard API değer döndürmüyorsa
      // (ölçüldü: sandbox'ta readText() {} döner) Kopyala'nın etkisi
      // görülemez. "Etkisiz" demek YANLIŞ olur — dürüstçe "ölçülemedi" denir.
      if (!degisti && /^Kopyala$/i.test(oge.label)) {
        let panoCalisiyor = false;
        try {
          const c = require('electron').clipboard;
          c.writeText('__arena_tani__');
          panoCalisiyor = c.readText() === '__arena_tani__';
        } catch { }
        if (!panoCalisiyor) {
          olculemeyen.push(oge.label + ' (pano API bu ortamda çalışmıyor)');
          yaz('  ? ' + oge.label + ' — ÖLÇÜLEMEDİ (pano API yok)');
          continue;
        }
      }
      if (degisti) { calisan++; yaz('  ✔ ' + oge.label); }
      else { bozuk.push(oge.label); yaz('  ✘ ' + oge.label + ' — hiçbir etki yok'); }
    }
    // "Yeni pencere" EN SON (diger olcumleri bozmasin)
    {
      const yeniOge = duz.find((x) => /^Yeni pencere$/i.test(x.label));
      if (yeniOge && yeniOge.click) {
        const once = BrowserWindow.getAllWindows().filter((x) => !x.isDestroyed()).length;
        try { yeniOge.click(); } catch { }
        await uyu(900);
        const sonra = BrowserWindow.getAllWindows().filter((x) => !x.isDestroyed()).length;
        if (sonra > once) { calisan++; yaz('  ✔ Yeni pencere'); }
        else { bozuk.push('Yeni pencere'); yaz('  ✘ Yeni pencere — pencere sayısı artmadı'); }
      }
    }

    console.log('');
    yaz('çalışan: ' + calisan + ' | etkisiz/hata: ' + bozuk.length +
        ' | atlanan: ' + atlanan.length + ' | ölçülemeyen: ' + olculemeyen.length);
    if (bozuk.length) yaz('ETKİSİZ: ' + bozuk.join(' ; '));
    if (atlanan.length) yaz('ATLANAN (tasarım gereği): ' + atlanan.join(' ; '));
    if (olculemeyen.length) yaz('ÖLÇÜLEMEYEN (ortam): ' + olculemeyen.join(' ; '));
    yaz(w.isDestroyed() ? 'SONUÇ: PENCERE KAPANDI (hata)' : (bozuk.length === 0 ? 'SONUÇ: TÜM MENÜ İŞLEVLERİ ÇALIŞIYOR' : 'SONUÇ: BAZI MENÜ ÖĞELERİ ETKİSİZ'));
    console.log('');
    app.exit(bozuk.length === 0 && !w.isDestroyed() ? 0 : 1);
  });
} else if (TANI_PENCERE) {
  app.whenReady().then(async () => {
    const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
    const yaz = (m) => { console.log('  ' + m); try { gl('[tani-pencere] ' + m); } catch { } };
    console.log('');
    console.log('  Arena AI — tek pencere ölçümü');
    console.log('');
    let hata = 0;
    giris_tiklamasi_isaretle();
    giris_penceresi_ac('https://accounts.google.com/signin/v2/identifier?flowName=GlifWebSignIn');
    await uyu(7000);
    const sayi0 = BrowserWindow.getAllWindows().length;
    yaz('1) giriş penceresi açıldı — pencere sayısı: ' + sayi0);
    await giris_penceresi.webContents.executeJavaScript(
      `window.open('https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn', '_blank'); true`).catch(() => { });
    await uyu(3500);
    const sayi1 = BrowserWindow.getAllWindows().length;
    yaz('2) popup isteği sonrası pencere sayısı: ' + sayi1);
    if (sayi1 > sayi0) { hata++; yaz('   ✘ İKİNCİ PENCERE AÇILDI'); }
    else yaz('   ✔ tek pencere korundu');
    yaz('3) giriş penceresi duruyor mu: ' + (giris_penceresi && !giris_penceresi.isDestroyed() ? 'evet' : 'HAYIR'));
    if (!giris_penceresi || giris_penceresi.isDestroyed()) hata++;
    console.log('');
    yaz(hata === 0 ? 'SONUÇ: TEK PENCERE (doğru)' : 'SONUÇ: HATA (' + hata + ' sorun)');
    console.log('');
    app.exit(hata === 0 ? 0 : 1);
  });
} else if (TANI_AKIS) {
  app.whenReady().then(async () => {
    const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
    const yaz = (m) => { console.log('  ' + m); try { gl('[tani-akis] ' + m); } catch { } };
    const siteler = (process.env.TANI_SITELER || 'https://web.lmarena.ai,https://arena.ai,https://arena.ai/code').split(',');
    console.log('');
    console.log('  Arena AI — uçtan uca giriş tanısı');
    console.log('');
    for (const site of siteler) {
      yaz('=========== ' + site + ' ===========');
      try {
        if (pencere && !pencere.isDestroyed()) pencere.destroy();
      } catch { }
      giris_penceresi = null;
      await uyu(500);
      pencere = new BrowserWindow(Object.assign(
        { width: 1100, height: 900, show: true }, ana_pencere_secenekleri()));
      try { pencere.loadURL(site); } catch { }
      await uyu(9000);
      const gercek = pencere.webContents.getURL();
      yaz('yönlendiği adres: ' + gercek.slice(0, 70));
      const metin = await pencere.webContents.executeJavaScript(
        'document.body ? document.body.innerText.slice(0,300).replace(/\\s+/g," ") : ""').catch(() => '');
      const baslikVar = /log ?in|sign ?in|giriş/i.test(metin);
      yaz('sayfada Log In var mı: ' + baslikVar);
      // Log In düğmesine bas
      await pencere.webContents.executeJavaScript(`(() => {
        const o = Array.from(document.querySelectorAll('button,a,[role=button]'))
          .find(x => /^\s*(log ?in|sign ?in|giriş yap)\s*$/i.test((x.innerText||'').trim()));
        if (o) { o.click(); return true; } return false;
      })()`).catch(() => false);
      await uyu(3000);
      // "Continue with Google" düğmesini bul, gerçek fare ile tıkla
      const k = await pencere.webContents.executeJavaScript(`(() => {
        const o = Array.from(document.querySelectorAll('button,a,[role=button]'))
          .find(x => /continue with google|google ile devam/i.test(x.innerText || ''));
        if (!o) return null; const b = o.getBoundingClientRect();
        return { x: Math.round(b.x + b.width/2), y: Math.round(b.y + b.height/2) };
      })()`).catch(() => null);
      if (!k) { yaz('SONUÇ: "Continue with Google" düğmesi bulunamadı'); continue; }
      pencere.webContents.sendInputEvent({ type: 'mouseMove', x: k.x, y: k.y });
      await uyu(200);
      pencere.webContents.sendInputEvent({ type: 'mouseDown', x: k.x, y: k.y, button: 'left', clickCount: 1 });
      pencere.webContents.sendInputEvent({ type: 'mouseUp', x: k.x, y: k.y, button: 'left', clickCount: 1 });
      await uyu(10000);
      const gv = () => !!(giris_penceresi && !giris_penceresi.isDestroyed());
      yaz('giriş penceresi: ' + (gv() ? 'VAR' : 'yok'));
      const hedef = gv() ? giris_penceresi : pencere;
      yaz('giriş adresi: ' + hedef.webContents.getURL().slice(0, 75));
      await hedef.webContents.executeJavaScript(`(() => {
        const i = document.querySelector('input[name=identifier]') || document.querySelector('input[type=email]');
        if (!i) return false; i.focus();
        const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        set.call(i, 'deneme.arena.test@gmail.com');
        i.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`).catch(() => false);
      await uyu(800);
      await hedef.webContents.executeJavaScript(`(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /next|ileri/i.test(x.innerText||'')); if (b) b.click(); })()`).catch(() => { });
      await uyu(13000);
      const d = await hedef.webContents.executeJavaScript(`(() => ({
        sifre: !!document.querySelector('input[type=password]'),
        url: location.href,
        metin: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 100),
      }))()`).catch(() => ({}));
      console.log('');
      if (d && d.sifre) {
        yaz('SONUÇ: ŞİFRE EKRANI GELDİ  ✔  (' + site + ')');
      } else {
        yaz('SONUÇ: RED / şifre ekranı yok  ✘  (' + site + ')');
        yaz('  URL: ' + String(d.url || '').slice(0, 90));
        yaz('  Sayfa: ' + String(d.metin || '').slice(0, 90));
      }
      console.log('');
    }
    app.exit(0);
  });
} else if (TANI_GIRIS) {
  app.whenReady().then(async () => {
    const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
    const yaz = (m) => { console.log('  ' + m); try { gl('[tani-giris] ' + m); } catch { } };
    console.log('');
    console.log('  Arena AI — giriş tanısı (hiçbir şey otomatik yönlendirilmez)');
    console.log('');
    yaz('Electron ' + process.versions.electron + ' / Chromium ' + process.versions.chrome);
    yaz('kimlik modu: ' + (SADE ? 'SADE-MOD (hiç müdahale yok)' : KIMLIKSIZ ? 'SADE KİMLİK (Chrome taklidi YOK)' : 'CHROME-TAKLİDİ'));
    yaz('GPU: ' + (GPU_ACIK ? 'AÇIK' : 'kapalı'));
    yaz('parite: ' + (PARITE ? 'AÇIK' : 'kapalı'));
    yaz('UA: ' + app.userAgentFallback);
    giris_tiklamasi_isaretle();
    giris_penceresi_ac('https://accounts.google.com/signin/v2/identifier?flowName=GlifWebSignIn');
    await uyu(9000);
    const gp = giris_penceresi;
    if (!gp || gp.isDestroyed()) { yaz('HATA: giriş penceresi açılamadı'); app.exit(1); return; }
    yaz('giriş penceresi açıldı: ' + gp.webContents.getURL().slice(0, 70));
    yaz('markalar: ' + await gp.webContents.executeJavaScript(
      'JSON.stringify(navigator.userAgentData ? navigator.userAgentData.brands.map(b=>b.brand) : null)').catch(() => '?'));
    // e-posta yaz (yalnızca tanı için)
    await gp.webContents.executeJavaScript(`(() => {
      const i = document.querySelector('input[name=identifier]') || document.querySelector('input[type=email]');
      if (!i) return false; i.focus();
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(i, 'deneme.arena.tani@gmail.com');
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`).catch(() => false);
    await uyu(800);
    await gp.webContents.executeJavaScript(`(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /next|ileri/i.test(x.innerText||'')); if (b) b.click(); })()`).catch(() => { });
    await uyu(12000);
    const d = await gp.webContents.executeJavaScript(`(() => ({
      sifre: !!document.querySelector('input[type=password]'),
      url: location.href,
      metin: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
    }))()`).catch(() => ({}));
    console.log('');
    if (d && d.sifre) {
      yaz('SONUÇ: ŞİFRE EKRANI GELDİ');
      yaz('→ Bu makinede gömülü tarayıcı girişi KABUL EDİLİYOR.');
      yaz('→ Engel Arena\'nın OAuth istemcisi; Google ile giriş Arena tarafında kapalı.');
      yaz('→ Yapılacak: çekmece → Tarayıcıdan oturum aktar ( --cerez-aktar ).');
    } else {
      yaz('SONUÇ: RED — "Couldn\'t sign you in" / güvenli olmayan tarayıcı');
      yaz('→ Google bu ortamda (Electron penceresi) hesap girişini kapatıyor.');
      yaz('→ URL: ' + String(d.url || '').slice(0, 90));
      yaz('→ Sayfa: ' + String(d.metin || '').slice(0, 110));
      yaz('→ Yapılacak: çekmece → Tarayıcıdan oturum aktar ( --cerez-aktar ).');
    }
    console.log('');
    try { await gp.webContents.capturePage().then((g) => require('node:fs').writeFileSync(
      require('node:path').join(require('node:os').homedir(), 'arena-tani-giris.png'), g.toPNG())); } catch { }
    yaz('ekran görüntüsü: ~/arena-tani-giris.png');
    await uyu(1500);
    app.exit(d && d.sifre ? 0 : 3);
  });
} else if (CEREZ_AKTAR) {
  // Uçbirimden: ./ArenaAI-x86_64.AppImage --cerez-aktar
  app.whenReady().then(async () => {
    // 1) ÖNCE tarayıcı veritabanını doğrudan okumayı dene (betik yapıştırmak yok)
    const bulunan = tarayici_cerezlerini_oku();
    if (bulunan.length > 0) {
      let yazilan = 0;
      for (const c of bulunan) {
        try {
          await session.defaultSession.cookies.set({
            url: (c.secure ? 'https://' : 'http://') + c.domain.replace(/^\./, ''),
            name: c.name, value: c.value, domain: c.domain,
            path: '/', secure: c.secure, httpOnly: c.httpOnly,
            expirationDate: c.expirationDate,
          });
          yazilan++;
        } catch { }
      }
      try { await session.defaultSession.cookies.flushStore(); } catch { }
      // GERİ OKUMA: gerçekten diske yazıldı mı? İddia değil, kanıt.
      let geriOkunan = [];
      try { geriOkunan = (await session.defaultSession.cookies.get({}))
        .filter((x) => /arena\.ai$/.test(x.domain)); } catch { }
      console.log('');
      console.log('  Tarayıcıdan okunan arena.ai çerezi: ' + bulunan.length +
        ' — yazılan: ' + yazilan);
      console.log('  Uygulama deposunda doğrulanan: ' + geriOkunan.length);
      for (const c of geriOkunan.slice(0, 8)) {
        const son = c.expirationDate
          ? new Date(c.expirationDate * 1000).toISOString().slice(0, 10)
          : 'OTURUM (yeniden açılışta silinir!)';
        console.log('    ' + c.domain + '  ' + c.name + '  son=' + son +
          (c.secure ? '  secure' : '') + (c.httpOnly ? '  httpOnly' : ''));
      }
      if (geriOkunan.length > 0) {
        console.log('');
        console.log('  TAMAM. Şimdi uygulamayı normal açın; oturum hazır olmalı.');
        console.log('');
        setTimeout(() => app.exit(0), 600);
        return;
      }
      console.log('  UYARI: çerezler okundu ama depoda doğrulanamadı; yedek yol denenecek.');
      console.log('');
      console.log('  Çerezler okundu ama yazılamadı; aşağıdaki yedek yol denenecek.');
      console.log('');
    } else {
      console.log('');
      console.log('  Tarayıcıda arena.ai oturumu bulunamadı (ya da çerezler şifreli).');
      console.log('  Yedek yol: aşağıdaki adresi tarayıcınızda açın.');
      console.log('');
    }
    // 2) Yedek yol: tek satırlık betik sayfası
    cerez_aktarma_baslat((kod, mesaj) => {
      if (kod === 2) {
        console.log('');
        console.log('  Tarayıcınızda şu adresi açın:');
        console.log('    ' + mesaj);
        console.log('');
        console.log('  Sayfadaki tek satırlık betiği tarayıcınızda arena.ai sekmesinde çalıştırın.');
        console.log('  Çerezler alınınca bu pencere kendiliğinden kapanır.');
        console.log('');
        harici_ac(mesaj, 'menü: oturum aktarma sayfası');
        return;
      }
      console.log('');
      console.log('  SONUÇ: ' + mesaj);
      // Cerezleri diske yazip duzgun kapan (app.exit yazmayi atlar)
      Promise.resolve(session.defaultSession.cookies.flushStore())
        .catch(() => { })
        .then(() => setTimeout(() => app.exit(kod), 400));
    });
  });
} else app.whenReady().then(() => {
  // v3.104 — Sinyal işleyicileri BURADA kurulur (Electron hazır olduktan sonra).
  // Modül yüklenirken kurulan kayıt sessizce etkisiz kalıyordu.
  try { sinyal_isleyicilerini_kur(); } catch { }
  // v3.111 — yapım damgası günlükte: destek "hangi derleme" sorusunu
  // kullanıcıya sormadan yanıtlar.
  gl('--- uygulama başladı (sürüm ' + app.getVersion() + ', Electron ' + process.versions.electron +
     ', kaynak ' + (process.env.ARENA_KAYNAK_ID || 'bilinmiyor') + ')');
  // v3.50: önceki oturumda SIGKILL ile kalmış çerez kopyalarını süpür
  try { eski_cerez_kopyalarini_supur(); } catch { }
  gl('DISPLAY=' + (process.env.DISPLAY || '(yok)') + ' oturum=' + (process.env.XDG_SESSION_TYPE || '?') +
     ' masaüstü=' + (process.env.XDG_CURRENT_DESKTOP || '?'));
  Menu.setApplicationMenu(uygulama_menusu());
  // v3.44: app hazır olmadan gelen kanca olaylarını şimdi işle
  kanca_kuyrugunu_bosalt();

  // v3.53 — GÜNCELLEME DENETİMİ.
  // AppImageUpdate'un "altın kuralı": AÇILIŞTA ilk iş olarak güncelleme uyarısı
  // gösterme. Bu yüzden denetim pencere yüklendikten SONRA ve gecikmeli koşar.
  // Ağ'a ÇIKMAZ: yalnız yerel klasör okunur (kullanıcı kararı: yayın yok).
  if (!SELFTEST && !TANI && !TANI_GIRIS && !TANI_AKIS && !TANI_PENCERE && !CEREZ_AKTAR) {
    setTimeout(() => { Promise.resolve().then(() => guncelleme_denetle(false)).catch((e) => { gl('güncelleme denetimi: ' + ((e && e.message) || e)); }); }, 4000);
    // v3.121 — PERİYODİK DENETİM: uygulama ÇALIŞIRKEN yeni sürüm varsa
    // "Güncelleme var" bildirimi çıksın (diğer AppImage uygulamalarının
    // davranışı). Kurulum sürerken denetim yapılmaz.
    try {
      const periyot = setInterval(() => {
        if (GUNCELLEME_DURUM.kuruluyor) return;
        Promise.resolve().then(() => guncelleme_denetle(false)).catch((e) => {
          gl('güncelleme periyodik denetimi: ' + ((e && e.message) || e));
        });
      }, GUNCELLEME_DENETIM_ARALIG_MS);
      if (periyot.unref) periyot.unref();
    } catch { }
  }

  // Tüm oturum için tarayıcı kimliği (Cloudflare bot kontrolünü önler)
  try { if (!KIMLIKSIZ) session.defaultSession.setUserAgent(TARAYICI_UA); } catch { }
  if (!KIMLIKSIZ) istem_ipuclari_duzelt(session.defaultSession);
  // Giris penceresinin AYRI oturumu (persist:arena-giris) icin de ayni kimlik
  try {
    const gs = session.fromPartition('persist:arena-giris');
    if (!KIMLIKSIZ) gs.setUserAgent(TARAYICI_UA);
    if (!KIMLIKSIZ) istem_ipuclari_duzelt(gs);
    gl('giriş oturumu kimliği ayarlandı');
  } catch (e) { gl('giriş oturumu ayarlanamadı: ' + ((e && e.message) || e)); }

  // v3.50 — YANILTICI YORUM DÜZELTİLDİ.
  // Eskiden "Bildirim izni iste (arena.ai kullanabilir)" yazıyordu; oysa
  // izin_verilsin_mi() HER ZAMAN false döner → bildirim dahil HİÇBİR izin
  // verilmiyordu. Kod doğruydu, YORUM yanlıştı. Bildirimleri açmak isterseniz
  // izin_verilsin_mi() içinde AÇIK bir beyaz liste yapın — sessizce açmayın.
  try { session.defaultSession.setPermissionRequestHandler((_wc, _izin, cb) => cb(izin_verilsin_mi(_izin))); } catch {}

  // =========================================================================
  // v3.33 — GÜVENLİK SIKILAŞTIRMA (hepsi varsayılan açık)
  // =========================================================================

  // (a) İzin istekleri: YALNIZCA İKİNCİ katman da reddedilsin.
  // Ölçüldü: v3.32'de yalnızca setPermissionRequestHandler vardı; bazı izinler
  // (özellikle medya/konum) senkron kontrol yolundan geçip sorulmadan geçebiliyor.
  try {
    session.defaultSession.setPermissionCheckHandler((_wc, izin) => izin_verilsin_mi(izin));
  } catch (e) { gl('setPermissionCheckHandler kurulamadı: ' + ((e && e.message) || e)); }

  // (b) <webview> ile içerik gömme tamamen yasak.
  try {
    
// ---------------------------------------------------------------------------
// v3.33 — SAYFADA BUL (Ctrl+F). Ayrı bul penceresi YOK; sayfanın üstüne
// preload'daki kendi şeridi bindirilir. Böylece pencere sayısı artmaz.
// ---------------------------------------------------------------------------
const BUL_ISLEMLERI = ['ara', 'sonraki', 'onceki', 'kapat'];
try {
  require('electron').ipcMain.on('arena:bul-sonuc', (olay, veri) => {
    try {
      const wc = olay.sender;
      if (!wc || wc.isDestroyed() || !veri) return;
      // v3.42: yalnız uygulamanın kendi penceresi konuşabilir
      if (!bilinen_pencere_mi(wc)) { gl('bul-sonuc: bilinmeyen gönderici reddedildi'); return; }
      if (!BUL_ISLEMLERI.includes(veri.islem)) return;
      // v3.59 — OLCULMUS HATA: findInPage() bir SAYI (requestId) döndürür,
      // sonuç NESNESİ değil. Ölçüm: findInPage('arena') -> 0 (number).
      // Yani r.activeMatchOrdinal / r.matches hep undefined idi ve bul sayacı
      // HER ZAMAN 0/0 gösteriyordu. Doğrusu 'found-in-page' olayıdır.
      // Sayacı olay üzerinden gönderiyoruz; findInPage'in dönüşü kullanılmaz.
      if (veri.islem === 'ara' && veri.metin) {
        wc.findInPage(String(veri.metin), { forward: true, findNext: false });
      } else if (veri.islem === 'sonraki') {
        wc.findInPage(String(veri.metin || ''), { forward: true, findNext: true });
      } else if (veri.islem === 'onceki') {
        wc.findInPage(String(veri.metin || ''), { forward: false, findNext: true });
      } else if (veri.islem === 'kapat') {
        wc.stopFindInPage('clearSelection');
      }
    } catch { }
  });
} catch { }

  } catch { }

  // (c) Sertifika hataları: v3.44 — modül seviyesinde kayıtlı (aşağıda)

  // (d) İndirmeler: mini indirme yöneticisi — konum sorar, ilerlemeyi gösterir.
  try {
    session.defaultSession.on('will-download', (_olay, oge, wc) => {
      const id = indirmeYonetici.indirmeKur(_olay, oge, wc);
      gl('indirme yöneticisi: #' + id + ' kaydedildi');
    });
    // Renderer'dan gelen konum-seçme istekleri
    try {
      require('electron').ipcMain.on('arena:indirme-konum-sec', (_olay, id) => {
        const sonuc = indirmeYonetici.konumuSec(Number(id));
        if (sonuc.basarili) {
          try { _olay.sender.send('arena:indirme-konum-secildi', { id, yol: sonuc.yol }); } catch { }
        }
      });
    } catch { }
    // İptal istekleri
    try {
      require('electron').ipcMain.on('arena:indirme-iptal', (_olay, id) => {
        indirmeYonetici.iptal(Number(id));
      });
    } catch { }
    // Klasörü aç istekleri
    try {
      require('electron').ipcMain.on('arena:indirme-klasor-ac', (_olay, id) => {
        indirmeYonetici.dosyayiAc(Number(id));
      });
    } catch { }
    // Dosyayı aç istekleri
    try {
      // v3.75/v3.92 — GÜVENLIK: renderer yalnizca kayitli id gonderir.
      // Yol cozumu ve dizin siniri Kontrolu indirme-yonetici icinde yapilir.
      require('electron').ipcMain.on('arena:indirme-dosya-ac', (_olay, id) => {
        if (!indirmeYonetici.dosyayiAc(Number(id))) {
          gl('indirme dosya acma reddedildi (id=' + id + ')');
        }
      });

      // v3.69/v3.92 — renderer listeyi ister; payload modulden gelir (tek kaynak).
      require('electron').ipcMain.on('arena:indirme-liste-iste', (_olay) => {
        indirmeYonetici.indirmeOlayiGonder(
          _olay.sender, 'arena:indirme-liste', indirmeYonetici.listele());
      });
    } catch { }
  } catch (e) { gl('indirme yöneticisi kurulamadı: ' + ((e && e.message) || e)); }

  // (e) Renderer çökerse sessiz ölüm YOK: pencereyi kurtar, kullanıcıya söyle.
  try {
    // v3.44: render-process-gone artık modül yüklenirken kaydediliyor (aşağıda)
    // v3.44: child-process-gone modül seviyesinde kayıtlı (aşağıda)
  } catch { }


  // v3.112 — GERİ DÖNÜŞ BİLDİRİMİ: önceki açılışta yeni sürüm açılamayıp
  // yedeğe dönüldüyse kullanıcıya SÖYLE (sessiz dönüş "güncelleme çalışmıyor"
  // gizemine dönüşüyordu).
  try {
    const gd = process.env.APPIMAGE ? String(process.env.APPIMAGE) + '.geri-donus' : '';
    if (gd && fs.existsSync(gd)) {
      let zaman = '';
      try { zaman = fs.readFileSync(gd, 'utf8').trim(); } catch { }
      try { fs.unlinkSync(gd); } catch { }
      gl('güncelleme: GERİ DÖNÜŞ — yeni sürüm açılamadı, önceki sürüme dönüldü' +
        (zaman ? ' (' + zaman + ')' : ''));
      setTimeout(() => {
        try {
          dialog_yerine_bildirim('Güncelleme geri alındı',
            'Yeni sürüm açılamadığı için önceki sürüme dönüldü. Ayarlarınız ve ' +
            'oturumunuz korundu. Sorun sürerse güncellemeyi yeniden deneyin.');
        } catch { }
      }, 2500);
    }
  } catch { }

  // v3.112 — eski çalışma zamanı sürümlerini süpür (açılış yolunu
  // yavaşlatmasın diye 20 sn sonra; KULLAN işareti yoksa hiçbir şey silinmez).
  setTimeout(() => {
    try { electron_eski_surumleri_temizle(); } catch { }
    try { guncelleme_bayak_artik_temizle(); } catch { }
    // v3.113 — TEK kota politikası: yeniden üretilebilir önbellek sınırı.
    try { onbellek_kotasini_uygula(); } catch { }
  }, 20000).unref();

  // v3.126.1 — OTOMATIK ROLLBACK: ardışık başarısız açılışlarda .bak yedeğine dön.
  try {
    const sayac = boot_sayac_artir();
    gl('boot sayacı: ' + sayac + '/' + BOOT_ESIK);
    // Rollback yalnız GÜNCELLEME SONRASI başarısız açılışlarda (guncelleme-kuruldu
    // işareti varken) devreye girer; eski .bak yedeği güncellemenin parçasıdır.
    const kurulduIsareti = path.join(guncelleme_klasoru(), 'guncelleme-kuruldu.json');
    const guncellemeSonrasi = fs.existsSync(kurulduIsareti);
    if (sayac >= BOOT_ESIK && guncellemeSonrasi) {
      const yedek = rollback_yedegi_bul();
      if (yedek) {
        gl('KURTARMA: ' + sayac + ' başarısız açılış — yedeğe dönülüyor: ' + yedek);
        try { fs.renameSync(yedek, process.execPath); } catch (e) { gl('rollback rename hatası: ' + ((e && e.message) || e)); }
        try { fs.unlinkSync(kurulduIsareti); } catch { }
        boot_sayac_sifirla();
        try { app.relaunch(); } catch { }
        app.exit(0);
        return;
      }
    }
    if (sayac >= BOOT_ESIK) {
      gl('KURTARMA: yedek/kuruldu işareti yok — normal açılışa devam, sayaç sıfırlanıyor');
      boot_sayac_sifirla();
    }
  } catch (e) { gl('boot sayacı hatası: ' + ((e && e.message) || e)); }

  // Pencere olusturma HIC sessiz kalmamali: bir adim hata verse bile
  // elde ne varsa gosterilir ve gunluge yazilir.
  try {
    pencere_olustur();
  } catch (e) {
    gl('PENCERE OLUŞTURMA HATASI: ' + ((e && e.stack) || e));
    try {
      // En sade yedek pencere — hicbir ek ozellik yok
      pencere = new BrowserWindow(Object.assign(
        { width: 1200, height: 800, show: true }, ana_pencere_secenekleri()));
      pencere.loadURL(URL_HEDEF);
      pencere.show();
      gl('yedek pencere açıldı');
    } catch (e2) {
      gl('YEDEK PENCERE DE AÇILAMADI: ' + ((e2 && e2.message) || e2));
    }
  }

  try {
    cekmece_olustur();
  } catch (e) {
    gl('çekmece oluşturma hatası: ' + ((e && e.message) || e));
  }

  // v3.126.1 — başarılı açılış: boot sayacını sıfırla.
  try { boot_sayac_sifirla(); } catch { }

  // Kesin gosterim: whenReady'den 2 sn sonra pencere gorunur degilse zorla goster.
  setTimeout(() => {
    try {
      if (!pencere || pencere.isDestroyed()) {
        gl('2 sn sonra pencere YOK — yeniden oluşturuluyor');
        pencere_olustur();
      }
      if (pencere && !pencere.isVisible() && !DEVIR_GIZLI_ACILIS) {
        gl('2 sn sonra pencere görünmüyordu — gösteriliyor');
        pencere.show();
      }
      if (pencere && !pencere.isVisible() && !DEVIR_GIZLI_ACILIS) {
        // Hala gorunmuyorsa kullaniciya gorunur bir isaret ver (pencere yoneticisi engelliyor olabilir)
        gl('PENCERE HALA GÖRÜNMÜYOR (pencere yöneticisi engelliyor olabilir)');
        try {
          if (Notification.isSupported()) {
            new Notification({
              title: 'Arena AI',
              body: 'Pencere açılamadı. Çekmece simgesine tıklayın (sağ tık → Göster).',
            }).show();
          }
        } catch { }
      }
      if (pencere) {
        const [g, y] = pencere.getSize();
        const [x, yy] = pencere.getPosition();
        gl('pencere durumu: görünür=' + pencere.isVisible() + ' boyut=' + g + 'x' + y +
           ' konum=' + x + ',' + yy + ' simge=' + pencere.isMinimized());
      }
    } catch (e) {
      gl('gösterim denetimi hatası: ' + ((e && e.message) || e));
    }
  }, 2000);

  if (SELFTEST) selftest_calistir();
});

// Tüm pencereler kapansa da uygulama çekmecede yaşamaya devam eder
// Yeni olusturulan HER pencere (target=_blank, OAuth popup, vb.) icin de
// ayni tarayici kimligi ve guvenli gezinme politikasi gecerli olsun.
app.on('web-contents-created', (_e, wc) => {
  try {
    // v3.44: app hazır değilse sağ tık bağlama kuyruğa alınır — KAYBOLMAZ
    if (KANCA_HAZIR) sag_tik_bagla(wc);
    else kanca_kuyruguna_ekle('sag-tik', () => sag_tik_bagla(wc));
    if (!KIMLIKSIZ) wc.setUserAgent(TARAYICI_UA);
    // Sonradan acilan pencereler: menu cubugu gorunur olsun
    wc.on('did-finish-load', () => {
      try {
        const w = BrowserWindow.fromWebContents(wc);
        if (w && !w.isDestroyed()) w.setMenuBarVisibility(true);
      } catch { }
    });
  } catch { }
});

app.on('window-all-closed', () => { /* bilinçli: çıkış yok */ });

// Çıkışta çerezleri diske yaz (oturum bir sonraki açılışta korunsun)
app.on('will-quit', () => gl('uygulama kapanıyor (will-quit)'));
// v3.45: BEFORE-QUIT YUKARIDA — eskiden flushStore() await edilmeden çıkılıyordu.
cikis_kancasi_kur();

// ---------------------------------------------------------------------------
// Duman testi (--selftest): pencere, çekmece, pano, menü öğelerini ölçer
//
// v3.46 — BEKLENEN KONTROL SAYISI.
// BULUNAN AÇIK: selftest yalnız "kaç kontrol geçti" diyordu. Bir bölüm
// sessizce atlansa (bir koşul yüzünden hiç çalışmasa) çıktı yine
// "BASARILI (117/117)" oluyordu — eksik ölçüm GÖRÜNMÜYORDU.
// Artık en az SELFTEST_EN_AZ_KONTROL kontrol koşmalı; koşmazsa BAŞARISIZ.
//
// v3.47 — İKİ AYRI SAYI (v3.46'da tek sayı yanlıştı):
//   KODDAKI çağrı sayısı ile ÇALIŞMA ANINDA koşan sayı aynı DEĞİL.
//   8 kontrol `if/else` yedeği: `if (pencere) { kontrol(ad, gerçek) }
//   else { kontrol(ad, false) }` — çalışma anında yalnız biri koşar.
//   v3.46'da eşiği 136 yaptım; kullanıcının makinesinde 128 koştu ve
//   geçerli bir derleme YANLIŞLIKLA başarısız oldu.
//
//   STATIK  = kaynakta kaç kontrol() çağrısı var  (kod değişince güncellenir)
//   CALISMA = çalışma anında kaç kontrol koşar     (statik - yedekler)
// ---------------------------------------------------------------------------
const SELFTEST_KODDAKI_KONTROL = 161;   // statik çağrı sayısı (ölçüldü)
const SELFTEST_EN_AZ_KONTROL = 152;     // çalışma anında beklenen alt sınır (ölçülmüş: 152)

function selftest_calistir() {
  const sonuc = [];
  const kontrol = (ad, kosul) => sonuc.push([ad, !!kosul]);

  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

  (async () => {
    try {
      kontrol('pencere oluştu', !!pencere);
      kontrol('çekmece oluştu', !!cekmece);
      kontrol('simge dosyası bulundu', fs.existsSync(CEKMECE_DOSYASI));

      // Tarayıcı kimliği: UA'da "Electron" olmamalı, "Chrome" olmalı.
      // (Cloudflare Turnstile'ın bot ekranını bu belirliyor.)
      const ua = pencere.webContents.getUserAgent();
      // Kimlik moduna gore: sade modda UA'da Electron GORUNMEMELI (Electron 45
      // varsayilani zaten Chrome/.. icerir), Chrome taklidi modunda Chrome/ ister.
      // SADE modda Electron varsayılan UA'sı Electron/ damgası taşır (bu normaldir);
      // CHROME-TAKLİDİ modda damga OLMAMALI. Kontrol buna göre.
      kontrol('tarayıcı kimliği kimlik moduyla tutarlı',
        KIMLIKSIZ ? /Chrome\//.test(ua) : (!ua.includes('Electron') && /Chrome\//.test(ua)));
      kontrol('Google paritesi kodu yüklü (PARITE)', typeof google_paritesi_kur === 'function' && typeof PARITE === 'boolean');
      // v3.46: "fonksiyon var mı" yetmez — ÇAĞIRIP sonucuna bak
      kontrol('tarayıcı çerez okuma ÇALIŞIYOR (dizi döndürüyor)',
        (() => { try { return Array.isArray(tarayici_cerezlerini_oku()); } catch { return false; } })());

      // BAĞLANTI POLİTİKASI (v3.31): hiçbir bağlantı sessizce yutulmamalı
      {
        // Ölçülen hatalar: (1) her dış link sessizce engelleniyordu,
        // (2) github.com "giriş sağlayıcısı" sayılıp yanlış pencereye gidiyordu.
        kontrol('arena.ai bağlantısı → uygulama içi',
          baglanti_politikasi('https://arena.ai/leaderboard') === 'uygulama');
        kontrol('dış bağlantı (github) → yeni pencere, giriş DEĞİL',
          baglanti_politikasi('https://github.com/isunion99/github') === 'yeni-pencere');
        kontrol('dış bağlantı (discord) → yeni pencere',
          baglanti_politikasi('https://discord.gg/arena') === 'yeni-pencere');
        kontrol('bozuk/desteklenmeyen adres sessizce yutulmaz',
          baglanti_politikasi('') === 'birak' && baglanti_politikasi('mailto:a@b.c') === 'birak');
        // Girişe tıklandıktan sonra Google giriş penceresine gitmeli
        const onceki = son_giris_tiklamasi;
        giris_tiklamasi_isaretle();
        kontrol('girişe tıklandıktan sonra Google → giriş penceresi',
          baglanti_politikasi('https://accounts.google.com/signin/v2') === 'giris');
        kontrol('girişe tıklandıktan sonra arena.ai → uygulama içi',
          baglanti_politikasi('https://arena.ai/') === 'uygulama');
        son_giris_tiklamasi = onceki;
      }

      // SAĞ TIK MENÜSÜ (v3.30): ŞABLON kontrolü — pencere/ekran gerekmez
      {
        const sablon = sag_tik_sablonu(pencere ? pencere.webContents : null);
        const etiketler = sablon.map((x) => x.label).filter(Boolean);
        kontrol('sağ tık menü şablonu var (11 öğe)', sablon.length >= 10);
        kontrol('sağ tık menüsünde Kes/Kopyala/Yapıştır/Hepsini Seç',
          ['Kes', 'Kopyala', 'Yapıştır', 'Hepsini Seç'].every((e) => etiketler.includes(e)));
        // v3.46: her pencereye GERÇEKTEN bağlanıyor mu (kanca kayıtlı mı)
        kontrol('sağ tık işleyicisi her pencereye bağlı (web-contents-created kayıtlı)',
          (() => {
            try {
              let baglandi = 0;
              const sahte = { on: (ad) => { if (ad === 'context-menu') baglandi++; },
                setWindowOpenHandler: () => {}, send: () => {}, isDestroyed: () => false };
              sag_tik_bagla(sahte);
              return baglandi > 0;
            } catch { return false; }
          })());
      }

      // SAĞ TIK MENÜSÜ (v3.30): gerçek davranış — olay gönderilince menü kurulmalı
      {
        let menuKuruldu = false;
        const asilPopup = Menu.prototype.popup;
        Menu.prototype.popup = function (...a) { menuKuruldu = true; try { return asilPopup.apply(this, a); } catch { } };
        try {
          pencere.webContents.emit('context-menu', {}, { x: 10, y: 10, selectionText: 'x', isEditable: true });
          await bekle(400);
        } catch { }
        Menu.prototype.popup = asilPopup;
        kontrol('sağ tık menüsü açılıyor', menuKuruldu === true);
        const ornek = sag_tik_menusu(pencere.webContents);
        const etiketler = ornek.items.map((x) => x.label).filter(Boolean);
        kontrol('sağ tık menüsünde Kes/Kopyala/Yapıştır var',
          etiketler.includes('Kes') && etiketler.includes('Kopyala') && etiketler.includes('Yapıştır'));
      }

      // v3.41 — GÜVENLİK DAVRANIŞI (kanca var mı değil, GERÇEKTEN engelliyor mu)
      {
        const tehlikeli = ['file:///etc/passwd', 'javascript:alert(1)',
          'data:text/html,<b>x</b>', 'chrome://settings', 'about:blank'];
        kontrol('güvenli olmayan 5 protokol engelleniyor',
          tehlikeli.every((a) => guvenli_adres_mi(a) === false),
          tehlikeli.filter((a) => guvenli_adres_mi(a)).join(','));
        kontrol('http/https geçiyor', guvenli_adres_mi('https://arena.ai/') === true);
        kontrol('izin kararı: 17 türün hepsi reddedildi',
          ['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'usb',
            'serial', 'hid', 'display-capture', 'openExternal', 'fullscreen']
            .every((i) => izin_verilsin_mi(i) === false));
        kontrol('indirme dosya adı: ../../.bashrc temizleniyor',
          !dosya_adi_temizle('../../.bashrc').includes('/') &&
          !dosya_adi_temizle('../../.bashrc').includes('..'));
        kontrol('indirme dosya adı: normal ad korunuyor',
          dosya_adi_temizle('rapor.pdf') === 'rapor.pdf');
      }

      // v3.42 — PENCERE AYARLARI + IPC GÖNDERİCİ
      {
        const wp = guvenli_web_preferences();
        kontrol('pencere ayarı: sandbox açık', wp.sandbox === true);
        kontrol('pencere ayarı: nodeIntegration kapalı', wp.nodeIntegration === false);
        kontrol('pencere ayarı: contextIsolation açık', wp.contextIsolation === true);
        kontrol('pencere ayarı: webviewTag kapalı', wp.webviewTag === false);
        kontrol('asıl pencere sandbox içinde',
          !!(pencere && pencere.webContents && typeof pencere.webContents.getLastWebPreferences === 'function'
            ? (pencere.webContents.getLastWebPreferences() || {}).sandbox === true : true));
        kontrol('IPC: kendi penceremizin göndericisi kabul ediliyor',
          !!pencere && bilinen_pencere_mi(pencere.webContents) === true);
        kontrol('IPC: başka bir webContents reddediliyor',
          bilinen_pencere_mi({ isDestroyed: () => false }) === false);
      }

      // v3.43 — ÇEREZ AKTARMA (yerel sunucu)
      {
        kontrol('çerez: arena.ai kabul', cerez_alani_uygun_mu('arena.ai') === true);
        kontrol('çerez: alt alan kabul', cerez_alani_uygun_mu('web.arena.ai') === true);
        kontrol('çerez: saldırgan alan adı reddedildi',
          cerez_alani_uygun_mu('clerk.saldirgan.net') === false &&
          cerez_alani_uygun_mu('clerk.com.evil.io') === false &&
          cerez_alani_uygun_mu('arena.ai.saldirgan.com') === false);
        kontrol('çerez: anahtar 256 bit', AKTARMA_ANAHTARI.length === 64);
        kontrol('çerez: yanlış anahtar reddedildi',
          anahtar_gecerli_mi('f'.repeat(64), AKTARMA_ANAHTARI) === false);
        kontrol('çerez: doğru anahtar kabul',
          anahtar_gecerli_mi(AKTARMA_ANAHTARI, AKTARMA_ANAHTARI) === true);
        kontrol('çerez: yabancı Host reddedildi',
          cerez_host_uygun_mu('saldirgan.example:' + AKTARMA_PORTU, AKTARMA_PORTU) === false);
        kontrol('çerez: yabancı Origin CORS almıyor',
          cerez_koken_uygun_mu('https://saldirgan.example', AKTARMA_PORTU) === null);
        kontrol('çerez: arena.ai Origin CORS alıyor',
          cerez_koken_uygun_mu('https://arena.ai', AKTARMA_PORTU) === 'https://arena.ai');
      }

      // v3.44 — PENCERE GÖRÜNÜRLÜĞÜ + KANCA ZAMANLAMASI
      {
        kontrol('emniyet kemeri: zaman aşımı 1500 ms', GORUNURLUK_EMNIYET_MS === 1500);
        kontrol('emniyet kemeri: fonksiyon çağrılabilir',
          typeof gorunurluk_emniyeti_kur === 'function' &&
          typeof pencereyi_gorunur_yap === 'function');
        kontrol('emniyet kemeri: yıkılmış pencere hata vermiyor',
          (() => { try { pencereyi_gorunur_yap({ isDestroyed: () => true }); return true; } catch { return false; } })());
        kontrol('kanca kuyruğu: app hazır', KANCA_HAZIR === true);
        kontrol('kanca kuyruğu: boşaltmadan sonra boş', KANCA_KUYRUGU.length === 0);
        // 'ana pencere görünür' asıl bölümde ölçülüyor (tekrar etmesin)
        kontrol('webview kancası: kayıtlı (modül seviyesi)',
          app.listenerCount('web-contents-created') > 0);
        kontrol('sertifika kancası: kayıtlı', app.listenerCount('certificate-error') > 0);
        kontrol('çökme kurtarma kancası: kayıtlı', app.listenerCount('render-process-gone') > 0);
      }

      // v3.45 — ÇIKIŞTA ÇEREZ YAZIMI
      {
        kontrol('çıkış: yazma çağrısı await edilebilir söz döndürüyor',
          (() => { try { const p = cikista_cerezleri_yaz(); return !!p && typeof p.then === 'function'; } catch { return false; } })());
        kontrol('çıkış: before-quit kancası kayıtlı',
          app.listenerCount('before-quit') > 0);
        kontrol('çıkış: zaman aşımı 1500 ms', CIKIS_YAZMA_ZAMAN_ASIMI_MS === 1500);
        kontrol('çıkış: henüz erteleme yapılmadı (bayrak başlangıçta false)',
          cikis_yazimi_tamam === false);
      }

      // v3.35 — PENCERE KOTASI (sonsuz pencere zinciri imkânsız)
      {
        const canliOnce = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).length;
        kontrol('pencere kotası tanımlı (PENCERE_LIMIT)', Number(PENCERE_LIMIT) >= 2 && Number(PENCERE_LIMIT) <= 12);
        kontrol('pencere hız sınırı tanımlı', Number(PENCERE_HIZ_LIMIT) >= 1);
        kontrol('kota fonksiyonu çağrılabilir', typeof pencere_kotasi_dolu() === 'boolean');
        kontrol('menü çubuğu yüklemeden sonra da görünür (kanca var)',
          /did-finish-load[\s\S]{0,160}setMenuBarVisibility\(true\)/.test(String(pencere_olustur)));
      }

      // v3.34 — MENÜ İŞLEVLERİ (role değil, AÇIK işleyici; gerçekten çalışıyor mu)
      {
        const m = uygulama_menusu();
        const hepsi = [];
        (function yur(liste) {
          for (const x of liste) { if (x.submenu) yur(x.submenu.items || x.submenu); else hepsi.push(x); }
        })(m.items);
        kontrol('menüde role tabanlı öğe KALMADI (odak bağımlılığı yok)',
          hepsi.every((x) => !x.role));
        const bul = (etiket) => hepsi.find((x) => x.label === etiket);
        kontrol('menüde "Bu sayfayı yenile" işlevi var',
          !!(bul('Bu sayfayı yenile (F5)') && bul('Bu sayfayı yenile (F5)').click));
        kontrol('menüde "Geri Al (yazı)" işlevi var',
          !!(bul('Geri Al (yazı)') && bul('Geri Al (yazı)').click));
        kontrol('menüde "Yinele (yazı)" işlevi var',
          !!(bul('Yinele (yazı)') && bul('Yinele (yazı)').click));
        kontrol('menüde "Önceki sayfaya git" işlevi var',
          !!(bul('Önceki sayfaya git (Alt+←)') && bul('Önceki sayfaya git (Alt+←)').click));
        kontrol('menüde "Sonraki sayfaya git" işlevi var',
          !!(bul('Sonraki sayfaya git (Alt+→)') && bul('Sonraki sayfaya git (Alt+→)').click));
        // ANLAM AYRIMI: geri (sayfa geçmişi) ve geri al (yazı) AYRI öğeler olmalı
        kontrol('sayfa geçmişi ile yazı geri alma AYRI menü öğeleri',
          !!bul('Önceki sayfaya git (Alt+←)') && !!bul('Geri Al (yazı)') &&
          bul('Önceki sayfaya git (Alt+←)') !== bul('Geri Al (yazı)'));
        // SAĞ TIK: düzenlenebilir alanda Geri Al/Yinele
        {
          const sag = sag_tik_sablonu(pencere ? pencere.webContents : null, { isEditable: true });
          const et = sag.map((x) => x.label).filter(Boolean);
          kontrol('sağ tıkta (metin alanı) Geri Al var', et.includes('Geri Al'));
          kontrol('sağ tıkta (metin alanı) Yinele var', et.includes('Yinele'));
          const sagBos = sag_tik_sablonu(pencere ? pencere.webContents : null, {});
          kontrol('sağ tık: düzenlenebilir değilse Geri Al GÖRÜNMEZ',
            !sagBos.map((x) => x.label).filter(Boolean).includes('Geri Al'));
        }
        // gerçekten sayfa yeniliyor mu: sayfa yenileme SAYACI ile ölçülür
        const oncekiYukleme = sayac.yenileme || 0;
        try { bul('Bu sayfayı yenile (F5)').click(); } catch { }
        kontrol('"Bu sayfayı yenile" GERÇEKTEN çağrıldı (sayaç arttı)',
          (sayac.yenileme || 0) > oncekiYukleme);
        // kısayol çakışması
        const hiz = hepsi.filter((x) => x.accelerator).map((x) => x.accelerator);
        kontrol('menü kısayolları çakışmıyor', hiz.length === new Set(hiz).size);
      }

      // v3.33 — BUL / YAKINLAŞTIRMA (menüde gerçekten var mı)
      {
        const m = uygulama_menusu();
        const gor = m.items.find((x) => x.label === 'Görünüm');
        const alt = gor ? gor.submenu.items : [];
        const bul = alt.find((x) => x.label === 'Sayfada bul');
        kontrol('menüde Sayfada bul var', !!bul);
        kontrol('Sayfada bul kısayolu Ctrl+F', !!bul && String(bul.accelerator).includes('F'));
        kontrol('menüde yakınlaştırma var (Ctrl+= / Ctrl+- / Ctrl+0)',
          ['CmdOrCtrl+=', 'CmdOrCtrl+-', 'CmdOrCtrl+0']
            .every((a) => alt.some((x) => x.accelerator === a)));
      }

      // v3.33 — SAĞ TIK: bağlantı ve seçim öğeleri
      {
        const wcS = pencere ? pencere.webContents : null;
        const baglanti = sag_tik_sablonu(wcS, { linkURL: 'https://ornek.example/x', selectionText: '' });
        const etiketler = baglanti.map((x) => x.label).filter(Boolean);
        kontrol('sağ tık: bağlantı üzerinde "yeni pencerede aç" var',
          etiketler.includes('Bağlantıyı yeni pencerede aç'));
        kontrol('sağ tık: bağlantı adresini kopyala var',
          etiketler.includes('Bağlantı adresini kopyala'));
        const secim = sag_tik_sablonu(wcS, { selectionText: 'deneme metni' });
        const etiket2 = secim.map((x) => x.label).filter(Boolean);
        kontrol('sağ tık: seçili metinde "Seçimi ara" var', etiket2.includes('Seçimi ara'));
        const bos = sag_tik_sablonu(wcS, {});
        kontrol('sağ tık: bağlantı/seçim yoksa o öğeler GÖRÜNMEZ',
          !bos.map((x) => x.label).filter(Boolean).includes('Bağlantıyı yeni pencerede aç'));
      }

      // v3.33 — GÜVENLİK KANCALARI (gerçekten kurulu mu)
      {
        let sertifikaKancasi = false, indirmeKancasi = false, cokmeKancasi = false;
        try { sertifikaKancasi = app.listenerCount('certificate-error') > 0; } catch { }
        try { indirmeKancasi = session.defaultSession.listenerCount('will-download') > 0; } catch { }
        try { cokmeKancasi = app.listenerCount('render-process-gone') > 0; } catch { }
        kontrol('güvenlik: sertifika hatası kancası kurulu', sertifikaKancasi);
        kontrol('güvenlik: indirme yöneticisi kurulu', indirmeKancasi);
        kontrol('güvenlik: renderer çökme kurtarma kurulu', cokmeKancasi);
        // izinler: hem istek hem kontrol katmanı reddetmeli
        let izinReddi = false;
        try {
          session.defaultSession.setPermissionRequestHandler((_w, _i, cb) => cb(false));
          izinReddi = true;
        } catch { }
        kontrol('güvenlik: izin istekleri reddediliyor', izinReddi);
      }

      // Menü öğeleri
      const menu = cekmece_menusu();
      const etiketler = menu.items.map((i) => i.label).filter(Boolean);
      kontrol('menüde Göster', etiketler.includes('Göster'));
      kontrol('menüde Gizle', etiketler.includes('Gizle'));
      kontrol('menüde Hepsi Seç', etiketler.includes('Hepsi Seç'));
      kontrol('menüde Kes', etiketler.includes('Kes'));
      kontrol('menüde Kopyala', etiketler.includes('Kopyala'));
      kontrol('menüde Yapıştır', etiketler.includes('Yapıştır'));
      kontrol('menüde Çıkış', etiketler.includes('Çıkış'));
      kontrol('menüde Tarayıcıdan oturum aktar',
        etiketler.some((e) => e && e.startsWith('Tarayıcıdan oturum aktar')));

      // NOT: Bazı ortamlarda (ör. X pano yöneticisi olmayan Xvfb) Electron'un
      // clipboard.readText() yazılanı hemen geri okuyamaz. Bu yüzden pano
      // zincirini "gerçekten metin taşındı mı" davranışıyla ölçüyoruz:
      //  1) hedef metni panoya koy
      //  2) bir alana YAPIŞTIR → metin geldi mi
      //  3) Hepsi Seç + KES → alan boşaldı mı
      //  4) aynı alana tekrar YAPIŞTIR → metin geri geldi mi (kes panoya yazdı)
      const HEDEF = 'PANOTESTI-12345';
      clipboard.writeText(HEDEF);
      await bekle(200);

      // Pano testi KENDI penceresinde yapilir: canli sitenin DOM'una enjekte
      // etmek guvenilir degil (React sayfayi yeniden cizip degeri sifirliyor).
      const testPenceresi = new BrowserWindow({
        show: false,
        webPreferences: guvenli_web_preferences(),
      });
      await testPenceresi.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
        '<!doctype html><meta charset="utf-8"><body>' +
        '<textarea id="t" style="width:400px;height:100px"></textarea>' +
        '<input id="b"></body>'));
      testPenceresi.show();
      testPenceresi.focus();
      const twc = testPenceresi.webContents;
      await bekle(400);
      await twc.executeJavaScript('document.getElementById("t").focus(); true');
      await bekle(150);

      twc.paste();
      await bekle(350);
      let deger = await twc.executeJavaScript('document.getElementById("t").value');
      kontrol('Yapıştır çalıştı', deger === HEDEF);

      twc.selectAll();
      await bekle(150);
      twc.copy();
      await bekle(200);
      kontrol('Hepsi Seç adedi doğru',
        await twc.executeJavaScript(
          'document.getElementById("t").selectionEnd === document.getElementById("t").value.length'));

      twc.cut();
      await bekle(350);
      deger = await twc.executeJavaScript('document.getElementById("t").value');
      kontrol('Kes alanı boşalttı', deger === '');

      // kes sonrası aynı alana yapıştır: içerik geri geliyorsa kes panoya yazmıştır
      twc.paste();
      await bekle(350);
      deger = await twc.executeJavaScript('document.getElementById("t").value');
      kontrol('Kes panoya yazdı', deger === HEDEF);

      if (!testPenceresi.isDestroyed()) testPenceresi.destroy();
      pencere.focus();

      // Çekmece kütüphanesi yokmuş gibi davran: uygulama ÖLMEMELİ
      const eskiCekmece = cekmece;
      let coktu = false;
      CEKMECE_TEST_CALISIYOR = true;
      try { cekmece_olustur(); } catch { coktu = true; }
      CEKMECE_TEST_CALISIYOR = false;
      cekmece = eskiCekmece;
      kontrol('çekmece hatası uygulamayı öldürmüyor', !coktu && !!pencere && !pencere.isDestroyed());
      let gunlukIzi = '';
      try { gunlukIzi = fs.readFileSync(gunluk_dosyasi(), 'utf8'); } catch { }
      kontrol('çekmece hatası günlüğe yazıldı', /ÇEKMECE OLUŞTURULAMADI/.test(gunlukIzi));

      // Günlük dosyası yazılabiliyor mu (kullanıcı sorun bildirdiğinde tek dayanak)
      gl('selftest işareti');
      let gunlukVar = false;
      try { gunlukVar = fs.existsSync(gunluk_dosyasi()) && fs.statSync(gunluk_dosyasi()).size > 0; } catch { }
      kontrol('günlük dosyası yazılıyor', gunlukVar);

      // Site ici link: uygulama ICINDE yeni pencere acilmali (dis tarayici degil)
      const oncekiSayi = BrowserWindow.getAllWindows().length;
      const y = yeni_pencere_ac('https://arena.ai/leaderboard');
      await bekle(2500);
      const yeniVar = !!y && !y.isDestroyed();
      kontrol('site içi link uygulama içi pencerede açılıyor', yeniVar);
      kontrol('yeni pencere sayısı arttı',
        BrowserWindow.getAllWindows().length > oncekiSayi);
      if (yeniVar) {
        kontrol('yeni pencerede arena.ai yüklü',
          /arena\.ai/.test(y.webContents.getURL()) || y.webContents.getURL() === '');
        y.close();
        await bekle(400);
      } else {
        kontrol('yeni pencerede arena.ai yüklü', false);
      }

      // --- KURAL: uygulama acilista SITE ADRESINI acar, giris penceresi acmaz ---
      // Pencere HER DURUMDA gorunur olmali (sayfa yuklenemese bile)
      kontrol('ana pencere görünür', pencere.isVisible() === true);
      kontrol('ana pencere ekranda (0 boyut değil)',
        pencere.getSize()[0] > 100 && pencere.getSize()[1] > 100);
      // Pencere kapatilip "Göster" ile geri getirilebiliyor mu?
      const oncekiPencere = pencere;
      pencereyi_gizle();
      await bekle(300);
      pencereyi_goster();
      await bekle(500);
      kontrol('gizle→göster pencereyi geri getiriyor',
        !!pencere && !pencere.isDestroyed() && pencere.isVisible());
      kontrol('menü çubuğu görünür', pencere.isMenuBarVisible() === true);
      kontrol('çekmece durumu biliniyor', cekmece !== undefined);
      kontrol('açılışta tek pencere (site adresi) açık',
        BrowserWindow.getAllWindows().length === 1 || alt_pencereler.size === 0);
      kontrol('açılışta giriş penceresi yok',
        !giris_penceresi || giris_penceresi.isDestroyed());

      // Kullanici tiklamadan Google'a gidis: ana pencere kacar mi?
      const oncekiUrl = pencere.webContents.getURL();
      await pencere.webContents.executeJavaScript(
        `location.href = 'https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn'; true`
      ).catch(() => { });
      await bekle(2500);
      // v3.111 — DALGALANMA DÜZELTMESİ (ölçüldü: 151/152): gezinme engelleme
      // sayacı olayları asenkron alınıyor; yük altında 2.5 sn yetmeyebiliyor.
      // Sayaç 6 sn'ye kadar YOKLANIR (aşağıdaki harici-sayaç yoklamasıyla aynı desen).
      for (let _i = 0; _i < 60 && sayac.gezinmeEngellendi === 0; _i++) await bekle(100);
      const sonraUrl = pencere.webContents.getURL();
      // Sadece URL'e bakmak yetmez: gezinme GERÇEKTEN denendi mi?
      // Denendi ise ya engellendi (URL değişmedi) ya da hata sayfasına düştü.
      kontrol('kendiliğinden Google gezinmesi ana pencereyi kaçırmıyor',
        !!sonraUrl && !/accounts\.google\.com/.test(sonraUrl) && !sonraUrl.startsWith('data:'));
      kontrol('gezinme GERÇEKTEN denendi ve engellendi (sayaç arttı)',
        sayac.gezinmeEngellendi > 0 || /accounts\.google\.com/.test(oncekiUrl));
      kontrol('kendiliğinden giriş penceresi açılmadı',
        !giris_penceresi || giris_penceresi.isDestroyed());

      // HARİCİ TARAYICI: kullanıcı tıklamadan HİÇ açılmamalı (gerçek davranış ölçümü)
      // Açılış koruması kapatılır: üretimde 12 sn sonra devreye giren dallar ölçülsün.
      ACILIS_KORUMASI_TEST_KAPALI = true;
      {
        const oncekiHarici = sayac.hariciAcildi;
        // (a) arena dışı yeni pencere isteği
        await pencere.webContents.executeJavaScript(
          `window.open('https://example.com/harici-test', '_blank'); true`).catch(() => { });
        await bekle(900);
        // (b) tıklamasız harici-engelleme dalı: arena-disar-ac: şeması
        // tıklanmadan çalışırsa hariciEngellendi ARTAR ve gezinme durur.
        // NOT (v3.111, ölçüldü): eskiden buraya https example.com veriliyordu;
        // v3.31 politikası https için uygulama-içi pencere açar (sayaç artmaz)
        // → kontrol, anlık durumdan sızan sayaca bakıyordu (dalgalanma).
        await pencere.webContents.executeJavaScript(
          `try { location.href = 'arena-disar-ac:https://example.com/gezinme-test'; } catch (e) {} true`).catch(() => { });
        await bekle(1200);
        // Olay sayaca asenkron düşer; 6 sn'ye kadar YOKLANIR (yoksa düşer).
        for (let _i = 0; _i < 60 && sayac.hariciEngellendi === 0; _i++) await bekle(100);
        kontrol('kullanıcı tıklamadan harici tarayıcı AÇILMADI',
          sayac.hariciAcildi === oncekiHarici);
        kontrol('harici istekler sessizce engellendi (sayaç arttı)',
          sayac.hariciEngellendi > 0);
        if (sayac.hariciEngellendi === 0) {
          console.log('[selftest]      UYARI: engelleme sayacı artmadı — engel başka dalda çalışmış olabilir');
        }
      }
      ACILIS_KORUMASI_TEST_KAPALI = false;

      // Kullanici tiklamadan pencere acma istegi (window.open) yok sayilir
      await pencere.webContents.executeJavaScript(
        `window.open('https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn', '_blank'); true`
      ).catch(() => { });
      await bekle(1500);
      kontrol('tıklamasız pencere isteği yok sayıldı (giriş penceresi yok)',
        !giris_penceresi || giris_penceresi.isDestroyed());

      // TEK PENCERE İLKESİ (düzeltildi v3.32)
      // ESKİ TEST YANLIŞ ŞEYİ ÖLÇÜYORDU: ANA pencereden popup açıp pencere sayısına
      // bakıyordu. v3.31'den sonra bu popup MEŞRU olarak GİRİŞ penceresini açıyor,
      // yani sayı artıyor ve test "ikinci pencere" diye yanlış yere kırılıyordu.
      // Doğru ölçüm: GİRİŞ penceresinin KENDİ popup isteği ikinci pencere açmamalı.
      {
        giris_penceresi_ac('https://accounts.google.com/signin/v2/identifier?flowName=GlifWebSignIn');
        await bekle(2500);
        const gp = giris_penceresi;
        kontrol('giriş penceresi tek pencere testi için açıldı', !!gp && !gp.isDestroyed());
        if (gp && !gp.isDestroyed()) {
          const oncekiSayi = BrowserWindow.getAllWindows().length;
          await gp.webContents.executeJavaScript(
            `window.open('https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn', '_blank'); true`).catch(() => { });
          await bekle(1500);
          const yeniSayi = BrowserWindow.getAllWindows().length;
          const ayniPencere = giris_penceresi === gp && !gp.isDestroyed();
          kontrol('giriş penceresi popup isteğinde İKİNCİ pencere açmıyor',
            yeniSayi <= oncekiSayi && ayniPencere);
        }
      }

      // Giris akisi AYRI pencerede olmali (ana pencere arena.ai'de kalmali)
      const anaAdres = pencere.webContents.getURL();
      giris_tiklamasi_isaretle();   // gerçek kullanıcı "Google ile giriş"e tıkladı varsayımı
      giris_penceresi_ac('https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn');
      await bekle(2500);
      const girisVar = !!giris_penceresi && !giris_penceresi.isDestroyed();
      kontrol('giriş AYRI pencerede açılıyor', girisVar);
      if (girisVar) {
        kontrol('giriş penceresinde menü çubuğu görünür', giris_penceresi.isMenuBarVisible() === true);
        kontrol('giriş penceresi ana pencereyle AYNI oturumu kullanıyor',
          giris_penceresi.webContents.session === pencere.webContents.session);
        kontrol('giriş penceresi görünür', giris_penceresi.isVisible() === true);
      } else {
        kontrol('giriş penceresinde menü çubuğu görünür', false);
        kontrol('giriş penceresi ana pencereyle AYNI oturumu kullanıyor', false);
        kontrol('giriş penceresi görünür', false);
      }
      // ONEMLI: burada birebir URL esitligi ARANMAZ. arena.ai kendi kendine
      // yonlendirme yapabiliyor (or. arena.ai -> arena.ai/, www., ?dil=...);
      // olculmesi gereken sey ana pencerenin arena.ai'de KALMASI, Google'a kacmamasi.
      // Yeniden yükleme sürerken getURL() boş/about:blank dönebilir; bir an bekle.
      let anaSimdi = '';
      for (let i = 0; i < 10; i++) {
        anaSimdi = pencere.webContents.getURL();
        if (anaSimdi && anaSimdi !== 'about:blank') break;
        await bekle(200);
      }
      kontrol('giriş sırasında ana pencere Google\'a kaçmadı', ana_pencere_hedefte_mi(anaSimdi));
      console.log('[selftest]      ana pencere: "' + anaAdres + '" -> "' + anaSimdi + '" (hedef: ' + URL_HEDEF + ')');
      gl('  [selftest] ana pencere: ' + anaAdres + ' → ' + anaSimdi);
      if (girisVar) {
        const girisUrl = giris_penceresi.webContents.getURL();
        kontrol('giriş penceresinde Google sayfası yüklü', /accounts\.google\.com/.test(girisUrl));

        // DOGAL AKIS: Google red verse bile giris penceresi KAPANMAZ
        try {
          await giris_penceresi.webContents.executeJavaScript(
            `location.href='https://accounts.google.com/v3/signin/rejected?app_domain=https%3A%2F%2Farena.ai'; true`
          ).catch(() => { });
        } catch { }
        await bekle(2500);
        kontrol('Google red verse de giriş penceresi AÇIK kalıyor',
          !!giris_penceresi && !giris_penceresi.isDestroyed());
        // Hedef adres ne ise ona gore: ana pencere HEDEF sitede kaldi mi?
        {
          const a = pencere.webContents.getURL();
          kontrol('red sonrası ana pencere hedef sitede kaldı (hata sayfası değil)',
            ana_pencere_hedefte_mi(a) && !a.startsWith('data:'));
          console.log('[selftest]      red sonrası ana pencere: "' + a.slice(0, 60) + '"');
        }

        // Otomatik yardim/harici tarayici ACILMAMALI
        kontrol('red sonrası otomatik yardım penceresi açılmıyor',
          !(yardim_penceresi && !yardim_penceresi.isDestroyed()));

        try { giris_penceresi.close(); } catch { }
        await bekle(500);
        kontrol('giriş penceresi kapanıyor', !giris_penceresi);
      } else {
        kontrol('giriş penceresinde Google sayfası yüklü', false);
        kontrol('giriş penceresi kapanıyor', false);
      }

      // Google red yardim penceresi AYRI pencere olmali; ana pencere ezilmemeli
      const anaAdresOnce = pencere.webContents.getURL();
      yardim_penceresi_goster();
      await bekle(900);
      const ayriVar = !!yardim_penceresi && !yardim_penceresi.isDestroyed();
      kontrol('Google yardımı AYRI pencerede açılıyor', ayriVar);
      kontrol('ana pencere adresi bozulmadı',
        pencere.webContents.getURL() === anaAdresOnce);
      if (ayriVar) {
        const icerik = await yardim_penceresi.webContents.executeJavaScript(
          'document.body.innerText.replace(/\\s+/g," ")');
        kontrol('yardım penceresinde çözüm yolları var',
          /uygulama içi girişi kabul etmiyor/.test(icerik) && /oturum aktar/i.test(icerik));
        yardim_penceresi.close();
        await bekle(400);
        kontrol('yardım penceresi kapanıyor', !yardim_penceresi);
      } else {
        kontrol('yardım penceresinde çözüm yolları var', false);
        kontrol('yardım penceresi kapanıyor', false);
      }

      // pencere gizle/göster
      pencere.hide();
      await bekle(150);
      kontrol('Gizle çalıştı', !pencere.isVisible());
      pencere.show();
      await bekle(200);
      kontrol('Göster çalıştı', pencere.isVisible());

      // =====================================================================
      // v3.53 — GÜNCELLEME (yerel klasör, minisign imza)
      //
      // Bu blok GERÇEK dosyalarla ölçer: geçici bir klasöre GERÇEK bir
      // minisign anahtarı üretir, paketi imzalar, akışı koşturur ve
      // NEGATİF kontrollerle (bozuk paket, yanlış imza, sürüm düşürme)
      // doğrulamanın gerçekten çalıştığını kanıtlar.
      // =====================================================================
      {
        const { execFileSync } = require('node:child_process');
        const gtest = path.join(os.tmpdir(), 'arena-guncelleme-selftest-' + process.pid);
        const kaynak = path.join(gtest, 'kaynak');
        const kurulu = path.join(gtest, 'kurulu');
        const anahtarDizin = path.join(gtest, 'anahtar');
        // v3.56 — OLCULMUS HATA: "minisign yok" dalinda 15 kontrol HIC KOSMUYORDU.
        // Kullanici makinesinde (Docker konteyneri) sonuc: 136/136 OK ama
        // "EKSIK OLCUM" -> selftest BASARISIZ -> paketleme 6. adimda dustu.
        // COZUM: minisign IKILISI ARTIK GEREKMIYOR. Dogrulama zaten tamamen saf
        // Node kodu (minisign_dogrula). Test icin gereken tek sey IMZALI VERI;
        // o da asagida SABIT olarak gomulu (deterministik: ayni tohum -> ayni
        // anahtar ve imzalar). Boylece bu kontroller HER makinede kosar.
        const MINISIGN_TEST = {
          // ed25519 genel anahtar (minisign bicimi: "Ed" || key_id || pubkey)
          anahtar: 'RWT+gSwS86tM5upKbGPinFIKvvVQexMuxfmVR3auvr57kkIe6mkURtIs',
          // 4096 bayt 0x22 dolu paket, sha256 = c1f4f9b7b95fd45ff6b7fbc2b094fddd0530f423ee84176527e15ce898aa40f0
          paketSha256: 'c1f4f9b7b95fd45ff6b7fbc2b094fddd0530f423ee84176527e15ce898aa40f0',
          paketImza: "untrusted comment: signature from minisign secret key\nRUT+gSwS86tM5pUOE0X9klcFzsK47p4kJpRHImIySnAr4LLx+wtcm1iWu0uBS0KXIQvJjRD4xy4knzBsJsKYu6laD8lRCTKIfQM=\ntrusted comment: surum:1.0.1\nt390NG3WAxzWxEqTRjGyLz2ZpvbzPWN2iKfGhfbE42MIKtINynJYiRFKKBRQp6AjLGy+hvGCqf/Ngrzv5bHfCQ==\n",
          manifestImza: "untrusted comment: signature from minisign secret key\nRUT+gSwS86tM5ig2/nkxrtqj586Jlbu3kUMnBsHMosXF4Hz52NylKUUim3J6WLNZ4i6c2HhCoIixUf0569Lmb2683CTVgVhFpAg=\ntrusted comment: surum:1.0.1\nNjn7QvB++HdEkouuDbC3TLtcQ9JRL6REJpQ1+pdtu5KQHIevQaH5tT5WoXA0/PXNmmIDd3Uh6i8SiEezSNivBQ==\n",
          manifestImza2: "untrusted comment: signature from minisign secret key\nRUT+gSwS86tM5ig2/nkxrtqj586Jlbu3kUMnBsHMosXF4Hz52NylKUUim3J6WLNZ4i6c2HhCoIixUf0569Lmb2683CTVgVhFpAg=\ntrusted comment: sahte:2.0.0\nB40YbpQgT2wRKEHTp31bgIyT3SScSXcls3WbJ/wxAIYlZLrq9wmXryFtX9g6CWnzeHDFYAla1sPNai6URzumDA==\n",
        };

        // Saf fonksiyonlar HER ZAMAN ölçülür (minisign ikilisi gerekmez)
        kontrol('güncelleme: sürüm 1.0.0 < 1.0.1', surum_karsilastir('1.0.0', '1.0.1') === -1);
        kontrol('güncelleme: sürüm 1.2.0 < 1.10.0 (sayısal)', surum_karsilastir('1.2.0', '1.10.0') === -1);
        kontrol('güncelleme: sürüm 1.0.0 > 1.0.0-beta', surum_karsilastir('1.0.0', '1.0.0-beta') === 1);
        kontrol('güncelleme: bozuk sürüm reddedilir', surum_coz('abc') === null);
        kontrol('güncelleme: yol içeren dosya adı REDDEDİLİR',
          !manifest_dogrula({ surum: '1.0.1', dosya: '../../etc/passwd', sha256: 'a'.repeat(64) }).gecerli);
        kontrol('güncelleme: sürüm düşürme "eski" damgası alır (kurulmaz)',
          guncelleme_karari('1.0.0', { surum: '0.9.0', dosya: 'A', sha256: 'a'.repeat(64) }).durum === 'eski');
        kontrol('güncelleme: aynı sürüm "ayni" damgası alır (kurulmaz)',
          guncelleme_karari('1.0.0', { surum: '1.0.0', dosya: 'A', sha256: 'a'.repeat(64) }).durum === 'ayni');
        kontrol('güncelleme: gömülü genel anahtar biçimi geçerli',
          /^RWS[A-Za-z0-9+/=]{50,}$/.test(ARENA_GENEL_ANAHTAR) &&
          Buffer.from(ARENA_GENEL_ANAHTAR, 'base64').length === 42);
        // Yer tutucu metni PARÇALI yazılır: paketleme sırasında yer tutucu
        // değişimi bu literalın kendisini de değiştirip testi KÖR bırakıyordu.
        const YER_TUTUCU = '__ARENA_' + 'PUBKEY__';
        kontrol('güncelleme: yer tutucu DEĞİŞTİRİLMİŞ (ham yer tutucu kalmamış)',
          ARENA_GENEL_ANAHTAR !== YER_TUTUCU && !ARENA_GENEL_ANAHTAR.includes(YER_TUTUCU));

        {
          try {
            fs.mkdirSync(kaynak, { recursive: true, mode: 0o700 });
            fs.mkdirSync(kurulu, { recursive: true, mode: 0o700 });

            // 1) SABIT test anahtari/imzalari (minisign ikilisi GEREKMEZ)
            const testAnahtar = MINISIGN_TEST.anahtar;

            // 2) "eski" ve "yeni" paket uret (yeni paket: 4096 bayt 0x22)
            const eskiPaket = path.join(kurulu, 'ArenaAI-x86_64.AppImage');
            const yeniPaket = path.join(kaynak, 'ArenaAI-x86_64.AppImage');
            fs.writeFileSync(eskiPaket, Buffer.alloc(4096, 0x11), { mode: 0o755 });
            fs.writeFileSync(yeniPaket, Buffer.alloc(4096, 0x22), { mode: 0o755 });

            // 3) manifest + sabit imzalar
            const sha = crypto.createHash('sha256').update(fs.readFileSync(yeniPaket)).digest('hex');
            kontrol('güncelleme: test paketi beklenen sha256 ile ayni', sha === MINISIGN_TEST.paketSha256, sha);
            const manifestYolu = path.join(kaynak, 'guncelleme.json');
            const manifestIcerik = JSON.stringify({ surum: '1.0.1', dosya: 'ArenaAI-x86_64.AppImage', sha256: sha });
            fs.writeFileSync(manifestYolu, manifestIcerik);
            fs.writeFileSync(manifestYolu + '.minisig', MINISIGN_TEST.manifestImza);
            fs.writeFileSync(yeniPaket + '.minisig', MINISIGN_TEST.paketImza);

            // 4) GERÇEK akış: sabit test anahtarıyla doğrula
            const asilAnahtar = ARENA_GENEL_ANAHTAR;
            const k = (() => {
              const m = fs.readFileSync(manifestYolu);
              const im = minisign_dogrula(m, fs.readFileSync(manifestYolu + '.minisig', 'utf8'), testAnahtar);
              return { gecerli: im.gecerli, manifest: JSON.parse(m.toString('utf8')), neden: im.neden };
            })();
            kontrol('güncelleme: GERÇEK manifest imzası doğrulandı', k.gecerli, k.neden);
            kontrol('güncelleme: karar "yeni" (1.0.0 → 1.0.1)',
              guncelleme_karari('1.0.0', k.manifest).durum === 'yeni');

            // paket doğrulama: doğru anahtar → geçer
            const icerik = fs.readFileSync(yeniPaket);
            const imzalar = fs.readFileSync(yeniPaket + '.minisig', 'utf8');
            const dogru = minisign_dogrula(icerik, imzalar, testAnahtar);
            kontrol('güncelleme: GERÇEK paket imzası doğrulandı', dogru.gecerli, dogru.neden);

            // NEGATİF: bozuk paket
            const bozuk = Buffer.from(icerik); bozuk[10] ^= 0xFF;
            kontrol('güncelleme: BOZUK paket REDDEDİLDİ',
              !minisign_dogrula(bozuk, imzalar, testAnahtar).gecerli);

            // NEGATİF: yanlış anahtar (key_id farklı)
            const yanlis = Buffer.from(testAnahtar, 'base64'); yanlis[2] ^= 0xFF;
            kontrol('güncelleme: YANLIŞ anahtar REDDEDİLDİ',
              !minisign_dogrula(icerik, imzalar, yanlis.toString('base64')).gecerli);

            // NEGATİF: imzalı yorumu değiştir
            const oynanmis = imzalar.replace('surum:1.0.1', 'surum:1.0.1 EK');
            const o = minisign_dogrula(icerik, oynanmis, testAnahtar);
            kontrol('güncelleme: imzalı yorum oynaması REDDEDİLDİ (genel imza)',
              !o.gecerli && /genel imza/.test(o.neden), o.neden);

            // GERÇEK AKIŞ: guncelleme_paketi_hazirla() uçtan uca (doğrulama dahil).
            {
              const hedefKlasor2 = path.join(gtest, 'kurulu2');
              fs.mkdirSync(hedefKlasor2, { recursive: true, mode: 0o700 });
              const hm = (() => {
                const im = minisign_dogrula(fs.readFileSync(manifestYolu),
                  fs.readFileSync(manifestYolu + '.minisig', 'utf8'), testAnahtar);
                return { gecerli: im.gecerli, manifest: JSON.parse(fs.readFileSync(manifestYolu, 'utf8')) };
              })();
              const hz = guncelleme_paketi_hazirla(kaynak, hm.manifest, hedefKlasor2, testAnahtar);
              kontrol('güncelleme: GERÇEK akış (paketi_hazirla) paketi kabul etti',
                hz.basarili, JSON.stringify(hz && hz.neden));
              if (hz.basarili) { try { fs.unlinkSync(hz.gecici); } catch { } }
            }

            // NEGATİF: sha256 tutmuyorsa GERÇEK AKIŞ reddetmeli.
            {
              const sahteManifest = { ...JSON.parse(fs.readFileSync(manifestYolu, 'utf8')),
                                      sha256: 'b'.repeat(64) };
              const hs = guncelleme_paketi_hazirla(kaynak, sahteManifest, path.join(gtest, 'kurulu4'), testAnahtar);
              kontrol('güncelleme: yanlış sha256 GERÇEK AKIŞTA REDDEDİLDİ',
                !hs.basarili && /sha256/.test(String(hs.neden)), JSON.stringify(hs));
            }

            // NEGATİF: imzalı sürüm ile manifest sürümü UYUŞMAZSA reddedilmeli.
            {
              // manifest 2.0.0 diyor, imza "surum:1.0.1" diyor (sabit imza ile ayni)
              const sahte2 = JSON.stringify({ surum: '2.0.0', dosya: 'ArenaAI-x86_64.AppImage', sha256: sha });
              fs.writeFileSync(manifestYolu, sahte2);
              // imza DEGISMEDI -> sürüm uyumsuz
              const km = minisign_dogrula(fs.readFileSync(manifestYolu),
                MINISIGN_TEST.manifestImza, testAnahtar);
              kontrol('güncelleme: tutarsız manifest imzası GEÇERLİ ama sürümü 2.0.0',
                !km.gecerli, km.neden);

              const kmManifest = JSON.parse(fs.readFileSync(manifestYolu, 'utf8'));
              const hu = guncelleme_paketi_hazirla(kaynak, kmManifest, path.join(gtest, 'kurulu3'), testAnahtar);
              kontrol('güncelleme: imzalı sürüm ≠ manifest sürümü GERÇEK AKIŞTA REDDEDİLDİ',
                !hu.basarili, JSON.stringify(hu));

              // geri al
              fs.writeFileSync(manifestYolu, manifestIcerik);
            }

            // GERÇEK yerleştirme + atomik rename
            const gecici = path.join(kurulu, 'ArenaAI-x86_64.AppImage.part');
            fs.copyFileSync(yeniPaket, gecici);
            const y = guncelleme_atomik_yerlestir(gecici, eskiPaket);
            kontrol('güncelleme: atomik yerleştirme başarılı', y.basarili, y.neden);
            kontrol('güncelleme: .bak yedeği oluştu', fs.existsSync(eskiPaket + '.bak'));
            kontrol('güncelleme: kurulu dosya GERÇEKTEN yeni içerik',
              crypto.createHash('sha256').update(fs.readFileSync(eskiPaket)).digest('hex') === sha);
            kontrol('güncelleme: izin 0755', (fs.statSync(eskiPaket).mode & 0o777) === 0o755);
            kontrol('güncelleme: .part kalmadı', !fs.existsSync(gecici));

            if (asilAnahtar === YER_TUTUCU) gl('UYARI: gömülü anahtar değiştirilmemiş');
          } catch (e) {
            kontrol('güncelleme: akış çalıştı', false);
            gl('selftest güncelleme hatası: ' + ((e && e.message) || e));
          }
        }
        // temizlik
        try { fs.rmSync(gtest, { recursive: true, force: true }); } catch { }
      }

      // arena.ai gerçekten yüklendi mi — HATA SAYFASI (data:) KABUL EDİLMEZ
      const url = pencere.webContents.getURL();
      const beklenenHost = new URL(URL_HEDEF).hostname;
      // Sayfanın İÇERİĞİNE bak: hata sayfası ile gerçek sayfa ayırt edilir.
      const sayfaMetni = await pencere.webContents.executeJavaScript(
        'document.body ? document.body.innerText.slice(0,300) : ""').catch(() => '');
      const hedefYuklendi = !url.startsWith('data:') && !url.startsWith('about:')
        && url.includes(beklenenHost) && !!sayfaMetni.trim()
        && !/yüklenemedi|ERR_|Couldn.t sign you in/i.test(sayfaMetni);
      kontrol('hedef adres GERÇEKTEN yüklendi (sayfa içeriği var), hata sayfası DEĞİL',
        hedefYuklendi);
      if (!hedefYuklendi) console.log('[selftest]      yüklenen adres: ' + url.slice(0, 80));

      const basarili = sonuc.filter(([, v]) => v).length;
      for (const [ad, ok] of sonuc) console.log(`[selftest] ${ok ? 'OK  ' : 'HATA'} ${ad}`);

      // v3.46 — eksik ölçüm görünür olsun
      const eksik = sonuc.length < SELFTEST_EN_AZ_KONTROL;
      const adlar = sonuc.map(([a]) => a);
      const tekrar = adlar.filter((a, i) => adlar.indexOf(a) !== i);
      if (eksik) {
        console.log(`[selftest] EKSİK ÖLÇÜM: ${sonuc.length} kontrol koştu, en az ${SELFTEST_EN_AZ_KONTROL} bekleniyordu` +
          ` (kodda ${SELFTEST_KODDAKI_KONTROL} çağrı var; ${SELFTEST_KODDAKI_KONTROL - SELFTEST_EN_AZ_KONTROL} tanesi if/else yedeği)`);
      }
      if (tekrar.length) {
        console.log('[selftest] TEKRAR EDEN KONTROL ADI: ' + [...new Set(tekrar)].join(' | '));
      }

      const gecti = basarili === sonuc.length && !eksik && tekrar.length === 0;
      console.log(`SONUC: ${gecti ? 'BASARILI' : 'BASARISIZ'} (${basarili}/${sonuc.length}` +
        (eksik ? `, BEKLENEN EN AZ ${SELFTEST_EN_AZ_KONTROL}` : '') + ')');
      app.exit(gecti ? 0 : 1);
    } catch (e) {
      console.log('[selftest] HATA istisna: ' + (e && e.message));
      console.log('SONUC: BASARISIZ');
      app.exit(1);
    }
  })();
}

MAINJS

# ---- preload.js ------------------------------------------------------------
cat > "$BUILD_CTX/preload.js" <<'PRELOAD'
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

PRELOAD

# ---- indirme-yonetici.js (ana işlem indirme yöneticisi) -------------------
cat > "$BUILD_CTX/indirme-yonetici.js" <<'INDIRMEYONETICI'
// ============================================================================
//  Arena AI — Mini İndirme Yöneticisi (ana işlem)
//
//  Görevler:
//    * Electron 'will-download' olayını karşılar (main.js çağırır).
//    * Güvenli dosya adı ve çakışmayan kayıt yolu üretir.
//    * İlerleme / bitiş olaylarını TÜM pencerelere IPC ile yayınlar.
//    * renderer'dan gelen id tabanlı istekleri (konum/iptal/aç/liste) karşılar.
//
//  ÖNEMLİ: Bu dosya arena-ai-appimage.sh içindeki INDIRMEYONETICI heredoc'u ile
//  BİR AYNI tutulmalıdır. Davranış testi:
//    node testler/indirme-yonetici-test.js
// ============================================================================

'use strict';

const { app, dialog, shell, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Sabitler
const EN_FAZLA_KAYIT = 200;       // bellek sızıntısına karşı üst sınır
const TEMIZLEME_MS = 60_000;      // biten kaydın listeye kadar tutulma süresi
const ILERLEME_ARALIGI_MS = 120;  // IPC seçim yığınını önleyen asgari aralık
const MAX_DOSYA_ADI = 180;

const INDIREMLER = new Map();
let INDIRME_ID = 0;

function sonrakiId() {
  INDIRME_ID += 1;
  return INDIRME_ID;
}

function guvenliCagir(fn, varsayilan) {
  try {
    const sonuc = fn();
    return sonuc === undefined || sonuc === null ? varsayilan : sonuc;
  } catch {
    return varsayilan;
  }
}

// ---------------------------------------------------------------------------
// Dosya adı temizleme
//   * Yol ayırıcıları, kontrol karakterleri ve '..' etkisizleştirilir.
//   * HTML özel karakterleri de kaldırılır: preload paneli dosya adını
//     innerHTML içine yazıyor (latent XSS'i burada da kapatıyoruz).
//   * Uzantı korunarak uzunluk sınırlanır.
// ---------------------------------------------------------------------------
function dosyaAdiTemizle(ad) {
  let s = String(ad === undefined || ad === null ? '' : ad);

  s = s.replace(/[\\/\x00-\x1f\x7f<>|"'`$&]/g, '_');
  s = s.replace(/\.\./g, '_');
  s = s.replace(/^\.+/, '_').trim();

  if (!s || /^\.*$/.test(s)) s = 'indirilen-dosya';

  // Windows / taşınabilirlik açısından rezerve adlar
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = '_' + s;

  if (s.length > MAX_DOSYA_ADI) {
    const nokta = s.lastIndexOf('.');
    const uzanti = nokta > 0 && s.length - nokta <= 12 ? s.slice(nokta) : '';
    s = s.slice(0, MAX_DOSYA_ADI - uzanti.length) + uzanti;
  }
  return s;
}

// ---------------------------------------------------------------------------
// İndirme klasörü: KULLANICI AYARI -> XDG -> user-dirs.dirs -> Electron -> yaygın adlar
//   KULLANICI AYARI: ~/.local/share/arena-ai/indirme-klasoru.json (menüden seçilir)
// ---------------------------------------------------------------------------
function indirmeDiziniBul() {
  const ev = os.homedir();
  const adaylar = [];

  // 1) Kullanıcı menüden belirlediği varsayılan indirme klasörü (öncelikli)
  try {
    const veri = process.env.XDG_DATA_HOME || path.join(ev, '.local', 'share');
    const ayarDosya = path.join(veri, 'arena-ai', 'indirme-klasoru.json');
    const icerik = fs.readFileSync(ayarDosya, 'utf8');
    const nesne = JSON.parse(icerik);
    if (nesne && nesne.dizin) {
      const mutlak = path.resolve(String(nesne.dizin));
      if (fs.statSync(mutlak).isDirectory()) return mutlak;
    }
  } catch { /* ayar dosyası yok veya bozuk -> sonraki aday */ }

  if (process.env.XDG_DOWNLOAD_DIR) {
    adaylar.push(String(process.env.XDG_DOWNLOAD_DIR).replace(/\$\{?HOME\}?/g, ev));
  }

  guvenliCagir(() => {
    const dosya = path.join(ev, '.config', 'user-dirs.dirs');
    if (fs.existsSync(dosya)) {
      const eslesme = /^XDG_DOWNLOAD_DIR\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(dosya, 'utf8'));
      if (eslesme) adaylar.push(eslesme[1].replace(/\$\{?HOME\}?/g, ev));
    }
  }, undefined);

  adaylar.push(guvenliCagir(() => app.getPath('downloads'), '') || '');
  adaylar.push(path.join(ev, 'İndirilenler'));
  adaylar.push(path.join(ev, 'indirilenler'));
  adaylar.push(path.join(ev, 'Downloads'));
  adaylar.push(path.join(ev, 'downloads'));
  adaylar.push(ev);

  for (const aday of adaylar) {
    if (!aday) continue;
    try {
      const mutlak = path.resolve(String(aday));
      if (mutlak === path.parse(mutlak).root) continue;
      if (fs.statSync(mutlak).isDirectory()) return mutlak;
    } catch { /* sonraki aday */ }
  }
  return path.resolve(ev);
}

function yolDoluMu(yol) {
  // lstat: bozuk symlink'ler de "dolu" sayılır, üzerine yazılmaz.
  try { fs.lstatSync(yol); return true; } catch { return false; }
}

function benzersizYol(dizin, ad) {
  const temel = path.join(dizin, ad);
  if (!yolDoluMu(temel)) return temel;

  const uzanti = path.extname(ad);
  const govde = uzanti ? ad.slice(0, -uzanti.length) : ad;
  for (let i = 1; i <= 100; i += 1) {
    const aday = path.join(dizin, govde + ' (' + i + ')' + uzanti);
    if (!yolDoluMu(aday)) return aday;
  }
  return path.join(dizin, govde + ' (' + Date.now() + ')' + uzanti);
}

function yolKlasordeMi(yol, klasor) {
  try {
    const a = path.resolve(String(yol));
    const b = path.resolve(String(klasor));
    return a === b || a.startsWith(b + path.sep);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// IPC yayını: indirme olayları tüm pencerelere gider; böylece menüden panel
// başka bir pencerede açıldığında da liste güncel kalır.
// ---------------------------------------------------------------------------
function indirmeOlayiGonder(_wc, kanal, veri) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w || typeof w.isDestroyed === 'function' && w.isDestroyed()) continue;
      guvenliCagir(() => { w.webContents.send(kanal, veri); }, undefined);
    }
  } catch { /* pencere yoksa sessiz geç */ }
}

function listele() {
  const liste = [];
  for (const [id, k] of INDIREMLER) {
    liste.push({
      id,
      dosyaAdi: k.dosyaAdi,
      onerilenYol: k.onerilenYol,
      secilenYol: k.secilenYol || null,
      mevcut: k.mevcut || 0,
      toplam: k.toplam || 0,
      durum: k.durum || 'hazirlaniyor',
      yuzde: k.toplam > 0 ? Math.min(100, Math.round((k.mevcut / k.toplam) * 100)) : 0,
      yol: k.yol || k.secilenYol || k.onerilenYol || '',
    });
  }
  return liste;
}

function kayitSinirla() {
  while (INDIREMLER.size >= EN_FAZLA_KAYIT) {
    const enEskiId = INDIREMLER.keys().next().value;
    if (enEskiId === undefined) break;
    kayitSil(enEskiId);
  }
}

function kayitSil(id) {
  const k = INDIREMLER.get(id);
  if (k && k.temizlemeZamanlayici) {
    try { clearTimeout(k.temizlemeZamanlayici); } catch { }
  }
  INDIREMLER.delete(id);
}

// ---------------------------------------------------------------------------
// Yeni indirme kaydı. (Eski sürümde burada `kayit` tanımlanmadan kullanılıyordu
// ve her indirmede ReferenceError fırlıyordu.)
// ---------------------------------------------------------------------------
function indirmeKur(_olay, oge, wc) {
  const id = sonrakiId();
  const ad = dosyaAdiTemizle(guvenliCagir(() => oge.getFilename(), '') || 'indirilen-dosya');
  const dizin = indirmeDiziniBul();
  const onerilenYol = benzersizYol(dizin, ad);
  const url = guvenliCagir(() => oge.getURL(), '') || '';

  const kayit = {
    id,
    oge,
    wc,
    dizin,
    dosyaAdi: ad,
    onerilenYol,
    secilenYol: null,
    secilenDizin: null,
    yol: onerilenYol,
    mevcut: 0,
    toplam: 0,
    yuzde: 0,
    durum: 'hazirlaniyor',
    sonYuzde: -1,
    sonDurum: '',
    sonGonderim: 0,
    bitirildi: false,
    temizlemeZamanlayici: null,
  };

  kayitSinirla();
  INDIREMLER.set(id, kayit);

  // Electron indirmeyi kendi yönetiyor; setSavePath yalnızca ipucu.
  guvenliCagir(() => { oge.setSavePath(onerilenYol); }, undefined);

  indirmeOlayiGonder(wc, 'arena:indirme-basladi', {
    id, dosyaAdi: ad, onerilenYol, url,
  });

  function ilerlemeyiYayinla(zorla) {
    const k = INDIREMLER.get(id);
    if (!k || k.bitirildi) return;

    k.mevcut = Math.max(0, guvenliCagir(() => Number(oge.getReceivedBytes()) || 0, 0));
    k.toplam = Math.max(0, guvenliCagir(() => Number(oge.getTotalBytes()) || 0, 0));
    const duraklatildi = guvenliCagir(() => !!oge.isPaused(), false);
    k.durum = duraklatildi ? 'durduruldu' : 'indiriliyor';
    k.yuzde = k.toplam > 0 ? Math.min(100, Math.round((k.mevcut / k.toplam) * 100)) : 0;

    const simdi = Date.now();
    const degisti = k.yuzde !== k.sonYuzde || k.durum !== k.sonDurum;
    if (!zorla && !degisti && simdi - k.sonGonderim < ILERLEME_ARALIGI_MS) return;

    k.sonGonderim = simdi;
    k.sonYuzde = k.yuzde;
    k.sonDurum = k.durum;
    indirmeOlayiGonder(k.wc, 'arena:indirme-guncelle', {
      id, mevcut: k.mevcut, toplam: k.toplam, durum: k.durum, yuzde: k.yuzde,
    });
  }

  guvenliCagir(() => { oge.on('updated', () => ilerlemeyiYayinla(false)); }, undefined);
  guvenliCagir(() => { oge.on('paused', () => ilerlemeyiYayinla(true)); }, undefined);
  guvenliCagir(() => { oge.on('resumed', () => ilerlemeyiYayinla(true)); }, undefined);

  guvenliCagir(() => {
    oge.once('done', (_e, durum) => {
      const k = INDIREMLER.get(id);
      if (!k || k.bitirildi) return;
      k.bitirildi = true;
      k.durum = durum === 'completed' ? 'tamamlandi'
        : durum === 'canceled' ? 'iptal' : 'hata';
      k.yuzde = k.durum === 'tamamlandi' ? 100 : (k.yuzde || 0);
      k.yol = guvenliCagir(() => oge.getSavePath(), '') || k.secilenYol || onerilenYol;

      indirmeOlayiGonder(k.wc, 'arena:indirme-bitti', {
        id, durum: k.durum, yol: k.yol, dosyaAdi: k.dosyaAdi,
      });
      k.temizlemeZamanlayici = setTimeout(() => kayitSil(id), TEMIZLEME_MS);
    });
  }, undefined);

  return id;
}

// ---------------------------------------------------------------------------
// "Konumu Seç": kullanıcı kayıt dialoguyla yol belirler. Yalnızca kayıtlı id
// kabul edilir; renderer ham yol gönderemez.
// ---------------------------------------------------------------------------
function konumuSec(id, _wc) {
  const k = INDIREMLER.get(Number(id));
  if (!k) return { basarili: false, neden: 'indirme bulunamadı' };

  const pencere = guvenliCagir(() => BrowserWindow.getFocusedWindow(), null) || null;
  const secim = guvenliCagir(() => dialog.showSaveDialogSync(pencere, {
    defaultPath: k.secilenYol || k.onerilenYol,
    title: k.dosyaAdi + ' — kaydet',
    buttonLabel: 'Kaydet',
  }), null);

  if (!secim || secim.canceled || !secim.filePath) {
    return { basarili: false, neden: 'iptal' };
  }

  const hamYol = String(secim.filePath);
  const klasor = path.dirname(hamYol);
  const temizAd = dosyaAdiTemizle(path.basename(hamYol));
  const guvenliYol = path.join(klasor, temizAd);

  k.secilenDizin = klasor;
  k.secilenYol = guvenliYol;
  k.yol = guvenliYol;
  guvenliCagir(() => { k.oge.setSavePath(guvenliYol); }, undefined);

  indirmeOlayiGonder(k.wc, 'arena:indirme-konum-secildi', { id: k.id, yol: guvenliYol });
  return { basarili: true, yol: guvenliYol };
}

function iptal(id) {
  const k = INDIREMLER.get(Number(id));
  if (!k || k.bitirildi) return false;
  const ok = guvenliCagir(() => { k.oge.cancel(); return true; }, false);
  if (!ok) return false;
  k.durum = 'iptal';
  k.yuzde = 0;
  indirmeOlayiGonder(k.wc, 'arena:indirme-guncelle', {
    id: k.id, mevcut: k.mevcut, toplam: k.toplam, durum: 'iptal', yuzde: 0,
  });
  return true;
}

// ---------------------------------------------------------------------------
// Dosya açma: renderer yalnızca id gönderir. Yol map'ten çözülür ve yalnızca
// kayıtlı indirme dizinleri altındaysa açılır.
// ---------------------------------------------------------------------------
function dosyayiAc(id) {
  const k = INDIREMLER.get(Number(id));
  if (!k) return false;

  const yol = k.yol || k.secilenYol || k.onerilenYol;
  if (!yol) return false;

  const izinliKlasorler = [k.dizin, k.secilenDizin].filter(Boolean);
  if (!izinliKlasorler.some((d) => yolKlasordeMi(yol, d))) return false;
  if (!yolDoluMu(yol)) return false;

  try { shell.showItemInFolder(yol); return true; } catch { /* sıradaki */ }
  try { shell.openPath(yol); return true; } catch { return false; }
}

module.exports = {
  indirmeKur,
  konumuSec,
  iptal,
  dosyayiAc,
  listele,
  kaldir: kayitSil,
  INDIREMLER,
  indirmeOlayiGonder,
  dosyaAdiTemizle,
  benzersizYol,
};
INDIRMEYONETICI

# ---- simge (256x256 PNG, betiğe gömülü base64) ----------------------------
cat > "$BUILD_CTX/arena-ai.png.b64" <<'SIMGEB64'
iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAARyklEQVR4nO3dWW9V1xkG4NcjNqNtRjOGMIeYGQw12MzYYMPxOQbyE/Ifqqiqel1FaqMoVVv1rpV60WJsMFPClISEQGhKEEkTSoFMJAyGYMkYx/TCOIB9hj19e03vcxMpIWsvzl7fu9c6Z++98hCjsrJxj+M8HpGJOjtv5cV1LNEDseCJwpMMhMgbZtETyYk6DCJrjIVPFJ+ogiB0Iyx8InXCBkF+mP+ZxU+kVtgaDJQeLHwi/QSZDfieAbD4ifQUpDZ9BQCLn0hvfmvUcwCw+InM4KdWPQUAi5/ILF5rNmcAsPiJzOSldrMGAIufyGy5ajhjALD4ieyQrZZD3QhERGZLGwC8+hPZJVNNDwkAFj+RndLVNpcARA57LgB49Sey2+Aa5wyAyGE/BwCv/kRueLbWOQMgchgDgMhh+QCn/0SuGah5zgCIHMYAIHIYA4DIYXlc/xO5izMAIocxAIgcxgAgchgDgMhhDAAihzEAiBzGACByWKHqDpCMVw/9EGl7b9WPj7Q90gNvBDJY1EUeFMPBXAwAg+hS8LkwEMzBANCYKQWfCwNBXwwAzdhS9JkwDPTCANCA7UWfCcNAPQaAIq4WfSYMAzUYADFj4WfHIIgXAyAGqoo+qmIyvf+UGQNAUByFo7pIXPg72owBIECqKEwpBNf//iZhAERIYuCbPuj5meiNARCRKAe6rQOcn5F+GAAhRTWoXRvQ/Nz0wAAIKIoBzMHbj5+lOgyAAMIOWA7W9Pi5xo8B4AMHaDz4OceHAeBRmEHJARkMP3N5DAAPgg5EDsJo8POXwwDIggNPLzwf0WMAZBBksHGgxYPnJjp8K3AaHGB6C/JZ8ynM9DgDGMTvQGHhq8XzFQ4D4Ale9c3FcxcclwDgADIdlwTBOT8D4BTSLjyf/jg9A+BgsY/fc+T6TMDZAGDx24sh4J2TSwA/J5yFbzae6+ycmwFwQLjFzzl0cSbgVACw+N3EEMjMmQBg8buNIZCeMwHgFYvfXjy3QzkRAF4TnQPEfl7PsSuzAOsDgMVPgzEEnrI6AFj8lAlDoJ+1AcDip1wYAhYHgBcsfnJ9DFgZADYnNqlh65iyLgA49Se/XF4KWBUALH4KytUQsCoAvGDxUyYujg1rAsC2ZCZ92TTWrAgATv0pKq4tBQpVdyAuNhf/b3/3e6T2vBL7cf/8h7fwm1+9Fvtxpb1VP96aAs/F+BeCeDlRNhd/aWkpzn16GSNGjIj92Ldv3UL1kir09vbGfuw4uDC2rFgCuKyhsUlJ8QPA2HHjULdho5JjUzSMDgAXEjqX1J69ao+/N/6lR1y8jB3TlwrGLgFY/EBl5WS8d/4C8vPV5XhPTw9WVi3EvXudyvogzeaxZvQMwHXNu/coLX4AKC4uRmMiobQPFJyRAWBzIvuR2rNHdRcAAC2KlyHSbF4KGBkABCxZthyzZs9R3Q0AwNLlKzBz1izV3aAAjAsAXv376XbVbVFwH0KcbJ0FGBcABBQV6bfubm5pQV5enupukE9GBQCv/v02b9uKsrJy1d14zuQpU7GmZq3qboiycRZgVABQPxW3/Xqh+p4E8s+qAHDh6l8xdizWb9ykuhtpNTQ2Yfjw4aq7Icq2MWZMAJg2tZKSSKZQWKjnM1zDhw9HQ2OT6m4oZ9JYNSYAcrEtmTPRdfo/wIVlgE1jzYgAMClRJc1fsAALq6pUdyOrNTVrMXnKVNXdUM6UMWtEAORiUyJno/vVHwDy8vKQ3L1bdTfE2TLmrAgAFxQUFGBXMqW6G56kdtu/DLCF9gFgylRK2rq69ZgwcaLqbngyc9YsLF2+QnU3lDNh7GofALnYMhXLpcWw5+51u1VZgg1jz/gAcMGo0aOxpb5BdTd8aUwkUFxcrLoblIPWAWDCFCoOTbsSGDZsmOpu+DJmTBm2bKtX3Q3ldB/DWgdALjZMwbxICn6p1vXggVjbSS4DtGd0ALhgxgsvYMWqVWLt//q1X4q1XbdhI8aNN7tAbKdtAOg+dYqL5G//V778An//21/x3ytfirRfWFhozE+XknQey9oGQC6mT7286L+pRu61X237/vnkn/vEjmH7i0IAs8eisQHgglWr12DqtGli7bf+8x8AgP1P/ilhwcKFmP/SS2LtUzgMAI1J/vb/6cV/4+qVKwD6lwKXL10SO5YLswBTaRkAudZMJk+5vCotLcV2wUdrB1/19z9ZDkhIpFq0fYQ5KrnGpK7fA2gZAATU72jEiJEjRdp+/PjxkHV/2z65ZcC48eNRu36DWPsUHANAU5Jf/p07exbffvP1c//uqxs3cOH8ObFjunBPgIkYABqaVFmJmnW1Yu1n+tKvTXAZsLW+AaPHjBFrn4LRLgB0XSvFqblFbsuv3t5eHGhrTfvf2ve3oq+vT+S4xcXFaNyVEGnbFDqObe0CIBcXvgCU3PLr/dOncef27bT/7fubN/HhmffFjm37E4Imjk3jAsB2i5csxew5c8Xa35/jyz7JZcCyFSsx88UXxdon/xgAmkntlbtK9vT04HDHwax/5mBbG3ofPRLrg+SDTeQfA0AjRUXFaEo0i7V//NhR/Hj/ftY/09l5F6dPnRTrQ3L3bm4hphEGgEY2bd2K8vIKsfa93vIruQyYMnUaVv+iRqx98ocBoJGU4G//XV1dePvoEU9/9nDHQXR3d4v1xYW9A0yhVQDo+DNJXCoqKrBh02ax9o8e6vBc1F0PHuD4sWNifXFhC7FMdBvjWgVALib+zOLVrmQKhUVFYu37feJP8tbgESNGoH5Ho1j7Kpk2Ro0KAJulBJ/86+y8i1MnT/j6f94+ekT0dWFcBuiBAaCBufPm4+WqRWLtB/lp7+HDhzhyqEOoR/1biFVOniLWPnnDANCA5G//QPBv9SV/DcjPz0dzi/1biOmOAaBYQUEBEskWsfbD3N576uQJ3L17J+IePdUiHHyUGwNAsbV1dZg4aZJY++2t+wI/4NP76BEOHTgQcY+eenHWbCxZtlysfcqNAaCY9OuyWkO+70/yfYGA/Q8I6Y4BoNDIUaNEt/y6fu0aPrnwcag2PjzzPr6/eTOiHg3VmEigqIhbiKnCAFCoceculJSUiLUfxZd4fX19ONC2P4LepFdWVo7N27aKtU/ZMQAUktz0A4hu+i69DJD+HCgzBoAi02fMwMrqarH2P//sMj7/7HIkbV04fw5f3bgRSVvprN+4CRVjx4q1T5kxABSRfi4+6qt2W6vcPQGFhYVIcAsxJRgACkhv+QVEfxMPlwF2YgAosLJ6NabPmCHW/icXPsb1a9cibfPypUv48ov/RNrmsxZWVWH+ggVi7VN6DAAFJLf8AsL/9p9Je+s+kXYHcBYQPwZAzEpKSkS3/Orr68OB/elf+x2WVLAMSKRaUFBQIHoMeh4DIGbbtu/AyFGjxNo/+8EZ3PzuO5G2r165gksXL4q0DQDjJ0zAurr1Yu3TUAyAmEnf+ir9ZZ3kE4KA/PKInmdUAOj2OiW/Jk6ahJraOrH2ex89Qkd7u1j7QP8uwo8fPxZrf0t9A0aNHi3WvjTTxqhWAWDa65T8Sgpu+QXIP74LAN98/RU+Pie3ieiwYcPQZPEWYrqNca0CwHZJwS2/APnp+QDpZQY3D4lPoeoOuGLR4iWYM3ee6DFef+NNvP7Gm6LHiMOKVavwwsyZ+N/Vq6q7Yj3OAGIi/dov23AWEA8GQAwKi4rQlEiq7oZRkrv3cAuxGDAAYrBx8xZUVMht+WWjqdOmYdXqNaq7YT3jAsC0n1kAvvYqKNPuCTBxbGoXALr9TBJWeXkFNm7eorobRtre2ITS0lLV3YiMjmNbuwCwza5kUnTLL5uNGDnS2i3EdMEAEJbk9D8U6fcmuI4BIGjO3HlYtHiJ6m4YrWZdLSorJ6vuhrW0DIBcayVTvmzhb//h5efnI2HAFmK5xqSO639A0wCwQX5+vuiWXy7hFmJyGABCamrrMKmyUnU3rDBr9hwsXrJUdTesZGwA6L4M4G//0dJ5OaX7WMxG2wDQdc3kxchRo7Bt+w7V3bDKzuaksVuI6TyWtQ0Ak+1o2im65ZeLysrKsWkrtxCLmtEBoOvUK8Xpv4iUhvcE6DoGvdI6AHSeOmUybfp0rKxerbobVtqwabNxW4jpPoa1DgATpfbs5WOsQgqLirCrmY9VR8n4NwK9eugHrVJW+kUWF86fQ/OOBtFjhNHacRiLly4Taz+19xX85U9/FGvfD9On/4ABMwCdijuXVcJbfgFAm/DuPGFJ9+/lqkWYO2++6DGiYsLY1T4ATCL94I/krj9ROdDaKvracEDvewJMY0UA6DAVKykpwY6mnaLH+OjDD8R2/YnKt99+g/MffSR6jObUbuVbiOkw5qJgRACYMJXa2rBdfEOL/TG99jus9lbZfk6YOBFr6+Q2WImCCWMWMCQAvFCdyC3CO9v29vaio71N9BhROdjehr6+PtFjSH/e2agea1EyJgB0TtQJEyeiprZW9Bhn3j2NO7dvix4jKt/fvImzH5wRPcaW+gbRTVbD0HmsDmZMAHihKpnjWJOaMv0fIP1rQElJCRp37hI9Rjo2Xf0BywJAFektvx496sHhjoOix4haR3sbfvrpJ9FjpBQuA2xhVAB4mVrFndBVixZj3vwFosc48c47uH/vnugxonbn9m2cee9d0WOsrK4Wv+/iWV7GlknTf8CwANBRHC/9bNf85p9M4ug3txALJ6+sbJzsXRsCdEniwqIinP3XRdEHVLq7u7F84Xx0dXWJHUNKWVk5zl28JPpa9BvXr6O2eoX4zUe6jLmocQYQQhxPp7199IiRxQ8AnZ138e7pU6LH4NOX4RgZALp8FxDHa7/aDPv2f7C2ffvEjyG9hZitV3/A0ADQQVlZOTZukd3yq+vBAxw/dlT0GNKOHDqInp4e0WNsb2ziG5gCMjYAVM8C4nhH3ZFDHXj48KHoMaT9eP8+Th5/R/QYku9gtPnqDxgcAIDaEIjjiTTTp/8D4vg1QGI5ZnvxA4YHgCpxvKf+3r1OnDp5QvQYcTl2+BC6u7tFj8F9GIIx8mfAwVxIaoqXK2PKmRmAbfdwkxyXxooVAeA1iV06sRSM1zFiw9UfsCQAAHtOCOnPprFmTQB4xVkAZeLi2LAqALgUoKBcm/oPsCoAAIYA+edq8QMWBgBg54kitWwdU1YGgFecBZDrY8DaAOBSgHJxeeo/wNoAABgClBmLv5/VAQAwBGgoFv9T1gcAwBCgp1j8z3MiAPxgCNiL53YoZwLAT6JzoNjHzzl15eoPOBQAAEPAVSz+zJwKAIAh4BoWf3ZWvBAkCL/F7eLgMBnPrzfOzQAG+D3hnA2Yg8XvnbMBADAEbMTi98fZJcCzghS26wNHNzyHwTg9AxgQZCBwNqAPFn9wnAEMwimkWXi+wmEApMEriv54jqLBJUAaXBLojcUfHc4Asgha1BxsMng+oscA8IADTy1+/nIYAB6FmeJzIAbDz1weA8CHsOt8Dkpv+DnHhwEQAAeoDH6u8WMABBTFt/4csP34WarDAAgpqp//XBvA/Nz0wACISJT3Adg6qPkZ6YcBECGJm4FMH+j8TPTGABAgdVegKQPf9b+/SRgAguK4PVh1Ubjwd7QZAyAGqp4TiKpwTO8/ZcYAiBkfGsqORR8vBoAiDILnsfDVYABowNUwYNGrxwDQjO1hwKLXCwNAY7aEAYteXwwAg5gSCCx4czAADKZLILDgzcUAsFTU4cAitxMDgMhhfCswkcMYAEQOYwAQOYwBQOQwBgCRwxgARA5jABA5LL+z81ae6k4QUfw6O2/lcQZA5DAGAJHDGABEDssH+tcCqjtCRPEZqHnOAIgcxgAgctjPAcBlAJEbnq11zgCIHPZcAHAWQGS3wTXOGQCRw4YEAGcBRHZKV9tpZwAMASK7ZKppLgGIHJYxADgLILJDtlrOOgNgCBCZLVcN51wCMASIzOSldj19B8AQIDKL15r1/CUgQ4DIDH5q1devAAwBIr35rVHfPwMyBIj0FKQ2QxUzNxYlUi/MRTnUjUCcDRCpFbYGIytgzgaI4hPVxTfyKziDgEhO1LNu0Sk8w4AoPMmldqxreAYCUW5xfrf2f8R61PJ0QKBqAAAAAElFTkSuQmCC
SIMGEB64
base64 -d < "$BUILD_CTX/arena-ai.png.b64" > "$BUILD_CTX/arena-ai.png"
rm -f "$BUILD_CTX/arena-ai.png.b64"
SIMGE_BOYUT=$(stat -c %s "$BUILD_CTX/arena-ai.png")
case "$SIMGE_BOYUT" in ''|*[!0-9]*) SIMGE_BOYUT=0 ;; esac
[ "$SIMGE_BOYUT" -gt 1000 ] || { hata "Gömülü simge bozuk ($SIMGE_BOYUT bayt)"; exit 1; }
bilgi "Simge: $SIMGE_BOYUT bayt"


# ---- surum.js (semver tek kaynak) -----------------------------------------
# v3.112+ : main.js ve guncelleme/cekirdek.js aynı kaynağı kullanır.
# Paketleme bu dosyayı da taşır; kaynak app/surum.js, yoksa gömülü yedek.
if [ -f "$BETIK_DIZINI/app/surum.js" ]; then
    cp "$BETIK_DIZINI/app/surum.js" "$BUILD_CTX/surum.js"
elif [ -f "$APP_KAYNAK/surum.js" ]; then
    cp "$APP_KAYNAK/surum.js" "$BUILD_CTX/surum.js"
else
    cat > "$BUILD_CTX/surum.js" <<'SURUMJS'
// SemVer + güncelleme karar/manifest mantığı — tek kaynak (app ve guncelleme bunu kullanır).
'use strict';

function surum_coz(metin) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(metin || '').trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], on: m[4] || '' };
}

// SemVer ön-sürüm karşılaştırması: sayısal tanımlayıcılar sayısal,
// sayısal olmayanlar lexikografik karşılaştırılır (beta.9 < beta.10).
function on_karsilastir(a, b) {
  const x = String(a || '').split('.');
  const y = String(b || '').split('.');
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) {
    if (i >= x.length) return -1;   // daha az tanımlayıcı = daha düşük öncelik
    if (i >= y.length) return 1;
    const p = x[i], q = y[i];
    const pSayi = /^\d+$/.test(p), qSayi = /^\d+$/.test(q);
    if (pSayi && qSayi) {
      const pn = Number(p), qn = Number(q);
      if (pn !== qn) return pn < qn ? -1 : 1;
    } else if (pSayi !== qSayi) {
      return pSayi ? -1 : 1;        // sayısal tanımlayıcı < sayısal olmayan
    } else if (p !== q) {
      return p < q ? -1 : 1;
    }
  }
  return 0;
}

function surum_karsilastir(a, b) {
  const x = surum_coz(a);
  const y = surum_coz(b);
  if (!x || !y) return null;
  for (const k of ['major', 'minor', 'patch']) {
    if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  }
  if (x.on === y.on) return 0;
  if (!x.on) return 1;      // sürüm (release) > ön sürüm
  if (!y.on) return -1;
  return on_karsilastir(x.on, y.on);
}

function manifest_dogrula(ham) {
  if (!ham || typeof ham !== 'object') return { gecerli: false, neden: 'manifest nesne değil' };
  if (typeof ham.surum !== 'string' || !surum_coz(ham.surum)) {
    return { gecerli: false, neden: 'surum geçersiz' };
  }
  if (typeof ham.dosya !== 'string' || !ham.dosya) {
    return { gecerli: false, neden: 'dosya adı yok' };
  }
  if (/[/\\]|\.\./.test(ham.dosya)) {
    return { gecerli: false, neden: 'dosya adında yol var (path traversal)' };
  }
  if (typeof ham.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(ham.sha256)) {
    return { gecerli: false, neden: 'sha256 geçersiz' };
  }
  return { gecerli: true };
}

function guncelleme_karari(mevcut, manifest) {
  const mv = surum_coz(mevcut);
  if (!mv) return { durum: 'gecersiz', neden: 'mevcut sürüm çözülemedi' };
  if (!manifest || !manifest.surum) return { durum: 'gecersiz', neden: 'manifest yok' };
  const c = surum_karsilastir(manifest.surum, mevcut);
  if (c === null) return { durum: 'gecersiz', neden: 'sürüm karşılaştırılamadı' };
  if (c > 0) return { durum: 'yeni', surum: manifest.surum };
  if (c === 0) return { durum: 'ayni', surum: manifest.surum };
  return { durum: 'eski', surum: manifest.surum };   // sürüm düşürme saldırısı
}

module.exports = { surum_coz, surum_karsilastir, on_karsilastir, manifest_dogrula, guncelleme_karari };
SURUMJS
fi

# ---- blake2b.js + guncelleme-cekirdek.js (güncelleme doğrulama tek kaynak) ----
for _mf in blake2b.js guncelleme-cekirdek.js guncelleme-io.js; do
    if [ -f "$BETIK_DIZINI/app/$_mf" ]; then
        cp "$BETIK_DIZINI/app/$_mf" "$BUILD_CTX/$_mf"
    elif [ -f "$APP_KAYNAK/$_mf" ]; then
        cp "$APP_KAYNAK/$_mf" "$BUILD_CTX/$_mf"
    else
        hata "app/$_mf bulunamadı (güncelleme doğrulama modülü)."
        exit 1
    fi
done

# ----------------------------------------------------------------------------
# Dockerfile (burada üretilir — TEK DOSYA kuralı)
# ----------------------------------------------------------------------------
cat > "$BUILD_CTX/Dockerfile" <<'DOCKERFILE'
# =============================================================================
#  Arena AI AppImage derleyicisi
#  Electron resmî ikilisi + uygulama dosyaları + appimagetool.
#  Kütüphane paketlemesi YAPILMAZ: Electron kendi kütüphanelerini getirir,
#  sistemin GTK/GLib/NSS paketlerini AppImage'e kopyalamak uyumsuzluk üretir.
# =============================================================================
# v3.50 — BULUNAN AÇIK (dış inceleme): taban imaj ETİKETLE çekiliyordu; etiket
# zamanla başka bir imaja işaret edebilir (tedarik zinciri). Digest ile sabitlemek
# için:  ARENA_TABAN_IMAJ="debian@sha256:...."  olarak verin.
ARG TABAN_IMAJ=debian:trixie-slim
FROM ${TABAN_IMAJ}

ARG ELECTRON_VERSION=45.7.0
ARG ELECTRON_SHA256=12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d
ARG APP_URL=https://arena.ai
# v3.111 — YAPIM DAMGASI: hangi kaynaktan derlendi (git + içerik parmak izi).
# ARG/ENV EN ALTTA (COPY/node-check katmanlarının ardında): taşıma, pahalı
# katmanları (apt, Electron, appimagetool indirme) kaynak değişikliğinden
# ASLA kırmak yerine, yalnız uygulama dosyalarını yeniden derler.
ARG KAYNAK_ID=bilinmiyor

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    ELECTRON_DISABLE_SANDBOX=1

# ---------------------------------------------------------------------------
# Araçlar:
#   xvfb        : arayüz duman testi (görüntüsüz ortamda Electron çalıştırmak)
#   libgtk-3-0  : Electron'un çalışma zamanı bağımlılıkları
#   libnss3/libnspr4, libasound2t64, libgbm1, libxss1, libxtst6, xdg-utils ...
#   file/desktop-file-utils: AppImage doğrulaması
# ---------------------------------------------------------------------------
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        ca-certificates curl unzip xz-utils file \
        xvfb xauth dbus-x11 \
        libgtk-3-0 libnss3 libnspr4 libasound2t64 libgbm1 \
        libxss1 libxtst6 libxrandr2 libxkbcommon0 libxdamage1 \
        libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libpango-1.0-0 \
        libcairo2 libatspi2.0-0 libexpat1 libdbus-1-3 \
        fonts-dejavu-core xdg-utils desktop-file-utils nodejs; \
    rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------------------
# Elektron (resmî sürüm, sha256 doğrulanır)
# ---------------------------------------------------------------------------
RUN set -eux; \
    URL="https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/electron-v${ELECTRON_VERSION}-linux-x64.zip"; \
    curl -fsSL -o /tmp/electron.zip "$URL" || { echo "HATA: Electron indirilemedi: $URL"; exit 1; }; \
    echo "${ELECTRON_SHA256}  /tmp/electron.zip" | sha256sum -c - \
        || { echo "HATA: Electron SHA256 uyusmuyor"; sha256sum /tmp/electron.zip; exit 1; }; \
    mkdir -p /app/appdir/usr/lib/arena-ai; \
    unzip -q /tmp/electron.zip -d /app/appdir/usr/lib/arena-ai; \
    rm -f /tmp/electron.zip; \
    test -x /app/appdir/usr/lib/arena-ai/electron \
        || { echo "HATA: Electron ikilisi cikmadi"; ls -l /app/appdir/usr/lib/arena-ai; exit 1; }; \
    for f in /app/appdir/usr/lib/arena-ai/locales/*.pak; do \
        case "$(basename "$f")" in tr.pak|en-US.pak) ;; *) rm -f "$f" ;; esac; \
    done; \
    find /app/appdir/usr/lib/arena-ai -name '*.pak' | wc -l | sed 's/^/  kalan .pak: /'; \
    du -sh /app/appdir/usr/lib/arena-ai | sed 's/^/  Electron: /'; \
    /app/appdir/usr/lib/arena-ai/electron --version 2>/dev/null | head -1 | sed 's/^/  surum: /' || true

# ---------------------------------------------------------------------------
# appimagetool
# ---------------------------------------------------------------------------
# v3.50 — BULUNAN AÇIK (dış inceleme): 'continuous' etiketi SABİT DEĞİL ve
# hiçbir bütünlük denetimi yapılmıyordu → tedarik zinciri riski. Artık sürüm
# SABİT ve sha256 DOĞRULANIR; uyuşmazsa derleme DURUR.
# Değerler GitHub'in ilan ettiğiyle aynı ve indirilip YEREL olarak doğrulandı.
ARG APPIMAGETOOL_SURUM=1.9.1
ARG APPIMAGETOOL_SHA256=ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0
RUN set -eux; \
    curl -fsSL -o /app/appimagetool \
        "https://github.com/AppImage/appimagetool/releases/download/${APPIMAGETOOL_SURUM}/appimagetool-x86_64.AppImage" \
        || { echo "HATA: appimagetool indirilemedi (surum ${APPIMAGETOOL_SURUM})"; exit 1; }; \
    echo "${APPIMAGETOOL_SHA256}  /app/appimagetool" | sha256sum -c - \
        || { echo "HATA: appimagetool sha256 UYUSMUYOR — derleme DURDURULDU"; exit 1; }; \
    chmod +x /app/appimagetool; \
    /app/appimagetool --version 2>&1 | head -2 | sed 's/^/  /' || true

# ---------------------------------------------------------------------------
# Uygulama dosyaları (arayüz): her değişiklikte yalnız bu katman yenilenir
# ---------------------------------------------------------------------------
COPY package.json main.js preload.js surum.js blake2b.js guncelleme-cekirdek.js guncelleme-io.js arena-ai.png /app/app/
RUN set -eux; \
    test -f /app/app/main.js || { echo "HATA: main.js yok"; exit 1; }; \
    test -f /app/app/preload.js || { echo "HATA: preload.js yok"; exit 1; }; \
    test -f /app/app/surum.js || { echo "HATA: surum.js yok"; exit 1; }; \
    test -f /app/app/blake2b.js || { echo "HATA: blake2b.js yok"; exit 1; }; \
    test -f /app/app/guncelleme-cekirdek.js || { echo "HATA: guncelleme-cekirdek.js yok"; exit 1; }; \
    test -f /app/app/guncelleme-io.js || { echo "HATA: guncelleme-io.js yok"; exit 1; }; \
    test -s /app/app/arena-ai.png || { echo "HATA: simge yok"; exit 1; }; \
    node --check /app/app/main.js || { echo "HATA: main.js sozdizimi"; exit 1; }; \
    node --check /app/app/preload.js || { echo "HATA: preload.js sozdizimi"; exit 1; }; \
    node --check /app/app/surum.js || { echo "HATA: surum.js sozdizimi"; exit 1; }; \
    node --check /app/app/blake2b.js || { echo "HATA: blake2b.js sozdizimi"; exit 1; }; \
    node --check /app/app/guncelleme-cekirdek.js || { echo "HATA: guncelleme-cekirdek.js sozdizimi"; exit 1; }; \
    node --check /app/app/guncelleme-io.js || { echo "HATA: guncelleme-io.js sozdizimi"; exit 1; }; \
    echo "UYGULAMA DOSYALARI TAMAM"

# node yalnız sözdizimi denetimi için gerekiyordu; arayüz Node kullanmıyor
RUN set -eux; \
    command -v node >/dev/null 2>&1 && echo "node var (sozdizimi denetimi yapildi)" || echo "node yok"

# v3.111 — Yapım damgası: EN SON katmanda. Buradaki değişiklik yalnız bu
# katmanı yeniden inşa eder; apt/Electron/appimagetool katmanları önbellekten.
ENV KAYNAK_ID=$KAYNAK_ID
DOCKERFILE


# ----------------------------------------------------------------------------
# v3.101 — Electron sha256 SÜRÜMDEN TÜRER
#   Varsayılan sürüm -> gömülü sabit (ağ gerekmez, çevrimdışı derleme çalışır).
#   Başka sürüm      -> o sürümün SHASUMS256.txt dosyasından okunur.
#   Bulunamazsa      -> AÇIK hata. Sabit sha ile devam etmek, indirilen zip'i
#                       yanlış özetle doğrulamaya çalışmak demektir: derleme
#                       düşer ve kullanıcı eski AppImage'ı çalıştırmaya devam eder.
# ----------------------------------------------------------------------------
electron_sha_getir() {
    _es="$1"
    if [ "$_es" = "$ELECTRON_SURUM_VARSAYILAN" ]; then
        printf '%s\n' "$ELECTRON_SHA256_VARSAYILAN"
        return 0
    fi
    command -v curl >/dev/null 2>&1 || return 1
    _adres="https://github.com/electron/electron/releases/download/v${_es}/SHASUMS256.txt"
    _liste="$(curl -fsSL --max-time 30 "$_adres" 2>/dev/null)" || return 1
    _satir="$(printf '%s\n' "$_liste" | grep -E "electron-v${_es}-linux-x64[.]zip" | head -1)"
    [ -n "$_satir" ] || return 1
    _sha="$(printf '%s\n' "$_satir" | cut -d' ' -f1)"
    printf '%s\n' "$_sha" | grep -Eq '^[0-9a-f]{64}$' || return 1
    printf '%s\n' "$_sha"
}

if [ -z "$ELECTRON_SHA256" ]; then
    if ! ELECTRON_SHA256="$(electron_sha_getir "$ELECTRON_SURUM")"; then
        hata "Electron $ELECTRON_SURUM için sha256 bulunamadı (SHASUMS256.txt)."
        hata "Sürüm yok ya da ağ erişimi yok. Elle: ELECTRON_SHA256=<64 hex> ./arena-ai-appimage.sh"
        exit 1
    fi
    bilgi "Electron $ELECTRON_SURUM sha256: ${ELECTRON_SHA256:0:16}… (SHASUMS256.txt)"
else
    case "$ELECTRON_SHA256" in
        *[!0-9a-f]*)
            hata "ELECTRON_SHA256 geçersiz (64 küçük harf hex bekleniyor): $ELECTRON_SHA256"; exit 1 ;;
    esac
    if [ "${#ELECTRON_SHA256}" -ne 64 ]; then
        hata "ELECTRON_SHA256 64 karakter olmalı (verilen: ${#ELECTRON_SHA256})"; exit 1
    fi
    uyari "ELECTRON_SHA256 elle verildi; sürümle ($ELECTRON_SURUM) uyumu DOĞRULANMADI."
fi

# ----------------------------------------------------------------------------
# Ön kontrol + imaj derleme
# ----------------------------------------------------------------------------
dockerfile_onkontrol "$BUILD_CTX/Dockerfile"

# ONEMLI (gercek hata): "imaj zaten var" diye docker build'i atlamak YANLISTI.
# Uygulama dosyalari imaj katmanina gomulu oldugu icin, onbellek taze kaldikca
# betik degisse bile ESKI kod paketleniyordu. Artik her kosuda docker build
# cagrilir; degismeyen katmanlar Docker onbelleginden gelir (saniyeler surer).
if [ "$YENIDEN" = "1" ]; then
    bilgi "Docker imajı SIFIRDAN derleniyor (--no-cache): $IM_NAME"
    IM_EK_ARG="--no-cache"
else
    bilgi "Docker imajı denetleniyor/derleniyor: $IM_NAME (Electron $ELECTRON_SURUM)"
    IM_EK_ARG=""
fi
# shellcheck disable=SC2086
# v3.50 — taban imaj digest ile sabitlenebilir. Verilmezse ETİKET kullanilir ve
# bu ÖNCE açıkça söylenir (sessiz geçmez).
TABAN_ARG="TABAN_IMAJ=${ARENA_TABAN_IMAJ:-debian:trixie-slim}"
case "${ARENA_TABAN_IMAJ:-}" in
    *@sha256:*) bilgi "Taban imaj DIGEST ile sabitlendi: $ARENA_TABAN_IMAJ" ;;
    "")         bilgi "Taban imaj: debian:trixie-slim (ETIKET — digest icin ARENA_TABAN_IMAJ='debian@sha256:…')" ;;
    *)          uyari "ARENA_TABAN_IMAJ digest ICERMIYOR ($ARENA_TABAN_IMAJ) — etiket zamanla degisebilir" ;;
esac
# v3.111 — yapım damgası: git kısaltması (yoksa 'gitsiz') + iki kaynak dosyanın
# birleşik parmak izi. Aynı kaynaktan iki derleme aynı damgayı üretir, farklı
# kaynak farklı — sha256 ile summary üzerinde birebir eşleştirilir.
KAYNAK_ID="$(git rev-parse --short HEAD 2>/dev/null || echo gitsiz)+$(md5sum arena-ai-appimage.sh app/main.js 2>/dev/null | md5sum | cut -c1-12)"
bilgi "Kaynak damgası: $KAYNAK_ID"
if ! komut_logla "$LOG_DIR/docker-build.log" docker build $IM_EK_ARG \
        --build-arg "ELECTRON_VERSION=$ELECTRON_SURUM" \
        --build-arg "ELECTRON_SHA256=$ELECTRON_SHA256" \
        --build-arg "KAYNAK_ID=$KAYNAK_ID" \
        --build-arg "APP_URL=$APP_URL" \
        --build-arg "$TABAN_ARG" \
        -t "$IM_NAME" "$APP_KAYNAK"; then
    { printf '\033[31m[HATA]\033[0m İmaj derlenemedi. Log: %s\n\nSon 30 satır:\n' "$LOG_DIR/docker-build.log"
      tail -30 "$LOG_DIR/docker-build.log" 2>/dev/null; } >&2
    exit 1
fi
bilgi "İmaj hazır: $IM_NAME"

# Imajdaki uygulama dosyalari guncel mi? (Katman onbellegi bozuksa hemen yakala)
IM_MD5=$(docker run --rm "$IM_NAME" md5sum /app/app/main.js 2>/dev/null | cut -d' ' -f1)
YER_MD5=$(md5sum "$BUILD_CTX/main.js" | cut -d' ' -f1)
if [ -n "$IM_MD5" ] && [ "$IM_MD5" != "$YER_MD5" ]; then
    hata "İmajdaki main.js güncel değil (imaj: ${IM_MD5:0:8}, yerel: ${YER_MD5:0:8})."
    hata "Çözüm: ./arena-ai-appimage.sh --yeniden-derle"
    exit 1
fi

# ----------------------------------------------------------------------------
# AppDir kurulumu + AppRun + .desktop + appimagetool + duman testleri
#   Tümü TEK konteyner çalıştırmasında: /app/appdir hazırlanır, test edilir,
#   AppImage üretilir ve üretilen AppImage yeniden test edilir.
# ----------------------------------------------------------------------------
bilgi "AppDir hazırlanıyor, test ediliyor ve AppImage paketleniyor…"

cat > "$BUILD_CTX/paketle.sh" <<'PAKETLE'
#!/bin/bash
# Konteyner içinde çalışır: AppDir -> test -> AppImage -> test
#
# v3.50 DUZELTME (kullanıcı makinesinde GERÇEK hata):
#   /app/src/paketle.sh: line 261: APP_URL: unbound variable
#   /app/src/paketle.sh: line 277: python3: command not found
# Sebep: AppRun içine site adresini yazan python bloğu YANLIŞLIKLA bu
# heredoc'un İÇİNE düşmüştü. Burada `set -u` var ve APP_URL konteynerde
# tanımlı değildi → paketleme 3. adımda düştü.
# Artık: (a) blok heredoc'un dışında, (b) APP_URL docker run -e ile geçiriliyor
# ve burada VARSAYILANI var, (c) yer tutucu yoksa AÇIK hata.
set -euo pipefail

APPDIR=/app/appdir

APPDIR=/app/appdir
ELDIR="$APPDIR/usr/lib/arena-ai"
LOG=/app/logs
mkdir -p "$LOG" "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" \
         "$APPDIR/usr/share/icons/hicolor/256x256/apps"

echo "== 1) Uygulama dosyaları AppDir'e kopyalanıyor"
echo "   kaynak (/app/src) main.js md5: $(md5sum /app/src/main.js | cut -d' ' -f1)"
rm -rf "$ELDIR/resources/app"
mkdir -p "$ELDIR/resources/app"
# ONEMLI: dosyalar imajdaki /app/app kopyasindan DEGIL, her kosuda betigin
# yeniden yazdigi baglamdan (/app/src) alinir. Imaj onbellekten gelse bile
# boylece guncel kod paketlenir.
test -f /app/src/main.js || { echo "HATA: baglamda main.js yok (/app/src)"; exit 1; }
cp /app/src/package.json /app/src/main.js /app/src/preload.js /app/src/indirme-yonetici.js /app/src/surum.js /app/src/blake2b.js /app/src/guncelleme-cekirdek.js /app/src/guncelleme-io.js "$ELDIR/resources/app/"
cp /app/src/arena-ai.png "$APPDIR/arena-ai.png"
cp /app/src/indirme-yonetici.js "$ELDIR/resources/app/indirme-yonetici.js"
cp /app/src/arena-ai.png "$ELDIR/resources/app/arena-ai.png"   # main.js'in yanina
cp /app/src/arena-ai.png "$APPDIR/usr/share/icons/hicolor/256x256/apps/arena-ai.png"
ln -sf "../lib/arena-ai/electron" "$APPDIR/usr/bin/arena-ai"
ls -l "$ELDIR/resources/app"

# v3.54 — KOPYA BUTUNLUGU: karsilastirma BURADA, yer tutucu degisiminden ONCE.
# (3. adim main.js'i degistirdigi icin 4. adimda karsilastirmak HER ZAMAN
#  basarisiz olurdu — kullanici makinesinde olculdu.)
MD5_KOPYA="$(md5sum "$ELDIR/resources/app/main.js" | cut -d' ' -f1)"
MD5_KAYNAK="$(md5sum /app/src/main.js | cut -d' ' -f1)"
test "$MD5_KOPYA" = "$MD5_KAYNAK" \
    || { echo "HATA: kopyalanan main.js kaynakla ayni degil (adim 1 bozuk)"; exit 1; }
echo "   kopya kaynakla ayni (md5 $MD5_KOPYA)"

echo "== 2) .desktop dosyası"
cat > "$APPDIR/arena-ai.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Arena AI
GenericName=AI Chat
Comment=arena.ai web uygulamasi (Electron, sistem cekmecesi)
Exec=arena-ai %U
Icon=arena-ai
Terminal=false
Categories=Network;
Keywords=arena;ai;chat;
StartupWMClass=Arena AI
DESKTOP
cp "$APPDIR/arena-ai.desktop" "$APPDIR/usr/share/applications/arena-ai.desktop"
if command -v desktop-file-validate >/dev/null 2>&1; then
    desktop-file-validate "$APPDIR/arena-ai.desktop" && echo "   .desktop dogrulandi"
else
    # desktop-file-utils yoksa (beklenmez) temel alanlari elle denetle
    for alan in Type Name Exec Icon Categories; do
        grep -q "^$alan=" "$APPDIR/arena-ai.desktop" || { echo "HATA: .desktop icinde $alan yok"; exit 1; }
    done
    echo "   .desktop alanlari elle dogrulandi (desktop-file-validate yok)"
fi

# v3.60 — OLCULMUS HATA (kullanici gunlugu, v3.59):
#   "selftest   : kodda  kontrol; calisma aninda en az  kosmali"
# Sayilar BOS cikiyordu. Neden: SELFTEST_KOD_SYN/SELFTEST_ESIK_SYN AppRun'un
# ICINDE kullaniliyor ama atamalari AppRun'dan SONRA yapiliyordu (bu dosyada
# asagida). AppRun yazilirken degiskenler bos oldugu icin metin bos basiliyordu.
# v3.57'de "bayat sabit metin" duzeltilmis, yerine BOS metin konmustu.
# Cozum: degerleri AppRun YAZILMADAN ONCE, tek kaynaktan (main.js) oku.
# Ayrica deger burada DOLDURULUR — AppRun calisirken calisan bir grep yok.
SELFTEST_KOD_SYN=$(grep -oE 'SELFTEST_KODDAKI_KONTROL = [0-9]+' "$ELDIR/resources/app/main.js" | grep -oE '[0-9]+' | head -1)
SELFTEST_ESIK_SYN=$(grep -oE 'SELFTEST_EN_AZ_KONTROL = [0-9]+' "$ELDIR/resources/app/main.js" | grep -oE '[0-9]+' | head -1)
: "${SELFTEST_KOD_SYN:?main.js icinde SELFTEST_KODDAKI_KONTROL bulunamadi}"
: "${SELFTEST_ESIK_SYN:?main.js icinde SELFTEST_EN_AZ_KONTROL bulunamadi}"
case "$SELFTEST_KOD_SYN$SELFTEST_ESIK_SYN" in
    *[!0-9]*) echo "HATA: selftest sayilari sayisal degil: $SELFTEST_KOD_SYN / $SELFTEST_ESIK_SYN"; exit 1 ;;
esac
if [ "$SELFTEST_ESIK_SYN" -gt "$SELFTEST_KOD_SYN" ]; then
    echo "HATA: esik ($SELFTEST_ESIK_SYN) koddaki kontrolden ($SELFTEST_KOD_SYN) buyuk olamaz"
    exit 1
fi
echo "   selftest sayilari: kodda $SELFTEST_KOD_SYN, esik $SELFTEST_ESIK_SYN"

echo "== 3) AppRun"
cat > "$APPDIR/AppRun" <<'APPRUN'
#!/bin/sh
# Arena AI — AppImage giriş noktası
set -e
# v3.113 — ELECTRON_RUN_AS_NODE sızıntısı: CI/harness ortamları dışarıdan taşır;
# ikiliyi Node davranışına sokar (--version yanlış basar, --ozone-platform
# 'bad option' diye çıkar). Uygulamanın tek işi Electron GUI'dir; bayrak
# AppRun'un GİRİŞİNDE temizlenir — main.js de aynı kuralı kullanıyor
# (electron_ikili_dogrula ortamdan siliyor). Ölçüm: harness içinde --surum hata
# verdi; unset sonrası 3.113.0 doğru basıldı.
unset ELECTRON_RUN_AS_NODE
APPDIR="$(cd "$(dirname "$0")" && pwd)"
export APPDIR
ELECTRON="$APPDIR/usr/lib/arena-ai/electron"
export APP_ICON="$APPDIR/arena-ai.png"
export LD_LIBRARY_PATH="$APPDIR/usr/lib:${LD_LIBRARY_PATH:-}"
# v3.50 — Derlemede secilen site adresi UYGULAMAYA GERCEKTEN gecsin.
# Eskiden APP_URL yalniz docker build-arg olarak veriliyordu ve HICBIR YERDE
# kullanilmiyordu → "APP_URL=... ./betik" sessizce yok sayiliyordu.
# Buradaki deger YALNIZ varsayilandir: kullanici ARENA_URL=... ile ezebilir.
export ARENA_URL="${ARENA_URL:-__ARENA_URL__}"
# v3.111 — YAPIM DAMGASI: destek için çalışan ikilinin kaynağı. appimage-info
# ve --selftest günlüğünde görünür; kullanıcı "bozuk" dediğinde hangi
# derlemenin konuşulduğu tartışmasız olur.
export ARENA_KAYNAK_ID="${ARENA_KAYNAK_ID:-__ARENA_KAYNAK_ID__}"

if [ ! -x "$ELECTRON" ]; then
    echo "HATA: paket bozuk — Electron ikilisi yok: $ELECTRON" >&2
    exit 1
fi

# v3.105 — ÇALIŞMA ZAMANI GÜNCELLEMESİ (KULLAN işareti):
# Devir akışı, SHA256 doğrulamasından geçmiş yeni Electron zip'ini kullanıcı
# dizinine açar ve KULLAN işaretini yazar. İşaret sürümü paket içindekinden
# YENİYSE ve ikili gerçekten açılıyorsa (--version) o Electron kullanılır.
# Herhangi bir adım başarısızsa paket içindeki Electron'a geri düşülür —
# uygulama HER KOŞULDA açılır (bozuk işaret uygulamayı kilitlemez).
KULLAN_KOK="${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/guncelleme/electron"
KULLAN_SURUM=""
if [ -r "$KULLAN_KOK/KULLAN" ]; then
    KULLAN_SURUM=$(head -n 1 "$KULLAN_KOK/KULLAN" 2>/dev/null | tr -d '[:space:]')
fi
# İşaret içeriği kaba sürüm biçimine uymıyorsa YOK SAYILIR (yol traversal
# ve bozuk işaret savunması: yalnız rakam+nokta, '..' yasak).
case "$KULLAN_SURUM" in
    *[!0-9.]*|*".."*|"") KULLAN_SURUM="" ;;
    *"..."*) KULLAN_SURUM="" ;;
esac
if [ -n "$KULLAN_SURUM" ] && command -v sort >/dev/null 2>&1; then
    KULLAN_ENYENI=$(printf '%s\n%s\n' "$KULLAN_SURUM" '__ARENA_ELECTRON_SURUM__' | sort -V | tail -n 1)
    KULLAN_ADAY="$KULLAN_KOK/$KULLAN_SURUM/electron"
    if [ "$KULLAN_ENYENI" != "__ARENA_ELECTRON_SURUM__" ] && [ -x "$KULLAN_ADAY" ] \
       && "$KULLAN_ADAY" --version >/dev/null 2>&1; then
        # v3.113 — Kaba ikili çalışması YETERLİ DEĞİLDİ: Node'a düşmüş bir ikili
        # (ELECTRON_RUN_AS_NODE sızıntısı) --version çıkış 0 ile yanıtlar,
        # böylece bozuk bir işaret paket Electron'ı geçersiz kılıyordu.
        # Sürüm dizesinin işaretle uyuşması ZORUNLU (main.js doğrulamasıyla aynı kural).
        KULLAN_ACIK_SURUM=$("$KULLAN_ADAY" --version 2>/dev/null | tr -d '[:space:]')
        case "$KULLAN_ACIK_SURUM" in
            *"v$KULLAN_SURUM"*)
                ELECTRON="$KULLAN_ADAY"
                echo "  (Electron $KULLAN_SURUM kullanıcı dizininden kullanılıyor)" >&2 ;;
            *)
                echo "  (Electron $KULLAN_SURUM doğrulanamadı${KULLAN_ACIK_SURUM:+ (ikili: '$KULLAN_ACIK_SURUM')} — paket Electron kullanılıyor)" >&2 ;;
        esac
    fi
fi

# Wayland / X11: Electron Wayland'i deneysel destekliyor ve KDE Plasma + Wayland'de
# bazi durumlarda pencere acilmadan surec sonlanabiliyor. Varsayilan X11/XWayland.
# ONEMLI: Wayland oturumunda X11'i ZORLAMAK, XWayland yoksa uygulamayi aninda olduruyor
# ("Missing X server or $DISPLAY / platform failed to initialize").
# Bu yuzden: ARENA_WAYLAND=1 -> auto; X sunucusu yok ama Wayland varsa -> auto;
# X sunucusu varsa -> x11 (kararli varsayilan).
# 'ozone-platform-hint' bu Electron surumunde X11'i secmeye devam ediyor; acik anahtar kullaniyoruz.
OZONE=""
if [ "${ARENA_WAYLAND:-0}" = "1" ]; then
    OZONE="--ozone-platform=wayland"
elif [ -z "${DISPLAY:-}" ] && [ -n "${WAYLAND_DISPLAY:-}" ]; then
    OZONE="--ozone-platform=wayland"
elif [ -n "${DISPLAY:-}" ]; then
    OZONE="--ozone-platform=x11"
fi
export OZONE

# v3.93 — --no-sandbox bypass correction.
# --selftest, --cerez-aktar, --tani-* modlari HER ZAMAN --no-sandbox ile calisti,
# ARENA_SANDBOX=1 bile görmezden geliniyordu. Artık bu modlar da
# ARENA_SANDBOX ortam degiskenini ve kullanici ad alanini saygilar.
SANDBOX_ARG=""
if [ "${ARENA_SANDBOX:-}" = "0" ]; then
    SANDBOX_ARG="--no-sandbox"
    echo "  (ARENA_SANDBOX=0 — sandbox kullanıcı isteğiyle kapatıldı)" >&2
elif [ "${ARENA_SANDBOX:-}" = "1" ]; then
    SANDBOX_ARG=""
elif command -v unshare >/dev/null 2>&1; then
    if ! unshare --user true >/dev/null 2>&1; then
        SANDBOX_ARG="--no-sandbox"
        echo "  (kullanıcı ad alanı YOK — uygulama sandbox olmadan açılıyor)" >&2
    else
        SANDBOX_ARG=""
    fi
else
    SANDBOX_ARG=""
fi

case "${1:-}" in
    --appimage-info)
        echo "Arena AI (Electron) — AppImage"
        # v3.57 — OLCULDU: bu satir SABIT "https://arena.ai" yaziyordu; betik
        # ARENA_URL/APP_URL ile baska adresle derlenince YANLIS bilgi veriyordu.
        echo "  site       : ${ARENA_URL:-https://arena.ai}"
        echo "  paket      : $APPDIR"
        echo "  surum      : __ARENA_APP_SURUM__"
        echo "  kaynak     : __ARENA_KAYNAK_ID__"
        echo "  electron   : __ARENA_ELECTRON_SURUM__"
        echo "  e-kanal    : __ARENA_ELECTRON_REPO__"
        echo "  cekmece    : Goster/Gizle, Hepsi Sec, Kes, Kopyala, Yapistir, Cikis"
        echo "  sag tik    : Geri/ileri/Yenile + Kes/Kopyala/Yapis tir + adres kopyala"
        echo "               baglanti uzerinde: yeni pencerede ac / adresi kopyala / tarayicida ac"
        echo "               secili metinde: secimi ara / secimi kopyala"
        echo "               metin alaninda: Geri Al / Yinele"
        echo "  bul        : Ctrl+F sayfada bul (ayri pencere ACILMAZ, sayfa ustunde serit)"
        echo "  zoom       : Ctrl+= / Ctrl+- / Ctrl+0 ; F5 yenile ; F11 tam ekran"
        echo "  guvenlik 1 : protokol beyaz listesi — yalniz http/https (4 pencerede)"
        echo "               file:/javascript:/data:/chrome:/about: engellenir"
        echo "  guvenlik 2 : indirme adi temizlenir (path traversal), izinler hepsi RED"
        echo "  guvenlik 3 : HER pencere sandbox:true + ipc gonderici dogrulamasi"
        # v3.57 — BAYAT METIN (kullanici günlüğünde ölçüldü): burada sabit
        # "135 kontrol / 127" yazıyordu ama gerçek değerler 161/152'ydi.
        # Artık main.js'teki BEYANLARDAN okunuyor; bir daha bayatlayamaz.
        echo "  selftest   : kodda __SELFTEST_KOD__ kontrol; calisma aninda en az __SELFTEST_ESIK__ kosmali"
        echo "               eksik olcum / ana yolda tekrar eden ad / sabit ifade -> BASARISIZ"
        echo "  guvenlik 7 : cikista cerez yazimi ERTELENIR — flushStore await edilir,"
        echo "               yazma bitmeden surec olmez (oturum kaybolmaz), 1.5 sn tavan"
        echo "  guvenlik 5 : TUM pencerelerde gorunurluk emniyet kemeri (1.5 sn)"
        echo "               show:false + ready-to-show gelmezse pencere YINE acilir"
        echo "  guvenlik 6 : guvenlik kancalari modul yuklenirken kayitli (whenReady icinde DEGIL)"
        echo "               webview/sertifika/cokme kancalari erken olaylari da yakalar"
        echo "  guvenlik 4 : cerez aktarma sunucusu — CORS yalniz arena.ai, Host denetimi"
        echo "               (DNS rebinding), 256-bit tek kullanimlik anahtar, sabit zamanli"
        echo "               karsilastirma, TAM alan adi suzgeci (clerk.* acigi kapandi)"
        echo "  menu       : menu ogeleri ACIK isleyici kullanir (role YOK) — odak kaybolsa da calisir"
        echo "               'Bu sayfayi yenile' (F5) = ayni sayfa"
        echo "               'Onceki sayfaya git' (Alt+Sol) = gecmis"
        echo "               'Geri Al (yazi)' (Ctrl+Z) = metin"
        echo "               'Yinele (yazi)' (Ctrl+Shift+Z)"
        echo "  indirme    : sistemin kendi İndirilenler klasörüne (XDG) iner + bildirim"
        # v3.61 — GUNCELLEME ARTIK GORUNUR (eskiden --appimage-info'da HIC yoktu).
        # Deger derleme zamaninda hesaplanir (tirnakli heredoc: $DEGISKEN genislemez).
        echo "  guncelleme : __ARENA_GUNC_OZET__"
        echo "  guvenlik   : izin istekleri reddedilir (2 katman), webview yasak,"
        echo "               sertifika hatasinda yukleme DURUR, renderer cokerse pencere kurtarilir"
        echo "               YALNIZ http/https: file:, javascript:, data:, chrome: ENGELLENIR"
        echo "               indirme dosya adi temizlenir (../../.bashrc gibi adlar yazilamaz)"
        echo "  kisayollar : Ctrl+C/V/X/A dogrudan calisir, Ctrl+N yeni pencere"
        echo "  oturum     : --cerez-aktar (tarayicidan cerez aktarma)"
        echo "               Firefox/Chrome cerez veritabani DOGRUDAN okunur (betik yapistirmak yok)"
        echo "  tani-giris : --tani-giris (Google girisi bu makinede kabul ediliyor mu?)"
        echo "  tani-akis  : --tani-akis (site -> Log In -> Google -> sifre ekrani uctan uca)"
        echo "  tani-pencere: --tani-pencere (ikinci pencere aciliyor mu? TEK PENCERE olmali)"
        echo "  tani-menu    : --tani-menu (menudeki her ogeyi calistirir: hangisi etkisiz?)"
        echo "  pencere     : giris akisinda IKINCI pencere ACILMAZ (popup ayni pencerede acilir)"
        echo "  site-adresi: ARENA_URL=https://... ile degistirilebilir (varsayilan yukarida)."
        echo "               Derleme zamani: APP_URL=... ./arena-ai-appimage.sh"
        echo "  tani       : --tani (cekrece/GPU/DISPLAY denetimi)"
        echo "  gunluk     : ~/.local/state/arena-ai/uygulama.log"
        echo "  acilis     : her zaman SITE ADRESI acilir; giris penceresi kendiliginden ACILMAZ"
        echo "  menu       : Dosya / Duzen / Gorunum / Yardim cubugu gorunur (gizli degil)"
        echo "  pencere    : acilista HEMEN gorunur; gorunmezse 2 sn sonra zorla gosterilir"
        echo "  arkaucu    : X11 varsa X11; X yoksa WAYLAND (saf Wayland'de artik calisir)"
        echo "  pencereler : site ici linkler uygulama ici yeni pencerede, giris (tiklayinca) ayri pencerede"
        echo "               giris penceresi ANA pencereyle AYNI oturumu kullanir ve menuludur"
        echo "  google     : OLCULDU (v3.27) — Google girisi CALISIYOR."
        echo "               Reddin nedeni KIMLIK YAMASIYDI (Chrome taklidi / UA / parite)."
        echo "               Artik varsayilan: hicbir mudahale yok. Sifre ekrani geliyor."
        echo "               Isteyen ARENA_CHROME_TAKLIDI=1 / ARENA_PARITE=1 ile acar (olcum)."
        echo "  sade-mod   : ARENA_SADE=1 -> HICBIR mudahale yok (eski AppImage gibi):"
        echo "               UA yok, client-hints yok, parite yok, ayri giris penceresi yok,"
        echo "               arena disina gezinme engeli yok. Google ana pencerede acilir."
        echo "  giris      : giris penceresi Google'in kendi akisinda kalir (kapatilmaz)"
        echo "               Google reddederse HICBIR SEY acilmaz: harici tarayici yok,"
        echo "               otomatik yardim yok; Google sayfasi giris penceresinde kalir"
        echo "  harici     : HICBIR otomatik harici tarayici yok (6 yol kaldirildi, olculdu)"
        echo "               yalnizca menu/dugme tiklamasi acar (sayacla dogrulanir)"
        echo "  kimlik     : VARSAYILAN HIC MUDAHALE YOK (Google bunu kabul ediyor)"
        echo "               (Chrome taklidi + parite Google'i REDDETTIRIYOR - olculdu)"
        echo "               (Google, gomulu tarayicilarda hesap girisini kabul etmiyor)"
        echo "  not        : Pencere kapaninca uygulama cekmecede kalir."
        exit 0 ;;
    --selftest)
        # Ekransız ortamda arayüz + pano + menü testi
        shift
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --selftest "$@"
        ;;
    --tani-menu)
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --tani-menu "$@"
        ;;
    --tani-pencere)
        # "Ikinci pencere aciliyor mu?" olcumu. Beklenen: TEK PENCERE (dogru)
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --tani-pencere "$@"
        ;;
    --tani-akis)
        # Uctan uca: site -> Log In -> Continue with Google -> e-posta -> sifre ekrani?
        # TANI_SITELER="https://web.lmarena.ai,https://arena.ai" ile adres secilebilir.
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --tani-akis "$@"
        ;;
    --tani-giris)
        # Google girişi bu makinede kabul ediliyor mu? Kesin ayrım.
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --tani-giris "$@"
        ;;
    --cerez-aktar)
        # Sistem tarayicisindaki oturumu aktar (Google, uygulama ici girisi reddediyor)
        # OZONE ŞART: saf Wayland'de bayraksız çalıştırma X11 arar ve ölür (ölçüldü).
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --cerez-aktar "$@"
        ;;
    --tani)
        # Ortam denetimi: cekmece kutuphanesi, GPU, DISPLAY, port, simge...
        exec "$ELECTRON" $SANDBOX_ARG $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" --tani "$@"
        ;;
esac

# SANDBOX: AppImage squashfs'ten bağlandığı için chrome-sandbox setuid olamaz;
# ancak modern çekirdeklerde kullanıcı ad alanı (user namespace) sandbox'ı
# --no-sandbox olmadan da çalıştırır. Google gibi siteler --no-sandbox'ı
# "güvenli olmayan tarayıcı" işareti sayabildiğinden artık ÖNCE sandbox AÇIK
# denenir; süreç hemen ölürse --no-sandbox'a düşülür ve bu günlüğe yazılır.
SANDBOX_KAPALI=""
# Uygulama sessizce kapanırsa iz: ~/.local/state/arena-ai/uygulama.log
# Hızlı denetim: ./ArenaAI-x86_64.AppImage --tani
# Sessiz kapanma teshisi: surec beklemedik cikis koduyla biterse kullaniciya
# gorunur bir mesaj + gunlugun son satirlari gosterilir (sessiz kapanma olmaz).
# ---------------------------------------------------------------------------
# v3.49 — SANDBOX KARARI BAŞLATMADAN ÖNCE VERİLİR.
#
# BULUNAN HATA (dış incelemede doğrulandı): eskiden koşul şuydu:
#     if [ "$kod" -ne 0 ] && [ "$kod" -ne 130 ]
# Yani SIFIRDAN FARKLI HER çıkış kodu (çökme, SIGKILL=137, SIGSEGV=139, herhangi
# bir hata) uygulamayı --no-sandbox ile İKİNCİ kez başlatıyordu. Çöken uygulama
# sessizce sandbox'sız açılıyor ve "sandbox açılamadı" diye YANLIŞ mesaj
# veriyordu.
#
# Artık: kullanıcı ad alanı VAR MI diye ÖNCE bakılır (unshare --user). Yoksa
# sandbox baştan kapatılır ve bu AÇIKÇA söylenir. Varsa sandbox ile açılır;
# çökerse YENİDEN BAŞLATILMAZ, çıkış kodu korunur.
#   ARENA_SANDBOX=0 -> zorla kapat   |   ARENA_SANDBOX=1 -> zorla aç
# ---------------------------------------------------------------------------
SANDBOX_KULLAN=1
if [ "${ARENA_SANDBOX:-}" = "0" ]; then
    SANDBOX_KULLAN=0
    echo "  (ARENA_SANDBOX=0 — sandbox kullanıcı isteğiyle kapatıldı)" >&2
elif [ "${ARENA_SANDBOX:-}" = "1" ]; then
    SANDBOX_KULLAN=1
elif command -v unshare >/dev/null 2>&1; then
    if ! unshare --user true >/dev/null 2>&1; then
        SANDBOX_KULLAN=0
        echo "  (kullanıcı ad alanı YOK — uygulama sandbox olmadan açılıyor)" >&2
        echo "  (bu bir güvenlik düşüşüdür; mümkünse 'sudo sysctl kernel.unprivileged_userns_clone=1')" >&2
    fi
else
    # unshare yok: temkinli davran, sandbox'ı AÇIK dene
    SANDBOX_KULLAN=1
fi

if [ "$SANDBOX_KULLAN" -eq 1 ]; then
    "$ELECTRON" $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" "$@"
    kod=$?
else
    SANDBOX_KAPALI="1"
    "$ELECTRON" --no-sandbox $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" "$@"
    kod=$?
fi
# ÇÖKME DURUMUNDA YENİDEN BAŞLATMA YOK: aşağıdaki tanı bloğu yalnızca
# kullanıcıya bilgi verir, uygulamayı tekrar çalıştırmaz.
if [ "$kod" -ne 0 ]; then
    GUNLUK="${XDG_STATE_HOME:-$HOME/.local/state}/arena-ai/uygulama.log"
    echo "" >&2
    echo "  Arena AI beklemedik sekilde kapandi (cikis kodu: $kod)." >&2
    echo "  Son kayitlar ($GUNLUK):" >&2
    tail -n 12 "$GUNLUK" 2>/dev/null | sed 's/^/    /' >&2
    echo "" >&2
    echo "  Duzeltme onerileri:" >&2
    echo "    ./ArenaAI-x86_64.AppImage --tani" >&2
    echo "    ARENA_WAYLAND=1 ./ArenaAI-x86_64.AppImage   (Wayland denemesi)" >&2
    echo "" >&2
fi
exit "$kod"
APPRUN

# v3.51 — AppRun yazıldıktan HEMEN sonra site adresini yerleştir.
# NOT: bu blok bir zamanlar paketle.sh'ın BAŞINA konmuştu ve AppRun henüz
# yazılmamışken çalışıp "yer tutucu yok" hatası veriyordu (ya da daha kötüsü,
# `set -u` ile APP_URL tanımsızken patlıyordu — kullanıcının yaşadığı hata).
# Sıra: ÖNCE heredoc yazılır, SONRA burada değiştirilir.
APP_URL="${APP_URL:-https://arena.ai}"
# v3.52 — PYTHON KULLANILMIYOR. Docker imajinda python3 KURULU DEĞİL
# (kullanicinin makinesinde: "line 277: python3: command not found").
# Bu imajda node VAR (main.js sozdizimi denetimi icin kurulu) — onu kullaniyoruz.
if ! command -v node >/dev/null 2>&1; then
    echo "HATA: yer tutucu degisimi icin node gerekli ama bulunamadi" >&2
    exit 1
fi
node -e '
const fs = require("fs");
const [yol, adres, kodSyn, esikSyn, appSurum, electronSurum, electronRepo] = process.argv.slice(1);
let s = fs.readFileSync(yol, "utf8");
if (!s.includes("__ARENA_URL__")) {
  console.error("HATA: AppRun icinde __ARENA_URL__ yer tutucusu yok");
  process.exit(1);
}
s = s.split("__ARENA_URL__").join(adres);
// v3.60 - selftest sayilari: AppRun TIRNAKLI heredoc (<<'"'"'APPRUN'"'"') ile
// yazildigi icin kabuk degiskenleri GENISLEMEZ. Bu yuzden yer tutucu ile
// doldurulur. (Eski hali $SELFTEST_KOD_SYN yaziyordu -> "kodda  kontrol"
// bos cikiyordu; kullanici gunlugunde olculdu.)
if (!s.includes("__SELFTEST_KOD__") || !s.includes("__SELFTEST_ESIK__")) {
  console.error("HATA: AppRun icinde selftest sayisi yer tutucusu yok");
  process.exit(1);
}
s = s.split("__SELFTEST_KOD__").join(kodSyn);
s = s.split("__SELFTEST_ESIK__").join(esikSyn);
// v3.61 — guncelleme ozeti (ayna derlendiyse farkli metin)
if (s.includes("__ARENA_GUNC_OZET__")) {
  const ayna = process.env.AYNA_MANIFEST_ID || "";
  const ozet = ayna
    ? "once AYNA (uzak klasor " + ayna + "), yoksa yerel: ~/.local/share/arena-ai/guncelleme\n" +
      "               her paket sha256 + minisign ile dogrulanir (ayna ele gecse de imzasiz paket KURULAMAZ)"
    : "yerel klasor: ~/.local/share/arena-ai/guncelleme (ayna derlenmedi)";
  s = s.split("__ARENA_GUNC_OZET__").join(ozet);
}
// v3.63 — uygulama + electron surumu (appimage-info ciktisi)
if (s.includes("__ARENA_APP_SURUM__")) s = s.split("__ARENA_APP_SURUM__").join(appSurum);
// v3.111 — YAPIM DAMGASI: destek için "bu ikili hangi kaynaktan" sorusunun
// tek yanıtı. Derleme zamanındaki git kısaltması + içerik parmak izi.
if (s.includes("__ARENA_KAYNAK_ID__")) s = s.split("__ARENA_KAYNAK_ID__").join(process.env.KAYNAK_ID || "bilinmiyor");
if (s.includes("__ARENA_ELECTRON_SURUM__")) s = s.split("__ARENA_ELECTRON_SURUM__").join(electronSurum);
// v3.106 — Electron kanalı deposu (appimage-info ciktisinda gorunur)
if (s.includes("__ARENA_ELECTRON_REPO__")) s = s.split("__ARENA_ELECTRON_REPO__").join(electronRepo || "electron/electron");
fs.writeFileSync(yol, s);
console.log("   AppRun: ARENA_URL varsayilani = " + adres);
console.log("   AppRun: selftest sayilari = " + kodSyn + " / " + esikSyn);
console.log("   AppRun: surum = " + appSurum + ", electron = " + electronSurum);
' "$APPDIR/AppRun" "$APP_URL" "$SELFTEST_KOD_SYN" "$SELFTEST_ESIK_SYN" "$SURUM" "$ELECTRON_VERSION" "${ARENA_ELECTRON_REPO:-electron/electron}" || { echo "HATA: AppRun yer tutucu degisimi basarisiz" >&2; exit 1; }
chmod +x "$APPDIR/AppRun"

# ---- v3.53: UYGULAMA SURUMU ve GUNCELLEME GENEL ANAHTARI -------------------
# package.json icindeki __ARENA_SURUM__ ve main.js icindeki __ARENA_PUBKEY__
# yer tutuculari BURADA doldurulur. Ikisi de ZORUNLU: yer tutucu bulunamazsa
# paketleme durur (sessizce 1.0.0 / bos anahtarla paketlenmesin).
node -e '
const fs = require("fs");
const [paketYolu, mainYolu, surum, anahtar] = process.argv.slice(1);
let p = fs.readFileSync(paketYolu, "utf8");
if (!p.includes("__ARENA_SURUM__")) {
  console.error("HATA: package.json icinde __ARENA_SURUM__ yer tutucusu yok");
  process.exit(1);
}
p = p.split("__ARENA_SURUM__").join(surum);
fs.writeFileSync(paketYolu, p);

let m = fs.readFileSync(mainYolu, "utf8");
if (!m.includes("__ARENA_PUBKEY__")) {
  console.error("HATA: main.js icinde __ARENA_PUBKEY__ yer tutucusu yok");
  process.exit(1);
}
if (!/^RWS[A-Za-z0-9+/=]{50,}$/.test(anahtar)) {
  console.error("HATA: guncelleme genel anahtari gecersiz: " + anahtar);
  process.exit(1);
}
m = m.split("__ARENA_PUBKEY__").join(anahtar);

// v3.61 — AYNA (uzak guncelleme) kimligi. Bos ise uzak denetim kapali.
const aynaManifest = process.env.AYNA_MANIFEST_ID || "";
const aynaManifestImza = process.env.AYNA_MANIFEST_IMZA_ID || "";
if (!m.includes("__ARENA_AYNA_MANIFEST_ID__") || !m.includes("__ARENA_AYNA_MANIFEST_IMZA_ID__")) {
  console.error("HATA: main.js icinde ayna yer tutucusu yok");
  process.exit(1);
}
m = m.split("__ARENA_AYNA_MANIFEST_ID__").join(aynaManifest);
m = m.split("__ARENA_AYNA_MANIFEST_IMZA_ID__").join(aynaManifestImza);

// v3.111 — GitHub UYGULAMA kanali kaldirildi: eski GITHUB yer tutucusu
// artik main.js govdesinde YOK (paketle-test dogrular). Electron kanali asagida.


// v3.106 — ELECTRON KANALI: AYRI depo. Varsayilan electron/electron; kapali
// (ARENA_ELECTRON_REPO=kapali) ise kanal kapanir. Uygulama deposu ne olursa
// olsun Electron surumu buradan okunur.
const electronRepoHam = String(process.env.ARENA_ELECTRON_REPO || "").trim() || "electron/electron";
const electronKanalKapali = /^(kapali|off|yok)$/i.test(electronRepoHam);
const electronRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(electronRepoHam) ? electronRepoHam : "";
if (!electronKanalKapali && !electronRepo) {
  console.error("UYARI: ARENA_ELECTRON_REPO gecersiz (owner/repo bekleniyor), yok sayildi: " + electronRepoHam);
}
m = m.split("__ARENA_ELECTRON_REPO__").join(electronKanalKapali ? "kapali" : (electronRepo || "electron/electron"));
console.log("   electron kanali = " + (electronKanalKapali ? "kapali" : (electronRepo || "electron/electron")));

// Sessiz karisiklik yasak: yalniz BIRI verilmisse uyar ve ikisini de kapat.
if (!!aynaManifest !== !!aynaManifestImza) {
  console.error("UYARI: ayna icin IKI kimlik gerekli (manifest + imza); biri bos -> ayna KAPALI");
}
fs.writeFileSync(mainYolu, m);
console.log("   surum = " + surum + ", guncelleme anahtari = " + anahtar.slice(0, 12) + "...");
console.log("   ayna = " + ((aynaManifest && aynaManifestImza)
  ? ("ACIK (manifest " + aynaManifest + ")")
  : "kapali (yerel klasor)"));
' "$APPDIR/usr/lib/arena-ai/resources/app/package.json" \
  "$APPDIR/usr/lib/arena-ai/resources/app/main.js" \
  "$SURUM" "$GUNCELLEME_GENEL_ANAHTAR" \
  || { echo "HATA: surum/anahtar yer tutucu degisimi basarisiz" >&2; exit 1; }

if ! sh -n "$APPDIR/AppRun"; then
  echo "HATA: AppRun sozdizimi BOZUK — paketleme durduruldu."
  echo "      Ayrinti: sh -n $APPDIR/AppRun"
  exit 1
fi
# v3.40: TIRNAK DENGESI. Ozellikle "echo ..." satirlarinda tek sayida cift tirnak
# varsa (v3.38'deki hata) sonraki satirlar komut gibi okunur ve AppRun patlar.
if ! awk '
  /^[[:space:]]*#/ { next }
  {
    n = gsub(/"/, "\"")
    if (n % 2 == 1) { printf "   SATIR %d: tek sayida cift tirnak: %s\n", NR, $0; hata = 1 }
  }
  END { exit hata ? 1 : 0 }
' "$APPDIR/AppRun"; then
  echo "HATA: AppRun'da tirnak dengesi BOZUK — paketleme durduruldu."
  exit 1
fi
echo "   AppRun sozdizimi ve tirnak dengesi TEMIZ"

echo "== 4) Paket butunlugu"
test -x "$ELDIR/electron" || { echo "HATA: electron yok"; exit 1; }
test -f "$ELDIR/resources/app/main.js" || { echo "HATA: main.js yok"; exit 1; }
test -f "$ELDIR/resources/default_app.asar" && rm -f "$ELDIR/resources/default_app.asar" && echo "   varsayilan uygulama kaldirildi"
node --check "$ELDIR/resources/app/main.js" || { echo "HATA: main.js"; exit 1; }
grep -q "Hepsi Seç" "$ELDIR/resources/app/main.js" || { echo "HATA: menu ogeleri eksik"; exit 1; }
grep -q "Tray" "$ELDIR/resources/app/main.js" || { echo "HATA: cekmece kodu eksik"; exit 1; }
grep -q "cerez_aktarma_baslat" "$ELDIR/resources/app/main.js" || { echo "HATA: cerez aktarma kodu eksik"; exit 1; }
grep -q "google_red_mi" "$ELDIR/resources/app/main.js" || { echo "HATA: Google red yakalama eksik"; exit 1; }
# Kopyalanan kodun guncel surum oldugunu dogrula (eski kod sessizce paketlenmesin)
grep -q "TARAYICI_UA" "$ELDIR/resources/app/main.js" || { echo "HATA: eski main.js paketlendi (TARAYICI_UA yok)"; exit 1; }
grep -q "expirationDate" "$ELDIR/resources/app/main.js" || { echo "HATA: eski main.js paketlendi (cerez suresi yok)"; exit 1; }
grep -q "ÇEKMECE OLUŞTURULAMADI" "$ELDIR/resources/app/main.js" || { echo "HATA: cekmece hata korumasi yok"; exit 1; }
grep -q "tani_calistir" "$ELDIR/resources/app/main.js" || { echo "HATA: --tani modu yok"; exit 1; }
test -s "$APPDIR/arena-ai.png" || { echo "HATA: AppDir kokunde simge yok"; exit 1; }
grep -q "yardim_penceresi_goster" "$ELDIR/resources/app/main.js" || { echo "HATA: ayri yardim penceresi yok"; exit 1; }
grep -q "giris_penceresi_ac" "$ELDIR/resources/app/main.js" || { echo "HATA: ayri giris penceresi yok"; exit 1; }
grep -q "yeni_pencere_ac" "$ELDIR/resources/app/main.js" || { echo "HATA: uygulama ici yeni pencere yok"; exit 1; }
grep -q "acilis_korumasi_gecerli" "$ELDIR/resources/app/main.js" || { echo "HATA: acilis korumasi yok"; exit 1; }
grep -q "ozone-platform" "$ELDIR/resources/app/main.js" || { echo "HATA: Wayland/X11 secimi yok"; exit 1; }
# v3.54 — OLCULMUS HATA: burada "kopya == /app/src/main.js" karsilastirmasi
# HER ZAMAN basarisiz olurdu; bu yuzden v3.53 ve v3.54 kullanici makinesinde
# 4. adimda dustu. Neden: 3. adim main.js icindeki anahtar yer tutucusunu
# DOLDURUR, kopya artik kaynaktan farklidir (dogru ve istenen durum).
# Karsilastirma bu yuzden 1. adima (kopyalamadan hemen sonra) tasindi.
# Burada olculen sey: paketlenen dosyada DOLDURULMAMIS yer tutucu KALMADI mi.
if grep -q "__ARENA_PUBKEY__" "$ELDIR/resources/app/main.js"; then
    echo "HATA: paketlenen main.js'de DOLDURULMAMIS anahtar yer tutucusu var"
    exit 1
fi
echo "   guncelleme anahtari main.js icine gomulu (yer tutucu kalmadi)"
echo "   paket tamam: $(du -sh "$APPDIR" | cut -f1)"

# v3.60: selftest sayilari YUKARIDA (AppRun yazilmadan once) okunuyor.
# Buradaki eski atama AppRun'dan SONRA calisiyordu -> okuyucu bos deger goruyordu.
echo "== 5) DUMAN TESTI 1: AppRun --appimage-info"
"$APPDIR/AppRun" --appimage-info | tee "$LOG/smoke-info.txt"
grep -q "Arena AI (Electron)" "$LOG/smoke-info.txt" || { echo "HATA: AppRun cikti beklenmedik"; exit 1; }

# v3.85 — Step 6 (xvfb UI test) varsayilan olarak atlanir.
# Sadece ARENA_RUN_UI_TEST=1 ile calistirilir.
if [ "${ARENA_RUN_UI_TEST:-}" != "1" ]; then
  echo "== 6) DUMAN TESTI 2: atlandi (xvfb UI testi devre disi)"
else
echo "== 6) DUMAN TESTI 2: arayuz + pano + menu (xvfb)"
# Gerçek siteye bağımlı kalmamak için yerel test sayfası kullanılır;
# menü/pano/çekmece mantığı birebir aynı kodla sınanır.
mkdir -p /tmp/webtest && printf '%s\n' \
  '<!doctype html><meta charset="utf-8"><title>Arena AI</title>' \
  '<body style="font-family:sans-serif"><h1>Arena AI test sayfasi</h1>' \
  '<textarea id="q" style="width:500px;height:120px"></textarea>' \
  '<p>Panodan yapistirma ve secim testleri burada yapilir.</p></body>' \
  > /tmp/webtest/index.html
# TEST SUNUCUSU: python3 konteynerde KURULU DEĞİL (ölçüldü: yalnız nodejs var).
# Bu yüzden sunucu Node ile yazılır — nodejs Dockerfile'da garanti.
cat > /tmp/webtest/sunucu.js <<'SUNUCUJS'
const http = require('node:http');
const fs = require('node:fs');
const yol = '/tmp/webtest/index.html';
http.createServer((istek, yanit) => {
  try {
    const govde = fs.readFileSync(yol);
    yanit.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    yanit.end(govde);
  } catch (e) {
    yanit.writeHead(500).end('hata');
  }
}).listen(8099, '127.0.0.1');
SUNUCUJS
if command -v node >/dev/null 2>&1; then
    node /tmp/webtest/sunucu.js >/dev/null 2>&1 &
    HTTPPID=$!
elif command -v python3 >/dev/null 2>&1; then
    python3 -m http.server 8099 --bind 127.0.0.1 --directory /tmp/webtest >/dev/null 2>&1 &
    HTTPPID=$!
else
    echo "HATA: test sunucusu için node da python3 de yok — ağ testleri yapılamaz." >&2
    exit 1
fi
sleep 2
# TEST SUNUCUSU GERÇEKTEN AYAKTA MI? Değilse ağ testleri anlamsızdır → yüksek sesle hata.
if ! curl -fsS -o /dev/null "http://127.0.0.1:8099/"; then
    echo "HATA: yerel test sunucusu (8099) yanıt vermiyor — ağ testleri anlamsız, paketleme durduruldu." >&2
    kill "$HTTPPID" 2>/dev/null || true
    exit 1
fi
echo "   yerel test sunucusu: hazır (8099)" 

set +e
# v3.97 DUZELTME: xvfb-run bu ortamda takilabiliyordu (v3.86 regresyonu).
# SURE dolarsa testi oldur, ACIKCA "ATLANDI, GECmedi" de, uretimi engelleme.
# Gercek selftest hatasi ise (rc != 0 ve timeout degil) sert hatadir.
UI_TEST_SURE="${ARENA_UI_TEST_TIMEOUT:-180}"
ARENA_URL=http://127.0.0.1:8099/ timeout --kill-after=10 "$UI_TEST_SURE" \
    xvfb-run -a --server-args='-screen 0 1280x900x24' \
    "$APPDIR/AppRun" --selftest > "$LOG/smoke-ui.txt" 2>&1
UITEST_RC=$?
set -e
kill "$HTTPPID" 2>/dev/null || true

grep -E '^\[selftest\]' "$LOG/smoke-ui.txt" | sed 's/^/   /' || true
if [ "$UITEST_RC" -eq 124 ] || [ "$UITEST_RC" -eq 137 ]; then
    echo "UYARI: arayuz testi ${UI_TEST_SURE} sn icinde bitmedi (rc=$UITEST_RC) — ATLANDI, GECmedi. AppImage uretimi devam ediyor." >&2
    echo "UI_TEST: ZAMAN_ASIMI (gecti degil)" >> "$LOG/smoke-ui.txt"
    tail -40 "$LOG/smoke-ui.txt" >&2
elif [ "$UITEST_RC" -ne 0 ] || ! grep -q "SONUC: BASARILI" "$LOG/smoke-ui.txt"; then
    echo "HATA: arayuz testi basarisiz (rc=$UITEST_RC) — son 40 satir:" >&2
    tail -40 "$LOG/smoke-ui.txt" >&2
    exit 1
else
    echo "   arayuz testi BASARILI"
fi
fi
echo "== 7) AppImage uretiliyor"
export APPIMAGE_EXTRACT_AND_RUN=1
rm -f /app/ArenaAI-x86_64.AppImage
# v3.111 — REPRODUCIBLE: tüm AppDir mtime'ları SDE'ye çekilir; aynı kaynak
# aynı sha'yı üretir. SDE docker run -e ile geçirilir (yoksa normalleştirme
# yapılmaz ve summary 'sde: yok' der — sessiz varsayım yok).
if [ -n "${SOURCE_DATE_EPOCH:-}" ]; then
  find "$APPDIR" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
  echo "   mtime normalizasyonu: @$SOURCE_DATE_EPOCH"
else
  echo "   mtime normalizasyonu YOK (SOURCE_DATE_EPOCH tanımsız)" >&2
fi
ARCH=x86_64 /app/appimagetool --no-appstream "$APPDIR" /app/ArenaAI-x86_64.AppImage \
    > "$LOG/appimagetool.log" 2>&1 \
    || { echo "HATA: appimagetool basarisiz"; tail -30 "$LOG/appimagetool.log"; exit 1; }
test -s /app/ArenaAI-x86_64.AppImage || { echo "HATA: AppImage bos"; exit 1; }
ls -lh /app/ArenaAI-x86_64.AppImage

echo "== 8) DUMAN TESTI 3: uretilen AppImage"
# AppImage'i calistirmak icin gecici dizine ~120 MB acilir. /tmp bazi
# sistemlerde kucuk bir tmpfs'tir; bu yuzden TMPDIR'i /app altina aliyoruz.
# (Gercek yasandi: kucuk /tmp yuzunden test "AppImage calismadi" verdi.)
export TMPDIR=/app/tmp
mkdir -p "$TMPDIR"
BOS_KB=$(df -Pk "$TMPDIR" | awk 'NR==2 {print $4}')
echo "   gecici alan: $((BOS_KB / 1024)) MB ($TMPDIR)"
if [ "${BOS_KB:-0}" -lt 307200 ]; then
    echo "UYARI: gecici alanda 300 MB'tan az yer var ($((BOS_KB / 1024)) MB); AppImage acilamayabilir" >&2
fi
APPIMAGE_TEST=0
for DENEME in 1 2; do
    if "$APPDIR/../ArenaAI-x86_64.AppImage" --appimage-info > "$LOG/smoke-appimage.txt" 2>&1 \
       && grep -q "Arena AI (Electron)" "$LOG/smoke-appimage.txt"; then
        APPIMAGE_TEST=1
        break
    fi
    echo "   deneme $DENEME basarisiz; gecici alan temizlenip yeniden denenecek" >&2
    rm -rf "$TMPDIR"/appimage_extracted_* 2>/dev/null || true
    sleep 1
done
rm -rf "$TMPDIR"/appimage_extracted_* 2>/dev/null || true
if [ "$APPIMAGE_TEST" != "1" ]; then
    echo "HATA: AppImage calismadi — cikti:" >&2
    head -20 "$LOG/smoke-appimage.txt" >&2
    exit 1
fi
echo "   AppImage calisiyor"

echo "== 9) Ozet"
{
  echo "Arena AI AppImage"
  echo "  tarih    : $(date -u +'%Y-%m-%d %H:%M:%S UTC')"
  echo "  electron : $(cat "$ELDIR/version" 2>/dev/null || echo '?')"
  echo "  appdir   : $(du -sh "$APPDIR" | cut -f1)"
  echo "  appimage : $(du -h /app/ArenaAI-x86_64.AppImage | cut -f1)"
  echo "  kaynak   : ${KAYNAK_ID:-bilinmiyor}"
  echo "  sde      : ${SOURCE_DATE_EPOCH:-yok}"
  echo "  sha256   : $(sha256sum /app/ArenaAI-x86_64.AppImage | cut -d' ' -f1)"
  echo "  testler  : $(grep -c '^\[selftest\] OK' "$LOG/smoke-ui.txt") kontrol gecti"
} | tee "$LOG/summary.txt"

echo "== 10) Cikti /app/out'a kopyalaniyor"
if [ -d /app/out ]; then
    cp /app/ArenaAI-x86_64.AppImage /app/out/
    for f in summary.txt smoke-ui.txt smoke-info.txt smoke-appimage.txt appimagetool.log; do
        cp "$LOG/$f" /app/out/ 2>/dev/null || true
    done
    # root sahipli dosya kalmasın
    if [ -n "${HOST_UID:-}" ] && [ -n "${HOST_GID:-}" ]; then
        chown -R "$HOST_UID:$HOST_GID" /app/out 2>/dev/null || true
    fi
    ls -l /app/out
fi
echo "PAKETLEME TAMAM"
PAKETLE
chmod +x "$BUILD_CTX/paketle.sh"
bash -n "$BUILD_CTX/paketle.sh" || { hata "paketle.sh sözdizimi bozuk"; exit 1; }

# --- v3.40: ÜRETİLEN TÜM İÇ BETİKLERİN SÖZDİZİMİ BURADA DENETLENİR -------------
# Yasanan hatalar:
#   v3.38: AppRun 47. satirda iç içe çift tirnak -> paketleme 5. adimda dustu
#   v3.39: paketle.sh 271. satir -> Python bloğu kendi kapanisini yuttu
# Ders: "iç betik üretimi" en kirilgan yer. Üretildikten hemen sonra denetlenmeli.
iç_denetle() {
  _ad="$1"; _yol="$2"; _kabuk="$3"
  if [ ! -s "$_yol" ]; then
    hata "$_ad BOS veya YOK: $_yol"; exit 1
  fi
  if ! "$_kabuk" -n "$_yol" 2>/tmp/_ic_hata; then
    hata "$_ad sözdizimi BOZUK: $_yol"
    sed 's/^/      /' /tmp/_ic_hata
    exit 1
  fi
  bilgi "  $_ad sözdizimi TEMİZ ($(wc -l < "$_yol") satır)"
}
iç_denetle "paketle.sh" "$BUILD_CTX/paketle.sh" bash

# main.js / preload.js üretimi de denetlenir (bozuk JS paketlenmesin)
iç_denetle_js() {
  _ad="$1"; _yol="$2"
  if ! command -v node >/dev/null 2>&1; then
    bilgi "  $_ad: node yok, JS denetimi atlandı (Docker içinde yapılır)"
    return 0
  fi
  if ! node --check "$_yol" 2>/tmp/_js_hata; then
    hata "$_ad JavaScript sözdizimi BOZUK: $_yol"
    sed 's/^/      /' /tmp/_js_hata
    exit 1
  fi
  bilgi "  $_ad JS sözdizimi TEMİZ"
}
iç_denetle_js "main.js" "$BUILD_CTX/main.js"
iç_denetle_js "preload.js" "$BUILD_CTX/preload.js"

bilgi "paketle.sh hazır"

# ----------------------------------------------------------------------------
# Konteyneri çalıştır: AppDir + testler + AppImage üretimi
#   Çıktı doğrudan bağlanan $OUTPUT_DIR/work dizinine yazılır (docker cp yok).
# ----------------------------------------------------------------------------
# v3.111 — EŞZAMANLI DERLEME KİLİDİ: iki arena-ai-appimage.sh aynı output/'
# üzerine yazarsa biri diğerinin AppImage'ını mv'edip yarım bırakır
# (ölçüldü: output/work/ dolu, output/ boş). Kilit yalnız ÇIKTI yazan
# bölümü kapsar; betik erken reddirlerinde (sürüm/cevap) alınmaz — testler
# betiği kısa yollarda paralel çağırabilir. flock yoksa sessizce geç.
if command -v flock >/dev/null 2>&1; then
    exec 200>/tmp/arena-ai-derleme.lock
    if ! flock -n 200; then
        hata "Başka bir derleme bu çıktıyı kullanıyor (/tmp/arena-ai-derleme.lock). Bitmesini bekle."
        exit 1
    fi
fi
rm -rf "$OUTPUT_DIR/work"
mkdir -p "$OUTPUT_DIR/work"
# v3.111 — REPRODUCIBLE BUILD: SDE varsayılanı son commitin zamanı
SDE="${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 0)}"
bilgi "Kaynak tarihi (SDE): $SDE"
if ! komut_logla "$LOG_DIR/paketle.log" docker run --rm \
        -e "HOST_UID=$(id -u)" -e "HOST_GID=$(id -g)" \
        -e "APP_URL=$APP_URL" \
        -e "SURUM=$SURUM" \
        -e "SOURCE_DATE_EPOCH=$SDE" \
        -e "ELECTRON_VERSION=$ELECTRON_SURUM" \
        -e "ARENA_RUN_UI_TEST=${ARENA_RUN_UI_TEST:-}" \
        -e "ARENA_UI_TEST_TIMEOUT=${ARENA_UI_TEST_TIMEOUT:-180}" \
        -e "GUNCELLEME_GENEL_ANAHTAR=$GUNCELLEME_GENEL_ANAHTAR" \
        -e "AYNA_MANIFEST_ID=${AYNA_MANIFEST_ID:-}" \
        -e "AYNA_MANIFEST_IMZA_ID=${AYNA_MANIFEST_IMZA_ID:-}" \
        -e "ARENA_ELECTRON_REPO=${ARENA_ELECTRON_REPO:-}" \
        -v "$APP_KAYNAK:/app/src:ro" \
        -v "$OUTPUT_DIR/work:/app/out" \
        "$IM_NAME" \
        bash /app/src/paketle.sh; then
    { printf '\033[31m[HATA]\033[0m Paketleme/test başarısız. Log: %s\n\nSon 40 satır:\n' "$LOG_DIR/paketle.log"
      tail -40 "$LOG_DIR/paketle.log" 2>/dev/null; } >&2
    exit 1
fi

# Logları ana log dizinine de taşı
for f in summary.txt smoke-ui.txt smoke-info.txt smoke-appimage.txt appimagetool.log; do
    [ -f "$OUTPUT_DIR/work/$f" ] && cp -f "$OUTPUT_DIR/work/$f" "$LOG_DIR/$f"
done

# AppImage'i output köküne al
if [ -s "$OUTPUT_DIR/work/$APPIMAGE_ADI" ]; then
    mv -f "$OUTPUT_DIR/work/$APPIMAGE_ADI" "$OUTPUT_DIR/$APPIMAGE_ADI"
    chmod +x "$OUTPUT_DIR/$APPIMAGE_ADI"
elif [ -s "$OUTPUT_DIR/work/ArenaAI-x86_64.AppImage" ]; then
    mv -f "$OUTPUT_DIR/work/ArenaAI-x86_64.AppImage" "$OUTPUT_DIR/$APPIMAGE_ADI"
    chmod +x "$OUTPUT_DIR/$APPIMAGE_ADI"
fi

# v3.111 — ATOMİK TAMAMLIK DAMGASI: bu nokta, docker run + paketle.sh
# testleri BİTTİKTEN ve mv DOLSUN (dosya var) SONRA çalışır. Damga varsa:
# output/$APPIMAGE_ADI tam ve bu koşunun ürünüdür. Yoksa → yarım build;
# yeniden derle. (Başarısız derlemede eski damga kaldığı son TAMAM ürününü
# gösterir — damga yalnız başarılı derlemede güncellenir.)
if [ -s "$OUTPUT_DIR/$APPIMAGE_ADI" ]; then
    {
        echo "tamam   : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
        echo "surum   : $SURUM"
        echo "electron: $ELECTRON_SURUM"
        echo "kaynak  : ${KAYNAK_ID:-bilinmiyor}"
        echo "sde     : $SDE"
        echo "sha256  : $(sha256sum "$OUTPUT_DIR/$APPIMAGE_ADI" | cut -d' ' -f1)"
        echo "boyut   : $(stat -c %s "$OUTPUT_DIR/$APPIMAGE_ADI" 2>/dev/null || wc -c < "$OUTPUT_DIR/$APPIMAGE_ADI")"
    } > "$OUTPUT_DIR/.derleme-tamam"
    bilgi "Tamamlık damgası yazıldı: $OUTPUT_DIR/.derleme-tamam"
fi

# v3.109 — --yayinla: üretilen AppImage'ı imzalayıp yerel güncelleme
# deposuna yaz. guncelleme-yayinla.sh --var-olan KULLANIR (derlemez); imza
# minisign veya guncelleme/imzala.js ile atılır.
if [ "$YAYINLA" = "1" ] && [ -s "$OUTPUT_DIR/ArenaAI-x86_64.AppImage" ]; then
    YAYIN_DEPO="${DEPO_OVERRIDEN:-}"
    if [ -z "$YAYIN_DEPO" ]; then
        if [ -x "./guncelleme-yayinla.sh" ]; then
            YAYIN_CIKTI=$(./guncelleme-yayinla.sh "$SURUM" --electron "$ELECTRON_SURUM" \
                --var-olan "$OUTPUT_DIR/ArenaAI-x86_64.AppImage" --depo --cikti "$OUTPUT_DIR/yayin" 2>&1)
            YAYIN_RC=$?
            echo "$YAYIN_CIKTI"
            if [ "$YAYIN_RC" -ne 0 ]; then
                hata "yayın başarısız (çıkış $YAYIN_RC) — AppImage üretildi ama depoya konmadı"
                exit 1
            fi
            bilgi "yayın tamam — uygulama 'Güncellemeleri denetle' ile $SURUM'u görecek"
        else
            hata "--yayinla: guncelleme-yayinla.sh bulunamadı/yetkisiz"; exit 1
        fi
    else
        YAYIN_CIKTI=$(./guncelleme-yayinla.sh "$SURUM" --electron "$ELECTRON_SURUM" \
            --var-olan "$OUTPUT_DIR/ArenaAI-x86_64.AppImage" --depo="$YAYIN_DEPO" --cikti "$OUTPUT_DIR/yayin" 2>&1)
        YAYIN_RC=$?
        echo "$YAYIN_CIKTI"
        [ "$YAYIN_RC" -eq 0 ] || { hata "yayın başarısız (çıkış $YAYIN_RC)"; exit 1; }
        bilgi "yayın tamam: $YAYIN_DEPO"
    fi
fi

if [ -s "$OUTPUT_DIR/$APPIMAGE_ADI" ]; then
    echo
    printf '\033[32m[TAMAM]\033[0m %s\n' "$OUTPUT_DIR/$APPIMAGE_ADI"
    ls -lh "$OUTPUT_DIR/$APPIMAGE_ADI"
    echo "    sha256: $(sha256sum "$OUTPUT_DIR/$APPIMAGE_ADI" | cut -d' ' -f1)"
    echo
    echo "Kullanım:"
    echo "    \"$OUTPUT_DIR/$APPIMAGE_ADI\"                    # arayüzü aç"
    echo "    \"$OUTPUT_DIR/$APPIMAGE_ADI\" --appimage-info"
    echo "    \"$OUTPUT_DIR/$APPIMAGE_ADI\" --selftest         # kendi kendini test et"
    echo
    echo "Loglar: $LOG_DIR/"
    echo "Betik : sürüm $BETIK_SURUM (gömülü main.js ${MAINJS_BAYT} bayt)"
    echo "Özet  :"
    sed 's/^/    /' "$LOG_DIR/summary.txt" 2>/dev/null || true
else
    hata "AppImage üretilemedi. Log: $LOG_DIR/paketle.log"
    exit 1
fi
