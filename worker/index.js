
const ALLOWED_ORIGINS = new Set([
  "https://vetdr66-ops.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
]);

const encoder = new TextEncoder();
const SESSION_SECONDS = 15 * 60;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin"
  };
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function passwordMatches(candidate, expected) {
  const a = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(candidate))
  );

  const b = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(expected))
  );

  let difference = 0;

  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ b[i];
  }

  return difference === 0;
}

async function createSession(secret) {
  const now = Math.floor(Date.now() / 1000);

  const payload = {
    sub: "admin",
    aud: "aio-tv-admin-api",
    iat: now,
    exp: now + SESSION_SECONDS
  };

  const encoded = base64url(
    encoder.encode(JSON.stringify(payload))
  );

  const key = await hmacKey(secret);

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encoded)
  );

  return `${encoded}.${base64url(new Uint8Array(signature))}`;
}

async function verifySession(token, secret) {
  try {
    if (!secret || typeof token !== "string") return false;

    const parts = token.split(".");
    if (parts.length !== 2) return false;

    const key = await hmacKey(secret);

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64url(parts[1]),
      encoder.encode(parts[0])
    );

    if (!valid) return false;

    const payload = JSON.parse(
      new TextDecoder().decode(decodeBase64url(parts[0]))
    );

    const now = Math.floor(Date.now() / 1000);

    return (
      payload.sub === "admin" &&
      payload.aud === "aio-tv-admin-api" &&
      Number.isInteger(payload.iat) &&
      Number.isInteger(payload.exp) &&
      payload.exp > now &&
      payload.iat <= now &&
      payload.exp - payload.iat === SESSION_SECONDS
    );
  } catch {
    return false;
  }
}

async function hasValidSession(request, env) {
  if (!env.SESSION_SECRET) return false;

  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer (.+)$/);

  return !!match &&
    await verifySession(match[1], env.SESSION_SECRET);
}

