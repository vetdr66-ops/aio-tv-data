
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../index.js";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const originalFetch = globalThis.fetch;
const catalog = {
  schemaVersion: 1,
  movies: [{ id: 7, type: "movie", title: "Test movie" }],
  series: [{ id: 8, type: "series", title: "Test series", seasons: [] }]
};
const sources = { schemaVersion: 1, updatedAt: null, items: [] };
const b64 = value => Buffer.from(value, "utf8").toString("base64");

async function sessionToken(secret) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: "admin", aud: "aio-tv-admin-api", iat: now, exp: now + 900
  })).toString("base64url");
  const key = await webcrypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return payload + "." + Buffer.from(signature).toString("base64url");
}
function makeRequest(path, method, token, body) {
  return new Request("https://worker.example" + path, {
    method,
    headers: {
      Origin: "https://vetdr66-ops.github.io",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}
function env() {
  return { SESSION_SECRET: "unit-test-secret", GITHUB_TOKEN: "unit-test-token" };
}

test("GET reads authenticated catalog and returns current GitHub SHA", async t => {
  t.after(() => { globalThis.fetch = originalFetch; });
  const token = await sessionToken(env().SESSION_SECRET);
  let called = "";
  globalThis.fetch = async (url) => {
    called = String(url);
    return new Response(JSON.stringify({
      sha: "catalog-sha-1", content: b64(JSON.stringify(catalog)), encoding: "base64"
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const response = await worker.fetch(makeRequest("/github/vod/catalog", "GET", token), env());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.sha, "catalog-sha-1");
  assert.match(called, /\/contents\/vod\/catalog\.json\?ref=main$/);
});

test("PUT validates content and sends SHA-based GitHub update", async t => {
  t.after(() => { globalThis.fetch = originalFetch; });
  const token = await sessionToken(env().SESSION_SECRET);
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ content: { sha: "catalog-sha-2" } }), {
      status: 200, headers: { "Content-Type": "application/json" }
    });
  };
  const response = await worker.fetch(makeRequest("/github/vod/catalog", "PUT", token, {
    sha: "catalog-sha-1", message: "VOD test save", content: b64(JSON.stringify(catalog))
  }), env());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.saved, true);
  assert.equal(data.sha, "catalog-sha-2");
  assert.equal(requestBody.sha, "catalog-sha-1");
  assert.equal(requestBody.branch, "main");
});

test("rejects duplicate catalog IDs before writing to GitHub", async t => {
  t.after(() => { globalThis.fetch = originalFetch; });
  const token = await sessionToken(env().SESSION_SECRET);
  globalThis.fetch = async () => { throw new Error("GitHub write must not run for invalid catalog"); };
  const bad = { ...catalog, movies: [...catalog.movies, { ...catalog.movies[0] }] };
  const response = await worker.fetch(makeRequest("/github/vod/catalog", "PUT", token, {
    sha: "sha", message: "invalid", content: b64(JSON.stringify(bad))
  }), env());
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Duplicate movie id/);
});

test("source writes enforce the rights status before GitHub commit", async t => {
  t.after(() => { globalThis.fetch = originalFetch; });
  const token = await sessionToken(env().SESSION_SECRET);
  let commits = 0;
  globalThis.fetch = async () => {
    commits++;
    return new Response(JSON.stringify({ content: { sha: "sources-sha-2" } }), {
      status: 200, headers: { "Content-Type": "application/json" }
    });
  };
  const source = {
    id: "src-test", catalog_id: "7", content_type: "movie",
    provider: "Official test provider", source_type: "provider_link",
    url: "https://example.org/watch/7", rights_status: "unverified", enabled: true
  };
  const invalid = await worker.fetch(makeRequest("/github/vod/sources", "PUT", token, {
    sha: "sources-sha-1", message: "reject unverified", content: b64(JSON.stringify({schemaVersion:1,items:[source]}))
  }), env());
  assert.equal(invalid.status, 400);
  assert.equal(commits, 0);
  source.rights_status = "official";
  const valid = await worker.fetch(makeRequest("/github/vod/sources", "PUT", token, {
    sha: "sources-sha-1", message: "save official", content: b64(JSON.stringify({schemaVersion:1,items:[source]}))
  }), env());
  assert.equal(valid.status, 200);
  assert.equal(commits, 1);
});

test("rejects missing admin session", async () => {
  const response = await worker.fetch(makeRequest("/github/vod/sources", "GET", null), env());
  assert.equal(response.status, 401);
});


test("VOD admin script hooks navigation and binds its controls", async () => {
  const source = await readFile(
    new URL("../../public/admin-shell/assets/vod-admin.js", import.meta.url),
    "utf8"
  );
  const elements = new Map();
  const getElement = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        id, value: id === "vodTypeFilter" ? "all" : "",
        dataset: {}, hidden: false, disabled: false, textContent: "",
        innerHTML: "", classList: { toggle() {} },
        addEventListener() {}, scrollIntoView() {}
      });
    }
    return elements.get(id);
  };
  const pageBody = { innerHTML: "", hidden: false };
  const window = {
    sectionMarkup: key => "<placeholder:" + key + ">",
    navigate: key => { pageBody.innerHTML = window.sectionMarkup(key); }
  };
  const catalog = { movies: [], series: [] };
  const sources = { schemaVersion: 1, items: [] };
  let requests = 0;
  const context = {
    window, pageBody, document: { getElementById: getElement },
    sessionToken: "test-session",
    radioEncode64: value => Buffer.from(value, "utf8").toString("base64"),
    radioDecode64: value => Buffer.from(value, "base64").toString("utf8"),
    fetch: async () => {
      requests++;
      const payload = requests === 1 ? catalog : sources;
      return { ok: true, json: async () => ({
        sha: "test-sha-" + requests,
        content: Buffer.from(JSON.stringify(payload), "utf8").toString("base64")
      }) };
    }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  window.navigate("vod");
  assert.match(pageBody.innerHTML, /vodAdminRoot/);
  assert.equal(getElement("vodAdminRoot").dataset.bound, "1");
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(requests, 2);
  assert.match(getElement("vodStatus").textContent, /تم تحميل/);
});
