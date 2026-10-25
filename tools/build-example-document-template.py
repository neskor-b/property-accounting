#!/usr/bin/env python3
"""Build the reviewed example DOCX and the TypeScript bytes bundled with the application."""

from __future__ import annotations

import base64
import io
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
DOCX_PATH = REPOSITORY_ROOT / "assets" / "document-template-example.docx"
BYTES_MODULE_PATH = (
    REPOSITORY_ROOT
    / "src"
    / "infrastructure"
    / "database"
    / "document-templates"
    / "built-in-example-template-bytes.ts"
)
FIXED_ZIP_TIME = (2026, 10, 25, 0, 0, 0)
BLACK = RGBColor(0x00, 0x00, 0x00)
DARK_BLUE = "1F4E78"
LIGHT_BLUE = "EAF2F8"
LIGHT_GRAY = "D9D9D9"
MARKER_BLUE = RGBColor(0x1F, 0x4E, 0x78)
STYLE_PURPLE = RGBColor(0x70, 0x30, 0xA0)


def set_run_font(run, name: str = "Arial", size: float | None = None) -> None:
    run.font.name = name
    if size is not None:
        run.font.size = Pt(size)
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), name)
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), name)


def remove_paragraph_borders(properties) -> None:
    borders = properties.find(qn("w:pBdr"))
    if borders is not None:
        properties.remove(borders)


def configure_styles(document: Document) -> None:
    normal = document.styles["Normal"]
    normal.font.name = "Arial"
    normal.font.size = Pt(11)
    normal.font.color.rgb = BLACK
    normal._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), "Arial")
    normal._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), "Arial")
    normal.paragraph_format.space_after = Pt(3)
    normal.paragraph_format.line_spacing = 1.0

    style_settings = {
        "Title": (24, 16, 12),
        "Heading 1": (16, 10, 4),
        "Heading 2": (13, 8, 3),
    }
    for style_name, (size, before, after) in style_settings.items():
        style = document.styles[style_name]
        style.font.name = "Arial"
        style.font.size = Pt(size)
        style.font.color.rgb = BLACK
        style._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), "Arial")
        style._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), "Arial")
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        remove_paragraph_borders(style._element.get_or_add_pPr())

    marker = document.styles.add_style("Template Marker", WD_STYLE_TYPE.PARAGRAPH)
    marker.font.name = "Arial"
    marker.font.size = Pt(10)
    marker.font.color.rgb = MARKER_BLUE
    marker._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), "Arial")
    marker._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), "Arial")
    marker.paragraph_format.left_indent = Inches(0.18)
    marker.paragraph_format.space_before = Pt(2)
    marker.paragraph_format.space_after = Pt(2)


def set_cell_fill(cell, color: str) -> None:
    properties = cell._tc.get_or_add_tcPr()
    shading = properties.find(qn("w:shd"))
    if shading is None:
        shading = OxmlElement("w:shd")
        properties.append(shading)
    shading.set(qn("w:fill"), color)


def set_cell_margins(cell, *, top: int = 110, start: int = 120, bottom: int = 110, end: int = 120) -> None:
    properties = cell._tc.get_or_add_tcPr()
    margins = properties.first_child_found_in("w:tcMar")
    if margins is None:
        margins = OxmlElement("w:tcMar")
        properties.append(margins)
    for side, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = margins.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            margins.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table) -> None:
    properties = table._tbl.tblPr
    borders = properties.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        properties.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), "6")
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), LIGHT_GRAY)


def keep_table_row_together(row) -> None:
    properties = row._tr.get_or_add_trPr()
    cannot_split = OxmlElement("w:cantSplit")
    properties.append(cannot_split)


def repeat_table_header(row) -> None:
    properties = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    properties.append(header)


def add_text(document: Document, text: str, *, bold_lead: str | None = None):
    paragraph = document.add_paragraph()
    if bold_lead is not None:
        lead = paragraph.add_run(bold_lead)
        lead.bold = True
        set_run_font(lead)
        text = text.removeprefix(bold_lead)
    run = paragraph.add_run(text)
    set_run_font(run)
    return paragraph


