"""Draws the CartGuard product cover (1600x900) that goes on the Payhip page.

Usage:  python scripts/make_cartguard_cover.py
Writes: files/CartGuard-cover.png
Needs:  reportlab, pymupdf
"""

import os

import pymupdf
from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas

OUT = "files/CartGuard-cover.png"
W, H = 1600, 900

INK = HexColor("#12161a")
SOFT = HexColor("#4b5047")
CREAM = HexColor("#f7f5ef")
ACCENT = HexColor("#1f4d3a")
LINE = HexColor("#d9d3c4")
PALE = HexColor("#e4ede6")


def build_pdf(path="/tmp/cartguard-cover.pdf"):
    c = canvas.Canvas(path, pagesize=(W, H))
    c.setFillColor(CREAM)
    c.rect(0, 0, W, H, fill=1, stroke=0)

    # Right-hand block: the number that sells the product.
    c.setFillColor(ACCENT)
    c.rect(1120, 0, W - 1120, H, fill=1, stroke=0)
    c.setFillColor(CREAM)
    c.setFont("Helvetica-Bold", 300)
    c.drawCentredString(1120 + 240, 380, "30")
    c.setFont("Helvetica", 40)
    c.drawCentredString(1120 + 240, 320, "checks")
    c.setFillColor(PALE)
    c.setFont("Helvetica", 26)
    c.drawCentredString(1120 + 240, 250, "product page · cart")
    c.drawCentredString(1120 + 240, 214, "form · payment")

    x = 110
    c.setFillColor(ACCENT)
    c.setFont("Helvetica-Bold", 22)
    c.drawString(x, 760, "HELOOYIV  ·  DIGITAL TOOL FOR SHOP OWNERS")

    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", 128)
    c.drawString(x, 600, "CartGuard")

    c.setStrokeColor(ACCENT)
    c.setLineWidth(5)
    c.line(x, 555, x + 300, 555)

    c.setFillColor(INK)
    c.setFont("Helvetica", 40)
    c.drawString(x, 480, "The checkout path audit")
    c.drawString(x, 432, "for small shops.")

    c.setFillColor(SOFT)
    c.setFont("Helvetica", 27)
    c.drawString(x, 350, "Thirty checks along one real purchase.")
    c.drawString(x, 310, "A printable report, a ticket for your")
    c.drawString(x, 270, "developer, and a re-test after the fix.")

    c.setFillColor("#ffffff")
    c.setStrokeColor(LINE)
    c.setLineWidth(2)
    c.roundRect(x, 150, 420, 78, 12, fill=1, stroke=1)
    c.setFillColor(ACCENT)
    c.setFont("Helvetica-Bold", 34)
    c.drawString(x + 26, 176, "$29.99")
    c.setFillColor(SOFT)
    c.setFont("Helvetica", 22)
    c.drawString(x + 152, 180, "one-time · no subscription")

    c.setFillColor(SOFT)
    c.setFont("Helvetica", 21)
    c.drawString(x, 96, "Runs in your browser. No account. Nothing you type is uploaded.")
    c.setStrokeColor(LINE)
    c.setLineWidth(1.5)
    c.line(x, 70, 1040, 70)
    c.showPage()
    c.save()
    return path


def main():
    os.makedirs("files", exist_ok=True)
    pdf = build_pdf()
    doc = pymupdf.open(pdf)
    pix = doc[0].get_pixmap(dpi=72)
    pix.save(OUT)
    print(f"wrote {OUT} ({pix.width}x{pix.height})")


if __name__ == "__main__":
    main()
