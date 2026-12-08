"""Draws one 1920x1080 slate per scene (scenes.json). Scene slates leave the phone window at
PHONE = (x, y, w, h) empty; compose.sh overlays the emulator recording there.
Usage: python video/v1.3/slates.py   (writes video/v1.3/slates/<id>.png)"""
import json, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
W, H = 1920, 1080
PHONE = (196, 36, 454, 1008)  # 1080x2400 scaled
GREEN, PURPLE, TEXT, SUB, DIM = (20, 241, 149), (153, 69, 255), (240, 244, 255), (185, 190, 215), (120, 130, 160)


def font(size, bold=False):
    for f in (['C:/Windows/Fonts/segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] if bold
              else ['C:/Windows/Fonts/segoeui.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def background():
    img = Image.new('RGB', (W, H), (7, 11, 20))
    glow = Image.new('L', (W, H), 0)
    g = ImageDraw.Draw(glow)
    g.ellipse((1100, -300, 2200, 600), fill=90)
    g.ellipse((-300, 600, 700, 1400), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    img = Image.composite(Image.new('RGB', (W, H), (40, 30, 90)), img, glow)
    return img


def wrap(d, text, f, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=f) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def chip(d, x, y, text, color, size=24):
    f = font(size, True)
    w = d.textlength(text, font=f) + 36
    d.rounded_rectangle((x, y, x + w, y + size + 22), (size + 22) // 2, outline=color, width=2, fill=(10, 24, 30))
    d.text((x + 18, y + 9), text, font=f, fill=color)
    return w


def footer(d):
    f = font(22)
    d.text((W - 60 - d.textlength('Data: Powered by CoinGecko API', font=f), H - 56), 'Data: Powered by CoinGecko API', font=f, fill=SUB)
    d.text((760, H - 56), 'DalloPay Seeker v1.3.0 · github.com/Xx1132/dallopay-seeker-mobile', font=f, fill=DIM)


def scene_slate(s):
    img = background()
    d = ImageDraw.Draw(img)
    x, y, w, h = PHONE
    d.rounded_rectangle((x - 14, y - 14, x + w + 14, y + h + 14), 44, fill=(3, 5, 10), outline=(60, 70, 110), width=3)
    tx, tw = 760, 1100
    chip(d, tx, 120, s['label'], GREEN)
    yy = 200
    for line in wrap(d, s['title'], font(60, True), tw):
        d.text((tx, yy), line, font=font(60, True), fill=TEXT)
        yy += 76
    yy += 24
    for para in s['caption']:
        for line in wrap(d, para, font(32), tw):
            d.text((tx, yy), line, font=font(32), fill=SUB)
            yy += 44
        yy += 18
    footer(d)
    return img


def card_slate(s):
    img = background()
    d = ImageDraw.Draw(img)
    logo = Image.open(os.path.join(ROOT, 'assets/images/icon.png')).convert('RGBA').resize((180, 180), Image.LANCZOS)
    mask = Image.new('L', (180, 180), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 179, 179), 44, fill=255)
    a = Image.composite(logo.split()[3], Image.new('L', (180, 180), 0), mask)
    img.paste(logo, (160, 200), a)
    yy = 430
    for line in wrap(d, s['title'], font(76, True), 1560):
        d.text((160, yy), line, font=font(76, True), fill=TEXT)
        yy += 94
    yy += 30
    for para in s['caption']:
        for line in wrap(d, para, font(36), 1560):
            d.text((160, yy), line, font=font(36), fill=SUB)
            yy += 50
        yy += 16
    footer(d)
    return img


def main():
    scenes = json.load(open(os.path.join(HERE, 'scenes.json'), encoding='utf-8'))
    out = os.path.join(HERE, 'slates')
    os.makedirs(out, exist_ok=True)
    for s in scenes:
        img = card_slate(s) if s.get('kind') == 'card' else scene_slate(s)
        img.save(os.path.join(out, s['id'] + '.png'))
        print(s['id'])


if __name__ == '__main__':
    main()
