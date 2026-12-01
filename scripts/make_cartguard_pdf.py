"""Builds the buyer-facing quick-start PDF that is delivered with CartGuard."""

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

OUT = "files/CartGuard-quick-start.pdf"
APP_URL = "https://cartguard-6q8a4o.freebuff.site"
SUPPORT = "suroeiecjakub@gmail.com"

INK = colors.HexColor("#12161a")
INK_SOFT = colors.HexColor("#3d4239")
ACCENT = colors.HexColor("#1f4d3a")
LINE = colors.HexColor("#e2ddd0")
CREAM = colors.HexColor("#f7f5ef")

styles = getSampleStyleSheet()

H1 = ParagraphStyle(
    "H1", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=26,
    leading=30, textColor=INK, spaceAfter=6, alignment=TA_LEFT,
)
H2 = ParagraphStyle(
    "H2", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=15,
    leading=19, textColor=ACCENT, spaceBefore=14, spaceAfter=6,
)
H3 = ParagraphStyle(
    "H3", parent=styles["Heading3"], fontName="Helvetica-Bold", fontSize=11,
    leading=14, textColor=INK, spaceBefore=10, spaceAfter=3,
)
BODY = ParagraphStyle(
    "BODY", parent=styles["BodyText"], fontName="Helvetica", fontSize=10.5,
    leading=15.5, textColor=INK_SOFT, spaceAfter=6,
)
SMALL = ParagraphStyle(
    "SMALL", parent=BODY, fontSize=8.8, leading=12.5,
    textColor=colors.HexColor("#6b6f66"),
)
LINK = ParagraphStyle(
    "LINK", parent=BODY, fontName="Helvetica-Bold", fontSize=13, leading=17,
    textColor=ACCENT, spaceAfter=0,
)
EYEBROW = ParagraphStyle(
    "EYEBROW", parent=BODY, fontName="Helvetica-Bold", fontSize=8.5,
    leading=11, textColor=ACCENT, spaceAfter=3,
)


def box(flowables, background=CREAM, border=LINE, pad=12):
    table = Table([[flowables]], colWidths=[165 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), background),
                ("BOX", (0, 0), (-1, -1), 0.8, border),
                ("LEFTPADDING", (0, 0), (-1, -1), pad),
                ("RIGHTPADDING", (0, 0), (-1, -1), pad),
                ("TOPPADDING", (0, 0), (-1, -1), pad),
                ("BOTTOMPADDING", (0, 0), (-1, -1), pad),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    return table


def rule():
    table = Table([[""]], colWidths=[165 * mm], rowHeights=[2])
    table.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 1.2, ACCENT)]))
    return table


def numbered(items):
    rows = [[Paragraph(f"<b>{i}</b>", BODY), Paragraph(text, BODY)] for i, text in enumerate(items, 1)]
    table = Table(rows, colWidths=[9 * mm, 156 * mm])
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    return table


