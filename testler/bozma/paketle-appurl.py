# -*- coding: utf-8 -*-
# v3.99 — BOZMA: paketle.sh'ta APP_URL varsayılanı silinsin.
# set -u altında "$APP_URL" patlamalı; paketle-test bunu yakalar.
import io

YOL = 'arena-ai-appimage.sh'
ESKI = 'APP_URL="${APP_URL:-https://arena.ai}"'
YENI = ': # bozma: varsayılan silindi'

s = io.open(YOL, encoding='utf-8').read()
s = s.replace(ESKI, YENI)
io.open(YOL, 'w', encoding='utf-8').write(s)
