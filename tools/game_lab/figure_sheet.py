# -*- coding: utf-8 -*-
"""人型（game/js/render/figure.js）の姿勢シートを、本物の Chrome で撮る（見た目の確認）。
使い方:  python3 tools/game_lab/figure_sheet.py 出力.png [view=front|game] [only=hips,pray] [cols=5] [tilt=12] [w=1600] [h=900]
  ・view=front: 正面から（参考の絵と見比べる）/ game: ゲームのカメラの高さ（駒の上から見下ろす）
"""
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'host_tests'))
from game_driver import serve, ChromeSession  # noqa: E402


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'figure_sheet.png'
    opts = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
    w, h = int(opts.pop('w', 1600)), int(opts.pop('h', 900))
    qs = '&'.join('%s=%s' % kv for kv in opts.items())
    srv, port = serve()
    try:
        with ChromeSession(width=w, height=h, gpu=False) as ch:
            ch.open('http://127.0.0.1:%d/test/figures.html?%s' % (port, qs))
            ch.wait_for('window.__ready === true', timeout=60)
            time.sleep(0.6)
            ch.eval('window.__renderAll()')
            time.sleep(0.4)
            ch.screenshot(out)
            print('保存:', out)
    finally:
        srv.shutdown()


main()
