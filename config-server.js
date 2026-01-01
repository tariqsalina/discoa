const express = require("express");
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const multer = require("multer");
const { v2: cloudinary } = require("cloudinary");

const ENV_PATH = path.join(__dirname, ".env");
const CONFIG_PATH = path.join(__dirname, "config.json");
// Railway/Render/Heroku set PORT; fallback to CONFIG_UI_PORT or 3000 for local.
const PORT = Number(process.env.PORT || process.env.CONFIG_UI_PORT || 3000);
const HOST = "0.0.0.0";
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const envKeys = [
  "DISCORD_TOKEN",
  "VERIFY_URL",
  "OAUTH_CLIENT_ID",
  "OAUTH_REDIRECT_URI",
  "OAUTH_SCOPES",
  "OAUTH_PROMPT",
  "FALLBACK_CHANNEL_ID",
  "MEMBER_LOG_CHANNEL_ID",
  "MEMBER_COUNT_CHANNEL_ID",
  "MEMBER_COUNT_LABEL",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "CLOUDINARY_UPLOAD_PRESET",
];

const defaultEnv = {
  DISCORD_TOKEN: "",
  VERIFY_URL: "",
  OAUTH_CLIENT_ID: "",
  OAUTH_REDIRECT_URI: "",
  OAUTH_SCOPES: "identify",
  OAUTH_PROMPT: "consent",
  FALLBACK_CHANNEL_ID: "",
  MEMBER_LOG_CHANNEL_ID: "",
  MEMBER_COUNT_CHANNEL_ID: "",
  MEMBER_COUNT_LABEL: "Members",
  CLOUDINARY_CLOUD_NAME: "",
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
  CLOUDINARY_UPLOAD_PRESET: "",
};


const defaultUiConfig = {
  embedTitle: "Hey there! Welcome to {{GUILD_NAME}}.",
  embedDescription: [
    "We're thrilled to have you join our community.",
    "At {{GUILD_NAME}}, we like to keep things safe and smooth. That's why we've got this bot here to help you verify your Discord account seamlessly.",
    "To begin verifying and gain access to exclusive roles and the community, just hit that button below.",
    "By verifying, you agree to our Terms Of Use and Privacy Policy. This bot will not message you first or ask for your seed phrase. Your security is our top priority.",
    "Click the button below to verify your account and access the server, where you can join our giveaway up to 10,000$.",
  ].join("\n\n"),
  footerText: "Proudly powered by HeyMint Labs",
  mainImage: "avatar.png",
  footerImage: "images.png",
};

const readEnv = () => {
  if (!fs.existsSync(ENV_PATH)) return { ...defaultEnv };
  const parsed = dotenv.parse(fs.readFileSync(ENV_PATH));
  return { ...defaultEnv, ...parsed };
};

const writeEnv = (data) => {
  const lines = envKeys.map((key) => `${key}=${data[key] ?? ""}`);
  fs.writeFileSync(ENV_PATH, lines.join("\n") + "\n");
};

const readConfig = () => {
  if (!fs.existsSync(CONFIG_PATH)) return { ...defaultUiConfig };
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    return { ...defaultUiConfig, ...parsed };
  } catch (err) {
    return { ...defaultUiConfig };
  }
};

const writeConfig = (data) => {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2));
};

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");

