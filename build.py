#!/usr/bin/env python3
"""Inline src/ into one self-contained HTML:  python3 build.py"""
import os
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'src')
rd = lambda n: open(os.path.join(src, n), encoding='utf-8').read()
tpl = rd('index.template.html')
app = rd('app_logic.js') + rd('ui.js')
out = (tpl.replace('/*__CSS__*/', rd('styles.css'))
          .replace('<!--__SPRITE__-->', rd('sprite.svg'))
          .replace('<!--__BGFX__-->', rd('bgfx.svg'))
          .replace('/*__DATA__*/', rd('data.js'))
          .replace('/*__IMAGES__*/', rd('feh_images.js'))
          .replace('/*__ICONS__*/', rd('icons_data.js'))
          .replace('/*__APP__*/', app))
dst = os.path.join(here, 'FEH_Roguelite_FW_Single.html')
open(dst, 'w', encoding='utf-8').write(out)
print('wrote', dst, round(len(out.encode('utf-8')) / 1e6, 2), 'MB')
