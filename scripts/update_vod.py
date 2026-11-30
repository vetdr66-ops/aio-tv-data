import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "vod" / "catalog.json"
API_KEY = os.environ.get("TMDB_API_KEY", "").strip()
BASE = "https://api.themoviedb.org/3"
METADATA_FIELDS = (
    "title",
    "overview",
    "release_date",
    "rating",
    "poster",
    "backdrop",
    "watch_providers",
    "metadata_source",
)


def request(path, params=None):
    query = dict(params or {})
    query["api_key"] = API_KEY
    url = BASE + path + "?" + urllib.parse.urlencode(query)
    req = urllib.request.Request(url, headers={"User-Agent": "AIO_TV-VOD-Catalog/1.0"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))


def providers(media_type, tmdb_id):
    empty = {
        "country": "EG",
        "link": None,
        "flatrate": [],
        "rent": [],
        "buy": [],
        "free": [],
        "ads": [],
    }
    try:
        data = request(f"/{media_type}/{tmdb_id}/watch/providers")
        region = data.get("results", {}).get("EG", {})
        return {
            "country": "EG",
            "link": region.get("link"),
            "flatrate": [p.get("provider_name") for p in region.get("flatrate", [])],
            "rent": [p.get("provider_name") for p in region.get("rent", [])],
            "buy": [p.get("provider_name") for p in region.get("buy", [])],
            "free": [p.get("provider_name") for p in region.get("free", [])],
            "ads": [p.get("provider_name") for p in region.get("ads", [])],
        }
    except Exception as exc:
        print(f"Provider lookup skipped for {media_type}/{tmdb_id}: {exc}")
        return empty


def collect(media_type):
    endpoint = "movie" if media_type == "movie" else "tv"
    result = request(
        f"/{endpoint}/popular",
        {"language": "ar", "region": "EG", "page": 1},
    )
    records = []
    for item in result.get("results", [])[:25]:
        tmdb_id = item.get("id")
        if not tmdb_id:
            continue
        name = item.get("title") if media_type == "movie" else item.get("name")
        date = item.get("release_date") if media_type == "movie" else item.get("first_air_date")
        if not name:
            continue
        records.append({
            "id": tmdb_id,
            "tmdb_id": tmdb_id,
            "type": "movie" if media_type == "movie" else "series",
            "title": name,
            "overview": item.get("overview") or "",
            "release_date": date or "",
            "rating": item.get("vote_average"),
            "poster": (
                "https://image.tmdb.org/t/p/w500" + item["poster_path"]
                if item.get("poster_path") else None
            ),
            "backdrop": (
                "https://image.tmdb.org/t/p/w1280" + item["backdrop_path"]
                if item.get("backdrop_path") else None
            ),
            "watch_providers": providers(endpoint, tmdb_id),
            "metadata_source": "TMDB",
        })
    if not records:
        raise RuntimeError(f"TMDB returned no {media_type} records; refusing to update catalog")
    return records


def stable_tmdb_id(record):
    value = record.get("tmdb_id")
    if value is None:
        value = record.get("id")
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.isdigit():
        return int(value)
    if isinstance(value, str) and value.startswith("tmdb-"):
        tail = value.rsplit("-", 1)[-1]
        if tail.isdigit():
            return int(tail)
    return None


def merge_records(existing, fresh, media_type):
    records = list(existing)
    positions = {}
    deduplicated = []
    seen_records = {}
    for index, record in enumerate(records):
        if not isinstance(record, dict):
            raise ValueError(f"Invalid existing {media_type} entry at index {index}")
        key = stable_tmdb_id(record)
        if key is not None and key in seen_records:
            if seen_records[key] == record:
                print(f"Removed exact duplicate {media_type} TMDB id {key}")
                continue
            raise ValueError(f"Conflicting duplicate {media_type} TMDB id {key}; refusing to overwrite")
        deduplicated.append(record)
        if key is not None:
            seen_records[key] = record
            positions[key] = len(deduplicated) - 1
    records = deduplicated

    for incoming in fresh:
        key = stable_tmdb_id(incoming)
        if key in positions:
            target = records[positions[key]]
            for field in METADATA_FIELDS:
                target[field] = incoming.get(field)
            target.setdefault("tmdb_id", key)
            target.setdefault("type", media_type)
        else:
            records.append(incoming)
            positions[key] = len(records) - 1
    return records


def main():
    if not API_KEY:
        print("TMDB_API_KEY is not configured; catalog left unchanged.")
        return

    if not CATALOG.is_file():
        raise FileNotFoundError(f"Catalog not found: {CATALOG}")
    payload = json.loads(CATALOG.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("VOD catalog root must be a JSON object")

    movies = payload.get("movies")
    series = payload.get("series")
    if not isinstance(movies, list) or not isinstance(series, list):
        raise ValueError("Catalog must contain existing movies and series arrays")

    fresh_movies = collect("movie")
    fresh_series = collect("tv")
    payload["movies"] = merge_records(movies, fresh_movies, "movie")
    payload["series"] = merge_records(series, fresh_series, "series")
    payload["updatedAt"] = datetime.now(timezone.utc).isoformat()
    payload.setdefault("region", "EG")
    payload.setdefault("metadataSource", "TMDB")

    temp = CATALOG.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(CATALOG)
    print(
        "Safely refreshed metadata; preserved existing entries and custom fields. "
        f"Movies: {len(movies)} -> {len(payload['movies'])}; "
        f"series: {len(series)} -> {len(payload['series'])}."
    )


if __name__ == "__main__":
    main()
