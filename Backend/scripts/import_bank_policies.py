"""Validate and import a bank SMS-alert policy file as a new policy-set version.

    cd Backend
    python scripts/import_bank_policies.py                       # the bundled app/data/moneytrack_bank_sms_coverage.json
    python scripts/import_bank_policies.py path/to/file.json --expect-count 124
    python scripts/import_bank_policies.py path/to/file.json --dry-run     # validate only, touch nothing

The schema is documented in ``app/services/bank_policy.py``. Nothing is guessed: any invalid row stops the import
and nothing is written. Unchanged content publishes no new version. Phones pick up a new version through
``GET /v1/banks/policy?since_version=`` without a new APK. To ship it as the offline copy too, save the file as
``Backend/app/data/moneytrack_bank_sms_coverage.json`` (the app's bundled JSON is ``moneybin/src/assets/bankPolicies.json``,
refreshed with ``python scripts/export_bank_policies_asset.py``).

On Render: open the service Shell and run the first form with DATABASE_URL already set in the environment.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path", nargs="?", default=None)
    ap.add_argument("--expect-count", type=int, default=None, help="fail unless the file has exactly this many banks")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--note", default=None, help="short note stored with the new version")
    args = ap.parse_args(argv)

    from app.services import bank_policy as bp

    path = args.path or bp.DATA_FILE
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    banks, errors = bp.validate_set(data)
    if args.expect_count is not None and len(banks) != args.expect_count:
        errors.append(f"expected {args.expect_count} banks, the file has {len(banks)}")
    if errors:
        print(f"{len(errors)} problem(s) in {path}; nothing was imported:")
        for e in errors[:50]:
            print("  -", e)
        return 1
    by_status: dict[str, int] = {}
    for b in banks:
        by_status[b["status"]] = by_status.get(b["status"], 0) + 1
    print(f"{path}: {len(banks)} banks valid {by_status}")
    if args.dry_run:
        return 0
    from connections import SessionLocal

    db = SessionLocal()
    try:
        before = bp.current_version(db)
        version = bp.publish(db, banks, args.note or f"import {os.path.basename(path)}")
        db.commit()
    finally:
        db.close()
    print(f"policy set version {version}" + (" (unchanged)" if version == before else " published"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
