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


def request(path, params=None):
    query = dict(params or {})
    query["api_key"] = API_KEY
    url = BASE + path + "?" + urllib.parse.urlencode(query)
    req = urllib.request.Request(url, headers={"User-Agent": "AIO_TV-VOD-Catalog/1.0"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))


def providers(media_type, tmdb_id):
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
        return {"country": "EG", "link": None, "flatrate": [], "rent": [], "buy": [], "free": [], "ads": []}


def collect(media_type):
    endpoint = "movie" if media_type == "movie" else "tv"
    result = request(f"/{endpoint}/popular", {"language": "ar", "region": "EG", "page": 1})
    records = []
    for item in result.get("results", [])[:25]:
        tmdb_id = item.get("id")
        if not tmdb_id:
            continue
        name = item.get("title") if media_type == "movie" else item.get("name")
        date = item.get("release_date") if media_type == "movie" else item.get("first_air_date")
        records.append({
            "id": f"tmdb-{media_type}-{tmdb_id}",
            "tmdb_id": tmdb_id,
            "type": "movie" if media_type == "movie" else "series",
            "title": name or "",
            "overview": item.get("overview") or "",
            "release_date": date or "",
            "rating": item.get("vote_average"),
            "poster": ("https://image.tmdb.org/t/p/w500" + item["poster_path"]) if item.get("poster_path") else None,
            "backdrop": ("https://image.tmdb.org/t/p/w1280" + item["backdrop_path"]) if item.get("backdrop_path") else None,
            "watch_providers": providers(endpoint, tmdb_id),
            "metadata_source": "TMDB",
        })
    if not records:
        raise RuntimeError(f"TMDB returned no {media_type} records; refusing to overwrite catalog")
    return records


def main():
    if not API_KEY:
        print("TMDB_API_KEY is not configured; leaving the committed catalog unchanged.")
        return
    movies = collect("movie")
    series = collect("tv")
    payload = {
        "schemaVersion": 1,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "region": "EG",
        "metadataSource": "TMDB",
        "movies": movies,
        "series": series,
    }
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    temp = CATALOG.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(CATALOG)
    print(f"Updated TMDB metadata: {len(movies)} movies, {len(series)} series (provider links for EG).")


if __name__ == "__main__":
    main()
