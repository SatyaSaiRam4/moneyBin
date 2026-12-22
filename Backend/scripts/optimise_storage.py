"""Shrink what the app keeps in the Supabase FREE database (500 MB). DRY RUN by default: prints what it would do.

    python scripts/optimise_storage.py                      # dry run: sizes + what would be pruned / compacted
    python scripts/optimise_storage.py --recompress         # dry run incl. receipt photos (decrypts each, slow-ish)
    python scripts/optimise_storage.py --apply              # prune old resolved alerts / expired Maya proposals,
                                                            # drop JSON nulls from captured-payment payloads
    python scripts/optimise_storage.py --recompress --apply # also shrink oversize receipt photos + add thumbnails

Never deletes money data, people, receipts or voice notes. Pruned: resolved one-shot notifications older than
--keep-days (default 90; reminders that could re-appear are kept) and Maya proposals that expired unanswered
(or were decided more than 90 days ago). Safe to run again. On Render: open the service's Shell, `cd Backend`
and run it. Afterwards run VACUUM (see docs/OPTIMISATION.md) so Postgres reuses the freed space.
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _mb(n: int) -> str:
    return f"{n / (1024 * 1024):.2f} MB"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="really change rows (without it nothing changes)")
    ap.add_argument("--recompress", action="store_true", help="also shrink receipt photos and add thumbnails")
    ap.add_argument("--keep-days", type=int, default=90, help="keep resolved notifications this many days")
    ap.add_argument("--json", action="store_true", help="print the report as JSON")
    args = ap.parse_args(argv)
    if args.keep_days < 7:
        ap.error("--keep-days must be at least 7")
    from connections import SessionLocal  # noqa: E402
    from app.services import maintenance  # noqa: E402

    with SessionLocal() as db:
        sizes = maintenance.table_sizes(db)
        report = maintenance.run(db, apply=args.apply, recompress=args.recompress, keep_days=args.keep_days)
        if not args.apply:
            db.rollback()
    out = {"report": report.as_dict(), "largest_tables": sizes}
    if args.json:
        print(json.dumps(out, indent=2))
        return 0
    verb = "removed" if args.apply else "would remove"
    print("Largest tables:")
    for t in sizes[:10]:
        print(f"  {t['table']:<28} {_mb(t['total_bytes']):>10}  (~{t['approx_rows']} rows)")
    print(f"Notifications {verb}: {report.notifications}")
    print(f"Maya proposals {verb}: {report.maya_actions}")
    print(f"Captured-payment payloads {'compacted' if args.apply else 'to compact'}: {report.event_payloads} "
          f"(~{report.event_payload_bytes_saved} bytes)")
    if args.recompress:
        print(f"Receipt photos {'shrunk' if args.apply else 'to shrink'}: {report.attachments_recompressed} "
              f"({_mb(report.attachment_bytes_before)} -> {_mb(report.attachment_bytes_after)}); "
              f"thumbnails {'added' if args.apply else 'to add'}: {report.thumbnails_added}")
        for e in report.errors:
            print(f"  could not read {e} (left as it is)")
    if not args.apply:
        print("Dry run: nothing changed. Add --apply to do it.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
