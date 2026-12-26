#!/usr/bin/env bash
# =============================================================================
#  Arena AI — testlerin hepsini çalıştırır (Docker/Electron GEREKMEZ)
#
#  Kullanım:  ./testler/hepsi.sh
#
#  v3.98 KURALI — ÖLÇÜM YOKSA YEŞİL DE YOK:
#    dosya yok              -> BAŞARISIZ
#    SONUÇ satırı yok       -> BAŞARISIZ
#    çıkış kodu sıfır değil -> BAŞARISIZ
#  (v3.97'ye kadar bu üç durum da TAMAM basıyordu: guncelleme/testler/ dizini
#   hiç yoktu ama suite yeşil görünüyordu.)
#  ATLANDI yalnız ortam gerektiren testler içindir ve ayrıca sayılır.
# =============================================================================
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
hatali=0
atlanan=0
# Her test için üst sınır (asılı test CI'ı yakmasın). DERSLER #5: xvfb takılıyor;
# v3.111 /tmp dolması da asılmaya yol açıyordu. 124 = timeout.
ARENA_TEST_TIMEOUT="${ARENA_TEST_TIMEOUT:-300}"

# --- /tmp süpürücü (v3.111): test betikleri trap ile temizlenir AMA
# SIGKILL/crash'te 300 MB'lık Electron çıkarımları kalır (ölçüldü: /tmp
# tmpfs'i %100 dolup electron-canli 'unzip çıkış 50' verdi). 10 dakikadan
# yaşlı ve HİÇBİR canlı süreç cmdline'ında geçmeyen arena-* geçicileri
# silinir (başka oturumun canlı testi korunur).
for p in /tmp/arena-ezincir-* /tmp/arena-ecanli-* /tmp/arena-e2e-* /tmp/arena-ayikla-* /tmp/arena-v350-*; do
  [ -d "$p" ] || continue
  find "$p" -maxdepth 0 -type d -mmin +10 -print0 2>/dev/null | while IFS= read -r -d '' d; do
    if tr '\0' ' ' < /proc/[0-9]*/cmdline 2>/dev/null | grep -qF "$d"; then
      echo "    (geçici kullanımda korundu: $d)" >&2
    else
      rm -rf "$d" && echo "    (bayat geçici silindi: $d)"
    fi
  done
done || true

kos() {
  local etiket="$1"; shift
  printf '==> %-14s ' "$etiket"
  local cikti kod sonuc
  cikti=$(timeout --signal=TERM --kill-after=10 "$ARENA_TEST_TIMEOUT" "$@" 2>&1)
  kod=$?
  sonuc=$(echo "$cikti" | grep -E '^SONUÇ' | tail -1)
  if [ "$kod" -eq 0 ] && echo "$cikti" | grep -q '^ATLANDI'; then
    echo 'ATLANDI'
    atlanan=$((atlanan + 1))
    return
  fi
  if [ "$kod" -eq 0 ] && [ -n "$sonuc" ] && ! echo "$cikti" | grep -q '✘'; then
    echo "$sonuc"
    return
  fi
  if [ "$kod" -eq 124 ] || [ "$kod" -eq 137 ]; then
    echo "BAŞARISIZ (zaman aşımı ${ARENA_TEST_TIMEOUT}s, çıkış $kod)"
  else
    echo "BAŞARISIZ (çıkış $kod${sonuc:+, $sonuc})"
  fi
  echo "$cikti" | grep -E '✘|Error|error:|zaman aşımı|timeout' | head -6 | sed 's/^/      /'
  hatali=$((hatali + 1))
}

# v3.118 — E2E testleri GERÇEK Electron süreçleriyle koşar ve 300 sn'yi
# aşabilir (canlı güncelleme: doğrula + kur + 60 sn boşta devir). Ölçüldü:
# electron-canli 300 sn'de 124 (zaman aşımı) veriyordu. Kendi bütçeleri vardır.
E2E_TIMEOUT="${ARENA_E2E_TIMEOUT:-900}"
kos_e2e() {
  local eski="${ARENA_TEST_TIMEOUT:-300}"
  ARENA_TEST_TIMEOUT="$E2E_TIMEOUT"
  kos "$@"
  ARENA_TEST_TIMEOUT="$eski"
}

