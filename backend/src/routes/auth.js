// src/routes/auth.js — Supabase Auth routes
require("dotenv").config();
const express   = require("express");
const rateLimit = require("express-rate-limit");
const { body, validationResult } = require("express-validator");
const supabase  = require("../config/supabase");
const { jobs }  = require("../services/queue");
const { clean } = require("../middleware/validate");

const router = express.Router();

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10,
  message: { error: "Too many attempts. Wait 15 minutes." },
});

function check(req, res) {
  const e = validationResult(req);
  if (!e.isEmpty()) { res.status(400).json({ error: e.array()[0].msg }); return false; }
  return true;
}

// POST /api/auth/register
router.post("/register", authLimit,
  [
    body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
    body("password").isLength({ min:8 }).matches(/[0-9]/).matches(/[a-zA-Z]/).withMessage("Password: 8+ chars, letter + number"),
    body("name").isString().isLength({ min:2, max:80 }).trim().withMessage("Name 2-80 chars"),
  ],
  async (req, res) => {
    if (!check(req, res)) return;
    const { email, password, name, lang } = req.body;
    const cleanName = clean(name);
    const safeLang  = ["en","ar"].includes(lang) ? lang : "en";

    const { data, error } = await supabase.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { name: cleanName, lang: safeLang },
    });

    if (error) {
      if (error.message.includes("already")) return res.status(409).json({ error: "email_exists" });
      return res.status(400).json({ error: error.message });
    }

    await supabase.from("profiles").upsert({ id: data.user.id, name: cleanName, lang: safeLang, plan: null });

    // Send welcome email (queued)
    const { data: authUser } = await supabase.auth.admin.getUserById(data.user.id);
    await jobs.addEmailJob("welcome", authUser.user.email, { name: cleanName });

    res.status(201).json({ message: "Account created. Please sign in." });
  }
);

// POST /api/auth/login
router.post("/login", authLimit,
  [body("email").isEmail().normalizeEmail(), body("password").isLength({ min:1 })],
  async (req, res) => {
    if (!check(req, res)) return;
    const { email, password } = req.body;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return res.status(401).json({ error: "invalid_credentials" });

    const { data: profile } = await supabase.from("profiles").select("name,plan,lang,role").eq("id", data.user.id).single();

    res.json({
      access_token:  data.session.access_token,
      refresh_token: data.session.refresh_token,
      user: {
        id:    data.user.id,
        email: data.user.email,
        name:  profile?.name || "",
        plan:  profile?.plan || null,
        lang:  profile?.lang || "en",
        role:  profile?.role || "user",
      },
    });
  }
);

// POST /api/auth/refresh
router.post("/refresh", async (req, res) => {
  const { refresh_token } = req.body;
  if (!refresh_token) return res.status(400).json({ error: "Refresh token required" });
  const { data, error } = await supabase.auth.refreshSession({ refresh_token });
  if (error) return res.status(401).json({ error: "Session expired" });
  res.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});

// POST /api/auth/forgot-password
router.post("/forgot-password", authLimit,
  [body("email").isEmail().normalizeEmail()],
  async (req, res) => {
    if (!check(req, res)) return;
    await supabase.auth.resetPasswordForEmail(req.body.email, {
      redirectTo: `${process.env.FRONTEND_URL}/reset-password`,
    });
    res.json({ message: "If this email exists, a reset link has been sent." });
  }
);

// POST /api/auth/logout
router.post("/logout", async (req, res) => {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  if (token) await supabase.auth.admin.signOut(token).catch(() => {});
  res.json({ message: "Logged out" });
});

module.exports = router;
