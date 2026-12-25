# Keeps the previous caption on screen for a few frames: capfix.py <framesDir> <sourceFrame> <first> <last>
import sys, os
from PIL import Image
d, src, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bar = Image.open(os.path.join(d, src)).convert('RGB').crop((0, 996, 1920, 1080))
for i in range(a, b + 1):
    p = os.path.join(d, f'{i:05d}.jpg'); im = Image.open(p).convert('RGB'); im.paste(bar, (0, 996)); im.save(p, quality=92)
