"""Run bounded, reproducible health samples in CI without editing source catalogs."""
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))


def stable_sample(items, limit):
    if len(items) <= limit:
        return items
    if limit <= 1:
        return [items[0]]
    # Evenly spaced deterministic picks across the sorted/source catalog.
    indexes = [round(i * (len(items) - 1) / (limit - 1)) for i in range(limit)]
    return [items[index] for index in indexes]


def annotate_report(path, source_count, checked_count, limit, kind):
    report = json.loads(path.read_text(encoding="utf-8"))
    report["catalog_item_count"] = source_count
    report["checked_count"] = checked_count
    report["sample_limit"] = limit
    report["sampled"] = checked_count < source_count
    report["sample_method"] = "deterministic evenly-spaced sample"
    report["policy"] = (
        "Bounded diagnostic sample only; source catalog and stream URLs are never "
        "modified. A sample is not a full-catalog availability guarantee."
    )
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_channels():
    import check_streams

    limit = max(1, int(os.environ.get("AIO_CHANNEL_HEALTH_SAMPLE", "100")))
    sample = check_streams.collect_sample()
    selected = stable_sample(sample, limit)
    check_streams.collect_sample = lambda: selected
    check_streams.main()
    annotate_report(check_streams.REPORT, len(sample), len(selected), limit, "channels")


def run_cameras():
    import check_cameras

    limit = max(1, int(os.environ.get("AIO_CAMERA_HEALTH_SAMPLE", "250")))
    catalog = json.loads(check_cameras.CATALOG.read_text(encoding="utf-8"))
    cameras = catalog["cameras"]
    selected = stable_sample(cameras, limit)
    catalog["cameras"] = selected
    catalog["total_cameras"] = len(selected)

    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", suffix=".json", delete=False) as temp:
        json.dump(catalog, temp, ensure_ascii=False)
        temp_path = Path(temp.name)
    try:
        check_cameras.CATALOG = temp_path
        check_cameras.main()
    finally:
        temp_path.unlink(missing_ok=True)
    annotate_report(check_cameras.REPORT, len(cameras), len(selected), limit, "cameras")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in {"channels", "cameras"}:
        raise SystemExit("Usage: python scripts/run_health_sample.py channels|cameras")
    if sys.argv[1] == "channels":
        run_channels()
    else:
        run_cameras()

# CI invokes this bounded runner; source checker modules remain reusable for manual full scans.
