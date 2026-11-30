# AIO_TV VOD data

This directory is the remote VOD data source for AIO_TV. The Flutter app will fetch these files over HTTPS; it must not rely on the old local test JSON files.

## Files
- `catalog.json`: title metadata (TMDB IDs, title, overview, poster, release year, type).
- `sources.json`: separate availability and playback-source records.

## Source rules
- TMDB provides title metadata and regional watch-provider availability; it does **not** provide unrestricted direct movie/episode streams.
- Provider entries must link to official services or TMDB's watch page and include the country code.
- A playable URL is accepted only when the specific title/version has a documented public-domain or open-license basis. Record the license/source and check the actual media item, not just the film title.
- Never add scraped/pirated links, login-required links, or short-lived signed URLs as permanent catalog URLs.
- For TV series, use official provider links unless individual episodes are independently verified as legally playable.

## Refresh
The intended automated refresh updates metadata and provider availability periodically. It must preserve curated playback-source/license records and reject malformed or empty upstream responses before committing.

TMDB attribution is required in the app's About/Credits section. Provider availability is powered by JustWatch via TMDB and must be attributed as required by TMDB's terms.
