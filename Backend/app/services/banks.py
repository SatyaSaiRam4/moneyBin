"""Bank codes used by device-side SMS capture (see moneybin/android/.../capture/BankPatterns.kt).

Extensible: add a code here and in the Android header table.
"""

from __future__ import annotations

from typing import Optional

BANK_NAMES: dict[str, str] = {
    "UNION": "Union Bank of India",
    "SBI": "State Bank of India",
    "HDFC": "HDFC Bank",
    "ICICI": "ICICI Bank",
    "AXIS": "Axis Bank",
    "CANARA": "Canara Bank",
    "BOB": "Bank of Baroda",
    "KOTAK": "Kotak Mahindra Bank",
    "PNB": "Punjab National Bank",
    "IDFC": "IDFC FIRST Bank",
    "FEDERAL": "Federal Bank",
    "YES": "Yes Bank",
    "INDUSIND": "IndusInd Bank",
    "PAYTM": "Paytm Payments Bank",
    "PHONEPE": "PhonePe",
    "BHIM": "BHIM UPI",
}


def normalize_code(code: Optional[str]) -> Optional[str]:
    if not code:
        return None
    c = "".join(ch for ch in code.upper() if ch.isalnum())
    return c[:20] or None


def bank_name(code: Optional[str], fallback: Optional[str] = None) -> Optional[str]:
    if code and code in BANK_NAMES:
        return BANK_NAMES[code]
    return fallback or code
