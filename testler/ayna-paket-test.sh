#!/usr/bin/env bash
# =============================================================================
#  DRIVE AYNASI MANİFESTİ — paket_id / paket_imza_id üretimi + doğrulama
#
#  ÖLÇÜLEN DURUM: ayna (guncelleme_ayna_hazirla) manifestte paket_id ve
#  paket_imza_id İSTER ama hiçbir araç bunları üretemiyordu — manifest elle
#  düzenlenip imzalanmak zorundaydı; ayna öncekinin üstüne yazılamadığı için
#  bayat kaldı. Ayrıca CI/yerel derlemelerde AYNA kimlikleri bake edilmediğinden
#  yayınlanan AppImage'larda ayna KAPALI (ölçüldü: main.js'de ID'ler boş).
#
#  Bu test: PAKET_ID/PAKET_IMZA_ID ile ayna manifesti üretilebildiğini,
#  uygulamanın KENDİ doğrulayıcılarının (akis.kaynagi_oku + cekirdek kararı)
#  manifesti kabul ettiğini ve yarım/geçersiz kimliklerin REDDEDİLDİĞİNİ ölçer.
#  Anahtar yoksa (CI) ATLANDI — yerel-yayin-test ile aynı disiplin.
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

toplam=0; hata=0
olc() { toplam=$((toplam+1)); if [ "${2:-0}" = "1" ]; then printf '  ✔ %s\n' "$1"; else printf '  ✘ %s\n' "$1"; hata=$((hata+1)); fi; }

GIZLI_ANAHTAR_YOLU="${GIZLI_ANAHTAR:-${XDG_DATA_HOME:-$HOME/.local/share}/arena-ai/anahtar/arena-ai.key}"
if [ ! -f "$GIZLI_ANAHTAR_YOLU" ] && [ ! -f "anahtarlar/arena-ai.key" ]; then
    echo "ATLANDI — gizli imzalama anahtarı yok (CI'da kasıtlı: anahtar offline, repo dışı)."
    echo "SONUÇ: AYNA MANİFESTİ ATLANDI (gizli anahtar yok)"
    exit 0
fi

G=$(mktemp -d /tmp/arena-ayna-paket-XXXXXX) || exit 1
trap 'rm -rf "$G"' EXIT

# Sahte paket (1 MB) — gerçek AppImage gerekmez, imza biçimi aynı.
head -c 1048576 /dev/urandom > "$G/ArenaAI-x86_64.AppImage"
PAKET_ID_SAHNE="1sahnePaketKimligiABC123"
IMZA_ID_SAHNE="1sahneImzaKimligiXYZ789"

# 1) Ayna manifesti: kimliklerle imzalama
PAKET_ID="$PAKET_ID_SAHNE" PAKET_IMZA_ID="$IMZA_ID_SAHNE" ELECTRON_SURUM=45.7.0 \
    ./guncelleme-imzala.sh "$G/ArenaAI-x86_64.AppImage" 3.122.0 "$G/ayna" > "$G/imza.log" 2>&1
RC=$?
olc "ayna manifestli imzalama geçti" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
[ "$RC" -eq 0 ] || tail -5 "$G/imza.log" | sed 's/^/      /'
olc "manifestte paket_id doğru" "$(grep -q "\"paket_id\": \"$PAKET_ID_SAHNE\"" "$G/ayna/guncelleme.json" 2>/dev/null && echo 1 || echo 0)"
olc "manifestte paket_imza_id doğru" "$(grep -q "\"paket_imza_id\": \"$IMZA_ID_SAHNE\"" "$G/ayna/guncelleme.json" 2>/dev/null && echo 1 || echo 0)"
olc "manifestte electron alanı var" "$(grep -q '"electron": "45.7.0"' "$G/ayna/guncelleme.json" 2>/dev/null && echo 1 || echo 0)"

# 2) Uygulamanın KENDİ doğrulayıcıları: imza geçerli + karar 'yeni' +
#    kurcalanmış paket_id RED + ayna şema şartı (iki kimlik de şart).
node - "$G/ayna" <<'NODE' > "$G/dogrula.log" 2>&1
const fs = require('node:fs');
const path = require('node:path');
const akis = require(path.resolve('guncelleme/akis.js'));
const cekirdek = require(path.resolve('app/guncelleme-cekirdek.js'));
const genel = fs.readFileSync('anahtarlar/arena-ai.pub', 'utf8').trim().split('\n')[1].trim();
const depo = process.argv[2];

