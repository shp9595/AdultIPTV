const express = require("express");
const fetch = require("node-fetch");

const M3U_URL = "https://adultiptv.net/chs.m3u";
const PORT = process.env.PORT || 7000;

const manifest = {
  id: "com.m3u.adultiptv.adult",
  version: "2.0.0",
  name: "Adult Channels",
  description: "Streaming adult channels from adultiptv.net",
  resources: ["catalog", "meta", "stream"],
  types: ["tv"],
  catalogs: [
    {
      type: "tv",
      id: "adult_channels",
      name: "Adult Channels",
    },
  ],
  idPrefixes: ["adult_"],
};

let cachedChannels = null;
let lastFetch = 0;
const CACHE_TTL = 10 * 60 * 1000;

async function fetchAndParseM3U() {
  const now = Date.now();
  if (cachedChannels && now - lastFetch < CACHE_TTL) return cachedChannels;
  try {
    console.log("Fetching M3U...");
    const res = await fetch(M3U_URL, { timeout: 15000 });
    const text = await res.text();
    cachedChannels = parseM3U(text);
    lastFetch = now;
    console.log("Parsed " + cachedChannels.length + " channels");
    return cachedChannels;
  } catch (err) {
    console.error("Fetch error:", err.message);
    return cachedChannels || [];
  }
}

function parseM3U(content) {
  const lines = content.split("\n").map(l => l.trim()).filter(l => l);
  const channels = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("#EXTINF")) continue;
    const url = lines[i + 1] || "";
    if (!url || url.startsWith("#")) continue;

    const nameMatch = line.match(/,(.+)$/);
    const name = nameMatch ? nameMatch[1].trim() : "Channel " + (channels.length + 1);

    // Filter channel yang mengandung kata "mycam"
    if (name.toLowerCase().includes("mycam")) {
      i++;
      continue;
    }

    const logoMatch = line.match(/tvg-logo="([^"]+)"/);
    const logo = logoMatch ? logoMatch[1] : null;

    const safeId = Buffer.from(name + "|" + url).toString("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, 36);
    const id = "adult_" + safeId;

    // genres sengaja dikosongkan agar tidak muncul di Stremio
    channels.push({ id, name, logo, url });
    i++;
  }
  return channels;
}

const app = express();

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "*");
  next();
});

app.get("/manifest.json", (req, res) => {
  res.json(manifest);
});

app.get("/catalog/:type/:id.json", async (req, res) => {
  try {
    const channels = await fetchAndParseM3U();
    const metas = channels.map(ch => ({
      id: ch.id,
      type: "tv",
      name: ch.name,
      poster: ch.logo || "https://www.stremio.com/website/stremio-logo-small.png",
      posterShape: "square",
      // tidak ada genres, tidak ada description
    }));
    res.json({ metas });
  } catch (err) {
    res.json({ metas: [] });
  }
});

app.get("/meta/:type/:id.json", async (req, res) => {
  try {
    const channels = await fetchAndParseM3U();
    const ch = channels.find(c => c.id === req.params.id);
    if (!ch) return res.json({ meta: {} });
    res.json({
      meta: {
        id: ch.id,
        type: "tv",
        name: ch.name,
        poster: ch.logo || "https://www.stremio.com/website/stremio-logo-small.png",
        posterShape: "square",
        // videos langsung satu stream agar Stremio langsung play tanpa halaman detail
        videos: [
          {
            id: ch.id,
            title: ch.name,
            released: new Date().toISOString(),
            streams: [{ url: ch.url }],
          }
        ],
      }
    });
  } catch (err) {
    res.json({ meta: {} });
  }
});

app.get("/stream/:type/:id.json", async (req, res) => {
  try {
    const channels = await fetchAndParseM3U();
    const ch = channels.find(c => c.id === req.params.id);
    if (!ch) return res.json({ streams: [] });
    res.json({
      streams: [{
        url: ch.url,
        name: ch.name,
        title: "▶ " + ch.name,
        behaviorHints: {
          notWebReady: false,
        },
      }]
    });
  } catch (err) {
    res.json({ streams: [] });
  }
});

app.get("/", (req, res) => {
  const host = req.headers.host || "localhost:" + PORT;
  const protocol = req.headers["x-forwarded-proto"] || "http";
  const baseUrl = protocol + "://" + host;
  res.send(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>Adult Channels – Stremio Addon</title>
<style>
body{font-family:Arial,sans-serif;background:#1a1a2e;color:#eee;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0}
.card{background:#16213e;border-radius:16px;padding:40px;max-width:500px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.4)}
h1{color:#e94560}
p{color:#aaa;margin:6px 0}
.btn{display:inline-block;margin-top:16px;padding:14px 32px;background:#e94560;color:white;border-radius:8px;text-decoration:none;font-size:16px;font-weight:bold}
code{background:#0f3460;padding:8px 14px;border-radius:6px;display:block;margin:10px 0;word-break:break-all;font-size:13px}
.status{background:#0d2137;border-radius:8px;padding:12px;margin:12px 0;font-size:13px}
</style>
</head>
<body>
<div class="card">
  <h1>🎬 Adult Channels</h1>
  <p>Stremio Addon – IPTV M3U Player</p>
  <div class="status">✅ Server aktif dan berjalan</div>
  <p>Copy URL ini ke Stremio:</p>
  <code>${baseUrl}/manifest.json</code>
  <a class="btn" href="stremio://${host}/manifest.json">⚡ Install ke Stremio</a>
</div>
</body>
</html>`);
});

app.listen(PORT, () => {
  console.log("\n✅ Adult Channels Addon: http://localhost:" + PORT);
  console.log("📦 Manifest: http://localhost:" + PORT + "/manifest.json\n");
});
