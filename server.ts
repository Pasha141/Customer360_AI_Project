import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { GEMINI_MODEL, getConfiguredApiKey, registerAiRoutes } from './server/aiRoutes.ts';
import {
  getOtpHashConfigurationDiagnostics,
  registerAuthAndWorkspaceRoutes,
} from './server/authService.ts';
import {
  getEmailConfigurationDiagnostics,
  getResendConfigurationDiagnostics,
} from './server/emailService.ts';
import { checkAuthDbHealth } from './server/mysqlAuthAdapter.ts';

const hasRuntimeResendKey = Boolean((process.env.RESEND_API_KEY ?? '').trim());
const dotenvResult = dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const environment = process.env.K_SERVICE
    ? 'cloud_run'
    : process.env.NODE_ENV === 'production'
      ? 'production'
      : 'local';
  const emailDiagnostics = getEmailConfigurationDiagnostics({ environment });
  const apiKeySource = hasRuntimeResendKey
    ? 'runtime_environment'
    : dotenvResult.parsed?.RESEND_API_KEY?.trim()
      ? 'dotenv_file'
      : 'unset';
  console.info(
    '[Customer360 Email] Startup configuration',
    emailDiagnostics.provider === 'resend'
      ? {
          ...emailDiagnostics,
          ...getResendConfigurationDiagnostics({ environment, apiKeySource }),
        }
      : emailDiagnostics
  );
  console.info('[Customer360 Auth] OTP hash configuration', getOtpHashConfigurationDiagnostics());

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
    if (process.env.NODE_ENV === 'production' && (req.secure || proto === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  const { requireAuth, closeDb } = registerAuthAndWorkspaceRoutes(app);

  app.get('/api/health', async (_req: Request, res: Response) => {
    const authDb = await checkAuthDbHealth();
    const emailEnvironment = process.env.K_SERVICE
      ? 'cloud_run'
      : process.env.NODE_ENV === 'production'
        ? 'production'
        : 'local';
    res.status(authDb.healthy ? 200 : 503).json({
      status: authDb.healthy ? 'ok' : 'degraded',
      model: GEMINI_MODEL,
      geminiConfigured: Boolean(getConfiguredApiKey()),
      email: getEmailConfigurationDiagnostics({ environment: emailEnvironment }),
      authDb,
    });
  });

  // In-app Video Guides — supports local MP4 files (default or GUIDE_VIDEO_DIR) OR validated external HTTPS URLs
  // so deployments outside GAIS continue playing both videos with zero dependency on temporary preview URLs.
  const GUIDE_VIDEO_STREAM_CHUNK = 4 * 1024 * 1024;
  const parseSafeMediaUrl = (raw?: string): string | null => {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  };
  const customVideoDir = (process.env.GUIDE_VIDEO_DIR ?? '').trim();
  const resolveGuideMediaPath = (defaultSubdir: string, filename: string): string => {
    if (customVideoDir) {
      const overridePath = path.resolve(customVideoDir, filename);
      if (fs.existsSync(overridePath)) return overridePath;
    }
    return path.resolve(__dirname, defaultSubdir, filename);
  };
  const getGuideVideoAllowlist = () => ({
    'english-live': {
      mp4: resolveGuideMediaPath('live_demo_en_output', 'customer360_ai_live_demo_en_1080p.mp4'),
      thumb: resolveGuideMediaPath('live_demo_en_output', 'customer360_live_demo_en_thumb.jpg'),
      externalMp4Url: parseSafeMediaUrl(process.env.GUIDE_VIDEO_ENGLISH_URL),
      externalThumbUrl: parseSafeMediaUrl(process.env.GUIDE_VIDEO_ENGLISH_THUMB_URL),
      envVar: 'GUIDE_VIDEO_ENGLISH_URL',
    },
    'hinglish-overview': {
      mp4: resolveGuideMediaPath('demo_video_output', 'customer360_ai_demo_1080p.mp4'),
      thumb: resolveGuideMediaPath('demo_video_output', 'customer360_thumbnail.jpg'),
      externalMp4Url: parseSafeMediaUrl(process.env.GUIDE_VIDEO_HINGLISH_URL),
      externalThumbUrl: parseSafeMediaUrl(process.env.GUIDE_VIDEO_HINGLISH_THUMB_URL),
      envVar: 'GUIDE_VIDEO_HINGLISH_URL',
    },
  });

  app.get('/api/guide-videos/status', (_req: Request, res: Response) => {
    const allowlist = getGuideVideoAllowlist();
    const buildStatus = (entry: (typeof allowlist)['english-live']) => {
      if (fs.existsSync(entry.mp4)) return { available: true, source: 'local' as const };
      if (entry.externalMp4Url) return { available: true, source: 'external' as const };
      return { available: false, source: 'missing' as const, envVar: entry.envVar };
    };
    res.json({
      'english-live': buildStatus(allowlist['english-live']),
      'hinglish-overview': buildStatus(allowlist['hinglish-overview']),
    });
  });

  app.get('/api/guide-videos/:videoId/thumb', (req: Request, res: Response) => {
    const allowlist = getGuideVideoAllowlist();
    const key = String(req.params.videoId ?? '') as keyof typeof allowlist;
    const entry = Object.prototype.hasOwnProperty.call(allowlist, key) ? allowlist[key] : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Video thumbnail not found.' });
      return;
    }
    if (fs.existsSync(entry.thumb)) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(entry.thumb);
      return;
    }
    if (entry.externalThumbUrl) {
      res.redirect(302, entry.externalThumbUrl);
      return;
    }
    res.status(404).json({ error: 'Video thumbnail not found.' });
  });

  app.get('/api/guide-videos/:videoId/stream', (req: Request, res: Response) => {
    const allowlist = getGuideVideoAllowlist();
    const key = String(req.params.videoId ?? '') as keyof typeof allowlist;
    const entry = Object.prototype.hasOwnProperty.call(allowlist, key) ? allowlist[key] : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Requested video not found.' });
      return;
    }
    if (!fs.existsSync(entry.mp4)) {
      if (entry.externalMp4Url) {
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.redirect(302, entry.externalMp4Url);
        return;
      }
      res.status(404).json({
        error: `Video file is not present locally and ${entry.envVar} is not configured.`,
      });
      return;
    }
    const stat = fs.statSync(entry.mp4);
    const total = stat.size;
    const rangeHeader = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(requestedEnd) || start < 0 || start >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      // Cap each 206 response at 4 MiB so large MP4s stream smoothly through Cloud Run's 32 MiB response limit.
      const end = Math.min(total - 1, requestedEnd, start + GUIDE_VIDEO_STREAM_CHUNK - 1);
      const chunkLength = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunkLength));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(entry.mp4, { start, end }).pipe(res);
      return;
    }

    // For non-range initial probes, respond with the first 4 MiB as 206 so proxy size limits are never breached.
    if (total > GUIDE_VIDEO_STREAM_CHUNK) {
      const end = GUIDE_VIDEO_STREAM_CHUNK - 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes 0-${end}/${total}`);
      res.setHeader('Content-Length', String(GUIDE_VIDEO_STREAM_CHUNK));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(entry.mp4, { start: 0, end }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(entry.mp4).pipe(res);
  });

  registerAiRoutes(app, requireAuth);

  app.get('/reports/Customer360_E2E_QA_Report.pdf', (_req: Request, res: Response) => {
    const filePath = path.resolve(__dirname, 'reports', 'Customer360_E2E_QA_Report.pdf');
    if (!fs.existsSync(filePath)) {
      res.status(404).send('QA report PDF not found.');
      return;
    }
    res.download(filePath, 'Customer360_E2E_QA_Report.pdf');
  });

  app.get('/reports/Customer360_AI_User_Manual.pdf', (_req: Request, res: Response) => {
    const filePath = path.resolve(__dirname, 'reports', 'Customer360_AI_User_Manual.pdf');
    if (!fs.existsSync(filePath)) {
      res.status(404).send('User Manual PDF not found.');
      return;
    }
    res.download(filePath, 'Customer360_AI_User_Manual.pdf');
  });

  app.get('/downloads/Customer360_AI_Project.zip', (_req: Request, res: Response) => {
    const filePath = path.resolve(__dirname, 'reports', 'Customer360_AI_Project.zip');
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Project ZIP archive not found.');
      return;
    }
    res.download(filePath, 'Customer360_AI_Project.zip');
  });

  const DEMO_VIDEO_PATH = path.resolve(__dirname, 'demo_video_output', 'customer360_ai_demo_1080p.mp4');
  const DEMO_VIDEO_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB per chunk (safely below proxy limits)
  const DEMO_VIDEO_SHA256 = '6c846a4bffa5a36a1c0364f9755c23d0e03419c9bad8045579a08c954e904e42';

  const demoSmallAssetAllowlist = new Set([
    'customer360_voiceover.mp3',
    'customer360_demo.srt',
    'customer360_thumbnail.jpg',
  ]);

  app.get('/api/demo-media/info', (_req: Request, res: Response) => {
    if (!fs.existsSync(DEMO_VIDEO_PATH)) {
      res.status(404).json({ error: 'Demo video file not found.' });
      return;
    }
    const stats = fs.statSync(DEMO_VIDEO_PATH);
    const totalChunks = Math.ceil(stats.size / DEMO_VIDEO_CHUNK_SIZE);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      filename: 'customer360_ai_demo_1080p.mp4',
      size: stats.size,
      chunkSize: DEMO_VIDEO_CHUNK_SIZE,
      totalChunks,
      sha256: DEMO_VIDEO_SHA256,
    });
  });

  app.get('/api/demo-media/chunk', (req: Request, res: Response) => {
    if (!fs.existsSync(DEMO_VIDEO_PATH)) {
      res.status(404).json({ error: 'Demo video file not found.' });
      return;
    }
    const stats = fs.statSync(DEMO_VIDEO_PATH);
    const totalChunks = Math.ceil(stats.size / DEMO_VIDEO_CHUNK_SIZE);
    const indexRaw = String(req.query.index ?? '');
    if (!/^\d+$/.test(indexRaw)) {
      res.status(400).json({ error: 'Invalid chunk index.' });
      return;
    }
    const index = Number(indexRaw);
    if (!Number.isInteger(index) || index < 0 || index >= totalChunks) {
      res.status(416).json({ error: 'Chunk index out of range.' });
      return;
    }
    const start = index * DEMO_VIDEO_CHUNK_SIZE;
    const end = Math.min(stats.size - 1, start + DEMO_VIDEO_CHUNK_SIZE - 1);
    const length = end - start + 1;

    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Chunk-Index', String(index));
    res.setHeader('X-Total-Chunks', String(totalChunks));
    res.setHeader('X-File-Size', String(stats.size));

    const stream = fs.createReadStream(DEMO_VIDEO_PATH, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to read demo video chunk.' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  });

  app.get('/demo-video', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Customer360 AI — Demo Video Download</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #2A3324;
      color: #F5EFE6;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 780px;
      background: #343B27;
      border: 1px solid rgba(201, 168, 106, 0.35);
      border-radius: 18px;
      padding: 36px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35);
    }
    .eyebrow {
      font-size: 12px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #C9A86A;
      font-weight: 600;
      margin-bottom: 10px;
    }
    h1 {
      font-family: Georgia, 'Liberation Serif', serif;
      font-size: 32px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .sub {
      color: rgba(245, 239, 230, 0.78);
      font-size: 15px;
      line-height: 1.5;
      margin-bottom: 24px;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 24px;
    }
    .meta-box {
      background: rgba(42, 51, 36, 0.75);
      border: 1px solid rgba(201, 168, 106, 0.22);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .meta-box .k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #C9A86A; margin-bottom: 4px; }
    .meta-box .v { font-size: 15px; font-weight: 600; }
    .btn {
      appearance: none;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 14px 24px;
      border-radius: 10px;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity 0.15s ease, transform 0.1s ease;
    }
    .btn:hover:not(:disabled) { opacity: 0.92; }
    .btn:active:not(:disabled) { transform: scale(0.99); }
    .btn:disabled { opacity: 0.55; cursor: wait; }
    .btn-primary { background: #C9A86A; color: #1E251A; width: 100%; }
    .btn-ghost {
      background: rgba(42, 51, 36, 0.8);
      color: #F5EFE6;
      border: 1px solid rgba(201, 168, 106, 0.32);
      padding: 10px 14px;
      font-size: 13px;
    }
    .progress-wrap {
      margin-top: 18px;
      display: none;
    }
    .bar {
      width: 100%;
      height: 10px;
      background: rgba(245, 239, 230, 0.12);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .fill {
      height: 100%;
      width: 0%;
      background: #C9A86A;
      transition: width 0.15s ease;
    }
    .status {
      font-size: 13px;
      color: rgba(245, 239, 230, 0.86);
    }
    .status.ok { color: #B5DF9C; }
    .status.err { color: #F5A3A3; }
    video {
      width: 100%;
      margin-top: 20px;
      border-radius: 12px;
      border: 1px solid rgba(201, 168, 106, 0.3);
      background: #1A2016;
      display: none;
    }
    .extras {
      margin-top: 26px;
      padding-top: 20px;
      border-top: 1px solid rgba(201, 168, 106, 0.2);
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .extras-label {
      font-size: 12px;
      color: rgba(245, 239, 230, 0.68);
      margin-right: 4px;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">Customer360 AI · Verified Existing Render</div>
    <h1>Product Demo Video (1080p MP4)</h1>
    <p class="sub">
      Downloads the exact existing 61 MB MP4 in 4 MiB verified chunks so it never hits Cloud Run's 32 MB single-response limit, checks SHA-256 integrity, and saves the file directly to your device.
    </p>
    <div class="meta">
      <div class="meta-box"><div class="k">File Size</div><div class="v" id="sizeVal">60.84 MiB (63,795,068 B)</div></div>
      <div class="meta-box"><div class="k">Format</div><div class="v">1920×1080 · 30 FPS · H.264</div></div>
      <div class="meta-box"><div class="k">Duration</div><div class="v">3 min 22 sec (202.2s)</div></div>
    </div>
    <button id="dlBtn" class="btn btn-primary" type="button">Download customer360_ai_demo_1080p.mp4</button>
    <div id="progressWrap" class="progress-wrap">
      <div class="bar"><div id="barFill" class="fill"></div></div>
      <div id="statusText" class="status">Preparing chunked download...</div>
    </div>
    <a id="manualSave" class="btn btn-ghost" style="display:none;margin-top:12px;" download="customer360_ai_demo_1080p.mp4">Save Video Again</a>
    <video id="preview" controls playsinline></video>
    <div class="extras">
      <span class="extras-label">Companion files:</span>
      <a class="btn btn-ghost" href="/downloads/customer360_voiceover.mp3">Voiceover MP3 (4.7 MB)</a>
      <a class="btn btn-ghost" href="/downloads/customer360_demo.srt">Subtitles SRT (3.1 KB)</a>
      <a class="btn btn-ghost" href="/downloads/customer360_thumbnail.jpg">Thumbnail JPG (426 KB)</a>
    </div>
  </main>
  <script>
    const dlBtn = document.getElementById('dlBtn');
    const progressWrap = document.getElementById('progressWrap');
    const barFill = document.getElementById('barFill');
    const statusText = document.getElementById('statusText');
    const preview = document.getElementById('preview');
    const manualSave = document.getElementById('manualSave');

    function toHex(buffer) {
      return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    async function fetchChunkWithRetry(index, retries = 3) {
      for (let attempt = 0; attempt < retries; attempt++) {
        const res = await fetch('/api/demo-media/chunk?index=' + index, { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) return await res.arrayBuffer();
        if (attempt === retries - 1) throw new Error('Chunk ' + (index + 1) + ' failed (HTTP ' + res.status + ')');
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }

    dlBtn.addEventListener('click', async () => {
      dlBtn.disabled = true;
      progressWrap.style.display = 'block';
      statusText.className = 'status';
      statusText.textContent = 'Reading video metadata...';
      barFill.style.width = '0%';
      try {
        const infoRes = await fetch('/api/demo-media/info', { credentials: 'same-origin', cache: 'no-store' });
        if (!infoRes.ok) throw new Error('Metadata request failed (HTTP ' + infoRes.status + ')');
        const info = await infoRes.json();

        const parts = [];
        let downloaded = 0;
        for (let i = 0; i < info.totalChunks; i++) {
          const buf = await fetchChunkWithRetry(i);
          parts.push(buf);
          downloaded += buf.byteLength;
          const pct = Math.min(100, Math.round((downloaded / info.size) * 100));
          barFill.style.width = pct + '%';
          statusText.textContent = 'Downloading chunk ' + (i + 1) + ' of ' + info.totalChunks + ' (' + (downloaded / 1048576).toFixed(1) + ' / ' + (info.size / 1048576).toFixed(1) + ' MiB)...';
        }

        if (downloaded !== info.size) {
          throw new Error('Size mismatch: got ' + downloaded + ' bytes, expected ' + info.size + ' bytes.');
        }

        const blob = new Blob(parts, { type: 'video/mp4' });
        if (window.crypto && window.crypto.subtle && info.sha256) {
          statusText.textContent = 'Verifying SHA-256 integrity...';
          const digest = toHex(await window.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
          if (digest !== info.sha256) {
            throw new Error('SHA-256 verification failed.');
          }
        }

        const url = URL.createObjectURL(blob);
        manualSave.href = url;
        manualSave.download = info.filename;
        manualSave.style.display = 'inline-flex';
        preview.src = url;
        preview.style.display = 'block';

        const a = document.createElement('a');
        a.href = url;
        a.download = info.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();

        barFill.style.width = '100%';
        statusText.className = 'status ok';
        statusText.textContent = 'Verified (' + info.size.toLocaleString() + ' bytes, SHA-256 OK). Download started — preview ready below.';
        dlBtn.textContent = 'Downloaded — Download Again';
      } catch (err) {
        statusText.className = 'status err';
        statusText.textContent = err instanceof Error ? err.message : String(err);
      } finally {
        dlBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`);
  });

  app.get('/downloads/:filename', (req: Request, res: Response) => {
    const requested = String(req.params.filename ?? '');
    if (requested === 'customer360_ai_demo_1080p.mp4') {
      res.redirect(302, '/demo-video');
      return;
    }
    if (!demoSmallAssetAllowlist.has(requested)) {
      res.status(404).send('Requested download not found.');
      return;
    }
    const filePath = path.resolve(__dirname, 'demo_video_output', requested);
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Requested demo asset not found.');
      return;
    }
    res.download(filePath, requested);
  });

  // Separate Real Live English Demo Video routes (never mixed with previous Hinglish demo)
  const LIVE_EN_MP4_PATH = path.resolve(__dirname, 'live_demo_en_output', 'customer360_ai_live_demo_en_1080p.mp4');
  const LIVE_EN_SHA256 = 'e7addf4da2671b14b46ec1a12ee594659087a1ed142a426cc95ccbdd31655442';
  const liveEnSmallAllowlist = new Set([
    'customer360_live_demo_en_voiceover.mp3',
    'customer360_live_demo_en.srt',
  ]);

  app.get('/api/live-demo-en/info', (_req: Request, res: Response) => {
    if (!fs.existsSync(LIVE_EN_MP4_PATH)) {
      res.status(404).json({ error: 'Live English demo video not found.' });
      return;
    }
    const stats = fs.statSync(LIVE_EN_MP4_PATH);
    const totalChunks = Math.ceil(stats.size / DEMO_VIDEO_CHUNK_SIZE);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      filename: 'customer360_ai_live_demo_en_1080p.mp4',
      size: stats.size,
      chunkSize: DEMO_VIDEO_CHUNK_SIZE,
      totalChunks,
      sha256: LIVE_EN_SHA256,
    });
  });

  app.get('/api/live-demo-en/chunk', (req: Request, res: Response) => {
    if (!fs.existsSync(LIVE_EN_MP4_PATH)) {
      res.status(404).json({ error: 'Live English demo video not found.' });
      return;
    }
    const stats = fs.statSync(LIVE_EN_MP4_PATH);
    const totalChunks = Math.ceil(stats.size / DEMO_VIDEO_CHUNK_SIZE);
    const indexRaw = String(req.query.index ?? '');
    if (!/^\d+$/.test(indexRaw)) {
      res.status(400).json({ error: 'Invalid chunk index.' });
      return;
    }
    const index = Number(indexRaw);
    if (!Number.isInteger(index) || index < 0 || index >= totalChunks) {
      res.status(416).json({ error: 'Chunk index out of range.' });
      return;
    }
    const start = index * DEMO_VIDEO_CHUNK_SIZE;
    const end = Math.min(stats.size - 1, start + DEMO_VIDEO_CHUNK_SIZE - 1);
    const length = end - start + 1;
    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(length));
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(LIVE_EN_MP4_PATH, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).json({ error: 'Failed to read chunk.' });
      else res.end();
    });
    stream.pipe(res);
  });

  app.get('/downloads/live-en/:filename', (req: Request, res: Response) => {
    const requested = String(req.params.filename ?? '');
    if (requested === 'customer360_ai_live_demo_en_1080p.mp4') {
      if (!fs.existsSync(LIVE_EN_MP4_PATH)) {
        res.status(404).send('Live English demo video not found.');
        return;
      }
      res.download(LIVE_EN_MP4_PATH, requested);
      return;
    }
    if (!liveEnSmallAllowlist.has(requested)) {
      res.status(404).send('Requested download not found.');
      return;
    }
    const filePath = path.resolve(__dirname, 'live_demo_en_output', requested);
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Requested file not found.');
      return;
    }
    res.download(filePath, requested);
  });

  app.get('/live-demo-en', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Customer360 AI — Real Live Product Demo (English)</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #2A3324;
      color: #F5EFE6;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 820px;
      background: #343B27;
      border: 1px solid rgba(201, 168, 106, 0.35);
      border-radius: 18px;
      padding: 36px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35);
    }
    .eyebrow {
      font-size: 12px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #C9A86A;
      font-weight: 600;
      margin-bottom: 10px;
    }
    h1 {
      font-family: Georgia, 'Liberation Serif', serif;
      font-size: 32px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .sub {
      color: rgba(245, 239, 230, 0.80);
      font-size: 15px;
      line-height: 1.5;
      margin-bottom: 24px;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 24px;
    }
    .meta-box {
      background: rgba(42, 51, 36, 0.75);
      border: 1px solid rgba(201, 168, 106, 0.22);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .meta-box .k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #C9A86A; margin-bottom: 4px; }
    .meta-box .v { font-size: 15px; font-weight: 600; }
    .btn {
      appearance: none;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 14px 24px;
      border-radius: 10px;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity 0.15s ease;
    }
    .btn:hover:not(:disabled) { opacity: 0.92; }
    .btn:disabled { opacity: 0.55; cursor: wait; }
    .btn-primary { background: #C9A86A; color: #1E251A; width: 100%; }
    .btn-ghost {
      background: rgba(42, 51, 36, 0.82);
      color: #F5EFE6;
      border: 1px solid rgba(201, 168, 106, 0.32);
      padding: 10px 14px;
      font-size: 13px;
    }
    .progress-wrap { margin-top: 18px; display: none; }
    .bar {
      width: 100%;
      height: 10px;
      background: rgba(245, 239, 230, 0.12);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .fill { height: 100%; width: 0%; background: #C9A86A; transition: width 0.15s ease; }
    .status { font-size: 13px; color: rgba(245, 239, 230, 0.86); }
    .status.ok { color: #B5DF9C; }
    .status.err { color: #F5A3A3; }
    video {
      width: 100%;
      margin-top: 20px;
      border-radius: 12px;
      border: 1px solid rgba(201, 168, 106, 0.3);
      background: #1A2016;
      display: none;
    }
    .extras {
      margin-top: 24px;
      padding-top: 18px;
      border-top: 1px solid rgba(201, 168, 106, 0.2);
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .extras-label { font-size: 12px; color: rgba(245, 239, 230, 0.68); margin-right: 4px; }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">Customer360 AI · Real Live Browser Recording (English)</div>
    <h1>Live Product Demo Video (1080p MP4)</h1>
    <p class="sub">
      End-to-end live Chromium recording of the actual running app — from Sign In modal and real CSV upload through currency confirmation, live KPIs, RFM &amp; K-Means, Customer 360°, Cohort Heatmap, Predictive Churn ML, Retention Playbooks, and real Excel/CSV/PDF exports. Narrated in English by a warm Indian-English female voice.
    </p>
    <div class="meta">
      <div class="meta-box"><div class="k">File Size</div><div class="v">27.08 MiB (28,393,136 B)</div></div>
      <div class="meta-box"><div class="k">Format</div><div class="v">1920×1080 · 30 FPS · H.264/AAC</div></div>
      <div class="meta-box"><div class="k">Duration</div><div class="v">6 min 12 sec (371.8s)</div></div>
    </div>
    <button id="dlBtn" class="btn btn-primary" type="button">Download &amp; Preview customer360_ai_live_demo_en_1080p.mp4</button>
    <div id="progressWrap" class="progress-wrap">
      <div class="bar"><div id="barFill" class="fill"></div></div>
      <div id="statusText" class="status">Preparing verified download...</div>
    </div>
    <a id="manualSave" class="btn btn-ghost" style="display:none;margin-top:12px;" download="customer360_ai_live_demo_en_1080p.mp4">Save Video Again</a>
    <video id="preview" controls playsinline></video>
    <div class="extras">
      <span class="extras-label">English assets:</span>
      <a class="btn btn-ghost" href="/downloads/live-en/customer360_ai_live_demo_en_1080p.mp4">Direct MP4 Download (27 MB)</a>
      <a class="btn btn-ghost" href="/downloads/live-en/customer360_live_demo_en_voiceover.mp3">English Voiceover MP3 (8.6 MB)</a>
      <a class="btn btn-ghost" href="/downloads/live-en/customer360_live_demo_en.srt">English Subtitles SRT (7.8 KB)</a>
    </div>
  </main>
  <script>
    const dlBtn = document.getElementById('dlBtn');
    const progressWrap = document.getElementById('progressWrap');
    const barFill = document.getElementById('barFill');
    const statusText = document.getElementById('statusText');
    const preview = document.getElementById('preview');
    const manualSave = document.getElementById('manualSave');

    function toHex(buffer) {
      return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    async function fetchChunk(index, retries = 3) {
      for (let a = 0; a < retries; a++) {
        const res = await fetch('/api/live-demo-en/chunk?index=' + index, { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) return await res.arrayBuffer();
        if (a === retries - 1) throw new Error('Chunk ' + (index + 1) + ' failed (HTTP ' + res.status + ')');
        await new Promise((r) => setTimeout(r, 350 * (a + 1)));
      }
    }
    dlBtn.addEventListener('click', async () => {
      dlBtn.disabled = true;
      progressWrap.style.display = 'block';
      statusText.className = 'status';
      statusText.textContent = 'Reading video metadata...';
      barFill.style.width = '0%';
      try {
        const infoRes = await fetch('/api/live-demo-en/info', { credentials: 'same-origin', cache: 'no-store' });
        if (!infoRes.ok) throw new Error('Metadata failed (HTTP ' + infoRes.status + ')');
        const info = await infoRes.json();
        const parts = [];
        let downloaded = 0;
        for (let i = 0; i < info.totalChunks; i++) {
          const buf = await fetchChunk(i);
          parts.push(buf);
          downloaded += buf.byteLength;
          const pct = Math.min(100, Math.round((downloaded / info.size) * 100));
          barFill.style.width = pct + '%';
          statusText.textContent = 'Downloading chunk ' + (i + 1) + ' of ' + info.totalChunks + ' (' + (downloaded / 1048576).toFixed(1) + ' / ' + (info.size / 1048576).toFixed(1) + ' MiB)...';
        }
        const blob = new Blob(parts, { type: 'video/mp4' });
        if (window.crypto && window.crypto.subtle && info.sha256) {
          statusText.textContent = 'Verifying SHA-256 integrity...';
          const digest = toHex(await window.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
          if (digest !== info.sha256) throw new Error('SHA-256 verification failed.');
        }
        const url = URL.createObjectURL(blob);
        manualSave.href = url;
        manualSave.download = info.filename;
        manualSave.style.display = 'inline-flex';
        preview.src = url;
        preview.style.display = 'block';
        const a = document.createElement('a');
        a.href = url;
        a.download = info.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        barFill.style.width = '100%';
        statusText.className = 'status ok';
        statusText.textContent = 'Verified (' + info.size.toLocaleString() + ' bytes, SHA-256 OK). Download started — preview ready below.';
        dlBtn.textContent = 'Downloaded — Download Again';
      } catch (err) {
        statusText.className = 'status err';
        statusText.textContent = err instanceof Error ? err.message : String(err);
      } finally {
        dlBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`);
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'API_NOT_FOUND' });
  });

  const httpServer = http.createServer(app);
  const isProduction = process.env.NODE_ENV === 'production';
  let vite: ViteDevServer | null = null;

  if (!isProduction) {
    const allowedHosts = ['localhost', '127.0.0.1', '.localhost', '.run.app'];
    const rawAppUrl = (process.env.APP_URL ?? '').trim();
    if (rawAppUrl) {
      try {
        const parsedHost = new URL(rawAppUrl).hostname;
        if (parsedHost && !allowedHosts.includes(parsedHost)) {
          allowedHosts.push(parsedHost);
        }
      } catch {
        // ignore invalid APP_URL
      }
    }

    vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Customer360 AI server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Customer360 AI server cleanly...`);
    const closeVite = vite ? vite.close().catch(() => undefined) : Promise.resolve();
    void closeVite.finally(() => {
      httpServer.close(() => {
        void closeDb().finally(() => process.exit(0));
      });
    });
    setTimeout(() => {
      void closeDb().finally(() => process.exit(0));
    }, 5000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Customer360 AI server:', err);
  process.exit(1);
});
