
# AIO_TV Admin Worker

This directory contains the current aio-tv-admin-api Worker source, with authenticated VOD catalog and source-file endpoints added.

## Before deploying

Keep the existing Cloudflare bindings and secrets unchanged. The Worker still uses the existing variables/services for admin login, GitHub access, radio overrides, ads, workflow dispatch, and transcription. No secret values are stored in this file.

Required existing bindings include:
- ADMIN_PASSWORD
- SESSION_SECRET
- GITHUB_TOKEN
- LOGIN_RATE_LIMITER

Keep any additional bindings/secrets already configured in the deployed Worker, including transcription settings if that feature is enabled.

## Deploy the VOD API update

1. Open Cloudflare Dashboard → Workers & Pages → aio-tv-admin-api → Edit code.
2. Use the full contents of worker/index.js from the reviewed PR/merged branch.
3. Save and deploy. Do not delete or rename existing Worker bindings.
4. Open the admin panel, sign in, and open VOD. The panel should load both vod/catalog.json and vod/sources.json.
5. Confirm unauthenticated requests to /github/vod/catalog and /github/vod/sources return 401.

The new endpoints use the same short-lived admin session and GitHub token as the existing /github/overrides endpoints. Writes require the current file SHA, validate the JSON structure, and commit to the repository's main branch. GitHub Pages deployment then publishes the changed VOD files through the repository workflow.

## Routes

- GET /github/vod/catalog
- PUT /github/vod/catalog
- GET /github/vod/sources
- PUT /github/vod/sources

No APK rebuild is required for catalog or source-file edits after the app's remote VOD integration is completed.
