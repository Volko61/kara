import { Database } from "bun:sqlite";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const PUBLIC_DIR = path.join(import.meta.dir, "public");
const DB_PATH = path.join(DATA_DIR, "kara.db");
const ENV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "kara-y2k";
const SESSION_SECRET = process.env.SESSION_SECRET || createHash("sha256").update(`kara-session:${ENV_ADMIN_PASSWORD}`).digest("hex");
const SESSION_COOKIE = "kara_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024;

mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new Database(DB_PATH, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  artist_name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  location TEXT NOT NULL,
  hero_kicker TEXT NOT NULL,
  hero_title TEXT NOT NULL,
  hero_subtitle TEXT NOT NULL,
  bio TEXT NOT NULL,
  about_text TEXT NOT NULL,
  contact_text TEXT NOT NULL,
  instagram TEXT NOT NULL,
  instagram_url TEXT NOT NULL,
  email TEXT NOT NULL,
  footer_note TEXT NOT NULL,
  show_book INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS series (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  cover_photo_id TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  series_id TEXT REFERENCES series(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  thumb_filename TEXT,
  original_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  credit TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`);

const nowIso = () => new Date().toISOString();
const newId = (prefix) => `${prefix}_${randomBytes(8).toString("hex")}`;

const DEFAULT_SETTINGS = {
  artist_name: "Kara",
  tagline: "Photographe & modèle",
  location: "Normandie, FR",
  hero_kicker: "",
  hero_title: "KARA",
  hero_subtitle: "",
  bio: "Photographe et modèle en Normandie.",
  about_text: "Photographe et modèle en Normandie. Dispo pour des shootings et des collabs.",
  contact_text: "Pour un shooting ou une collab, écris-moi sur Instagram.",
  instagram: "_kara_rch_",
  instagram_url: "https://www.instagram.com/_kara_rch_/",
  email: "",
  footer_note: "Kara — Photographe & modèle",
  show_book: 1,
};

const DEMO_SERIES = [
  {
    title: "Nocturne",
    subtitle: "Série de nuit",
    category: "Portrait",
    year: "2026",
    description: "Quelques images prises à la tombée du jour.",
    palette: ["#071325", "#0e3b5c", "#5ce1ff", "#ff5bd8"],
  },
  {
    title: "Rouge Velours",
    subtitle: "Rouge & noir",
    category: "Éditorial",
    year: "2026",
    description: "Une série en rouge et noir.",
    palette: ["#19040a", "#6e0d26", "#ff4f86", "#ffd0a8"],
  },
  {
    title: "Eau Trouble",
    subtitle: "Série aquatique",
    category: "Mode",
    year: "2025",
    description: "Des images prises près de l’eau.",
    palette: ["#041a18", "#0f4a45", "#b9ff5c", "#79e8ff"],
  },
];

function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function demoSvg({ title, subtitle, palette, index }) {
  const [bg, mid, glow, pop] = palette;
  const uid = `d${index}`;
  const w = index % 3 === 1 ? 1200 : 1200;
  const h = index % 3 === 1 ? 1000 : index % 3 === 2 ? 1600 : 1500;
  const cx = 240 + ((index * 173) % 720);
  const cy = 280 + ((index * 211) % 820);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg${uid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}"/>
      <stop offset="0.55" stop-color="${mid}"/>
      <stop offset="1" stop-color="${bg}"/>
    </linearGradient>
    <radialGradient id="glow${uid}" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${glow}" stop-opacity="0.95"/>
      <stop offset="0.55" stop-color="${glow}" stop-opacity="0.32"/>
      <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="pop${uid}" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${pop}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${pop}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="chrome${uid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.28" stop-color="${glow}"/>
      <stop offset="0.52" stop-color="#ffffff"/>
      <stop offset="0.78" stop-color="${pop}"/>
      <stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <linearGradient id="fade${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${bg}" stop-opacity="0"/>
      <stop offset="1" stop-color="${bg}" stop-opacity="0.92"/>
    </linearGradient>
    <filter id="blur${uid}" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="90"/>
    </filter>
    <pattern id="grid${uid}" width="72" height="72" patternUnits="userSpaceOnUse">
      <path d="M 72 0 L 0 0 0 72" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1"/>
    </pattern>
    <pattern id="lines${uid}" width="8" height="8" patternUnits="userSpaceOnUse">
      <rect width="8" height="4" fill="#000000" fill-opacity="0.10"/>
    </pattern>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg${uid})"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) * 0.42}" fill="url(#glow${uid})" filter="url(#blur${uid})"/>
  <circle cx="${w - cx * 0.55}" cy="${h - cy * 0.45}" r="${Math.min(w, h) * 0.28}" fill="url(#pop${uid})" filter="url(#blur${uid})"/>
  <rect width="${w}" height="${h}" fill="url(#grid${uid})"/>
  <g opacity="0.85">
    <circle cx="${w * 0.5}" cy="${h * 0.46}" r="${Math.min(w, h) * 0.25}" fill="none" stroke="url(#chrome${uid})" stroke-width="3"/>
    <circle cx="${w * 0.5}" cy="${h * 0.46}" r="${Math.min(w, h) * 0.19}" fill="none" stroke="#ffffff" stroke-opacity="0.3" stroke-width="1" stroke-dasharray="4 12"/>
    <path d="M ${w * 0.5} ${h * 0.46 - Math.min(w, h) * 0.31} L ${w * 0.5 + Math.min(w, h) * 0.08} ${h * 0.46 - Math.min(w, h) * 0.08} L ${w * 0.5 + Math.min(w, h) * 0.31} ${h * 0.46} L ${w * 0.5 + Math.min(w, h) * 0.08} ${h * 0.46 + Math.min(w, h) * 0.08} L ${w * 0.5} ${h * 0.46 + Math.min(w, h) * 0.31} L ${w * 0.5 - Math.min(w, h) * 0.08} ${h * 0.46 + Math.min(w, h) * 0.08} L ${w * 0.5 - Math.min(w, h) * 0.31} ${h * 0.46} L ${w * 0.5 - Math.min(w, h) * 0.08} ${h * 0.46 - Math.min(w, h) * 0.08} Z" fill="url(#chrome${uid})" opacity="0.9"/>
  </g>
  <text x="68" y="112" fill="#ffffff" fill-opacity="0.8" font-family="'Courier New', monospace" font-size="24" letter-spacing="10">KARA</text>
  <text x="${w - 68}" y="112" text-anchor="end" fill="#ffffff" fill-opacity="0.8" font-family="'Courier New', monospace" font-size="22" letter-spacing="4">0${index + 1}</text>
  <rect x="0" y="${h - 500}" width="${w}" height="500" fill="url(#fade${uid})"/>
  <text x="64" y="${h - 196}" fill="#ffffff" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="${Math.min(120, w * 0.1)}" letter-spacing="-2">${xmlEscape(title)}</text>
  <text x="68" y="${h - 132}" fill="#ffffff" fill-opacity="0.8" font-family="'Courier New', monospace" font-size="25" letter-spacing="5">${xmlEscape(subtitle.toUpperCase())}</text>
  <g transform="translate(68 ${h - 88})">
    <rect width="176" height="42" rx="21" fill="#ffffff" fill-opacity="0.12" stroke="#ffffff" stroke-opacity="0.55"/>
    <text x="88" y="28" text-anchor="middle" fill="#ffffff" font-family="'Courier New', monospace" font-size="19" letter-spacing="4">DÉMO</text>
  </g>
  <rect width="${w}" height="${h}" fill="url(#lines${uid})" opacity="0.5"/>
</svg>`;
}

function seedDatabase() {
  const settingsRow = db.query("SELECT id FROM settings WHERE id = 1").get();
  if (!settingsRow) {
    const t = nowIso();
    db.query(`INSERT INTO settings (
      id, artist_name, tagline, location, hero_kicker, hero_title, hero_subtitle, bio,
      about_text, contact_text, instagram, instagram_url, email, footer_note, show_book, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      DEFAULT_SETTINGS.artist_name,
      DEFAULT_SETTINGS.tagline,
      DEFAULT_SETTINGS.location,
      DEFAULT_SETTINGS.hero_kicker,
      DEFAULT_SETTINGS.hero_title,
      DEFAULT_SETTINGS.hero_subtitle,
      DEFAULT_SETTINGS.bio,
      DEFAULT_SETTINGS.about_text,
      DEFAULT_SETTINGS.contact_text,
      DEFAULT_SETTINGS.instagram,
      DEFAULT_SETTINGS.instagram_url,
      DEFAULT_SETTINGS.email,
      DEFAULT_SETTINGS.footer_note,
      DEFAULT_SETTINGS.show_book,
      t,
    );
  }

  const seriesCount = db.query("SELECT COUNT(*) AS n FROM series").get().n;
  if (seriesCount > 0) return;

  const t = nowIso();
  let photoIndex = 0;
  db.transaction(() => {
    DEMO_SERIES.forEach((s, sIndex) => {
      const seriesId = newId("s");
      db.query(`INSERT INTO series (id, title, subtitle, description, year, category, cover_photo_id, position, published, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 1, ?, ?)`).run(
        seriesId, s.title, s.subtitle, s.description, s.year, s.category, sIndex, t, t,
      );
      for (let p = 0; p < 2; p++) {
        const photoId = newId("p");
        const variantIndex = photoIndex;
        photoIndex += 1;
        const filename = `demo_${photoId}_v3.svg`;
        const svg = demoSvg({
          title: s.title,
          subtitle: p === 0 ? s.subtitle : `${s.subtitle} · ${s.year}`,
          palette: s.palette,
          index: variantIndex,
        });
        writeFileSync(path.join(UPLOADS_DIR, filename), svg, "utf8");
        const w = 1200;
        const h = variantIndex % 3 === 1 ? 1000 : variantIndex % 3 === 2 ? 1600 : 1500;
        db.query(`INSERT INTO photos (id, series_id, filename, thumb_filename, original_name, title, caption, credit, year, width, height, position, published, featured, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`).run(
          photoId,
          seriesId,
          filename,
          filename,
          `${s.title} — visuel ${p + 1}`,
          s.title,
          p === 0 ? s.description : "",
          "Kara",
          s.year,
          w,
          h,
          p,
          p === 0 && sIndex < 3 ? 1 : 0,
          t,
          t,
        );
        if (p === 0) {
          db.query("UPDATE series SET cover_photo_id = ? WHERE id = ?").run(photoId, seriesId);
        }
      }
    });
  })();
}

seedDatabase();

function migrateDemoSvgs() {
  const rows = db.query("SELECT id, filename FROM photos WHERE filename LIKE 'demo_%.svg'").all();
  for (const row of rows) {
    if (row.filename.includes("_v3.svg")) continue;
    const oldFile = path.join(UPLOADS_DIR, row.filename);
    if (!existsSync(oldFile)) continue;
    const svg = readFileSync(oldFile, "utf8");
    const next = svg
      .replaceAll("KARA / ARCHIVE", "KARA")
      .replaceAll("DÉMO · Y2K", "DÉMO")
      .replace(/>N° 0(\d)</g, ">0$1<")
      .replaceAll("PORTRAITS À LA LUMIÈRE FROIDE", "SÉRIE DE NUIT")
      .replaceAll("PORTRAITS DE NUIT", "SÉRIE DE NUIT")
      .replaceAll("PORTRAIT · 2026", "SÉRIE DE NUIT · 2026")
      .replaceAll("ÉDITORIAL COULEUR", "ROUGE &amp; NOIR")
      .replaceAll("ÉDITORIAL · 2026", "ROUGE &amp; NOIR · 2026")
      .replaceAll("ÉDITORIAL", "ROUGE &amp; NOIR")
      .replaceAll("MODE · 2025", "SÉRIE AQUATIQUE · 2025");
    const newFilename = row.filename.replace(/(?:_v2)?\.svg$/i, "_v3.svg");
    writeFileSync(path.join(UPLOADS_DIR, newFilename), next, "utf8");
    unlinkSync(oldFile);
    db.query("UPDATE photos SET filename = ?, thumb_filename = ? WHERE id = ?").run(newFilename, newFilename, row.id);
  }
}

migrateDemoSvgs();

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": [
      "default-src 'self'",
      "script-src 'self' https://static.cloudflareinsights.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self' https://cloudflareinsights.com",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  };
}

function instagramUrlFromHandle(handle) {
  const raw = String(handle || "").trim();
  if (!raw) return "https://www.instagram.com/";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://www.instagram.com/${raw.replace(/^@+/, "")}/`;
}

function mapSettings(row) {
  return {
    artistName: row.artist_name,
    tagline: row.tagline,
    location: row.location,
    heroKicker: row.hero_kicker,
    heroTitle: row.hero_title,
    heroSubtitle: row.hero_subtitle,
    bio: row.bio,
    aboutText: row.about_text,
    contactText: row.contact_text,
    instagram: row.instagram,
    instagramUrl: row.instagram_url,
    email: row.email,
    footerNote: row.footer_note,
    showBook: Boolean(row.show_book),
    updatedAt: row.updated_at,
  };
}

function getSettingsRow() {
  return db.query("SELECT * FROM settings WHERE id = 1").get();
}

function mapPhoto(row) {
  return {
    id: row.id,
    seriesId: row.series_id,
    filename: row.filename,
    thumbFilename: row.thumb_filename || row.filename,
    originalName: row.original_name,
    title: row.title,
    caption: row.caption,
    credit: row.credit,
    year: row.year,
    width: row.width,
    height: row.height,
    position: row.position,
    published: Boolean(row.published),
    featured: Boolean(row.featured),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    url: `/uploads/${row.filename}`,
    thumbUrl: `/uploads/${row.thumb_filename || row.filename}`,
  };
}

function getPublicData() {
  const settings = mapSettings(getSettingsRow());
  const seriesRows = db.query("SELECT * FROM series WHERE published = 1 ORDER BY position ASC, created_at ASC").all();
  const photoRows = db.query(`
    SELECT p.*, s.title AS series_title, s.position AS series_position
    FROM photos p
    JOIN series s ON s.id = p.series_id
    WHERE p.published = 1 AND s.published = 1
    ORDER BY s.position ASC, s.created_at ASC, p.position ASC, p.created_at ASC
  `).all();
  const photos = photoRows.map((row) => ({
    ...mapPhoto(row),
    seriesTitle: row.series_title,
  }));

  const series = seriesRows.map((row) => {
    const seriesPhotos = photos.filter((p) => p.seriesId === row.id);
    const cover = seriesPhotos.find((p) => p.id === row.cover_photo_id) || seriesPhotos[0] || null;
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      description: row.description,
      year: row.year,
      category: row.category,
      published: true,
      position: row.position,
      cover: cover ? { id: cover.id, url: cover.url, thumbUrl: cover.thumbUrl, width: cover.width, height: cover.height, title: cover.title } : null,
      count: seriesPhotos.length,
    };
  });

  return { settings, series, photos };
}

function getAdminData() {
  const settings = mapSettings(getSettingsRow());
  const seriesRows = db.query("SELECT * FROM series ORDER BY position ASC, created_at ASC").all();
  const photoRows = db.query(`
    SELECT p.*, s.title AS series_title, s.position AS series_position
    FROM photos p
    LEFT JOIN series s ON s.id = p.series_id
    ORDER BY COALESCE(s.position, 999999) ASC, s.created_at ASC, p.position ASC, p.created_at ASC
  `).all();
  const photos = photoRows.map((row) => ({
    ...mapPhoto(row),
    seriesTitle: row.series_title || "Sans série",
  }));
  const series = seriesRows.map((row) => {
    const seriesPhotos = photos.filter((p) => p.seriesId === row.id);
    const cover = seriesPhotos.find((p) => p.id === row.cover_photo_id) || seriesPhotos[0] || null;
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      description: row.description,
      year: row.year,
      category: row.category,
      coverPhotoId: row.cover_photo_id,
      position: row.position,
      published: Boolean(row.published),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      cover: cover ? { id: cover.id, thumbUrl: cover.thumbUrl, url: cover.url } : null,
      count: seriesPhotos.length,
      publishedCount: seriesPhotos.filter((p) => p.published).length,
    };
  });
  return { settings, series, photos };
}

function nextPosition(table, seriesId) {
  const row = db.query(`SELECT COALESCE(MAX(position), -1) AS m FROM ${table} WHERE series_id = ?`).get(seriesId);
  return (row?.m ?? -1) + 1;
}

function removeUpload(filename) {
  if (!filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) return;
  const full = path.join(UPLOADS_DIR, filename);
  try {
    if (existsSync(full)) unlinkSync(full);
  } catch (error) {
    console.error("Failed to remove upload", filename, error);
  }
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

function verifyEnvPassword(password) {
  const a = createHash("sha256").update(String(password)).digest();
  const b = createHash("sha256").update(String(ENV_ADMIN_PASSWORD)).digest();
  return timingSafeEqual(a, b);
}

async function verifyPassword(password) {
  const row = db.query("SELECT password_hash FROM auth WHERE id = 1").get();
  if (row?.password_hash) {
    try {
      return await Bun.password.verify(String(password), row.password_hash);
    } catch {
      return false;
    }
  }
  return verifyEnvPassword(password);
}

function signSession(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function isAuthenticated(request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return false;
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;
  const expected = createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return payload?.sub === "admin" && typeof payload.exp === "number" && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function isSecureRequest(request) {
  const proto = request.headers.get("x-forwarded-proto") || "";
  if (proto.split(",")[0].trim() === "https") return true;
  const cfVisitor = request.headers.get("cf-visitor") || "";
  if (cfVisitor.includes('"scheme":"https"')) return true;
  try {
    if (new URL(request.url).protocol === "https:") return true;
  } catch {}
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
  if (host && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(host)) return true;
  return false;
}

function sessionCookie(request, token, maxAgeSeconds = SESSION_TTL_MS / 1000) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(request)) parts.push("Secure");
  return parts.join("; ");
}

function checkCsrf(request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) return true;
  if (request.headers.get("x-kara-admin") !== "1") return false;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
      if (host && originHost !== host.split(",")[0].trim()) return false;
    } catch {
      return false;
    }
  }
  return true;
}

const loginAttempts = new Map();

function clientIp(request) {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "unknown";
}

function checkLoginRate(request) {
  const ip = clientIp(request);
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.reset < now) {
    loginAttempts.set(ip, { count: 0, reset: now + 15 * 60 * 1000 });
    return { allowed: true, ip };
  }
  return { allowed: entry.count < 12, ip };
}

