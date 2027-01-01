"""M4-T02. Render two private, print-ready lessons and their text equivalents."""

import argparse
import hashlib
import json
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont as VariableFont
from fontTools.varLib.instancer import instantiateVariableFont
from pypdf import PdfReader
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
FONT_DIGEST = "966c5c29b4755da84b6854d5c21dd4eaa2420225d0e9874de602de176d4a9f31"
W, H = A4
INK, TEAL, MUTED = "#113D51", "#006862", "#3D5A66"
PAPER, LINE, RUST = "#FFFFFF", "#ADBFBE", "#973F23"
MIST, FOAM, SUN = "#E8F3F4", "#D5EBE3", "#F8E8CF"
SHADES = (MIST, FOAM, SUN, "#E4EDF7")
SOURCES = ("University of Washington", "NOAA Ocean Service", "NOAA Fisheries",
           "NOAA Fisheries", *("Australian Antarctic Program" for _ in range(4)))


def install_font(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != FONT_DIGEST:
        raise ValueError("Check the licensed Onest source against the pinned revision")
    fonts = []
    for weight in (450, 700, 820):
        face = VariableFont(path, recalcTimestamp=False)
        instantiateVariableFont(face, {"wght": weight}, inplace=True)
        # ReportLab indexes faces by their PostScript names.
        face["name"].setName(f"Onest-{weight}", 6, 3, 1, 0x409)
        stream = BytesIO()
        face.save(stream)
        stream.seek(0)
        font = TTFont(f"Coast{weight}", stream)
        pdfmetrics.registerFont(font)
        fonts.append(font.fontName)
    return fonts


def localise(value, language):
    if isinstance(value, dict):
        if set(value) == {"ru", "en"}:
            return value[language]
        return {key: localise(item, language) for key, item in value.items()}
    if isinstance(value, list):
        return [localise(item, language) for item in value]
    return value


class Notebook:
    def __init__(self, locale, fonts, cards, references):
        self.body, self.bold, self.head = fonts
        self.locale = locale
        self.brand = self.tr("SeaLife.Info", "Тюлень.Инфо")
        lesson = localise(cards, locale)
        self.guide, self.cards = lesson["guide"], lesson["cards"]
        self.links = references["evidence"]
        verified = references["verified"]
        self.stamp = (
            self.tr("AI-assisted  /  Sources checked ", "С участием ИИ  /  Источники проверены ")
            + verified["checkedAt"]
            + self.tr("  /  Confidence ", "  /  Уверенность ")
            + str(verified["confidence"]).replace(".", self.tr(".", ","))
        )
        self.file = BytesIO()
        self.c = Canvas(self.file, pagesize=A4, invariant=1, lang=locale, pageCompression=1)
        self.c.setTitle(self.guide["title"])
        self.c.setAuthor(self.brand)
        self.c.setSubject(self.tr("An evidence lesson on seals", "Урок о тюленях и доказательствах"))
        self.text = []
        self.letters = self.tr("ABC", "АБВ")

    def tr(self, en, ru):
        return en if self.locale == "en" else ru

    def fill(self, colour):
        self.c.setFillColor(HexColor(colour))

    def stroke(self, colour, weight=1):
        self.c.setStrokeColor(HexColor(colour))
        self.c.setLineWidth(weight)
        self.c.setLineCap(1)
        self.c.setLineJoin(1)

    def rect(self, left, top, width, height, colour, radius=0):
        self.fill(colour)
        self.c.roundRect(left, H - top - height, width, height, radius, stroke=0, fill=1)

    def line(self, x, y, x1, y1, colour=LINE, weight=1):
        self.stroke(colour, weight)
        self.c.line(x, H-y, x1, H-y1)

    def label(self, x, y, text, size, colour=INK, font=None, width=None):
        font = font or self.body
        space = (W-x-24) if width is None else width
        if pdfmetrics.stringWidth(text, font, size) > space + .2:
            raise ValueError(f"{self.locale}: overlong line at {x},{y}: {text}")
        self.fill(colour)
        self.c.setFont(font, size)
        self.c.drawString(x, H-y, text)

    def paragraph(self, x, y, text, width, size=12, lead=16, colour=INK, font=None, stop=None):
        font = font or self.body
        lines = []
        line = ""
        for word in text.split():
            trial = (line + " " + word).strip()
            if pdfmetrics.stringWidth(trial, font, size) > width:
                lines.append(line)
                line = word
            else:
                line = trial
        lines.append(line)
        for line in lines:
            if stop and y > stop:
                raise ValueError(f"{self.locale}: line below {stop} at {y}: {line}")
            self.label(x, y, line, size, colour, font, width)
            y += lead
        return y

    def page(self, nr, name, subtitle=""):
        self.c.bookmarkPage(str(nr))
        self.c.addOutlineEntry(name, str(nr))
        self.c.setLineCap(1)
        self.label(35, 38, self.brand, 13, TEAL, self.head)
        self.label(198, 38, self.tr("COASTAL FIELD NOTES", "БЕРЕГОВОЙ ДНЕВНИК"), 9, MUTED, self.bold)
        self.label(W-100, 38, f"0{nr}  /  06", 11, INK, self.bold)
        self.line(35, 51, W-35, 51)
        self.line(35, H-49, W-35, H-49)
        self.label(35, H-30, self.stamp, 9.2, MUTED, self.bold)
        self.label(W-79, H-30, self.locale.upper(), 10, TEAL, self.head)
        self.text.extend(["", f"{nr}. {name}", subtitle])
        if nr > 1:
            self.label(35, 87, name, 25, INK, self.head)
            self.paragraph(35, 108, subtitle, W-70, 11.4, 14, MUTED, stop=124)

    def face(self, x, y, scale=1):
        c = self.c
        c.saveState()
        c.translate(x, H-y)
        c.scale(scale, scale)
        self.fill("#F1C584")
        c.circle(70, 54, 22, stroke=0, fill=1)
        self.fill(PAPER)
        self.stroke(INK, 2.5)
        shape = c.beginPath()
        shape.moveTo(-54, -37)
        shape.curveTo(-51, -14, -58, 18, -33, 39)
        shape.curveTo(-9, 60, 33, 51, 40, 20)
        shape.curveTo(45, 1, 50, -19, 77, -37)
        shape.close()
        c.drawPath(shape, stroke=1, fill=1)
        for i, j in [(-6, 34), (11, 33), (25, 27), (32, -19), (37, -28), (-19, 38)]:
            self.fill("#A7C6C8")
            c.ellipse(i-4, j-2, i+3, j+2, stroke=0, fill=1)
        self.fill(INK)
        for i in [-30, 8]:
            c.circle(i, 15, 3.6, stroke=0, fill=1)
        self.fill(FOAM)
        for i in [-21, -1]:
            c.ellipse(i-13, -16, i+12, 4, stroke=0, fill=1)
        self.fill(INK)
        c.ellipse(-18, -2, -4, 6, stroke=0, fill=1)
        self.stroke(INK, 1.8)
        c.bezier(-11, 1, -11, -7, -15, -12, -22, -9)
        c.bezier(-11, 1, -11, -7, -7, -12, 0, -9)
        for side in (-1, 1):
            for i in range(3):
                c.line(-11+15*side, -3-i*4, -11+(44-i*2)*side, 2-i*10)
        for j in [0, -10]:
            self.stroke(TEAL, 2)
            for i in range(-88, 90, 45):
                c.bezier(i, j-37, i+16, j-49, i+30, j-26, i+45, j-37)
        c.restoreState()

    def guide_page(self):
        g, tr = self.guide, self.tr
        self.page(1, g["title"])
        self.rect(35, 72, W-70, 174, MIST, 15)
        self.label(53, 105, tr("TEACHER GUIDE", "ДЛЯ УЧИТЕЛЯ"), 10, TEAL, self.bold)
        self.label(53, 150, g["title"], 32, INK, self.head, 310)
        self.paragraph(53, 180, g["intro"], 276, 13, 17, stop=222)
        self.face(457, 160, .95)
        summary = tr("8 cards    /    24 minutes    /    Pairs", "8 карточек    /    24 минуты    /    Работа в парах")
        self.label(36, 279, summary, 13, RUST, self.bold)
        self.paragraph(36, 308, g["aim"], W-74, 13, 17, stop=345)
        self.text.extend([g["intro"], summary, g["aim"]])
        for i, step in enumerate(g["steps"]):
            top = 367 + i*92
            self.rect(36, top-19, 64, 32, SHADES[i], 9)
            timing = str(step["minutes"]) + tr(" min", " мин")
            self.label(46, top+2, timing, 12, INK, self.bold)
            self.label(116, top, step["label"], 15, TEAL, self.head)
            self.paragraph(116, top+20, step["note"], W-155, 11.6, 14.8, stop=top+67)
            self.text.extend(["", timing+" / "+step["label"], step["note"]])
        self.rect(35, 642, W-70, 125, SUN, 12)
        self.label(51, 672, tr("Before the lesson", "Подготовка к уроку"), 15, INK, self.bold)
        self.paragraph(51, 696, g["print"], W-105, 12, 16, stop=747)
        self.text.extend(["", g["print"]])
        self.c.showPage()

    def pictogram(self, x, y, number):
        c = self.c
        c.saveState()
        c.translate(x, H-y)
        self.stroke(TEAL, 1.65)
        if number == 1:
            for i in [-6, 0, 6]:
                c.bezier(-17, i, 0, i-15, 2, i+15, 18, i)
        elif number == 2:
            c.bezier(-8, -9, -23, 15, 10, 23, 7, 5)
            c.bezier(7, 5, 0, -4, 8, -16, -5, -12)
            c.bezier(-7, 4, -5, 12, 4, 6, -2, 0)
        elif number == 3:
            c.bezier(-18, -6, -13, 14, 8, 24, 18, -6)
            c.line(-19, -6, 19, -6)
            c.bezier(1, -6, 3, 5, 11, 5, 12, -6)
            c.line(-13, -11, 7, -11)
        elif number == 4:
            for sign in (-1, 1):
                for i in range(3):
                    c.line(4*sign, 4-i*5, 19*sign, 9-i*11)
            c.ellipse(-4, 6, 4, 11)
        elif number == 5:
            c.bezier(-12, 4, -4, 17, 15, 10, 12, 0)
            c.bezier(12, 0, 13, -9, 6, -13, 1, -12)
            c.line(-12, 4, 2, 3)
            c.line(1, -12, 0, -5)
            c.line(0, -5, 6, -10)
            c.circle(-5, 7, .8)
            c.line(-12, 4, -20, 1)
        elif number == 6:
            for i in range(4):
                for j in range(3):
                    c.line(i*9-16, j*9-11, i*9-12, j*9-8)
        elif number == 7:
            for i in (-12, 0, 12):
                c.line(i-6, 8, i, -8)
                c.line(i, -8, i+6, 8)
            c.line(-18, 8, 18, 8)
        else:
            c.ellipse(-19, -8, 19, 3)
            c.ellipse(-9, -5, 9, 0)
            for i in (-7, 0, 7):
                c.line(i, 7, i+2, 12)
        c.restoreState()

    def deck(self, start):
        tr, c = self.tr, self.c
        name = tr("Clue cards", "Карточки с уликами") + f"  /  {start+1:02d}-{start+4:02d}"
        self.page(2+start//4, name, tr("Choose one answer and give a reason. Cut on the dotted lines.",
                  "Выберите один ответ и обоснуйте его. Разрежьте лист по пунктиру."))
        c.setDash(3, 4)
        self.line(W/2, 123, W/2, 781)
        self.line(30, 452, W-30, 452)
        c.setDash()
        for i in range(4):
            card, n = self.cards[i+start], start+i+1
            left, top = 35+(i % 2)*272, 127+(i//2)*334
            self.rect(left, top, 253, 57, SHADES[i], 9)
            self.label(left+12, top+22, tr("CLUE ", "УЛИКА ") + f"{n:02d}", 10, TEAL, self.bold)
            self.label(left+12, top+43, card["title"], 14.5, INK, self.head, 194)
            self.pictogram(left+224, top+27, n)
            self.paragraph(left+11, top+79, card["question"], 229, 12, 15.3, stop=top+171)
            self.text.extend(["", f'{n:02d} / {card["title"]}', card["question"]])
            for j, choice in enumerate(card["options"]):
                y = top+184+j*28
                self.rect(left+11, y, 21, 21, SHADES[i], 6)
                self.label(left+17, y+15, self.letters[j], 11.6, INK, self.head)
                self.label(left+40, y+15, choice, 11.2, INK, self.body, 208)
                self.text.append(self.letters[j]+". "+choice)
            self.line(left+12, top+271, left+240, top+271)
            self.paragraph(left+12, top+289, card["activity"], 228, 11.5, 14, TEAL, self.bold, top+305)
            self.text.append(card["activity"])
        c.showPage()

    def sheet(self):
        tr = self.tr
        self.page(4, tr("Our evidence", "Наши наблюдения"),
                  tr("Use one box per card. A diagram is welcome too.",
                     "Выберите по одному полю на карточку. Можно добавить рисунок."))
        for i in range(2):
            top = 136 + i*239
            self.rect(35, top, W-70, 38, SHADES[i], 8)
            fields = tr("Card ______      Choice ______", "Карточка ______      Ответ ______")
            self.label(48, top+25, fields, 13, INK, self.bold)
            self.text.extend(["", fields])
            for j, question in enumerate(self.guide["prompts"]):
                y = top+65+89*j
                self.label(36, y, question, 13, INK, self.bold)
                self.line(37, y+26, W-37, y+26)
                self.line(37, y+52, W-37, y+52)
                self.text.extend([question, "", ""])
        self.label(36, 636, tr("One last question", "Последний вопрос"), 17, RUST, self.head)
        self.paragraph(36, 661, self.guide["exit"], W-78, 12.5, 16, stop=680)
        for i in range(3):
            self.line(37, 707+i*28, W-37, 707+i*28)
        self.text.extend([self.guide["exit"], "", ""])
        self.c.showPage()

    def key(self):
        tr = self.tr
        self.page(5, tr("Answer key", "Ответы и пояснения"), self.guide["assess"])
        for i, card in enumerate(self.cards):
            top = 154+i*79
            answer = self.letters[card["answer"]]
            self.rect(35, top-5, 54, 35, SHADES[i % 4], 8)
            self.label(42, top+17, f"{i+1:02d} {answer}", 13, TEAL, self.head)
            self.label(103, top+4, card["title"], 12.5, INK, self.bold)
            self.paragraph(103, top+21, card["detail"], W-139, 10.9, 13.3, MUTED, stop=top+62)
            self.text.extend(["", f'{i+1:02d}. {answer} / {card["title"]}', card["detail"]])
        self.c.showPage()

    def sources(self):
        tr = self.tr
        self.page(6, tr("Check the sources", "Проверка источников"), self.guide["sourceNote"])
        for i, card in enumerate(self.cards):
            top = 165 + i*67
            address = self.links[card["source"]]
            label = f'{i+1:02d}    {card["title"]}    /    {SOURCES[i]}'
            self.label(35, top, label, 12, INK, self.bold)
            self.label(35, top+21, address, 10.5, TEAL)
            self.c.linkURL(address, (35, H-top-26, W-35, H-top-7), relative=0)
            self.line(35, top+33, W-35, top+33)
            self.text.extend(["", label, address])
        self.rect(35, 708, W-70, 61, FOAM, 10)
        tip = tr("Pick two cards that use the same clue in different ways. What does the clue tell us in each case?",
                 "Найдите две карточки с похожей уликой. Какой вывод она помогает сделать в каждой истории?")
        self.paragraph(50, 733, tip, W-108, 12, 16, TEAL, self.bold, 751)
        self.text.extend(["", tip])
        self.c.showPage()

    def make(self):
        self.guide_page()
        self.deck(0)
        self.deck(4)
        self.sheet()
        self.key()
        self.sources()
        self.c.save()
        self.file.seek(0)
        pages = PdfReader(self.file, strict=True).pages
        if len(pages) != 6:
            raise ValueError("Unexpected pagination")
        text = [p.extract_text() for p in pages]
        if self.guide["title"] not in text[0] or len(pages[-1]["/Annots"]) != 8:
            raise ValueError("Check embedded typefaces and source links")
        for i, card in enumerate(self.cards):
            if card["title"] not in text[1+i//4] or card["title"] not in text[4]:
                raise ValueError("Missing card or answer")
        return {"pdf": self.file.getvalue(),
                "txt": ("\n".join([self.brand, self.stamp, *self.text])+"\n").encode()}


def build(font, output):
    output = output.resolve()
    if output == ROOT or ROOT in output.parents or output.exists():
        raise ValueError("Use a new private output directory outside this repository")
    fonts = install_font(font)
    lesson = json.loads((ROOT / "classroom/lesson.json").read_text(encoding="utf-8"))
    references = json.loads((ROOT / "src/telegram/evidence.json").read_text(encoding="utf-8"))
    files = {}
    for locale in ("en", "ru"):
        kit = Notebook(locale, fonts, lesson, references)
        for kind, blob in kit.make().items():
            files[f"SeaLife-field-notes-{locale}.{kind}"] = blob
    output.mkdir(parents=True, mode=0o700)
    for name, blob in files.items():
        with (output / name).open("xb") as document:
            document.write(blob)
        print(name, len(blob), hashlib.sha256(blob).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build(args.font, args.output)
