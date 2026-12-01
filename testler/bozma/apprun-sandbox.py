# -*- coding: utf-8 -*-
# v3.99 — BOZMA: AppRun, sandbox AÇIKKEN de --no-sandbox ile başlatsın.
# v3.93'te kapatılan açık buydu: çöken uygulama sandbox'sız yeniden başlıyordu.
# Bozma, tuzak-test'in "3) AppRun sandbox kararı" bloğuna düşmeli.
import io

YOL = 'arena-ai-appimage.sh'
ESKI = '    "$ELECTRON" $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" "$@"'
YENI = '    "$ELECTRON" --no-sandbox $OZONE "$APPDIR/usr/lib/arena-ai/resources/app" "$@"'

s = io.open(YOL, encoding='utf-8').read()
s = s.replace(ESKI, YENI, 1)
io.open(YOL, 'w', encoding='utf-8').write(s)