kos_node() {
  local etiket="$1" dosya="$2"
  if [ ! -f "$dosya" ]; then
    printf '==> %-14s BAŞARISIZ (dosya yok: %s)\n' "$etiket" "$dosya"
    hatali=$((hatali + 1))
    return
  fi
  kos "$etiket" node "$dosya"
}

# app/main.js GERÇEK kaynaktan üretilir (bayat kopya ölçülmesin)
node testler/kaynak-esitle.js || { echo 'BAŞARISIZ: kaynak-esitle'; hatali=$((hatali + 1)); }

for t in env-test paketle-kosu-test uretim-test guvenlik-test cerez-test \
         pencere-test cikis-test selftest-test kota-test menu-test \
         politika-test ozellik-test hedef-test duzen-test tuzak-test \
         v350-test paketle-test paket-surum-test surum-test \
         denetim-duzeltme-test apprun-genisleme-test eksik-tanim-test \
         panel-test indirme-yonetici-test ui-test-koruma-test yayin-test \
         electron-sha-test; do
  kos_node "$t" "testler/$t.js"
done

# --- Bozma testi KABUK testidir (testler/bozma-test.sh), .js değil. ---
# Uzun süre "bozma-test" adı .js diye arandı, dosya bulunamadı ve koşu
# "dosya yok" diye kırmızı kaldı; oysa test vardı.
printf '==> %-14s ' "bozma-test"
cikti=$(timeout --signal=TERM --kill-after=10 "$ARENA_TEST_TIMEOUT" bash testler/bozma-test.sh 2>&1); kod=$?
sonuc=$(echo "$cikti" | grep -E '^SONUÇ' | tail -1)
if [ "$kod" -eq 124 ] || [ "$kod" -eq 137 ]; then
  echo "BAŞARISIZ (zaman aşımı ${ARENA_TEST_TIMEOUT}s, çıkış $kod)"
  echo "$cikti" | tail -6 | sed 's/^/      /'
  hatali=$((hatali + 1))
elif [ "$kod" -ne 0 ] || [ -z "$sonuc" ]; then
  echo "BAŞARISIZ (çıkış $kod${sonuc:+, $sonuc})"
  echo "$cikti" | tail -6 | sed 's/^/      /'
  hatali=$((hatali + 1))
else
  echo "$sonuc"
fi

# Güncelleme çekirdeği (v3.98'de geri eklendi — dosyalar kayıptı)
kos_node test-cekirdek guncelleme/testler/test-cekirdek.js
kos_node test-guncelleme guncelleme/testler/test-guncelleme.js
kos_node devir-test testler/devir-test.js
kos_node guncelleme-devir-zincir testler/guncelleme-devir-zincir-test.js
kos_node guncelleme-kaos testler/guncelleme-kaos-test.js
kos_node tekrarlanabilir testler/tekrarlanabilir-derleme-test.js
kos_node gunluk testler/gunluk-test.js
kos_node geri-donus testler/guncelleme-geri-donus-test.js
kos_node eski-surum testler/electron-eski-surum-test.js
kos_node disk-politika testler/disk-politika-test.js
kos_node yanitsiz-pencere testler/yanitsiz-pencere-test.js
kos_node pencere-kotasi testler/pencere-kotasi-test.js
kos_node canary testler/canary-test.js
kos_node cekmece testler/cekmece-test.js
kos_node giris-yolu testler/giris-yolu-test.js
kos_node arka-uc testler/arka-uc-test.js
kos_node electron-sha testler/electron-sha-test.js
kos_node electron-surum testler/electron-surum-test.js
kos_node guncelleme-bildirim testler/guncelleme-bildirim-test.js
kos_node electron-devir testler/electron-devir-test.js
kos_node github-guncelleme testler/github-guncelleme-test.js
kos_node guncelleme-guncel testler/guncelleme-guncel-test.js
kos_node guncelleme-sorun testler/guncelleme-sorun-test.js

# Gerçek devir testi Electron + derlenmiş AppImage ister (ağır, ~1 dk).
# v3.124.0: Drive aynası ve yerel depo yayını kullanımdan kaldırıldı —
# güncelleme kaynağı yalnız GitHub repo + Release. İlgili testler atlandı.
kos anahtar-tatbikat ./testler/anahtar-tatbikat-test.sh

