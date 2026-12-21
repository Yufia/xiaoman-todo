"""生成小满待办的图标资源：assets/icon.png、icon.ico、tray.png。

全部图形用 Pillow 绘制，不依赖外部素材。
"""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
os.makedirs(ASSETS, exist_ok=True)

S = 4  # 超采样倍数


def rgba(hex_color: str, alpha: int = 255):
    hex_color = hex_color.lstrip("#")
    return tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4)) + (alpha,)


def gradient_fill(size, top_left, bottom_right):
    """沿对角线生成线性渐变。"""
    w, h = size
    img = Image.new("RGBA", size)
    px = img.load()
    c1 = rgba(top_left)
    c2 = rgba(bottom_right)
    for y in range(h):
        for x in range(w):
            t = (x / max(1, w - 1) + y / max(1, h - 1)) / 2
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))
    return img


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return mask


def draw_leaf(draw, cx, cy, length, width, angle_deg, fill, outline=None, outline_w=0):
    """绘制两端尖的叶子（由两段贝塞尔采样成多边形），angle 为叶尖朝向。"""
    pts = []
    steps = 24
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    for i in range(steps + 1):
        t = i / steps
        # 从叶柄 (0,0) 到叶尖 (length,0)，上下缘用正弦曲线
        x = t * length
        y = math.sin(t * math.pi) * width * 0.5
        pts.append((x, y))
    for i in range(steps, -1, -1):
        t = i / steps
        x = t * length
        y = -math.sin(t * math.pi) * width * 0.5
        pts.append((x, y))
    out = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
    draw.polygon(out, fill=fill)
    if outline:
        draw.line(out + [out[0]], fill=outline, width=outline_w, joint="curve")


def cat_face(scale, size, face_color="#FFF7E8", detail=True):
    """在透明画布上绘制奶油团子猫头，返回 RGBA 图像。scale 为单个像素对应的超采样倍数。"""
    W = size * scale
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = W / 512.0

    def P(x, y):
        return (x * u, y * u)

    # 耳朵（圆角三角形：用多边形加圆角线条粗略模拟）
    ear_outline = rgba("#E8D7BD")
    # 左耳
    d.polygon([P(142, 252), P(130, 135), P(238, 180)], fill=face_color)
    d.line([P(142, 252), P(130, 135), P(238, 180)], fill=ear_outline, width=max(1, int(10 * u)), joint="curve")
    # 右耳
    d.polygon([P(370, 252), P(382, 135), P(274, 180)], fill=face_color)
    d.line([P(370, 252), P(382, 135), P(274, 180)], fill=ear_outline, width=max(1, int(10 * u)), joint="curve")
    # 内耳
    d.polygon([P(157, 228), P(150, 166), P(208, 188)], fill=rgba("#F7C3B8"))
    d.polygon([P(355, 228), P(362, 166), P(304, 188)], fill=rgba("#F7C3B8"))

    # 头部：大圆角团子
    d.ellipse([P(96, 168), P(416, 444)], fill=face_color)
    # 头部细边
    d.arc([P(96, 168), P(416, 444)], start=200, end=340, fill=ear_outline, width=max(1, int(8 * u)))
    # 把耳朵和头的接缝抹平
    d.ellipse([P(108, 220), P(404, 432)], fill=face_color)

    # 肚皮/脸下半部浅色高光
    d.ellipse([P(172, 330), P(340, 428)], fill=rgba("#FFFCF4", 190))

    # 眉间小芽
    # 茎
    d.line([P(256, 214), P(256, 170), P(258, 142)], fill=rgba("#4F8065"), width=max(1, int(9 * u)), joint="curve")
    # 两片叶子（在头顶）
    draw_leaf(d, 257 * u, 150 * u, 46 * u, 30 * u, -22, rgba("#8FC9A0"), rgba("#4F8065"), max(1, int(5 * u)))
    draw_leaf(d, 257 * u, 162 * u, 38 * u, 26 * u, 198, rgba("#B3DDBE"), rgba("#4F8065"), max(1, int(5 * u)))

    # 眼睛
    eye = rgba("#2F3A33")
    for ex, ey in [(198, 300), (314, 300)]:
        d.ellipse([P(ex - 19, ey - 23), P(ex + 19, ey + 23)], fill=eye)
        # 高光
        d.ellipse([P(ex - 9, ey - 15), P(ex + 1, ey - 5)], fill=(255, 255, 255, 235))
        d.ellipse([P(ex + 4, ey + 6), P(ex + 10, ey + 12)], fill=(255, 255, 255, 170))
    # 腮红
    blush = rgba("#F4A99B", 150)
    d.ellipse([P(132, 350), P(190, 384)], fill=blush)
    d.ellipse([P(322, 350), P(380, 384)], fill=blush)
    # 嘴：小小的 w
    mouth = rgba("#6B5545")
    mw = max(1, int(7 * u))
    d.arc([P(228, 330), P(258, 358)], start=10, end=170, fill=mouth, width=mw)
    d.arc([P(254, 330), P(284, 358)], start=10, end=170, fill=mouth, width=mw)
    d.line([P(248, 322), P(250, 336), P(262, 336)], fill=mouth, width=mw, joint="curve")
    # 胡须
    if detail:
        whisk = rgba("#B9A58A", 190)
        ww = max(1, int(5 * u))
        d.line([P(64, 324), P(112, 332)], fill=whisk, width=ww)
        d.line([P(60, 354), P(110, 354)], fill=whisk, width=ww)
        d.line([P(448, 324), P(400, 332)], fill=whisk, width=ww)
        d.line([P(452, 354), P(402, 354)], fill=whisk, width=ww)
    return img


