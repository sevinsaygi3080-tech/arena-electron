# -*- coding: utf-8 -*-
# v3.99 — BOZMA: preload yine Electron sürümünü sayfaya sızdırsın.
# v3.50'de kapatılan açık; bozma v350-test'e düşmeli.
import io

YOL = 'app/preload.js'
ESKI = 'bilgi: () => ({ masaustu: true }),'
YENI = 'bilgi: () => ({ masaustu: true, electron: process.versions.electron }),'

s = io.open(YOL, encoding='utf-8').read()
s = s.replace(ESKI, YENI, 1)
io.open(YOL, 'w', encoding='utf-8').write(s)
