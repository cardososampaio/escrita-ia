"""Gera os ícones PNG da extensão (✦ branco sobre círculo azul). Uso: python scripts/make-icons.py"""
import math
import pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / 'icons'
OUT.mkdir(exist_ok=True)

for size in (16, 32, 48, 128):
    scale = 8
    big = size * scale
    image = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((0, 0, big - 1, big - 1), fill=(37, 99, 201, 255))
    cx = cy = big / 2
    outer = big * 0.34
    inner = big * 0.09
    points = []
    for index in range(8):
        angle = math.pi / 4 * index - math.pi / 2
        radius = outer if index % 2 == 0 else inner
        points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    draw.polygon(points, fill=(255, 255, 255, 255))
    image.resize((size, size), Image.LANCZOS).save(OUT / f'icon-{size}.png')
print('ícones gerados em', OUT)