function githubHeaders(env) {
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
    "User-Agent": "AIO-TV-Admin",
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

async function githubApi(path, env, options = {}) {
  return fetch(
    `https://api.github.com/repos/vetdr66-ops/aio-tv-data${path}`,
    {
      ...options,
      headers: {
        ...githubHeaders(env),
        ...(options.headers || {})
      }
    }
  );
}


function decodeVodBase64Json(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.replace(/\s/g, ""))) {
    throw new Error("Base64 content is malformed");
  }
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
function validateVodCatalog(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Array.isArray(data.movies) || !Array.isArray(data.series) ||
      data.movies.length > 10000 || data.series.length > 10000) {
    throw new Error("Catalog must contain movies and series arrays");
  }
  for (const [type, records] of [["movie", data.movies], ["series", data.series]]) {
    const ids = new Set();
    for (const item of records) {
      if (!item || typeof item !== "object" ||
          (typeof item.id !== "string" && typeof item.id !== "number") ||
          !String(item.id).trim() || typeof item.title !== "string" || !item.title.trim()) {
        throw new Error("Every " + type + " needs a non-empty id and title");
      }
      const id = String(item.id);
      if (ids.has(id)) throw new Error("Duplicate " + type + " id: " + id);
      ids.add(id);
    }
  }
}
function validateVodSources(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Array.isArray(data.items) || data.items.length > 20000) {
    throw new Error("Sources file must contain an items array");
  }
  const ids = new Set();
  for (const source of data.items) {
    if (!source || typeof source !== "object" || typeof source.id !== "string" ||
        !source.id.trim() || typeof source.catalog_id !== "string" && typeof source.catalog_id !== "number" ||
        !String(source.catalog_id).trim() || typeof source.provider !== "string" ||
        !source.provider.trim() || typeof source.url !== "string") {
      throw new Error("Each source needs id, catalog_id, provider, and url");
    }
    if (ids.has(source.id)) throw new Error("Duplicate source id: " + source.id);
    ids.add(source.id);
    let parsed;
    try { parsed = new URL(source.url); } catch { throw new Error("Invalid source URL"); }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Source URL must use HTTP or HTTPS");
    if (source.content_type !== "movie" && source.content_type !== "episode") throw new Error("Invalid source content_type");
    if (source.source_type !== "direct_stream" && source.source_type !== "provider_link") throw new Error("Invalid source_type");
    if (source.content_type === "episode" &&
        (!Number.isInteger(Number(source.season_number)) || Number(source.season_number) < 1 ||
         !Number.isInteger(Number(source.episode_number)) || Number(source.episode_number) < 1)) {
      throw new Error("Episode sources need positive season and episode numbers");
    }
    const rights = source.rights_status || "unverified";
    if (!["official", "licensed", "unverified", "blocked"].includes(rights)) {
      throw new Error("Invalid source rights_status");
    }
    if (source.enabled === true && rights !== "official" && rights !== "licensed") {
      throw new Error("Enabled sources must be official or licensed");
    }
    if (source.enabled !== undefined && typeof source.enabled !== "boolean") {
      throw new Error("Source enabled flag must be boolean");
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        service: "aio-tv-admin-api",
        status: "running",
        authentication: "separate login required"
      });
    }

    if (url.pathname === "/transcribe" && request.method === "POST") {
      const accessKey = request.headers.get("X-Transcribe-Key");

      if (!accessKey || accessKey !== env.TRANSCRIBE_ACCESS_KEY) {
        return json({ error: "Unauthorized" }, 401);
      }

      if (!env.GROQ_API_KEY) {
        return json({ error: "Groq API key is not configured" }, 500);
      }

      const formData = await request.formData();
      const audioFile = formData.get("file");

      if (!audioFile || typeof audioFile === "string") {
        return json({ error: "Audio file is required" }, 400);
      }

      const MAX_AUDIO_SIZE = 25 * 1024 * 1024;

      if (audioFile.size > MAX_AUDIO_SIZE) {
        return json({ error: "Audio file exceeds 25 MB limit" }, 413);
      }

      const groqForm = new FormData();
      groqForm.append("file", audioFile, "audio.wav");
      groqForm.append("model", "whisper-large-v3");
      groqForm.append("response_format", "json");

      const groqResponse = await fetch(
        "https://api.groq.com/openai/v1/audio/transcriptions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.GROQ_API_KEY}`
          },
          body: groqForm
        }
      );

      const groqResult = await groqResponse.text();

      return new Response(groqResult, {
        status: groqResponse.status,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }

    // Public read-only ads placements for the mobile app
    if (
      url.pathname === "/ads/placements" &&
      request.method === "GET"
    ) {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return json({ error: "Origin not allowed" }, 403);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "Ads configuration is unavailable"
        }, 503);
      }

      try {
        const response = await githubApi(
          "/contents/admin/overrides.json?ref=main",
          env
        );

        if (!response.ok) {
          return json({
            error: "Failed to read ads configuration"
          }, 502);
        }

        const file = await response.json();

        if (
          typeof file.content !== "string" ||
          file.encoding !== "base64"
        ) {
          return json({
            error: "Invalid ads configuration"
          }, 502);
        }

        const decoded = atob(
          file.content.replace(/\s/g, "")
        );

        const bytes = Uint8Array.from(
          decoded,
          character => character.charCodeAt(0)
        );

        const configuration = JSON.parse(
          new TextDecoder().decode(bytes)
        );

        const placements =
          configuration.ads_revenue?.placements;

        const enabledPlacements = Array.isArray(placements)
          ? placements.filter(
              placement =>
                placement &&
                placement.enabled === true
            )
          : [];

        return json({
          placements: enabledPlacements
        }, 200);
      } catch {
        return json({
          error: "Failed to load ads placements"
        }, 502);
      }
    }    

    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
      return json({ error: "Origin not allowed" }, 403);
    }

    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: cors
      });
    }

    // Admin login
    if (url.pathname === "/login" && request.method === "POST") {
      if (!env.LOGIN_RATE_LIMITER) {
        return json({
          error: "Login rate limiter is not configured"
        }, 503, cors);
      }

      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.LOGIN_RATE_LIMITER.limit({
        key: ip
      });

      if (!success) {
        return json({
          error: "Too many login attempts. Please try again later."
        }, 429, cors);
      }

      if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
        return json({
          error: "Authentication secrets are not configured"
        }, 503, cors);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON" }, 400, cors);
      }

      if (
        !body ||
        typeof body.password !== "string" ||
        body.password.length < 1 ||
        body.password.length > 256
      ) {
        return json({ error: "Invalid credentials" }, 401, cors);
      }

      const matches = await passwordMatches(
        body.password,
        env.ADMIN_PASSWORD
      );

      if (!matches) {
        return json({ error: "Invalid credentials" }, 401, cors);
      }

      const token = await createSession(env.SESSION_SECRET);

      return json({
        access_token: token,
        token_type: "Bearer",
        expires_in: SESSION_SECONDS
      }, 200, cors);
    }

    // Check admin session
    if (url.pathname === "/auth/check" && request.method === "GET") {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      return json({ authenticated: true }, 200, cors);
    }

    // Check GitHub connection and permissions
    if (url.pathname === "/github/check" && request.method === "GET") {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "GitHub token is not configured"
        }, 503, cors);
      }

      const response = await githubApi("", env);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return json({
          github_connected: false,
          github_status: response.status,
          github_message: data.message || "GitHub request failed"
        }, 200, cors);
      }

      return json({
        github_connected: true,
        repository: data.full_name,
        can_read: true,
        can_write: data.permissions?.push === true
      }, 200, cors);
    }

    // Read overrides file
    if (
      url.pathname === "/github/overrides" &&
      request.method === "GET"
    ) {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "GitHub token is not configured"
        }, 503, cors);
      }

      const response = await githubApi(
        "/contents/admin/overrides.json?ref=main",
        env
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return json({
          error: data.message || "Failed to read overrides"
        }, response.status, cors);
      }

      return json({
        sha: data.sha,
        content: data.content,
        encoding: data.encoding
      }, 200, cors);
    }

    // Save overrides file
    if (
      url.pathname === "/github/overrides" &&
      request.method === "PUT"
    ) {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "GitHub token is not configured"
        }, 503, cors);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON" }, 400, cors);
      }

      if (
        !body ||
        typeof body.content !== "string" ||
        typeof body.sha !== "string" ||
        typeof body.message !== "string" ||
        !body.message.trim() ||
        body.content.length > 2000000
      ) {
        return json({ error: "Invalid request data" }, 400, cors);
      }

      const response = await githubApi(
        "/contents/admin/overrides.json",
        env,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: body.message,
            content: body.content,
            sha: body.sha,
            branch: "main"
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return json({
          error: data.message || "Failed to save overrides"
        }, response.status, cors);
      }

      return json({
        saved: true,
        sha: data.content?.sha || null
      }, 200, cors);
    }

    // Start stream health workflow
    if (
      url.pathname === "/github/workflows/sync-data/dispatch" &&
      request.method === "POST"
    ) {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "GitHub token is not configured"
        }, 503, cors);
      }

      const response = await githubApi(
        "/actions/workflows/sync-data.yml/dispatches",
        env,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            ref: "main"
          })
        }
      );

      if (!response.ok) {
        const errorText = await response.text();

        return json({
          error: errorText || "Failed to start workflow",
          github_status: response.status
        }, response.status, cors);
      }

      return json({ dispatched: true }, 200, cors);
    }

    // Read workflow runs
    if (
      url.pathname === "/github/workflows/sync-data/runs" &&
      request.method === "GET"
    ) {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }

      if (!env.GITHUB_TOKEN) {
        return json({
          error: "GitHub token is not configured"
        }, 503, cors);
      }

      const response = await githubApi(
        "/actions/workflows/sync-data.yml/runs?branch=main&event=workflow_dispatch&per_page=10",
        env
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return json({
          error: data.message || "Failed to read workflow runs"
        }, response.status, cors);
      }

      return json({
        workflow_runs: data.workflow_runs || []
      }, 200, cors);
    }


    // Authenticated VOD catalog and playback-source administration.
    const vodRoute = url.pathname.match(/^\/github\/vod\/(catalog|sources)$/);
    if (vodRoute && (request.method === "GET" || request.method === "PUT")) {
      if (!(await hasValidSession(request, env))) {
        return json({ error: "Unauthorized" }, 401, cors);
      }
      if (!env.GITHUB_TOKEN) {
        return json({ error: "GitHub token is not configured" }, 503, cors);
      }
      const vodKind = vodRoute[1];
      const vodPath = "/contents/vod/" + vodKind + ".json";
      if (request.method === "GET") {
        const response = await githubApi(vodPath + "?ref=main", env);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          return json({ error: data.message || "Failed to read VOD " + vodKind }, response.status, cors);
        }
        if (typeof data.content !== "string" || data.encoding !== "base64" || typeof data.sha !== "string") {
          return json({ error: "Invalid VOD file response" }, 502, cors);
        }
        try {
          const decoded = decodeVodBase64Json(data.content);
          if (vodKind === "catalog") validateVodCatalog(decoded);
          else validateVodSources(decoded);
        } catch (error) {
          return json({ error: "VOD file validation failed: " + (error.message || String(error)) }, 502, cors);
        }
        return json({ sha: data.sha, content: data.content, encoding: data.encoding }, 200, cors);
      }
      let body;
      try { body = await request.json(); }
      catch { return json({ error: "Invalid JSON" }, 400, cors); }
      if (!body || typeof body.content !== "string" || typeof body.sha !== "string" ||
          typeof body.message !== "string" || !body.message.trim() ||
          body.content.length > 2000000) {
        return json({ error: "Invalid request data" }, 400, cors);
      }
      let parsed;
      try {
        parsed = decodeVodBase64Json(body.content);
        if (vodKind === "catalog") validateVodCatalog(parsed);
        else validateVodSources(parsed);
      } catch (error) {
        return json({ error: "VOD validation failed: " + (error.message || String(error)) }, 400, cors);
      }
      const response = await githubApi(vodPath, env, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: body.message,
          content: body.content,
          sha: body.sha,
          branch: "main"
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return json({ error: data.message || "Failed to save VOD " + vodKind }, response.status, cors);
      }
      return json({ saved: true, sha: data.content?.sha || null }, 200, cors);
    }

    return json({ error: "Not found" }, 404, cors);
  }
};