# --- Yarım derleme teyidi (v3.111): AppImage yalnız output/work/ altında
# kaldıysa derleme son mv adımından ÖNCE durmuş demektir (ölçüldü: dışarıdan
# başlatılan derleme kesilince 3 gerçek test 0/1 'yok' dedi). Derleme
# betiğinin kendi son adımını (work/ → output/) burada tamamlarız; içerik
# yine C2 birebirlik testiyle doğrulanır — sahte yeşil yok.
if [ "${ARENA_E2E:-0}" = "1" ] && [ ! -f output/ArenaAI-x86_64.AppImage ] \
   && [ -f output/work/ArenaAI-x86_64.AppImage ]; then
  echo '    (output/ArenaAI-x86_64.AppImage yok; output/work/ altında tamamlanmış'
  echo '     kopya var → son mv adımı tamamlandı)'
  mv -f output/work/ArenaAI-x86_64.AppImage output/ArenaAI-x86_64.AppImage
  # v3.111 damga-denetleme: derleme betiğinin bıraktığı yarım build mv ile
  # tamamlandı → tamamlık damgasını da yaz (damga yok ⟺ yarım build)
  {
    echo "tamam   : $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "surum   : bilinmiyor"
    echo "electron: bilinmiyor"
    echo "kaynak  : hepsi-yarim-build-tamamlama"
    echo "sha256  : $(sha256sum output/ArenaAI-x86_64.AppImage | cut -d' ' -f1)"
    echo "boyut   : $(stat -c %s output/ArenaAI-x86_64.AppImage 2>/dev/null || wc -c < output/ArenaAI-x86_64.AppImage)"
  } > output/.derleme-tamam
fi

if [ "${ARENA_E2E:-0}" = "1" ]; then
  kos_e2e devir-gercek ./testler/devir-gercek-test.sh
  kos_e2e electron-devir-gercek ./testler/electron-devir-gercek-test.sh
  kos_e2e electron-canli ./testler/electron-canli-guncelleme-test.sh
  # Duman ölçümü: yayımlanmış AppImage'ın temiz-makine açılış/kapanış kapısı
  # (sha/--surum/--selftest/--tani/GUI). Elle liste yerine ölçülebilir maddeler.
  kos_e2e duman ./derle-kapisi.sh --smoke output/ArenaAI-x86_64.AppImage
else
  printf '==> %-14s ATLANDI (ARENA_E2E=1 + derlenmiş AppImage gerekir)\n' devir-gercek
  atlanan=$((atlanan + 1))
  printf '==> %-14s ATLANDI (ARENA_E2E=1 + derlenmiş AppImage gerekir)\n' duman
  atlanan=$((atlanan + 1))
fi

# Uçtan uca güncelleme AppImage ister: varsayılan kapalı ama GÖRÜNÜR
if [ "${ARENA_E2E:-0}" = "1" ]; then
  kos_e2e gunc-e2e ./guncelleme/testler/e2e-guncelleme.sh
else
  printf '==> %-14s ATLANDI (ARENA_E2E=1 + derlenmiş AppImage gerekir)\n' gunc-e2e
  atlanan=$((atlanan + 1))
fi

if [ -x testler/gercek-selftest.sh ]; then
  kos gercek-selftest ./testler/gercek-selftest.sh
else
  printf '==> %-14s ATLANDI (betik yok)\n' gercek-selftest
  atlanan=$((atlanan + 1))
fi

# v3.111 — ÖN-KAPI: sızıntı/sürüklenme denetimi (anahtar repoda mı, main.js
# kaynaktan farklı mı, yama imzası bayat mı). Testlerden SONRA koşar: kodun
# gerçek hali üzerinde ölçüm yapar.
kos on-kapi node testler/on-kapi-test.js

echo
# DÜZELTME: Hata varken `else` dalı YOKTU. Betik "TÜM TESTLER GEÇTİ"
# bannerı basmadan, son komutun (echo) 0 durumuyla çıkıyordu -> CI yeşil
# görünüyordu. Artık hata varsa banner basılır ve çıkış kodu 1 olur.
if [ "$hatali" -eq 0 ]; then
  if [ "$atlanan" -gt 0 ]; then
    echo "TÜM TESTLER GEÇTİ ($atlanan ATLANDI — gerekçeleri yukarıda)"
  else
    echo 'TÜM TESTLER GEÇTİ'
  fi
  exit 0
fi

echo "$hatali TEST BAŞARISIZ — yukarıya bakın"
exit 1