def make_icon_png(final_size=512):
    W = 512 * S
    # 背景渐变
    bg = gradient_fill((W, W), "#5E917B", "#335C4D")
    # 径向高光（左上）
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-W * 0.25, -W * 0.35, W * 0.85, W * 0.65], fill=(255, 255, 255, 30))
    glow = glow.filter(ImageFilter.GaussianBlur(W // 12))
    bg = Image.alpha_composite(bg, glow)
    # 圆角裁切
    mask = rounded_mask((W, W), int(W * 0.235))
    icon = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    icon.paste(bg, (0, 0), mask)

    # 底部柔和阴影
    shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse([W * 0.17, W * 0.80, W * 0.83, W * 0.94], fill=(15, 35, 28, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(W // 26))
    icon = Image.alpha_composite(icon, Image.composite(shadow, Image.new("RGBA", (W, W), (0, 0, 0, 0)), mask))

    # 猫脸整体缩小、居中偏下
    face = cat_face(S * 2, 512)  # 1024 画布 -> 细节更细腻
    face = face.resize((int(W * 0.80), int(W * 0.80)), Image.LANCZOS)
    fx = (W - face.width) // 2
    fy = int(W * 0.115)
    icon = Image.alpha_composite(icon, _shift(face, fx, fy, W))

    # 小星星点缀
    deco = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deco)
    for cx, cy, r, a in [(98, 126, 15, 170), (420, 150, 11, 140), (410, 400, 8, 110)]:
        cx, cy, r = cx * W / 512, cy * W / 512, r * W / 512
        dd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 247, 225, a))
    icon = Image.alpha_composite(icon, deco)

    return icon.resize((final_size, final_size), Image.LANCZOS)


def _shift(layer, x, y, canvas):
    out = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    out.alpha_composite(layer, (max(0, x), max(0, y)))
    return out


def make_tray_png(size=64, outer="#3F6E5C", inner="#4C7F6A"):
    W = size * S
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # 圆形底色（默认鼠尾草绿；各皮肤可换色）
    d.ellipse([W * 0.02, W * 0.02, W * 0.98, W * 0.98], fill=rgba(outer))
    d.ellipse([W * 0.06, W * 0.05, W * 0.94, W * 0.93], fill=rgba(inner))
    # 猫脸（简化，超采样后缩放）
    face = cat_face(S * 2, 512)
    face = face.resize((int(W * 0.78), int(W * 0.78)), Image.LANCZOS)
    tmp = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    tmp.alpha_composite(face, ((W - face.width) // 2, int(W * 0.17)))
    return Image.alpha_composite(img, tmp).resize((size, size), Image.LANCZOS)


def main():
    icon = make_icon_png(512)
    icon_path = os.path.join(ASSETS, "icon.png")
    icon.save(icon_path)

    ico_path = os.path.join(ASSETS, "icon.ico")
    icon.save(ico_path, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

    tray = make_tray_png(64)
    tray.save(os.path.join(ASSETS, "tray.png"))
    tray.resize((32, 32), Image.LANCZOS).save(os.path.join(ASSETS, "tray@32.png"))

    # 皮肤专属托盘图标：底色随皮肤变化（默认已生成 tray.png）
    skin_trays = [
        ("spring", "#9E2B20", "#C64836"),
        ("winter", "#33688B", "#5A9CC4"),
        ("goat", "#B98530", "#B5372B"),
    ]
    for skin, outer, inner in skin_trays:
        make_tray_png(64, outer, inner).save(os.path.join(ASSETS, f"tray-{skin}.png"))

    print("icons generated:", icon_path, ico_path, "+", len(skin_trays) + 1, "tray icons")


if __name__ == "__main__":
    main()
