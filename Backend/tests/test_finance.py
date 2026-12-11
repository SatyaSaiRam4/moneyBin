from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional

import pytest

from app.routers.exports import mask_upi
from app.services import csv_import, finance


@dataclass
class T:
    amount_paise: int
    direction: str
    kind: str
    status: str = "success"
    merged_into_id: Optional[str] = None


def test_sagar_person_totals():
    txs = [
        T(500000, "out", "loan_given"),
        T(200000, "out", "expense"),
        T(300000, "in", "repayment_received"),
        T(150000, "out", "gift_given"),
        T(300000, "in", "gift_received"),
    ]
    t = finance.person_totals(txs)
    assert t.total_sent_paise == 850000
    assert t.total_received_paise == 600000
    assert t.net_outgoing_paise == 250000
    assert t.transaction_count == 5


def test_failed_pending_merged_excluded():
    txs = [T(100, "out", "expense", "failed"), T(200, "out", "expense", "pending"),
           T(300, "out", "expense", merged_into_id="x"), T(400, "out", "expense")]
    assert finance.total_expense(txs) == 400
    assert finance.person_totals(txs).total_sent_paise == 400


def test_expense_and_income_classification():
    out_kinds = {k: finance.expense_contribution(T(100, "out", k)) for k in (
        "expense", "purchase", "shared_expense", "gift_given", "fee", "unclassified",
        "self_transfer", "loan_given", "loan_taken", "repayment_made", "investment", "card_payment")}
    assert {k for k, v in out_kinds.items() if v} == {
        "expense", "purchase", "shared_expense", "gift_given", "fee", "unclassified"}
    in_kinds = {k: finance.income_contribution(T(100, "in", k)) for k in (
        "income", "gift_received", "unclassified", "repayment_received", "loan_taken", "self_transfer", "refund")}
    assert {k for k, v in in_kinds.items() if v} == {"income", "gift_received", "unclassified"}
    # refunds reduce expense
    assert finance.total_expense([T(1000, "out", "purchase"), T(300, "in", "refund")]) == 700


def test_self_transfer_not_spending():
    assert finance.total_expense([T(100000, "out", "self_transfer")]) == 0
    assert finance.total_income([T(100000, "in", "self_transfer")]) == 0


def test_fifo_allocation_and_excess():
    assert finance.fifo_allocate([("a", 1000), ("b", 500)], 1200) == [("a", 1000), ("b", 200)]
    assert finance.fifo_allocate([("a", 1000)], 3000) == [("a", 1000)]
    assert finance.fifo_allocate([], 100) == []
    assert finance.obligation_outstanding(5000, 3000) == 2000
    assert finance.obligation_outstanding(5000, 3000, 2000) == 0
    assert finance.next_obligation_state("open", 0) == "settled"
    assert finance.next_obligation_state("settled", 10) == "open"
    assert finance.next_obligation_state("written_off", 10) == "written_off"


def test_safe_to_spend_division_by_zero_and_floor():
    assert finance.safe_daily_paise(100000, 0, 0, 0, 0, 0) == 100000
    assert finance.safe_daily_paise(100000, 20000, 10000, 5000, 5000, 3) == 20000
    assert finance.safe_daily_paise(1000, 5000, 0, 0, 0, 10) == 0
    assert finance.safe_daily_paise(1000, 0, 0, 0, 0, 3) == 333


def test_remaining_days_and_month_bounds_ist():
    assert finance.remaining_days_in_month(date(2026, 12, 11)) == 21
    assert finance.remaining_days_in_month(date(2026, 2, 28)) == 1
    start, end = finance.month_bounds(2026, 12)
    assert start == datetime(2026, 11, 30, 18, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 31, 18, 30, tzinfo=timezone.utc)
    # 23:00 UTC on Nov 30 is Dec 1 in India
    assert finance.today_ist(datetime(2026, 11, 30, 23, 0, tzinfo=timezone.utc)) == date(2026, 12, 1)


@pytest.mark.parametrize("raw,expected", [
    ("1,23,456.78", 12345678), ("500", 50000), ("₹ 2,000.50", 200050), ("0.01", 1), ("10.5", 1050),
])
def test_indian_amounts_to_paise(raw, expected):
    assert csv_import.to_paise(abs(csv_import.parse_amount(raw))) == expected


def test_amount_edge_cases():
    assert csv_import.parse_amount("") is None
    assert csv_import.parse_amount("(200.00)") == Decimal("-200.00")
    assert csv_import.parse_amount("500 Dr") == Decimal("-500")
    with pytest.raises(ValueError):
        csv_import.to_paise(Decimal("1.234"))
    with pytest.raises(ValueError):
        csv_import.parse_amount("abc")


@pytest.mark.parametrize("raw", ["05/12/2026", "05-12-2026", "05/12/26", "2026-12-05", "05-Dec-2026"])
def test_date_formats(raw):
    assert csv_import.parse_date(raw) == date(2026, 12, 5)


def test_parse_hdfc_style_csv_with_preamble():
    content = (
        "HDFC BANK Ltd.\nAccount No: XXXX1234\n\n"
        "Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance\n"
        "01/12/26,UPI-SAGAR-sagar@okaxis,000012345678,01/12/26,\"5,000.00\",,\"1,00,000.00\"\n"
        "05/12/26,UPI-SAGAR,000012345679,05/12/26,,\"3,000.00\",\"1,03,000.00\"\n"
        "bad,row,,,,,\n"
    ).encode()
    rows = csv_import.parse_csv(content)
    assert [r.amount_paise for r in rows[:2]] == [500000, 300000]
    assert [r.direction for r in rows[:2]] == ["out", "in"]
    assert rows[0].reference == "000012345678"
    assert rows[0].occurred_on == date(2026, 12, 1)
    assert rows[2].error


def test_parse_amount_column_with_type():
    content = b"Txn Date,Description,Amount,Dr/Cr,Ref No\n2026-12-03,Coffee,250.00,DR,R1\n2026-12-04,Salary,\"1,00,000\",CR,R2\n"
    rows = csv_import.parse_csv(content)
    assert [(r.direction, r.amount_paise) for r in rows] == [("out", 25000), ("in", 10000000)]


def test_mask_upi():
    assert mask_upi("paid to sagar123@okaxis") == "paid to sa****@okaxis"
    assert mask_upi(None) is None
