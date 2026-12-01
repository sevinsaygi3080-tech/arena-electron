# -*- coding: utf-8 -*-
# v3.99 — BOZMA: paketleme adımları python3 çağırsın (imajda python3 YOK).
# paketle-test "python3 KULLANMIYOR" kontrolüyle yakalar.
import io

YOL = 'arena-ai-appimage.sh'
ISARET = 'echo "== 3) AppRun"'
EK = '\npython3 -c "pass"'

s = io.open(YOL, encoding='utf-8').read()
s = s.replace(ISARET, ISARET + EK, 1)
io.open(YOL, 'w', encoding='utf-8').write(s)
