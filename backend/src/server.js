// src/server.js — AeroResume Enterprise Backend
require("dotenv").config();
const express   = require("express");
const cors      = require("cors");
const helmet    = require("helmet");
const rateLimit = require("express-rate-limit");
const logger    = require("./utils/logger");

const app  = express();
const PORT = process.env.PORT || 4000;

// ── Security headers ──
app.use(helmet());

// ── CORS ──
app.use(cors({
  origin:       process.env.FRONTEND_URL || "http://localhost:3000",
  credentials:  true,
  methods:      ["GET","POST","DELETE","PATCH","PUT"],
  allowedHeaders: ["Content-Type","Authorization"],
}));

// ── Stripe webhook needs raw body — register BEFORE express.json() ──
const planRoutes = require("./routes/plans");
app.use("/api/plans", planRoutes);

// ── JSON body parser ──
app.use(express.json({ limit: "100kb" }));

// ── Global rate limit ──
app.use(rateLimit({
  windowMs: 15 * 60 * 1000, max: 200,
  standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
}));

// ── Request logger ──
app.use((req, _res, next) => {
  logger.info("Request", { method:req.method, path:req.path, ip:req.ip });
  next();
});

// ── Routes ──
app.use("/api/auth",      require("./routes/auth"));
app.use("/api/ai",        require("./routes/ai"));
app.use("/api/cvs",       require("./routes/cvs"));
app.use("/api/analytics", require("./routes/analytics"));
app.use("/api/admin",     require("./routes/admin"));

// ── Health check ──
app.get("/api/health", async (req, res) => {
  const { redis } = require("./services/cache");
  let redisOk     = false;
  try { await redis.ping(); redisOk = true; } catch {}
  res.json({ ok:true, redis:redisOk, time:new Date().toISOString(), env:process.env.NODE_ENV });
});

// ── 404 ──
app.use((_req, res) => res.status(404).json({ error:"Not found" }));

// ── Error handler ──
app.use((err, req, res, _next) => {
  logger.error("Unhandled error", { error:err.message, path:req.path });
  res.status(500).json({ error:"Internal server error" });
});

app.listen(PORT, () => {
  logger.info(`✅ AeroResume Backend running on port ${PORT} [${process.env.NODE_ENV}]`);
});

module.exports = app;
