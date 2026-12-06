#!/usr/bin/env bash
# =============================================================================
#  YEREL DEPO YAYINI — uzak repo OLMADAN güncelleme paketi üretimi
#
#  ÖLÇÜLEN DURUM: kullanıcının uzak (GitHub) arena deposu YOK, yalnız yerel
#  güncelleme klasörü var. Eski zincir minisign + zsyncmake ikililerini şart
#  koşuyordu; ikisi de kurulu olmayınca paket HİÇ üretilemiyordu.
#  v3.107: imza Node ile (guncelleme/imzala.js), delta yalnız --taban verilince.
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

toplam=0; hata=0
olc() { toplam=$((toplam+1)); if [ "${2:-0}" = "1" ]; then printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; hata=$((hata+1)); fi; }

# ---------------------------------------------------------------------------
# v3.113 — CI'DA GİZLİ ANAHTAR YOKTUR (tasarım: anahtar OFFLINE, repo dışı).
# ÖLÇÜLEN KIRILMA: GitHub Actions'ta bu test imzalama adımında
# "Gizli anahtar yok" ile ÇÖKTÜ ve tüm CI koşusu kırmızıydı (log:
# "imzalama minisign olmadan geçti ✘ ... 3/15 geçti").
# Doğrusu ölçümü SİLMEK değil, GÖRÜNÜR biçimde atlamak: anahtar yoksa
# ATLANDI yazılır (hepsi.sh atlananları SAYAR) — sessiz yeşil yok.
# Anahtar VARSA test tam olarak eskisi gibi koşar (bozuksa kırmızı).
GIZLI_ANAHTAR_YOLU="${GIZLI_ANAHTAR:-${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key}"
if [ ! -f "$GIZLI_ANAHTAR_YOLU" ] && [ ! -f "anahtarlar/arena-ai.key" ]; then
    echo "ATLANDI — gizli imzalama anahtarı yok (CI'da kasıtlı: anahtar offline, repo dışı)."
    echo "  beklenen yol: $GIZLI_ANAHTAR_YOLU"
    echo "  bu ölçüm imzalama + depo doğrulamasını kapsar; yayın öncesi ÇALIŞTIRMAK ZORUNLU."
    echo "SONUÇ: YEREL DEPO YAYINI ATLANDI (gizli anahtar yok)"
    exit 0
fi

G=$(mktemp -d /tmp/arena-yerel-yayin-XXXXXX) || exit 1
temizle() { rm -rf "$G"; }
trap temizle EXIT

# 1) Sahte "AppImage" + doğrudan imzalama (minisign GEREKMEDEN)
head -c 1048576 /dev/urandom > "$G/ArenaAI-x86_64.AppImage"
SURUM="3.107.0"
ELECTRON_SURUM=45.4.1 ./guncelleme-imzala.sh "$G/ArenaAI-x86_64.AppImage" "$SURUM" "$G/paket" > "$G/imza.log" 2>&1
IMZA_RC=$?
olc "imzalama minisign olmadan geçti" "$([ "$IMZA_RC" -eq 0 ] && echo 1 || echo 0)"
[ "$IMZA_RC" -eq 0 ] || tail -5 "$G/imza.log" | sed 's/^/      /'
olc "paket imzası üretildi" "$([ -s "$G/paket/ArenaAI-x86_64.AppImage.minisig" ] && echo 1 || echo 0)"
olc "manifest imzası üretildi" "$([ -s "$G/paket/guncelleme.json.minisig" ] && echo 1 || echo 0)"
olc "sha256 dosyası üretildi" "$([ -s "$G/paket/ArenaAI-x86_64.AppImage.sha256" ] && echo 1 || echo 0)"
olc "yerel kipte .zsync YOK" "$([ ! -e "$G/paket/ArenaAI-x86_64.AppImage.zsync" ] && echo 1 || echo 0)"
olc "manifestte electron alanı var" "$(grep -q '"electron": "45.4.1"' "$G/paket/guncelleme.json" && echo 1 || echo 0)"