const renderPage = (envData, cfgData, saved) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bot Config</title>
  <style>
    :root { --pad: 24px; }
    @media (max-width: 600px) { :root { --pad: 12px; } }
    body { font-family: Arial, sans-serif; background: #0b1120; color: #e5e7eb; margin: 0; padding: var(--pad); }
    h1 { margin: 0 0 18px; }
    h2 { margin: 0 0 12px; }
    .card { background: #111827; border: 1px solid #1f2937; padding: 20px; border-radius: 10px; margin-bottom: 18px; }
    label { display: block; font-size: 13px; color: #9ca3af; margin-bottom: 4px; }
    input[type=text], input[type=password], textarea { width: 100%; background: #0f172a; color: #f9fafb; border: 1px solid #1f2937; border-radius: 6px; padding: 10px; box-sizing: border-box; }
    textarea { min-height: 120px; resize: vertical; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .row { margin-bottom: 12px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 999px; background: #1d4ed8; color: white; font-size: 12px; }
    .btn { background: #2563eb; color: white; border: none; padding: 12px 16px; border-radius: 8px; font-size: 15px; cursor: pointer; width: 100%; }
    .btn.ghost { width: auto; background: #1f2937; color: #e5e7eb; padding: 10px 12px; border: 1px solid #374151; }
    .btn.secondary { background: #374151; color: #e5e7eb; }
    .btn.full { width: 100%; }
    .btn:active { transform: translateY(1px); }
    .note { font-size: 12px; color: #9ca3af; margin-top: 6px; }
    .success { background: #065f46; color: #ecfdf3; padding: 10px 12px; border-radius: 8px; margin-bottom: 16px; }
    .preview-card { background: #0f172a; border: 1px solid #1f2937; border-radius: 10px; padding: 16px; margin-top: 12px; }
    .embed-box { background: #111827; border-left: 4px solid #2563eb; padding: 12px; border-radius: 8px; color: #e5e7eb; max-width: 520px; }
    .embed-title { font-weight: 600; font-size: 15px; margin: 4px 0; }
    .embed-desc { white-space: pre-wrap; font-size: 14px; line-height: 1.4; margin: 6px 0; }
    .embed-footer { display: flex; align-items: center; gap: 6px; color: #9ca3af; font-size: 12px; margin-top: 8px; }
    .embed-img { width: 100%; max-width: 480px; max-height: 260px; height: auto; object-fit: contain; border-radius: 6px; margin-top: 8px; border: 1px solid #1f2937; }
    .embed-thumb { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; }
    .toast { position: fixed; top: 16px; right: 16px; background: #0f172a; color: #dcfce7; border: 1px solid #16a34a; padding: 12px 14px; border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,0.35); min-width: 200px; z-index: 9999; }
    .toast.error { background: #111827; border-color: #7f1d1d; color: #fecdd3; }
    .upload-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .upload-col { background: #0f172a; border: 1px solid #1f2937; padding: 12px; border-radius: 10px; }
    .file-row { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; align-items: flex-start; }
    .thumb { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; word-break: break-all; }
    .thumb img { max-width: 100%; height: auto; border: 1px solid #1f2937; border-radius: 8px; }
    .upload-btn { display: inline-flex; align-items: center; gap: 8px; background: #1f2937; color: #e5e7eb; border: 1px dashed #374151; padding: 10px 14px; border-radius: 8px; cursor: pointer; }
    .upload-btn input[type="file"] { display: none; }
    .tabs { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
    .tab { padding: 10px 14px; border-radius: 8px; border: 1px solid #1f2937; background: #0f172a; color: #e5e7eb; cursor: pointer; }
    .tab.active { background: #1d4ed8; border-color: #2563eb; color: #e5e7eb; }
    .section { display: none; }
    .section.active { display: block; }
    .url-preview { word-break: break-all; }
    .logs-panel { background: #0f172a; border: 1px solid #1f2937; border-radius: 8px; padding: 10px; }
    .log-ts { color: #9ca3af; font-size: 12px; margin-right: 6px; }
    .log-msg { color: #e5e7eb; }
  </style>
</head>
<body>
  <h1>Discord Bot Configuration</h1>
  <p class="note">Edit your tokens, OAuth settings, channels, and embed content. Save and restart the bot.</p>

  <div class="tabs" style="overflow-x:auto;">
    <div class="tab active" data-target="sec-auth">Secrets & OAuth</div>
    <div class="tab" data-target="sec-cloudinary">Cloudinary</div>
    <div class="tab" data-target="sec-channels">Channels</div>
    <div class="tab" data-target="sec-embed">Embed</div>
    <div class="tab" data-target="sec-activity">Activity</div>
  </div>
  <form method="POST" action="/save">
    <div class="card section active" id="sec-auth">
      <h2>Secrets & OAuth</h2>
      <div class="row">
        <label>DISCORD_TOKEN</label>
        <div style="display:flex; gap:8px; align-items:center;">
          <input id="token-input" type="password" name="DISCORD_TOKEN" value="${esc(
            envData.DISCORD_TOKEN
          )}" autocomplete="off" style="flex:1;" />
          <button type="button" class="btn ghost" onclick="toggleSecret('token-input', this)">Show</button>
        </div>
        <div class="note">Keep this private. Regenerate in the Discord portal if exposed.</div>
      </div>
      <div class="row">
        <label>VERIFY_URL (optional, overrides OAUTH fields if set)</label>
        <input type="text" name="VERIFY_URL" value="${esc(
          envData.VERIFY_URL
        )}" />
      </div>
      <div class="grid">
        <div class="row">
          <label>OAUTH_CLIENT_ID</label>
          <input type="text" name="OAUTH_CLIENT_ID" value="${esc(
            envData.OAUTH_CLIENT_ID
          )}" />
        </div>
        <div class="row">
          <label>OAUTH_REDIRECT_URI</label>
          <input type="text" name="OAUTH_REDIRECT_URI" value="${esc(
            envData.OAUTH_REDIRECT_URI
          )}" />
        </div>
      </div>
      <div class="grid">
        <div class="row">
          <label>OAUTH_SCOPES</label>
          <input type="text" name="OAUTH_SCOPES" value="${esc(
            envData.OAUTH_SCOPES
          )}" />
        </div>
        <div class="row">
          <label>OAUTH_PROMPT</label>
          <input type="text" name="OAUTH_PROMPT" value="${esc(
            envData.OAUTH_PROMPT
          )}" />
        </div>
      </div>

    </div>

    <div class="card section" id="sec-cloudinary">
      <h2>Cloudinary</h2>
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); align-items: end;">
        <div class="row">
          <label>CLOUDINARY_CLOUD_NAME</label>
          <input type="text" name="CLOUDINARY_CLOUD_NAME" value="${esc(
            envData.CLOUDINARY_CLOUD_NAME
          )}" />
        </div>
        <div class="row">
          <label>CLOUDINARY_API_KEY</label>
          <input type="text" name="CLOUDINARY_API_KEY" value="${esc(
            envData.CLOUDINARY_API_KEY
          )}" />
        </div>
        <div class="row">
          <label>CLOUDINARY_API_SECRET</label>
          <div style="display:flex; gap:8px; align-items:center;">
            <input id="cloud-secret" type="password" name="CLOUDINARY_API_SECRET" value="${esc(
              envData.CLOUDINARY_API_SECRET
            )}" autocomplete="off" style="flex:1;" />
            <button type="button" class="btn ghost" onclick="toggleSecret('cloud-secret', this)">Show</button>
          </div>
        </div>
        <div class="row">
          <label>CLOUDINARY_UPLOAD_PRESET (optional)</label>
          <input type="text" name="CLOUDINARY_UPLOAD_PRESET" value="${esc(
            envData.CLOUDINARY_UPLOAD_PRESET
          )}" />
        </div>
      </div>
    </div>

    <div class="card section" id="sec-channels">
      <h2>Channels</h2>
      <div class="grid">
        <div class="row">
          <label>FALLBACK_CHANNEL_ID</label>
          <input type="text" name="FALLBACK_CHANNEL_ID" value="${esc(
            envData.FALLBACK_CHANNEL_ID
          )}" />
        </div>
        <div class="row">
          <label>MEMBER_LOG_CHANNEL_ID</label>
          <input type="text" name="MEMBER_LOG_CHANNEL_ID" value="${esc(
            envData.MEMBER_LOG_CHANNEL_ID
          )}" />
        </div>
        <div class="row">
          <label>MEMBER_COUNT_CHANNEL_ID</label>
          <input type="text" name="MEMBER_COUNT_CHANNEL_ID" value="${esc(
            envData.MEMBER_COUNT_CHANNEL_ID
          )}" />
        </div>
        <div class="row">
          <label>MEMBER_COUNT_LABEL</label>
          <input type="text" name="MEMBER_COUNT_LABEL" value="${esc(
            envData.MEMBER_COUNT_LABEL
          )}" />
        </div>
      </div>
    </div>

    <div class="card section" id="sec-embed">
      <h2>Embed Content</h2>
      <div class="row">
        <label>Embed Title</label>
        <input type="text" name="embedTitle" value="${esc(
          cfgData.embedTitle
        )}" placeholder="Hey there! Welcome to ..." />
      </div>
      <div class="row">
        <label>Embed Description</label>
        <textarea name="embedDescription" placeholder="Supports {{GUILD_NAME}} placeholder">${esc(
          cfgData.embedDescription
        )}</textarea>
        <div class="note">Use {{GUILD_NAME}} to inject the server name automatically.</div>
      </div>
      <div class="grid">
        <div class="row">
          <label>Footer Text</label>
          <input type="text" name="footerText" value="${esc(
            cfgData.footerText
          )}" />
        </div>
      </div>

      <div class="upload-grid">
        <div class="upload-col">
          <label>Main Image (filename or URL)</label>
          <input type="text" name="mainImage" value="${esc(
            cfgData.mainImage
          )}" />
          <div class="note">Local filename (e.g., avatar.png) or full URL.</div>
          <div class="file-row">
            <label class="upload-btn">
              <input type="file" id="main-file" accept="image/*" />
              <span>Select file</span>
            </label>
            <button type="button" class="btn full" onclick="uploadImage('mainImage')">Upload to Cloudinary</button>
            <div class="thumb" id="mainImage-preview"></div>
          </div>
        </div>
        <div class="upload-col">
          <label>Footer Image (filename or URL)</label>
          <input type="text" name="footerImage" value="${esc(
            cfgData.footerImage
          )}" />
          <div class="note">Local filename (e.g., images.png) or full URL.</div>
          <div class="file-row">
            <label class="upload-btn">
              <input type="file" id="footer-file" accept="image/*" />
              <span>Select file</span>
            </label>
            <button type="button" class="btn full" onclick="uploadImage('footerImage')">Upload to Cloudinary</button>
            <div class="thumb" id="footerImage-preview"></div>
          </div>
        </div>
      </div>
      <div class="preview-card" id="embed-preview"></div>
    </div>

    <div class="card section" id="sec-activity">
      <h2>Activity</h2>
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));">
        <div class="row">
          <label>Joins</label>
          <div id="metric-joins" class="badge" style="padding:10px; display:inline-block;">0</div>
        </div>
        <div class="row">
          <label>Leaves</label>
          <div id="metric-leaves" class="badge" style="padding:10px; display:inline-block;">0</div>
        </div>
        <div class="row">
          <label>Verifications sent</label>
          <div id="metric-verifications" class="badge" style="padding:10px; display:inline-block;">0</div>
        </div>
      </div>
      <div style="display:flex; gap:10px; margin-top:12px;">
        <button type="button" class="btn secondary" style="width:auto;" onclick="loadMetrics()">Refresh</button>
        <button type="button" class="btn ghost" style="width:auto;" onclick="resetMetrics()">Reset</button>
      </div>
      <div class="note" style="margin-top:8px;">Verifications count = messages with verify button sent (not click-tracking).</div>
      <div class="logs-panel" style="margin-top:12px;">
        <h3 style="margin:0 0 8px;">Recent logs</h3>
        <ul id="metric-logs" style="list-style:none; padding:0; margin:0; max-height:200px; overflow:auto; display:flex; flex-direction:column; gap:4px; border:1px solid #1f2937; border-radius:8px; padding:8px;"></ul>
      </div>
    </div>

    <div style="display:flex; gap:10px; margin-top:16px;">
      <button class="btn secondary" type="button" onclick="resetEmbedDefaults()">Reset Embed to Default</button>
      <button class="btn" type="submit">Save & Restart Bot Manually</button>
    </div>
  </form>
  <script>
    const defaultEmbedValues = ${JSON.stringify({
      embedTitle: defaultUiConfig.embedTitle,
      embedDescription: defaultUiConfig.embedDescription,
      footerText: defaultUiConfig.footerText,
      mainImage: defaultUiConfig.mainImage,
      footerImage: defaultUiConfig.footerImage,
    })};

    function toggleSecret(id, btn) {
      const input = document.getElementById(id);
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.textContent = isPassword ? 'Hide' : 'Show';
    }

    function setPreview(id, value) {
      const preview = document.getElementById(id + '-preview');
      if (!preview) return;
      if (!value) {
        preview.innerHTML = '';
        return;
      }
      const url = isUrl(value) ? value : '/static/' + encodeURIComponent(value);
      const safeLink = url.replace(/"/g, '&quot;');
      preview.innerHTML =
        'Current:<div class="url-preview"><a style="color:#93c5fd;" target="_blank" href="' +
        safeLink +
        '">' +
        safeLink +
        '</a></div><img src="' +
        safeLink +
        '" style="max-width:200px; width:100%; height:auto; margin-top:6px; border:1px solid #1f2937; border-radius:6px;" />';
    }

    function isUrl(val) {
      return /^https?:\/\//i.test(val || '');
    }

    function renderPreview() {
      const title = document.querySelector('input[name="embedTitle"]')?.value || 'Hey there! Welcome to ...';
      const desc = document.querySelector('textarea[name="embedDescription"]')?.value || '';
      const footer = document.querySelector('input[name="footerText"]')?.value || '';
      const mainImage = document.querySelector('input[name="mainImage"]')?.value || '';
      const footerImage = document.querySelector('input[name="footerImage"]')?.value || '';
      const preview = document.getElementById('embed-preview');
      if (!preview) return;

      const escaped = (v) => (v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const formattedDesc = escaped(desc).replace(/\\n/g, '<br/>');

      let mainImgHtml = '';
      if (mainImage) {
        const src = isUrl(mainImage) ? mainImage : '/static/' + encodeURIComponent(mainImage);
        mainImgHtml = '<img class="embed-img" src="' + escaped(src) + '" alt="main image" />';
      }

      let footerHtml = '';
      if (footer) {
        if (footerImage) {
          const footSrc = isUrl(footerImage) ? footerImage : '/static/' + encodeURIComponent(footerImage);
          footerHtml =
            '<div class="embed-footer"><img class="embed-thumb" src="' +
            escaped(footSrc) +
            '" alt="footer" />' +
            escaped(footer) +
            '</div>';
        } else {
          footerHtml = '<div class="embed-footer">' + escaped(footer) + '</div>';
        }
      }

      preview.innerHTML =
        '<div class="embed-box">' +
        '<div class="embed-title">' +
        escaped(title) +
        '</div>' +
        '<div class="embed-desc">' +
        formattedDesc +
        '</div>' +
        mainImgHtml +
        footerHtml +
        '</div>';
    }

    function uploadImage(field) {
      const input = document.getElementById(field === 'mainImage' ? 'main-file' : 'footer-file');
      const textInput = document.querySelector('input[name="' + field + '"]');
      if (!input || !textInput || !input.files.length) {
        alert('Pick an image first.');
        return;
      }
      const file = input.files[0];
      const fd = new FormData();
      fd.append('file', file);
      fetch('/upload?field=' + field, { method: 'POST', body: fd })
        .then((r) => r.json())
        .then((data) => {
          if (data.error) {
            console.error('Upload failed:', data.error);
            showToast('Upload failed: ' + data.error, true);
            return;
          }
          textInput.value = data.url;
          setPreview(field, data.url);
          renderPreview();
          showToast('Uploaded!');
        })
        .catch((err) => {
          console.error('Upload failed:', err);
          showToast('Upload failed', true);
        });
    }

    // Live preview updates
    ['embedTitle', 'footerText', 'embedDescription', 'mainImage', 'footerImage'].forEach((name) => {
      const selector = name === 'embedDescription' ? 'textarea[name="' + name + '"]' : 'input[name="' + name + '"]';
      const el = document.querySelector(selector);
      if (el) {
        el.addEventListener('input', renderPreview);
        el.addEventListener('change', renderPreview);
      }
    });

    function resetEmbedDefaults() {
      const set = (name, val) => {
        const selector = name === 'embedDescription' ? 'textarea[name="' + name + '"]' : 'input[name="' + name + '"]';
        const el = document.querySelector(selector);
        if (el) el.value = val;
      };
      set('embedTitle', defaultEmbedValues.embedTitle);
      set('embedDescription', defaultEmbedValues.embedDescription);
      set('footerText', defaultEmbedValues.footerText);
      set('mainImage', defaultEmbedValues.mainImage);
      set('footerImage', defaultEmbedValues.footerImage);
      setPreview('mainImage', defaultEmbedValues.mainImage);
      setPreview('footerImage', defaultEmbedValues.footerImage);
      renderPreview();
    }

    function showToast(message, isError) {
      const toast = document.createElement('div');
      toast.className = 'toast' + (isError ? ' error' : '');
      toast.textContent = message;
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 2500);
    }

    // Tab switching
    let metricsTimer = null;
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.section').forEach((s) => s.classList.remove('active'));
        tab.classList.add('active');
        const target = document.getElementById(tab.dataset.target);
        if (target) target.classList.add('active');
        if (tab.dataset.target === 'sec-activity') {
          loadMetrics();
          if (!metricsTimer) {
            metricsTimer = setInterval(loadMetrics, 2000);
          }
        } else if (metricsTimer) {
          clearInterval(metricsTimer);
          metricsTimer = null;
        }
      });
    });

    // Initialize previews on load
    setPreview('mainImage', '${esc(cfgData.mainImage)}');
    setPreview('footerImage', '${esc(cfgData.footerImage)}');
    renderPreview();

    // Show save toast if redirected with ?saved=1
    (function () {
      const params = new URLSearchParams(window.location.search);
      if (params.get('saved') === '1') {
        showToast('Saved. Restart the bot to apply changes.');
      }
    })();

    async function loadMetrics() {
      try {
        const res = await fetch('/metrics');
        const data = await res.json();
        document.getElementById('metric-joins').textContent = data.joins ?? 0;
        document.getElementById('metric-leaves').textContent = data.leaves ?? 0;
        document.getElementById('metric-verifications').textContent = data.verifications ?? 0;
        const list = document.getElementById('metric-logs');
        if (list && Array.isArray(data.logs)) {
          list.innerHTML = data.logs
            .slice()
            .reverse()
            .map((l) => {
              const ts = l.ts || '';
              const msg = (l.message || '').replace(/</g, '&lt;');
              return '<li><span class="log-ts">' + ts + '</span> <span class="log-msg">' + msg + '</span></li>';
            })
            .join('');
        }
      } catch (err) {
        showToast('Could not load metrics', true);
      }
    }

    async function resetMetrics() {
      try {
        await fetch('/metrics/reset', { method: 'POST' });
        await loadMetrics();
        showToast('Metrics reset');
      } catch (err) {
        showToast('Reset failed', true);
      }
    }

    loadMetrics();
  </script>
