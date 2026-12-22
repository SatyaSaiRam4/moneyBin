"""Fold already-saved duplicate captured payments (same payment seen by SMS + e-mail + PhonePe/GPay/Paytm...) into one.

    python scripts/merge_duplicate_events.py --owner <profile-uuid>             # dry run (default): prints the plan
    python scripts/merge_duplicate_events.py --owner <profile-uuid> --apply     # really merge

Non-destructive: the copy is marked merged_into_id (exactly like the app's "merge" button), its sources move to the
surviving payment, no row is deleted, and "these are different" can undo it. Safe to run again (idempotent).
On Render: open the service's Shell, `cd Backend` and run the command above.
"""

import argparse
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--owner", required=True, type=uuid.UUID, help="the profile (owner) uuid")
    ap.add_argument("--dry-run", action="store_true", help="only print the plan (this is the default)")
    ap.add_argument("--apply", action="store_true", help="really merge (without it nothing changes)")
    args = ap.parse_args(argv)
    if args.apply and args.dry_run:
        ap.error("--apply and --dry-run exclude each other")
    from connections import SessionLocal  # noqa: E402
    from app.services import late_merge  # noqa: E402

    with SessionLocal() as db:
        plans = late_merge.merge_all(db, args.owner, dry_run=not args.apply)
        if args.apply:
            db.commit()
    for p in plans:
        print(f"{'merged' if args.apply else 'would merge'} {p.merged_id} into {p.keep_id} "
              f"({p.reason}, {p.direction} {p.amount_paise} paise)")
    print(f"{len(plans)} duplicate(s) {'merged' if args.apply else 'found (dry run, nothing changed)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
