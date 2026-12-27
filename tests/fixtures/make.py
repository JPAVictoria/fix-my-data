"""Rebuild tests/fixtures/products.xlsx (needs openpyxl)."""
import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

book = Workbook()
sheet = book.active
sheet.title = "Products"
sheet.append(["name", "code", "unit", "added", "price", "double"])
names = ["Biscoff Cookie", "Vanila Syrup", "Jalape\u00f1o & <Lime>", "Oat Milk", "Oat Milk"]
for i, name in enumerate(names, start=2):
    sheet.append([name, 123, "pcs", datetime.date(2026, 1, i), 1.5 * i, f"=E{i}*2"])
    sheet[f"B{i}"].number_format = "00000"
sheet["A2"].font = Font(bold=True, color="FF0000")
sheet["A3"].fill = PatternFill("solid", fgColor="FFFF00")
sheet.column_dimensions["A"].width = 41
sheet.auto_filter.ref = "A1:F6"
sheet.freeze_panes = "A2"
rule = DataValidation(type="list", formula1='"pcs,piece"', allow_blank=True)
rule.add("C2:C100")
sheet.add_data_validation(rule)
book.create_sheet("Notes")["A1"] = "keep me"
book.save(Path(__file__).with_name("products.xlsx"))