# 2) Yayınla → depoya kopyala (--taban YOK)
./guncelleme-yayinla.sh "$SURUM" --electron 45.4.1 \
    --var-olan "$G/ArenaAI-x86_64.AppImage" --cikti "$G/yayin" --depo="$G/depo" \
    > "$G/yayinla.log" 2>&1
YAYIN_RC=$?
olc "yerel depo kipinde yayın geçti" "$([ "$YAYIN_RC" -eq 0 ] && echo 1 || echo 0)"
[ "$YAYIN_RC" -eq 0 ] || tail -6 "$G/yayinla.log" | sed 's/^/      /'
for d in ArenaAI-x86_64.AppImage ArenaAI-x86_64.AppImage.minisig \
         ArenaAI-x86_64.AppImage.sha256 guncelleme.json guncelleme.json.minisig; do
    olc "depoda $d" "$([ -s "$G/depo/$d" ] && echo 1 || echo 0)"
done

# 3) UYGULAMANIN KENDİ DOĞRULAYICISI depoyu kabul ediyor mu?
node - "$G/depo" <<'NODE' > "$G/dogrula.log" 2>&1
const fs = require('node:fs');
const path = require('node:path');
const akis = require(path.resolve('guncelleme/akis.js'));
const genel = fs.readFileSync('anahtarlar/arena-ai.pub', 'utf8').trim().split('\n')[1].trim();
const depo = process.argv[2];
const k = akis.kaynagi_oku(depo, genel);   // manifest imzası da doğrulanır (v3.113)

if (k.durum !== 'var') { console.log('RED:' + (k.neden || k.durum)); process.exit(1); }
const hedef = path.join(depo, '..', 'hedef');
fs.mkdirSync(hedef, { recursive: true });
const h = akis.paketi_hazirla(depo, k.manifest, hedef, genel);
if (!h.basarili) { console.log('RED:' + h.neden); process.exit(1); }
// Kurcalama: manifest sürümü değişirse PAKETLEME reddetmeli (imzalı sürüm
// trusted comment içindedir; manifest ile oynanamaz).
const yol = path.join(depo, 'guncelleme.json');
const asil = fs.readFileSync(yol, 'utf8');
fs.writeFileSync(yol, asil.replace(/"surum": "[^"]+"/, '"surum": "9.9.9"'));
const bozukManifest = JSON.parse(fs.readFileSync(yol, 'utf8'));
const h2 = akis.paketi_hazirla(depo, bozukManifest, hedef, genel);
fs.writeFileSync(yol, asil);
if (h2.basarili) { console.log('RED:kurcalama kabul edildi'); process.exit(1); }
console.log('TAMAM:' + k.manifest.surum + ' kurcalama:' + h2.neden);
NODE
DOGRU_RC=$?
olc "uygulama modülü depoyu doğruladı" "$([ "$DOGRU_RC" -eq 0 ] && echo 1 || echo 0)"
grep -q '^TAMAM:' "$G/dogrula.log" || tail -3 "$G/dogrula.log" | sed 's/^/      /'
olc "kurcalanmış manifest reddedildi" "$(grep -q 'RED:kurcalama kabul edildi' "$G/dogrula.log" && echo 0 || echo 1)"

# 4) Uzak kip hâlâ delta istiyor (zsyncmake yoksa net hata, sessiz geçiş YOK)
if ! command -v zsyncmake >/dev/null 2>&1; then
    ./guncelleme-yayinla.sh "$SURUM" --electron 45.4.1 --var-olan "$G/ArenaAI-x86_64.AppImage" \
        --cikti "$G/yayin-uzak" --taban https://ornek.invalid/arena > "$G/uzak.log" 2>&1
    UZAK_RC=$?
    olc "uzak kip zsyncmake yokken NET hata veriyor" "$([ "$UZAK_RC" -ne 0 ] && grep -q 'zsyncmake' "$G/uzak.log" && echo 1 || echo 0)"
else
    olc "uzak kip sınaması atlandı (zsyncmake kurulu)" 1
fi

echo
echo "$((toplam-hata))/$toplam geçti"
if [ "$hata" -gt 0 ]; then echo "SONUÇ: YEREL DEPO YAYINI HATALI ($hata)"; exit 1; fi
echo "SONUÇ: YEREL DEPO YAYINI DOĞRU"