def footer(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.7)
    canvas.line(22 * mm, 16 * mm, 188 * mm, 16 * mm)
    canvas.setFont("Helvetica", 7.8)
    canvas.setFillColor(colors.HexColor("#6b6f66"))
    canvas.drawString(22 * mm, 11 * mm, "CartGuard — quick-start guide")
    canvas.drawRightString(188 * mm, 11 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build():
    doc = BaseDocTemplate(
        OUT,
        pagesize=A4,
        leftMargin=22 * mm,
        rightMargin=22 * mm,
        topMargin=20 * mm,
        bottomMargin=22 * mm,
        title="CartGuard — quick-start guide",
        author="HelooYiv",
        subject="How to open CartGuard and activate your licence key",
        creator="CartGuard",
    )
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="main")
    doc.addPageTemplates([PageTemplate(id="all", frames=[frame], onPage=footer)])

    story = []

    # --- page 1 -------------------------------------------------------------
    story += [
        Paragraph("CARTGUARD · QUICK-START GUIDE", EYEBROW),
        Paragraph("Your checkout audit, ready in three minutes.", H1),
        rule(),
        Spacer(1, 10),
        Paragraph(
            "Thank you for buying CartGuard. This short guide gets you from this file to a "
            "finished audit. CartGuard runs in your browser, needs no account, and never uploads "
            "what you type.",
            BODY,
        ),
        Spacer(1, 8),
        box(
            [
                Paragraph("OPEN CARTGUARD", EYEBROW),
                Paragraph(APP_URL, LINK),
                Spacer(1, 4),
                Paragraph(
                    "Bookmark it. Works on desktop and mobile; a laptop is easier for the longer checks.",
                    SMALL,
                ),
            ]
        ),
        Spacer(1, 14),
        Paragraph("What you get", H2),
        Paragraph(
            "CartGuard walks you through thirty checks along one real purchase — the product page, "
            "the cart, the order form and the payment step — the places where shops leak money and "
            "where almost nobody tests. Every check asks one question, explains what a healthy shop "
            "looks like, and records what you found.",
            BODY,
        ),
    ]

    bullets = [
        "<b>30 checks in 4 stages</b> — product page, cart, form, payment, each rated critical, major or minor.",
        "<b>A report you can print</b> — findings, severity and the checks you passed, in one document.",
        "<b>A ticket your developer can act on</b> — steps to reproduce, expected and actual result, ready to paste into a tracker.",
        "<b>A re-test sheet</b> — the same checks after a fix, so you can prove it is actually fixed.",
    ]
    for text in bullets:
        story.append(Paragraph(f"•&nbsp;&nbsp;{text}", BODY))

    story += [
        Spacer(1, 10),
        Paragraph("Licence at a glance", H2),
        Paragraph(
            "One payment of $29.99 covers the shops you personally own or manage, with no renewals. "
            "Pro removes the one-audit limit of the free version and unlocks the CSV export of answers. "
            "The licence is personal: please do not resell or redistribute the key. Full terms are on the "
            "site under “Terms of the licence”.",
            BODY,
        ),
    ]

    # --- page 2 -------------------------------------------------------------
    from reportlab.platypus import PageBreak

    story += [
        PageBreak(),
        Paragraph("START HERE", EYEBROW),
        Paragraph("Activate your key", H1),
        rule(),
        Spacer(1, 10),
        Paragraph(
            "Your licence key arrived in the Payhip email for this order (it also sits in your Payhip "
            "account under the order details). It looks like XXXX-XXXX-XXXX-XXXX.",
            BODY,
        ),
        Spacer(1, 6),
        numbered(
            [
                f"Open <b>{APP_URL}</b> and click <b>Start an audit</b>.",
                "Create your first shop: a name and the URL are enough. Nothing is sent anywhere — it stays in this browser.",
                "Open the <b>Licence</b> tab, paste the key from your Payhip email and press <b>Unlock Pro</b>. The badge in the header should read <b>Pro</b>.",
                "Run the audit stage by stage. For each check, mark what you found: pass, issue, or not tested, and add a note. Marks save as you go.",
                "When you finish a stage or the whole audit, open <b>Report</b>, pick a template and copy or print it. The ticket and the re-test sheet come from the same place.",
            ]
        ),
        Spacer(1, 6),
        box(
            [
                Paragraph("IF THE KEY IS NOT ACCEPTED", EYEBROW),
                Paragraph(
                    "Check for a stray space before or after the key. If it still fails, mail us with the "
                    f"key and the order email address and we will sort it out: <b>{SUPPORT}</b>.",
                    SMALL,
                ),
            ]
        ),
        Paragraph("Where your work lives", H2),
        Paragraph(
            "Audits are stored in this browser only, under this domain. That is good for privacy and it "
            "means two things: clearing site data removes them, and a different browser or computer will "
            "not see them. Use <b>Export backup</b> in the Licence tab before cleaning your browser or "
            "changing machines, and <b>Import backup</b> to bring the file back.",
            BODY,
        ),
        Paragraph("A sensible first audit", H2),
        Paragraph(
            "Do not audit everything at once. Pick one real product, buy it yourself with a card you can "
            "refund, and follow the purchase exactly as a customer would, on your phone as well as on the "
            "desktop. The checks are ordered that way, and the gaps you find in the payment step are "
            "usually the ones that were quietly costing you orders.",
            BODY,
        ),
        Paragraph("Support and refunds", H2),
        Paragraph(
            f"Questions, licence problems, or a check that does not make sense: write to <b>{SUPPORT}</b> "
            "and you will get a human answer. Payments, invoices and refunds are handled by Payhip under "
            "their policy.",
            BODY,
        ),
        Spacer(1, 14),
        Paragraph(
            "© HelooYiv. CartGuard is a self-audit tool: it does not crawl your shop, monitor it, or "
            "certify it. It tells you what to look at and helps you write down what you found.",
            SMALL,
        ),
    ]

    doc.build(story)


if __name__ == "__main__":
    build()
    print("wrote", OUT)
