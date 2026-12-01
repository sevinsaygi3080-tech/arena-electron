#!/usr/bin/env bash
# =============================================================================
#  e2e-guncelleme.sh — uçtan uca güncelleme testinin girdi kapısı
#
#  testler/hepsi.sh bunu ARENA_E2E=1 ile çağırır. Betiğin kendisi SADECE
#  ön koşulları denetler; asıl iş e2e-guncelleme.js içinde (GERÇEK dosya
#  sistemi, GERÇEK imzalar, ÜRETİM kodunun ayıklanmış hali).
#
#  ATLANDI ≠ GEÇTİ ilkesi: ön koşul yoksa SONUÇ satırı ÜRETİLMEZ ve çıkış
#  kodu sıfır OLMAZ — koşucu bunu BAŞARISIZ sayar (sessiz yeşil yasak).
#  İstisna: ARENA_E2E=1 açıkça verildiyse ve ön koşul eksikse → BAŞARISIZ.
# =============================================================================
set -uo pipefail
DIZIN="$(cd "$(dirname "$0")" && pwd)"
KOK="$(cd "$DIZIN/../.." && pwd)"

hata() { printf '  ✘ %s\n' "$*" >&2; }

command -v node >/dev/null 2>&1 || { hata "node yok — e2e koşamaz"; exit 1; }
[ -f "$KOK/app/main.js" ] || { hata "app/main.js yok — önce: node testler/kaynak-esitle.js"; exit 1; }
[ -f "$KOK/guncelleme/cekirdek.js" ] || { hata "guncelleme/cekirdek.js yok"; exit 1; }

# C bölümü (üretilen ikili) opsiyoneldir; js içinde 'atlandı' olarak görünür.
cd "$KOK" || exit 1
exec node "$DIZIN/e2e-guncelleme.js" "$@"