def add_field_line(document: Document, label: str, tag: str, explanation: str | None = None) -> None:
    paragraph = document.add_paragraph()
    label_run = paragraph.add_run(f"{label}: ")
    label_run.bold = True
    set_run_font(label_run)
    tag_run = paragraph.add_run(f"{{{tag}}}")
    tag_run.font.color.rgb = MARKER_BLUE
    set_run_font(tag_run)
    if explanation is not None:
        explanation_run = paragraph.add_run(f" — {explanation}")
        explanation_run.italic = True
        explanation_run.font.color.rgb = RGBColor(0x59, 0x59, 0x59)
        set_run_font(explanation_run, size=10.5)


def add_marker(document: Document, tag: str) -> None:
    paragraph = document.add_paragraph(style="Template Marker")
    paragraph.paragraph_format.keep_with_next = tag.startswith("{#")
    run = paragraph.add_run(tag)
    set_run_font(run, size=10)
    run.font.color.rgb = MARKER_BLUE


def build_document() -> bytes:
    document = Document()
    document.core_properties.title = "Навчальний приклад шаблону"
    document.core_properties.subject = "Приклади підтриманої розмітки документів"
    document.core_properties.author = "AssetLedger"
    document.core_properties.created = datetime(2026, 10, 25, tzinfo=timezone.utc)
    document.core_properties.modified = datetime(2026, 10, 25, tzinfo=timezone.utc)

    section = document.sections[0]
    section.start_type = WD_SECTION.NEW_PAGE
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.72)
    section.bottom_margin = Inches(0.72)
    section.left_margin = Inches(0.8)
    section.right_margin = Inches(0.8)

    configure_styles(document)

    title = document.add_paragraph("Навчальний приклад шаблону", style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT
    title.paragraph_format.keep_with_next = True
    remove_paragraph_borders(title._p.get_or_add_pPr())
    for run in title.runs:
        run.font.color.rgb = BLACK
        set_run_font(run, size=24)

    intro = add_text(
        document,
        "Цей Word-файл показує всю розмітку, яку застосунок підтримує для документів із шаблонів. "
        "Відкрийте оригінал, щоб побачити мітки, або сформуйте пробний документ і заповніть поля в застосунку.",
    )
    intro.paragraph_format.space_after = Pt(9)

    document.add_heading("Як користуватися прикладом", level=1)
    add_text(
        document,
        "Текст у фігурних дужках є міткою. Застосунок перетворює окрему мітку на поле, а пару міток початку й кінця — на список. "
        "Назви чутливі до пробілів і написання, тому копіюйте конструкцію повністю.",
    )
    add_text(
        document,
        "У цьому навчальному шаблоні всі значення мають спосіб заповнення «Текст». Після імпорту власного файла ви зможете прив'язати поля до дати, особи, місця, довідника або майна.",
        bold_lead="Усі значення починають як текст. ",
    )

    document.add_heading("1 Звичайні текстові поля", level=1)
    add_text(
        document,
        "Окрема мітка створює одне поле форми. Якщо та сама назва використана кілька разів, застосунок запитує значення один раз і підставляє його в усі місця.",
    )
    add_field_line(document, "Назва документа", "Назва документа")
    add_field_line(document, "Дата документа", "Дата документа", "поки що звичайний текст")
    add_field_line(document, "Відповідальна особа", "Відповідальна особа")
    add_field_line(
        document,
        "Багаторядкова примітка",
        "Багаторядкова примітка",
        "переноси рядків у введеному тексті зберігаються",
    )
    add_field_line(
        document,
        "Перелік через кому",
        "Перелік через кому",
        "простий варіант для одного текстового поля",
    )
    repeated = document.add_paragraph()
    repeated.add_run("Повторення назви нижче: ").bold = True
    repeated.add_run("{Назва документа}")
    for run in repeated.runs:
        set_run_font(run)
    repeated.runs[-1].font.color.rgb = MARKER_BLUE

    document.add_heading("1.1 Оформлення динамічних значень", level=2)
    add_text(
        document,
        "Оформлення Word застосовується і до підставлених значень. Мітку можна зробити жирною, "
        "кольоровою, курсивною, більшою, вирівняти або помістити в абзац зі стилем заголовка. "
        "Форматуйте всю мітку разом із фігурними дужками, а не лише її частину.",
    )

    styled_heading = document.add_paragraph(style="Heading 2")
    styled_heading.add_run("Заголовок із даних: ")
    styled_heading.add_run("{Назва документа}")
    for run in styled_heading.runs:
        set_run_font(run)

    bold_colored = document.add_paragraph()
    label_run = bold_colored.add_run("Жирний кольоровий текст: ")
    set_run_font(label_run)
    styled_value = bold_colored.add_run("{Назва документа}")
    styled_value.bold = True
    styled_value.font.color.rgb = STYLE_PURPLE
    set_run_font(styled_value, size=14)

    italic_right = document.add_paragraph()
    italic_right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    label_run = italic_right.add_run("Курсив праворуч: ")
    set_run_font(label_run)
    styled_value = italic_right.add_run("{Назва документа}")
    styled_value.italic = True
    set_run_font(styled_value)

    document.add_heading("2 Список в одному рядку", level=1)
    add_text(
        document,
        "Список можна вставити всередині одного абзацу. Текст між початком і кінцем повторюється для кожного рядка форми. У цьому прикладі після кожного учасника лишається крапка з комою.",
    )
    inline = document.add_paragraph()
    inline.add_run("Учасники: ").bold = True
    inline.add_run("{#Учасники в рядку}")
    inline.add_run("{Учасник}")
    inline.add_run("; ")
    inline.add_run("{/Учасники в рядку}")
    for run in inline.runs:
        set_run_font(run)
    for index in (1, 2, 4):
        inline.runs[index].font.color.rgb = MARKER_BLUE

    document.add_heading("3 Абзацний список", level=1)
    add_text(
        document,
        "Початок і кінець списку стоять в окремих абзацах. Абзац між ними повторюється повністю; він може містити кілька колонок одного рядка.",
    )
    add_marker(document, "{#Абзаци}")
    paragraph_item = document.add_paragraph()
    paragraph_item.paragraph_format.left_indent = Inches(0.22)
    paragraph_item.add_run("Абзац списку: ").bold = True
    paragraph_item.add_run("{Заголовок}")
    paragraph_item.add_run(". ")
    paragraph_item.add_run("{Опис}")
    for run in paragraph_item.runs:
        set_run_font(run)
    paragraph_item.runs[1].font.color.rgb = MARKER_BLUE
    paragraph_item.runs[3].font.color.rgb = MARKER_BLUE
    add_marker(document, "{/Абзаци}")

    document.add_heading("4 Маркований список", level=1)
    add_text(
        document,
        "Щоб отримати маркери, застосуйте у Word стиль маркованого списку до абзацу-зразка між мітками списку.",
    )
    add_marker(document, "{#Марковані пункти}")
    bullet = document.add_paragraph(style="List Bullet")
    bullet.add_run("Маркований пункт: ").bold = True
    bullet.add_run("{Пункт}")
    for run in bullet.runs:
        set_run_font(run)
    bullet.runs[-1].font.color.rgb = MARKER_BLUE
    add_marker(document, "{/Марковані пункти}")

    document.add_heading("5 Нумерований список", level=1)
    add_text(
        document,
        "Для автоматичної нумерації застосуйте у Word стиль нумерованого списку до одного абзацу-зразка. Word продовжить послідовність у сформованому файлі.",
    )
    add_marker(document, "{#Нумеровані кроки}")
    numbered = document.add_paragraph(style="List Number")
    numbered.add_run("Нумерований крок: ").bold = True
    numbered.add_run("{Крок}")
    for run in numbered.runs:
        set_run_font(run)
    numbered.runs[-1].font.color.rgb = MARKER_BLUE
    add_marker(document, "{/Нумеровані кроки}")

    document.add_heading("6 Табличний список", level=1)
    add_text(
        document,
        "Залиште заголовок таблиці й один рядок-зразок. Початок списку має бути в першій клітинці рядка, а кінець — в останній клітинці того самого рядка. Під час формування рядок повторюється.",
    )
    table = document.add_table(rows=2, cols=4)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)
    widths = (Inches(0.72), Inches(2.85), Inches(1.02), Inches(2.25))
    headers = ("Номер", "Найменування", "Кількість", "Примітка")
    for index, (cell, width, label) in enumerate(zip(table.rows[0].cells, widths, headers)):
        cell.width = width
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_fill(cell, DARK_BLUE)
        set_cell_margins(cell)
        paragraph = cell.paragraphs[0]
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER if index in (0, 2) else WD_ALIGN_PARAGRAPH.LEFT
        paragraph.paragraph_format.space_after = Pt(0)
        run = paragraph.add_run(label)
        run.bold = True
        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        set_run_font(run, size=10.5)
    repeat_table_header(table.rows[0])
    keep_table_row_together(table.rows[0])

    row = table.rows[1]
    sample_values = (
        ("{#Табличні рядки}", "{Номер}"),
        ("", "{Найменування}"),
        ("", "{Кількість}"),
        ("", "{Примітка}", "{/Табличні рядки}"),
    )
    for index, (cell, width, values) in enumerate(zip(row.cells, widths, sample_values)):
        cell.width = width
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_fill(cell, LIGHT_BLUE)
        set_cell_margins(cell)
        paragraph = cell.paragraphs[0]
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER if index in (0, 2) else WD_ALIGN_PARAGRAPH.LEFT
        paragraph.paragraph_format.space_after = Pt(0)
        for value in values:
            if value:
                run = paragraph.add_run(value)
                run.font.color.rgb = MARKER_BLUE
                set_run_font(run, size=10.5)
    keep_table_row_together(row)

    document.add_heading("7 Порожні значення", level=1)
    add_text(
        document,
        "Порожнє звичайне поле залишає порожнє місце. Порожній список прибирає рядок-зразок або повторюваний абзац. Це не блокує формування файла: перевірте результат і за потреби допишіть значення вручну у Word.",
    )

    document.add_heading("8 Швидка перевірка", level=1)
    add_text(
        document,
        "Відкрийте цей шаблон у застосунку, оберіть «Сформувати», заповніть кілька звичайних полів і додайте щонайменше два рядки до кожного списку. Потім відкрийте сформований DOCX і порівняйте його з мітками в оригіналі.",
    )
    add_text(
        document,
        "Для власного шаблону скопіюйте потрібну конструкцію, перейменуйте мітки й збережіть потрібне оформлення.",
        bold_lead="Далі. ",
    )

    stream = io.BytesIO()
    document.save(stream)
    return normalize_docx(stream.getvalue())


