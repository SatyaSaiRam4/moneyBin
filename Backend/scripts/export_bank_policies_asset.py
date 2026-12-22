"""Write the app's offline copy (moneybin/src/assets/bankPolicies.json) from the backend's bundled policy file.

    cd Backend && python scripts/export_bank_policies_asset.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

from app.services import bank_policy as bp  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "moneybin", "src", "assets", "bankPolicies.json")


def main() -> None:
    data = bp.load_bundled()
    banks, errors = bp.validate_set(data)
    assert not errors, errors
    out = {"version": 1, "banks": [{
        "id": b["bank_id"], "name": b["name"], "short_names": b["short_names"], "kind": b["kind"],
        "products": b["products"], "out_threshold_paise": b["out_threshold_paise"],
        "in_threshold_paise": b["in_threshold_paise"],
        "effective_date": b["effective_date"].isoformat() if b["effective_date"] else None,
        "status": b["status"], "source_note": b["source_note"]} for b in banks]}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(f"wrote {OUT} ({len(banks)} banks)")


if __name__ == "__main__":
    main()