const k = akis.kaynagi_oku(depo, genel);
if (k.durum !== 'var') { console.log('RED:kaynagi_oku ' + (k.neden || k.durum)); process.exit(1); }
const m = k.manifest;
// Aynanın şartı (guncelleme_ayna_hazirla): iki kimlik de imzalı manifestte.
if (!m.paket_id || !m.paket_imza_id) { console.log('RED:ayna şeması eksik'); process.exit(1); }
const karar = cekirdek.guncelleme_karari('3.121.0', m);
if (karar.durum !== 'yeni') { console.log('RED:karar ' + karar.durum); process.exit(1); }
// Kurcalama: paket_id başka bir dosyaya çevrilirse imza tutmaz → RED.
const yol = path.join(depo, 'guncelleme.json');
const asil = fs.readFileSync(yol, 'utf8');
fs.writeFileSync(yol, asil.replace(/"paket_id": "[^"]+"/, '"paket_id": "baskaDosyaKimligi000"'));
const k2 = akis.kaynagi_oku(depo, genel);
fs.writeFileSync(yol, asil);
if (k2.durum === 'var') { console.log('RED:kurcalanmış paket_id kabul edildi'); process.exit(1); }
console.log('TAMAM:ayna manifesti geçerli, karar yeni, kurcalama red');
NODE
RC=$?
olc "akis+cekirdek ayna manifestini kabul etti" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
grep -q '^TAMAM:' "$G/dogrula.log" || tail -3 "$G/dogrula.log" | sed 's/^/      /'

# 3) Negatifler: yarım/geçersiz kimlik sessizce kabul EDİLMEMELİ.
PAKET_ID="$PAKET_ID_SAHNE" ./guncelleme-imzala.sh "$G/ArenaAI-x86_64.AppImage" 3.122.0 "$G/yarim" > "$G/yarim.log" 2>&1
olc "yalnız PAKET_ID reddedildi" "$([ $? -ne 0 ] && echo 1 || echo 0)"

PAKET_ID='abc"def' PAKET_IMZA_ID="$IMZA_ID_SAHNE" ./guncelleme-imzala.sh "$G/ArenaAI-x86_64.AppImage" 3.122.0 "$G/bozuk" > "$G/bozuk.log" 2>&1
olc "geçersiz karakterli PAKET_ID reddedildi" "$([ $? -ne 0 ] && echo 1 || echo 0)"

./guncelleme-yayinla.sh 3.122.0 --electron 45.7.0 --ayna \
    --var-olan "$G/ArenaAI-x86_64.AppImage" --cikti "$G/yayin" > "$G/yayinla.log" 2>&1
olc "kimliksiz --ayna yayını reddedildi" "$([ $? -ne 0 ] && echo 1 || echo 0)"

# 4) Durum tespiti: kimliksiz (yerel) manifest ayna şemasına UYMAZ — aynanın
#    neden elle üretilemediği buradan belli; şema değişirse bu ölçüm kırılır.
ELECTRON_SURUM=45.7.0 ./guncelleme-imzala.sh "$G/ArenaAI-x86_64.AppImage" 3.122.0 "$G/yerel" > "$G/yerel.log" 2>&1
olc "yerel üretim geçti (kimliksiz)" "$([ $? -eq 0 ] && echo 1 || echo 0)"
YOKMU=$(python3 -c "import json; m=json.load(open('$G/yerel/guncelleme.json')); print('yok' if not m.get('paket_id') else 'var')" 2>/dev/null)
olc "yerel manifestte paket_id YOK (ayna şeması dışında)" "$([ "$YOKMU" = "yok" ] && echo 1 || echo 0)"

if [ "$hata" -eq 0 ]; then
    echo "SONUÇ: AYNA MANİFESTİ DOĞRU (geçen=$toplam, kalan=0)"
    exit 0
fi
echo "SONUÇ: AYNA MANİFESTİ BOZUK (geçen=$((toplam-hata)), kalan=$hata)"
exit 1