def normalize_docx(source: bytes) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(source), "r") as input_zip:
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as output_zip:
            for name in sorted(input_zip.namelist()):
                original = input_zip.getinfo(name)
                info = zipfile.ZipInfo(name, date_time=FIXED_ZIP_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = original.external_attr
                info.create_system = original.create_system
                output_zip.writestr(info, input_zip.read(name))
    return output.getvalue()


def write_typescript_module(document_bytes: bytes) -> None:
    encoded = base64.b64encode(document_bytes).decode("ascii")
    chunks = [encoded[index : index + 100] for index in range(0, len(encoded), 100)]
    lines = "\n".join(f"  '{chunk}'" + (" +" if index < len(chunks) - 1 else ";") for index, chunk in enumerate(chunks))
    source = f"""import {{ Buffer }} from 'node:buffer';

const builtInExampleTemplateBase64 =
{lines}

/** Returns a fresh copy of the reviewed DOCX bytes embedded in the packaged main bundle. */
export function builtInExampleTemplateBytes(): Uint8Array {{
  return new Uint8Array(Buffer.from(builtInExampleTemplateBase64, 'base64'));
}}
"""
    BYTES_MODULE_PATH.write_text(source, encoding="utf-8")


def main() -> None:
    DOCX_PATH.parent.mkdir(parents=True, exist_ok=True)
    BYTES_MODULE_PATH.parent.mkdir(parents=True, exist_ok=True)
    document_bytes = build_document()
    DOCX_PATH.write_bytes(document_bytes)
    write_typescript_module(document_bytes)
    print(f"Wrote {DOCX_PATH.relative_to(REPOSITORY_ROOT)} ({len(document_bytes)} bytes)")
    print(f"Wrote {BYTES_MODULE_PATH.relative_to(REPOSITORY_ROOT)}")


if __name__ == "__main__":
    main()
