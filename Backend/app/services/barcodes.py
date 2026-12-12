"""Retail barcode validation (EAN-13, EAN-8, UPC-A, UPC-E, GTIN-14). Mirrored in the app
(``src/utils/barcode.ts``) and the Android scanner (``ScanLogic.kt``).

``normalize_gtin`` returns the code used as the product key: EAN-8 stays 8 digits, UPC-A / UPC-E become
the equivalent GTIN-13 (leading 0), GTIN-14 with a leading 0 becomes GTIN-13. Anything else (bad check
digit, letters, Code 128 text, QR payloads) returns None and is never sent to a product database.
"""

from __future__ import annotations

import re
from typing import Optional

_DIGITS = re.compile(r"^[0-9]+$")


def check_digit_ok(code: str) -> bool:
    """GS1 mod-10 check digit for 8/12/13/14-digit codes."""
    if not _DIGITS.match(code or "") or len(code) not in (8, 12, 13, 14):
        return False
    body, check = code[:-1], int(code[-1])
    total = 0
    # weights alternate 3,1,3,... starting from the digit next to the check digit
    for i, ch in enumerate(reversed(body)):
        total += int(ch) * (3 if i % 2 == 0 else 1)
    return (10 - total % 10) % 10 == check


def expand_upce(code: str) -> Optional[str]:
    """8-digit UPC-E (number system 0/1 + 6 digits + check) -> 12-digit UPC-A, or None."""
    if not _DIGITS.match(code or "") or len(code) != 8 or code[0] not in "01":
        return None
    ns, d, check = code[0], code[1:7], code[7]
    last = d[5]
    if last in "012":
        body = d[0:2] + last + "0000" + d[2:5]
    elif last == "3":
        body = d[0:3] + "00000" + d[3:5]
    elif last == "4":
        body = d[0:4] + "00000" + d[4]
    else:
        body = d[0:5] + "0000" + last
    upca = ns + body + check
    return upca if check_digit_ok(upca) else None


def normalize_gtin(code: str, fmt: Optional[str] = None) -> Optional[str]:
    code = (code or "").strip().replace(" ", "")
    if not _DIGITS.match(code):
        return None
    n = len(code)
    if n == 8:
        if fmt == "upc_e":
            upca = expand_upce(code)
            return "0" + upca if upca else None
        if check_digit_ok(code):
            return code
        if fmt is None:
            upca = expand_upce(code)
            return "0" + upca if upca else None
        return None
    if n == 12:
        return "0" + code if check_digit_ok(code) else None
    if n == 13:
        return code if check_digit_ok(code) else None
    if n == 14:
        if not check_digit_ok(code):
            return None
        return code[1:] if code[0] == "0" else code
    return None
