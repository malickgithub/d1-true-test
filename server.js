import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import mysql from "mysql2/promise";
import nodemailer from "nodemailer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const SITE_ORIGIN = process.env.SITE_ORIGIN || "https://siservices.sn";
const CONTACT_TO = process.env.CONTACT_TO || "contact@siservices.sn";
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 3;
const rateBuckets = new Map();

app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});
app.use(express.json({ limit: "10kb", strict: true }));

let pool;
let transporter;

function getPool() {
  if (pool) return pool;
  const required = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error("Database configuration is incomplete.");
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    charset: "utf8mb4",
    enableKeepAlive: true,
    connectTimeout: 10000
  });
  return pool;
}

function getTransporter() {
  if (transporter) return transporter;
  const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error("Email configuration is incomplete.");
  const port = Number(process.env.SMTP_PORT || 465);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === "true"
      : port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
  return transporter;
}

function cleanText(value) {
  return typeof value === "string" ? value.normalize("NFC").trim() : "";
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function validEmail(value) {
  return value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}
function validPhone(value) {
  return /^[+0-9().\s-]{8,24}$/.test(value) && (value.match(/\d/g) || []).length >= 8;
}
function getIpHash(req) {
  const secret = process.env.IP_HASH_SECRET;
  if (!secret || secret.length < 32) throw new Error("IP hash secret is not configured.");
  return crypto.createHmac("sha256", secret).update(req.ip || "unknown").digest("hex");
}
function isRateLimited(ipHash) {
  const now = Date.now();
  if (rateBuckets.size > 10000) {
    for (const [key, bucket] of rateBuckets) {
      if (now - bucket.startedAt >= RATE_LIMIT_WINDOW_MS) rateBuckets.delete(key);
    }
    if (rateBuckets.size > 10000) rateBuckets.clear();
  }
  const bucket = rateBuckets.get(ipHash);
  if (!bucket || now - bucket.startedAt >= RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(ipHash, { startedAt: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}
function validatePayload(body) {
  const data = {
    nom_complet: cleanText(body?.nom_complet),
    email: cleanText(body?.email).toLowerCase(),
    telephone: cleanText(body?.telephone),
    besoin: cleanText(body?.besoin),
    message: cleanText(body?.message)
  };
  const errors = [];
  if (!data.nom_complet || data.nom_complet.length > 100) errors.push("Nom complet invalide.");
  if (!validEmail(data.email)) errors.push("Adresse e-mail invalide.");
  if (!validPhone(data.telephone)) errors.push("Numéro de téléphone invalide.");
  const needs = [
    "Formalisation", "Formation", "Financement",
    "Mise en relation d'affaires", "Événement",
    "Production, commerce ou exploitation", "Autre"
  ];
  if (!needs.includes(data.besoin)) errors.push("Veuillez sélectionner un besoin valide.");
  if (!data.message || data.message.length > 2000) errors.push("Message invalide (2 000 caractères maximum).");
  if (Object.values(data).some((value) => /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value))) {
    errors.push("Certains caractères ne sont pas autorisés.");
  }
  return { data, errors };
}

app.post("/api/demandes", async (req, res) => {
  // Refuse les appels cross-origin : le formulaire fonctionne sur la même origine.
  if (req.get("origin") !== SITE_ORIGIN) {
    return res.status(403).json({ message: "Origine de requête non autorisée." });
  }
  if (!req.is("application/json")) {
    return res.status(415).json({ message: "Format de requête non accepté." });
  }

  // Honeypot anti-robot : réponse générique sans enregistrer la demande.
  if (typeof req.body?.website === "string" && req.body.website.trim()) {
    return res.status(202).json({ message: "Votre demande a bien été prise en compte." });
  }

  const { data, errors } = validatePayload(req.body);
  if (errors.length) return res.status(400).json({ message: errors[0] });

  let ipHash;
  try {
    ipHash = getIpHash(req);
  } catch {
    return res.status(503).json({ message: "Le formulaire est momentanément indisponible." });
  }
  if (isRateLimited(ipHash)) {
    return res.status(429).json({ message: "Trop de tentatives. Merci de réessayer dans 15 minutes." });
  }

  const userAgent = cleanText(req.get("user-agent") || "").slice(0, 512) || null;
  let insertId;
  try {
    const db = getPool();
    const [result] = await db.execute(
      "INSERT INTO demandes (nom_complet, email, telephone, besoin, message, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [data.nom_complet, data.email, data.telephone, data.besoin, data.message, ipHash, userAgent]
    );
    insertId = result.insertId;
  } catch (error) {
    console.error("Contact request database insert failed:", error.code || "DB_ERROR");
    return res.status(503).json({ message: "Impossible d’enregistrer votre demande pour le moment. Réessayez plus tard." });
  }

  try {
    const mailer = getTransporter();
    const safe = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, escapeHtml(value)]));
    await mailer.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: CONTACT_TO,
      replyTo: data.email,
      subject: "Nouvelle demande via le site SI Services",
      text: [
        "Nouvelle demande reçue sur siservices.sn",
        "Nom : " + data.nom_complet,
        "E-mail : " + data.email,
        "Téléphone : " + data.telephone,
        "Besoin : " + data.besoin,
        "",
        "Message :",
        data.message,
        "",
        "Référence : " + insertId
      ].join("\n"),
      html: "<h2>Nouvelle demande SI Services</h2>" +
        "<p><strong>Nom :</strong> " + safe.nom_complet + "</p>" +
        "<p><strong>E-mail :</strong> " + safe.email + "</p>" +
        "<p><strong>Téléphone :</strong> " + safe.telephone + "</p>" +
        "<p><strong>Besoin :</strong> " + safe.besoin + "</p>" +
        "<p><strong>Message :</strong><br>" + safe.message.replace(/\n/g, "<br>") + "</p>" +
        "<p>Référence : " + insertId + "</p>"
    });
    return res.status(201).json({ message: "Votre demande a bien été enregistrée. Notre équipe vous contactera." });
  } catch (error) {
    // La demande est déjà en base : ne pas inviter le visiteur à la renvoyer.
    console.error("Contact notification email failed for request", insertId, error.code || "SMTP_ERROR");
    return res.status(202).json({ message: "Votre demande a été enregistrée. L’envoi de la notification est temporairement retardé." });
  }
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

const distPath = path.join(__dirname, "dist");

// Le HTML autonome de référence est servi directement à la racine.
// Vite copie le dossier public/ dans dist/ pendant le build.
app.get("/", (_req, res) => {
  res.sendFile(path.join(distPath, "assets", "siservices", "index.html"), (error) => {
    if (error && !res.headersSent) res.status(503).send("Site en cours de préparation.");
  });
});

app.use(express.static(distPath, { index: false, maxAge: "1h" }));
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ message: "Route introuvable." });
  }
  return res.status(404).send("Page introuvable.");
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log("SI Services application listening on port", PORT);
});
function shutdown() {
  server.close(async () => {
    if (pool) await pool.end().catch(() => {});
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
