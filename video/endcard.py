# Draws the closing card (a single static repaint can be missed by the screencast).
import sys
from PIL import Image, ImageDraw, ImageFont
F = 'C:/Windows/Fonts/'
im = Image.new('RGB', (1920, 1080), '#1c4d45'); d = ImageDraw.Draw(im)
def t(y, s, font, size, fill): d.text((960, y), s, font=ImageFont.truetype(F + font, size), fill=fill, anchor='mm')
# a row of shuttered windows, some open, like the app
cols = {2: '#d9ac6b', 6: '#e0c083', 10: '#d29a56', 14: '#d29a56', 18: '#d29a56', 22: '#af6f40'}
for i in range(24):
    x = 84 + i * 73.4
    d.rounded_rectangle((x, 110, x + 58, 330), 27, fill=cols.get(i, '#12382f'), outline='#ffffff', width=4, corners=(True, True, False, False))
    if i not in cols:
        for y in range(142, 326, 11): d.line((x + 5, y, x + 53, y), fill='#2b665b', width=3)
t(470, 'Crack a Window', 'segoeuib.ttf', 120, '#ffffff')
t(585, 'Which hours should I open my windows today?', 'segoeui.ttf', 42, '#d9ebe1')
t(705, 'harithnabilf.github.io/crack-a-window', 'seguisb.ttf', 46, '#f2b01e')
t(775, 'github.com/harithnabilf/crack-a-window', 'seguisb.ttf', 46, '#f2b01e')
t(930, 'Narration is a synthetic voice. Built with Claude Code.', 'segoeui.ttf', 32, '#d9ebe1')
im.save(sys.argv[1], quality=95)