function recordLoginFailure(ip) {
  const entry = loginAttempts.get(ip) || { count: 0, reset: Date.now() + 15 * 60 * 1000 };
  entry.count += 1;
  loginAttempts.set(ip, entry);
}

/* ------------------------------------------------------------------ */
/* Upload validation                                                   */
/* ------------------------------------------------------------------ */

function detectImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  const gif = buffer.subarray(0, 6).toString("ascii");
  if (gif === "GIF87a" || gif === "GIF89a") return "gif";
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 32).toString("latin1");
    if (/avif|avis|mif1|heic|heix/i.test(brand)) return /heic|heix/i.test(brand) ? null : "avif";
  }
  return null;
}

function clampInt(value, min, max, fallback = null) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanString(value, max = 500) {
  return String(value ?? "").trim().slice(0, max);
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

async function handleApi(request, url, method) {
  const pathname = url.pathname;

  if (pathname === "/healthz" && method === "GET") {
    return json({ ok: true, time: nowIso() });
  }

  if (pathname === "/api/public/site" && method === "GET") {
    return json(getPublicData());
  }

  if (!pathname.startsWith("/api/admin/")) return null;

  if (!checkCsrf(request)) {
    return json({ error: "Requête refusée (CSRF)." }, 403);
  }

  if (pathname === "/api/admin/session" && method === "GET") {
    return json({ authenticated: isAuthenticated(request) });
  }

  if (pathname === "/api/admin/login" && method === "POST") {
    const rate = checkLoginRate(request);
    if (!rate.allowed) {
      return json({ error: "Trop de tentatives. Réessaie dans quelques minutes." }, 429);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password || !(await verifyPassword(password))) {
      recordLoginFailure(rate.ip);
      return json({ error: "Mot de passe incorrect." }, 401);
    }
    loginAttempts.delete(rate.ip);
    const token = signSession({ sub: "admin", iat: Date.now(), exp: Date.now() + SESSION_TTL_MS });
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, token) });
  }

  if (pathname === "/api/admin/logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
  }

  if (!isAuthenticated(request)) {
    return json({ error: "Non autorisé." }, 401);
  }

  if (pathname === "/api/admin/data" && method === "GET") {
    return json(getAdminData());
  }

  if (pathname === "/api/admin/export" && method === "GET") {
    const payload = {
      version: 1,
      exportedAt: nowIso(),
      ...getAdminData(),
    };
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="kara-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (pathname === "/api/admin/settings" && method === "PUT") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const current = getSettingsRow();
    const textFields = [
      ["artist_name", "artistName", 80],
      ["tagline", "tagline", 120],
      ["location", "location", 120],
      ["hero_kicker", "heroKicker", 140],
      ["hero_title", "heroTitle", 80],
      ["hero_subtitle", "heroSubtitle", 300],
      ["bio", "bio", 2000],
      ["about_text", "aboutText", 4000],
      ["contact_text", "contactText", 2000],
      ["instagram", "instagram", 120],
      ["email", "email", 180],
      ["footer_note", "footerNote", 240],
    ];
    const next = { ...current };
    for (const [column, key, max] of textFields) {
      if (typeof body?.[key] === "string") next[column] = cleanString(body[key], max);
    }
    if (!next.artist_name) next.artist_name = "Kara";
    next.instagram_url = instagramUrlFromHandle(next.instagram);
    if (typeof body?.showBook === "boolean") next.show_book = body.showBook ? 1 : 0;
    next.updated_at = nowIso();
    db.query(`UPDATE settings SET
      artist_name = ?, tagline = ?, location = ?, hero_kicker = ?, hero_title = ?, hero_subtitle = ?,
      bio = ?, about_text = ?, contact_text = ?, instagram = ?, instagram_url = ?, email = ?,
      footer_note = ?, show_book = ?, updated_at = ?
      WHERE id = 1`).run(
      next.artist_name, next.tagline, next.location, next.hero_kicker, next.hero_title, next.hero_subtitle,
      next.bio, next.about_text, next.contact_text, next.instagram, next.instagram_url, next.email,
      next.footer_note, next.show_book, next.updated_at,
    );
    return json({ settings: mapSettings(getSettingsRow()) });
  }

  if (pathname === "/api/admin/password" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    if (!(await verifyPassword(currentPassword))) {
      return json({ error: "Mot de passe actuel incorrect." }, 401);
    }
    if (newPassword.length < 8) {
      return json({ error: "Le nouveau mot de passe doit contenir au moins 8 caractères." }, 400);
    }
    const hash = await Bun.password.hash(newPassword, { algorithm: "argon2id" });
    db.query(`INSERT INTO auth (id, password_hash, updated_at) VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`).run(hash, nowIso());
    return json({ ok: true });
  }

  if (pathname === "/api/admin/series" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const title = cleanString(body?.title, 120);
    if (!title) return json({ error: "Le titre de la série est obligatoire." }, 400);
    const id = newId("s");
    const t = nowIso();
    const max = db.query("SELECT COALESCE(MAX(position), -1) AS m FROM series").get().m;
    db.query(`INSERT INTO series (id, title, subtitle, description, year, category, cover_photo_id, position, published, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`).run(
      id,
      title,
      cleanString(body?.subtitle, 160),
      cleanString(body?.description, 1200),
      cleanString(body?.year, 20),
      cleanString(body?.category, 80),
      max + 1,
      body?.published === false ? 0 : 1,
      t,
      t,
    );
    return json({ series: getAdminData().series.find((s) => s.id === id) }, 201);
  }

  if (pathname === "/api/admin/series/reorder" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === "string") : [];
    const t = nowIso();
    db.transaction(() => {
      ids.forEach((id, index) => {
        db.query("UPDATE series SET position = ?, updated_at = ? WHERE id = ?").run(index, t, id);
      });
    })();
    return json({ ok: true });
  }

  const seriesMatch = /^\/api\/admin\/series\/([^/]+)$/.exec(pathname);
  if (seriesMatch) {
    const id = decodeURIComponent(seriesMatch[1]);
    const existing = db.query("SELECT * FROM series WHERE id = ?").get(id);
    if (!existing) return json({ error: "Série introuvable." }, 404);

    if (method === "PUT") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Requête invalide." }, 400);
      }
      const title = body?.title !== undefined ? cleanString(body.title, 120) : existing.title;
      if (!title) return json({ error: "Le titre de la série est obligatoire." }, 400);
      let coverPhotoId = existing.cover_photo_id;
      if (body?.coverPhotoId === null || body?.coverPhotoId === "") {
        coverPhotoId = null;
      } else if (typeof body?.coverPhotoId === "string") {
        const candidate = db.query("SELECT id FROM photos WHERE id = ? AND series_id = ?").get(body.coverPhotoId, id);
        if (candidate) coverPhotoId = candidate.id;
      }
      db.query(`UPDATE series SET title = ?, subtitle = ?, description = ?, year = ?, category = ?,
        cover_photo_id = ?, published = ?, updated_at = ? WHERE id = ?`).run(
        title,
        body?.subtitle !== undefined ? cleanString(body.subtitle, 160) : existing.subtitle,
        body?.description !== undefined ? cleanString(body.description, 1200) : existing.description,
        body?.year !== undefined ? cleanString(body.year, 20) : existing.year,
        body?.category !== undefined ? cleanString(body.category, 80) : existing.category,
        coverPhotoId,
        body?.published !== undefined ? (body.published ? 1 : 0) : existing.published,
        nowIso(),
        id,
      );
      return json({ series: getAdminData().series.find((s) => s.id === id) });
    }

    if (method === "DELETE") {
      const photos = db.query("SELECT filename, thumb_filename FROM photos WHERE series_id = ?").all(id);
      db.transaction(() => {
        db.query("DELETE FROM photos WHERE series_id = ?").run(id);
        db.query("DELETE FROM series WHERE id = ?").run(id);
      })();
      for (const p of photos) {
        removeUpload(p.filename);
        if (p.thumb_filename && p.thumb_filename !== p.filename) removeUpload(p.thumb_filename);
      }
      return json({ ok: true });
    }
  }

  if (pathname === "/api/admin/photos" && method === "POST") {
    let form;
    try {
      form = await request.formData();
    } catch {
      return json({ error: "Fichier invalide ou trop volumineux." }, 400);
    }
    const file = form.get("file");
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return json({ error: "Aucun fichier reçu." }, 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return json({ error: `Fichier trop lourd (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} Mo).` }, 413);
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = detectImage(buffer);
    if (!ext) {
      return json({ error: "Format non supporté. Utilise JPG, PNG, WebP, GIF ou AVIF." }, 400);
    }
    const seriesId = cleanString(form.get("seriesId"), 80);
    const series = db.query("SELECT id FROM series WHERE id = ?").get(seriesId);
    if (!series) return json({ error: "Choisis une série existante pour cette photo." }, 400);

    const id = newId("p");
    const filename = `${id}.${ext}`;
    let thumbFilename = filename;
    const thumb = form.get("thumb");
    if (thumb && typeof thumb !== "string" && typeof thumb.arrayBuffer === "function" && thumb.size <= 6 * 1024 * 1024) {
      const thumbBuffer = Buffer.from(await thumb.arrayBuffer());
      const thumbExt = detectImage(thumbBuffer);
      if (thumbExt) {
        thumbFilename = `${id}_t.${thumbExt}`;
        await Bun.write(path.join(UPLOADS_DIR, thumbFilename), thumbBuffer);
      }
    }
    await Bun.write(path.join(UPLOADS_DIR, filename), buffer);

    const originalName = cleanString(file.name || form.get("originalName") || "photo", 200);
    const fallbackTitle = originalName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Sans titre";
    const title = cleanString(form.get("title"), 160) || fallbackTitle;
    const t = nowIso();
    const position = nextPosition("photos", seriesId);
    db.query(`INSERT INTO photos (id, series_id, filename, thumb_filename, original_name, title, caption, credit, year, width, height, position, published, featured, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id,
      seriesId,
      filename,
      thumbFilename,
      originalName,
      title,
      cleanString(form.get("caption"), 1200),
      cleanString(form.get("credit"), 160),
      cleanString(form.get("year"), 20),
      clampInt(form.get("width"), 1, 30000, null),
      clampInt(form.get("height"), 1, 30000, null),
      position,
      form.get("published") === "0" ? 0 : 1,
      form.get("featured") === "1" ? 1 : 0,
      t,
      t,
    );
    const currentSeries = db.query("SELECT cover_photo_id FROM series WHERE id = ?").get(seriesId);
    if (!currentSeries?.cover_photo_id) {
      db.query("UPDATE series SET cover_photo_id = ?, updated_at = ? WHERE id = ?").run(id, t, seriesId);
    }
    const row = db.query("SELECT * FROM photos WHERE id = ?").get(id);
    return json({ photo: mapPhoto(row) }, 201);
  }

  if (pathname === "/api/admin/photos/reorder" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === "string") : [];
    const t = nowIso();
    db.transaction(() => {
      ids.forEach((id, index) => {
        db.query("UPDATE photos SET position = ?, updated_at = ? WHERE id = ?").run(index, t, id);
      });
    })();
    return json({ ok: true });
  }

  const coverMatch = /^\/api\/admin\/photos\/([^/]+)\/cover$/.exec(pathname);
  if (coverMatch && method === "POST") {
    const id = decodeURIComponent(coverMatch[1]);
    const photo = db.query("SELECT * FROM photos WHERE id = ?").get(id);
    if (!photo) return json({ error: "Photo introuvable." }, 404);
    if (!photo.series_id) return json({ error: "Cette photo n’est rattachée à aucune série." }, 400);
    db.query("UPDATE series SET cover_photo_id = ?, updated_at = ? WHERE id = ?").run(id, nowIso(), photo.series_id);
    return json({ ok: true });
  }

  const photoMatch = /^\/api\/admin\/photos\/([^/]+)$/.exec(pathname);
  if (photoMatch) {
    const id = decodeURIComponent(photoMatch[1]);
    const existing = db.query("SELECT * FROM photos WHERE id = ?").get(id);
    if (!existing) return json({ error: "Photo introuvable." }, 404);

    if (method === "PUT") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Requête invalide." }, 400);
      }
      const oldSeriesId = existing.series_id;
      let seriesId = existing.series_id;
      let position = existing.position;
      if (typeof body?.seriesId === "string" && body.seriesId !== existing.series_id) {
        const target = db.query("SELECT id FROM series WHERE id = ?").get(body.seriesId);
        if (!target) return json({ error: "Série cible introuvable." }, 400);
        seriesId = body.seriesId;
        position = nextPosition("photos", seriesId);
      }
      if (body?.position !== undefined) {
        position = clampInt(body.position, 0, 100000, position);
      }
      const updatedAt = nowIso();
      db.query(`UPDATE photos SET series_id = ?, title = ?, caption = ?, credit = ?, year = ?,
        position = ?, published = ?, featured = ?, updated_at = ? WHERE id = ?`).run(
        seriesId,
        body?.title !== undefined ? cleanString(body.title, 160) : existing.title,
        body?.caption !== undefined ? cleanString(body.caption, 1200) : existing.caption,
        body?.credit !== undefined ? cleanString(body.credit, 160) : existing.credit,
        body?.year !== undefined ? cleanString(body.year, 20) : existing.year,
        position,
        body?.published !== undefined ? (body.published ? 1 : 0) : existing.published,
        body?.featured !== undefined ? (body.featured ? 1 : 0) : existing.featured,
        updatedAt,
        id,
      );
      if (seriesId !== oldSeriesId && oldSeriesId) {
        const oldSeries = db.query("SELECT cover_photo_id FROM series WHERE id = ?").get(oldSeriesId);
        if (oldSeries?.cover_photo_id === id) {
          const nextCover = db.query("SELECT id FROM photos WHERE series_id = ? ORDER BY position ASC, created_at ASC LIMIT 1").get(oldSeriesId);
          db.query("UPDATE series SET cover_photo_id = ?, updated_at = ? WHERE id = ?").run(nextCover?.id || null, updatedAt, oldSeriesId);
        }
      }
      return json({ photo: mapPhoto(db.query("SELECT * FROM photos WHERE id = ?").get(id)) });
    }

    if (method === "DELETE") {
      const series = existing.series_id ? db.query("SELECT * FROM series WHERE id = ?").get(existing.series_id) : null;
      db.query("DELETE FROM photos WHERE id = ?").run(id);
      if (series && series.cover_photo_id === id) {
        const next = db.query("SELECT id FROM photos WHERE series_id = ? ORDER BY position ASC, created_at ASC LIMIT 1").get(existing.series_id);
        db.query("UPDATE series SET cover_photo_id = ?, updated_at = ? WHERE id = ?").run(next?.id || null, nowIso(), existing.series_id);
      }
      removeUpload(existing.filename);
      if (existing.thumb_filename && existing.thumb_filename !== existing.filename) removeUpload(existing.thumb_filename);
      return json({ ok: true });
    }
  }

  return json({ error: "Route introuvable." }, 404);
}

/* ------------------------------------------------------------------ */
/* Static files                                                        */
/* ------------------------------------------------------------------ */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function serveFile(filePath, { cache = "no-cache", immutable = false, method = "GET" } = {}) {
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return new Response("Not found", { status: 404 });
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    ...securityHeaders(),
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : cache,
  };
  if (method === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(Bun.file(filePath), { status: 200, headers });
}

function serveStatic(pathname, method) {
  if (pathname === "/uploads" || pathname.startsWith("/uploads/")) {
    const name = pathname.slice("/uploads/".length);
    if (!name || name.includes("/") || name.includes("\\") || name.includes("..") || !/^[a-zA-Z0-9._-]+$/.test(name)) {
      return new Response("Not found", { status: 404 });
    }
    return serveFile(path.join(UPLOADS_DIR, name), { immutable: true, method });
  }

  let file = null;
  if (pathname === "/" || pathname === "/index.html") file = "index.html";
  else if (pathname === "/admin" || pathname === "/admin/" || pathname === "/admin.html") file = "admin.html";
  else if (pathname === "/favicon.svg" || pathname === "/robots.txt") file = pathname.slice(1);
  else if (pathname === "/styles.css" || pathname === "/app.js" || pathname === "/admin.css" || pathname === "/admin.js") file = pathname.slice(1);

  if (!file) return new Response("Not found", { status: 404 });
  return serveFile(path.join(PUBLIC_DIR, file), { cache: "no-cache", method });
}

/* ------------------------------------------------------------------ */
/* Server                                                              */
/* ------------------------------------------------------------------ */

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  maxRequestBodySize: 64 * 1024 * 1024,
  async fetch(request) {
    try {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();

      if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") {
        const apiResponse = await handleApi(request, url, method);
        if (apiResponse) return apiResponse;
        return json({ error: "Route introuvable." }, 404);
      }

      if (method !== "GET" && method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      return serveStatic(url.pathname, method);
    } catch (error) {
      console.error("Request error:", error);
      return json({ error: "Erreur serveur." }, 500);
    }
  },
  error(error) {
    console.error(error);
    return new Response("Erreur serveur", { status: 500 });
  },
});

console.log(`Kara site listening on http://0.0.0.0:${server.port}`);
if (!process.env.ADMIN_PASSWORD) {
  console.warn("ADMIN_PASSWORD is not set; using the development default password.");
}
if (!process.env.SESSION_SECRET) {
  console.warn("SESSION_SECRET is not set; deriving it from ADMIN_PASSWORD.");
}