</body>
</html>`;

const app = express();
app.get("/callback", async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send("Missing ?code");

  // You need to set this in Railway/hosting env vars (DO NOT put it in frontend JS)
  const CLIENT_SECRET = process.env.OAUTH_CLIENT_SECRET;

  const CLIENT_ID = process.env.OAUTH_CLIENT_ID;
  const REDIRECT_URI = process.env.OAUTH_REDIRECT_URI;

  if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
    return res
      .status(500)
      .send(
        "Missing OAUTH env vars (OAUTH_CLIENT_ID / OAUTH_CLIENT_SECRET / OAUTH_REDIRECT_URI)."
      );
  }

  try {
    // 1) Exchange code -> access token
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: "authorization_code",
        code: String(code),
        redirect_uri: REDIRECT_URI,
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok) {
      return res
        .status(400)
        .send("Token exchange failed: " + JSON.stringify(tokenData));
    }

    // 2) Fetch user info
    const meRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const me = await meRes.json();
    if (!meRes.ok) {
      return res
        .status(400)
        .send("Fetching user failed: " + JSON.stringify(me));
    }

    const displayName = me.global_name || me.username || "friend";

    // 3) Redirect to your existing page, now with ?name=...
    // If your welcome page is not '/', change this path.
    res.redirect("/?name=" + encodeURIComponent(displayName));
  } catch (err) {
    res.status(500).send("Callback error: " + err.message);
  }
});

app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(express.json());
app.use("/static", express.static(__dirname));

app.get("/", (req, res) => {
  const envData = readEnv();
  const cfgData = readConfig();
  res.send(renderPage(envData, cfgData, Boolean(req.query.saved)));
});

app.post("/save", (req, res) => {
  const envData = { ...defaultEnv };
  envKeys.forEach((key) => {
    envData[key] = req.body[key] ?? "";
  });

  const cfgData = {
    embedTitle: req.body.embedTitle ?? "",
    embedDescription: req.body.embedDescription ?? "",
    footerText: req.body.footerText ?? defaultUiConfig.footerText,
    mainImage: req.body.mainImage || defaultUiConfig.mainImage,
    footerImage: req.body.footerImage || defaultUiConfig.footerImage,
  };

  writeEnv(envData);
  writeConfig(cfgData);
  res.redirect("/?saved=1");
});

// Metrics endpoints (shared file with bot when using start-all)
const METRICS_PATH = path.join(__dirname, "metrics.json");
const readMetrics = () => {
  try {
    return JSON.parse(fs.readFileSync(METRICS_PATH, "utf-8"));
  } catch {
    return { joins: 0, leaves: 0, verifications: 0, logs: [] };
  }
};
const writeMetrics = (m) =>
  fs.writeFileSync(METRICS_PATH, JSON.stringify(m, null, 2));

app.get("/metrics", (req, res) => {
  res.json(readMetrics());
});

app.post("/metrics/reset", (req, res) => {
  writeMetrics({ joins: 0, leaves: 0, verifications: 0, logs: [] });
  res.json({ ok: true });
});

const canUpload = (envData) =>
  envData.CLOUDINARY_CLOUD_NAME &&
  envData.CLOUDINARY_API_KEY &&
  envData.CLOUDINARY_API_SECRET;

app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const { field } = req.query;
    if (!["mainImage", "footerImage"].includes(field)) {
      return res.status(400).json({ error: "Invalid field" });
    }
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const envData = readEnv();
    if (!canUpload(envData)) {
      return res.status(400).json({ error: "Cloudinary credentials missing" });
    }

    cloudinary.config({
      cloud_name: envData.CLOUDINARY_CLOUD_NAME,
      api_key: envData.CLOUDINARY_API_KEY,
      api_secret: envData.CLOUDINARY_API_SECRET,
    });

    const uploadOptions = {
      folder: "bot-config",
      resource_type: "image",
    };
    if (envData.CLOUDINARY_UPLOAD_PRESET) {
      uploadOptions.upload_preset = envData.CLOUDINARY_UPLOAD_PRESET;
    }

    const buffer = req.file.buffer;
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        uploadOptions,
        (err, uploaded) => {
          if (err) return reject(err);
          resolve(uploaded);
        }
      );
      stream.end(buffer);
    });

    const cfg = readConfig();
    cfg[field] = result.secure_url || result.url;
    writeConfig(cfg);

    res.json({ url: cfg[field] });
  } catch (err) {
    console.error("Upload failed:", err.message);
    res.status(500).json({ error: "Upload failed" });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`Config UI running on http://${HOST}:${PORT}`);
});
