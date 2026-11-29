"""Рисует иконки приложения (ромб на акцентном фоне) — запускать только при смене иконки.

Требуется Pillow: python -m pip install pillow
"""

from pathlib import Path

from PIL import Image, ImageDraw

ACCENT = (91, 75, 224, 255)  # #5B4BE0
WHITE = (255, 255, 255, 255)

OUT = Path(__file__).resolve().parent


def draw(size: int) -> Image.Image:
    scale = size / 256
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw_ctx = ImageDraw.Draw(image)

    def px(value: float) -> float:
        return value * scale

    radius = px(56)
    draw_ctx.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=ACCENT)

    cx = cy = size / 2
    half = px(64)
    gap = px(18)
    diamond = [(cx, cy - half), (cx + half, cy), (cx, cy + half), (cx - half, cy)]
    draw_ctx.polygon(diamond, fill=WHITE)

    # Внутренний вырез — чтобы ромб читался и в мелком размере.
    inner_half = half - gap
    hole = [(cx, cy - inner_half), (cx + inner_half, cy), (cx, cy + inner_half), (cx - inner_half, cy)]
    draw_ctx.polygon(hole, fill=ACCENT)
    return image


def main() -> None:
    base = draw(256)
    base.save(OUT / "icon.png")
    for size, name in ((32, "32x32.png"), (128, "128x128.png"), (256, "128x128@2x.png")):
        draw(size).save(OUT / name)
    draw(256).save(
        OUT / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"иконки обновлены: {OUT}")


if __name__ == "__main__":
    main()
