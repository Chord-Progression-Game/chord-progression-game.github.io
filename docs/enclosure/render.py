#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""docs/enclosure/*.svg を PNG にする（Chrome のヘッドレス。2倍の細かさ）。使い方: python3 docs/enclosure/render.py"""
import os
import re
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for name in sorted(os.listdir(HERE)):
    if not name.endswith(".svg"):
        continue
    head = open(os.path.join(HERE, name), encoding="utf-8").readline()
    w = int(re.search(r'width="(\d+)"', head).group(1))
    h = int(re.search(r'height="(\d+)"', head).group(1))
    out = os.path.join(HERE, name[:-4] + ".png")
    prof = tempfile.mkdtemp()
    subprocess.run([CHROME, "--headless=new", "--user-data-dir=" + prof, "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--window-size=%d,%d" % (w, h), "--screenshot=" + out, "file://" + os.path.join(HERE, name)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
    print("できました: %s（%d × %d を 2倍）" % (os.path.basename(out), w, h))
