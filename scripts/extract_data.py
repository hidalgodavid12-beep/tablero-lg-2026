from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tablero-lg-2026.xlsx"
OUTPUT = ROOT / "web" / "data.json"
OUTPUT_JS = ROOT / "web" / "data.js"

MONTH_SHEETS = [
    "ENERO",
    "FEBRERO",
    "MARZO",
    "ABRIL",
    "MAYO",
    "JUNIO",
    "JULIO",
    "AGOSTO",
    "SEPTIEMBRE",
    "OCTUBRE",
    "NOVIEMBRE",
    "DICIEMBRE",
]

MONTH_NUMBERS = {name: idx + 1 for idx, name in enumerate(MONTH_SHEETS)}


def clean(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        value = value.strip()
        if value in {"#DIV/0!", "#REF!", "#VALUE!", "#N/A", "#NAME?"}:
            return None
        return value
    return value


def number(value: Any) -> float | None:
    value = clean(value)
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


def text(value: Any) -> str | None:
    value = clean(value)
    if value is None:
        return None
    return str(value)


def extract_daily_rows(wb) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for sheet_name in MONTH_SHEETS:
        ws = wb[sheet_name]
        current_date = None
        for row in ws.iter_rows(min_row=2, values_only=True):
            if isinstance(row[0], datetime):
                current_date = row[0].date().isoformat()
            category = text(row[1])
            if not current_date or not category:
                continue
            propano_kg = number(row[2])
            butano_kg = number(row[4])
            granel_kg = number(row[6])
            total_kg = number(row[8])
            revenue = number(row[10])
            has_data = any(v not in (None, 0) for v in [propano_kg, butano_kg, granel_kg, total_kg, revenue])
            if not has_data:
                continue
            rows.append(
                {
                    "date": current_date,
                    "month": sheet_name.title(),
                    "monthNumber": MONTH_NUMBERS[sheet_name],
                    "category": category,
                    "propanoKg": propano_kg,
                    "propanoPrice": number(row[3]),
                    "butanoKg": butano_kg,
                    "butanoPrice": number(row[5]),
                    "granelKg": granel_kg,
                    "granelPrice": number(row[7]),
                    "totalKg": total_kg,
                    "avgPrice": number(row[9]),
                    "revenue": revenue,
                    "netRevenue": number(row[12]),
                    "margin": number(row[13]),
                    "isTotal": category.upper().startswith("TOTAL"),
                }
            )
    return rows


def extract_summary_sheet(wb, sheet_name: str) -> list[dict[str, Any]]:
    ws = wb[sheet_name]
    blocks = [
        ("Env. Propano", 2),
        ("Env. Butano", 7),
        ("Granel", 12),
        ("Total", 17),
    ]
    items: list[dict[str, Any]] = []
    for product, start in blocks:
        for r in range(3, 15):
            month = text(ws.cell(r, start).value)
            if not month:
                continue
            current = number(ws.cell(r, start + 2).value)
            previous = number(ws.cell(r, start + 1).value)
            if current is None and previous is None:
                continue
            items.append(
                {
                    "source": sheet_name,
                    "product": product,
                    "month": month.title(),
                    "monthNumber": MONTH_NUMBERS.get(month.upper(), r - 2),
                    "previous": previous,
                    "current": current,
                    "delta": number(ws.cell(r, start + 3).value),
                    "variation": number(ws.cell(r, start + 4).value),
                }
            )
    return items


def extract_contribution(wb) -> list[dict[str, Any]]:
    ws = wb["CONTRIBUCION MARGINAL"]
    sections = [(2, "Butano"), (9, "Propano envasado"), (15, "Granel")]
    rows: list[dict[str, Any]] = []
    for start, product in sections:
        months = [text(ws.cell(start, c).value) for c in range(3, 15)]
        for r in range(start + 1, start + 5):
            label = text(ws.cell(r, 2).value)
            if not label:
                continue
            for idx, month in enumerate(months, start=3):
                value = number(ws.cell(r, idx).value)
                if month and value is not None:
                    rows.append(
                        {
                            "product": product,
                            "serie": label,
                            "month": month.title(),
                            "monthNumber": MONTH_NUMBERS.get(month.upper(), idx - 2),
                            "value": value,
                        }
                    )
    return rows


def extract_prices(wb) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    sale_rows = {
        30: "Propano envasado",
        31: "Butano",
        32: "Granel",
    }
    purchase_rows = {
        24: ("PPE Propano", ["Propano envasado", "Granel"]),
        25: ("PPE Butano", ["Butano"]),
    }
    for sheet_name in MONTH_SHEETS:
        ws = wb[sheet_name]
        for row_num, product in sale_rows.items():
            value = number(ws.cell(row_num, 15).value)
            price = number(ws.cell(row_num, 17).value)
            variation = number(ws.cell(row_num, 18).value)
            if value is None:
                continue
            rows.append(
                {
                    "product": product,
                    "metric": "Suba $ por Tn",
                    "month": sheet_name.title(),
                    "monthNumber": MONTH_NUMBERS[sheet_name],
                    "value": value,
                    "price": price,
                    "variation": variation,
                }
            )
        for row_num, (ppe_label, products) in purchase_rows.items():
            previous = number(ws.cell(row_num, 17).value)
            current = number(ws.cell(row_num, 18).value)
            value = number(ws.cell(row_num, 19).value)
            variation = number(ws.cell(row_num, 20).value)
            if value is None:
                continue
            for product in products:
                rows.append(
                    {
                        "product": product,
                        "metric": "PPE compra",
                        "ppe": ppe_label,
                        "month": sheet_name.title(),
                        "monthNumber": MONTH_NUMBERS[sheet_name],
                        "previous": previous,
                        "price": current,
                        "value": value,
                        "variation": variation,
                    }
                )
    return rows


def main() -> None:
    wb = load_workbook(SOURCE, data_only=True, read_only=True)
    payload = {
        "meta": {
            "source": SOURCE.name,
            "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "sheets": wb.sheetnames,
        },
        "dailyRows": extract_daily_rows(wb),
        "summary": extract_summary_sheet(wb, "GENERAL"),
        "summaryWithEnergy": extract_summary_sheet(wb, "General con Energía"),
        "contribution": extract_contribution(wb),
        "prices": extract_prices(wb),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    data_text = json.dumps(payload, ensure_ascii=False, indent=2)
    OUTPUT.write_text(data_text, encoding="utf-8")
    OUTPUT_JS.write_text(f"window.APP_DATA = {data_text};\n", encoding="utf-8")
    print(f"Wrote {OUTPUT} with {len(payload['dailyRows'])} daily rows")


if __name__ == "__main__":
    main()
