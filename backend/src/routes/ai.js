// src/routes/ai.js — AI generation with queue
const express     = require("express");
const rateLimit   = require("express-rate-limit");
const requireAuth = require("../middleware/requireAuth");
const { validateAI } = require("../middleware/validate");
const { jobs, getJobStatus } = require("../services/queue");

const router = express.Router();
router.use(requireAuth);

const aiLimit = rateLimit({
  windowMs: 60 * 60 * 1000, max: 30,
  keyGenerator: (req) => req.user.id,
  message: { error: "AI rate limit reached. Try again in 1 hour." },
});

// POST /api/ai/generate — queue an AI job
router.post("/generate", aiLimit, validateAI, async (req, res) => {
  const jobId = await jobs.addAIJob(req.user.id, req.body.feature, req.body.data);
  await jobs.trackEvent("ai_generate", req.user.id, { feature: req.body.feature });
  res.status(202).json({ jobId, status: "queued" });
});

// GET /api/ai/status/:jobId — poll job result
router.get("/status/:jobId", async (req, res) => {
  const status = await getJobStatus(req.params.jobId);
  res.json(status);
});

// GET /api/ai/usage
router.get("/usage", async (req, res) => {
  const { cache }    = require("../services/cache");
  const supabase     = require("../config/supabase");
  const PLAN_LIMITS  = {
    starter: { cvMaker:3, upgrade:2, compare:1, cover:0, linkedin:-1 },
    pro:     { cvMaker:50, upgrade:20, compare:10, cover:20, linkedin:-1 },
    elite:   { cvMaker:-1, upgrade:-1, compare:-1, cover:-1, linkedin:-1 },
  };
  const cacheKey = `usage:${req.user.id}`;
  const data     = await cache.wrap(cacheKey, async () => {
    const { data: profile } = await supabase
      .from("profiles").select("plan, usage").eq("id", req.user.id).single();
    const plan    = profile?.plan;
    const limits  = PLAN_LIMITS[plan] || {};
    const used    = profile?.usage || {};
    const summary = {};
    for (const f of ["cvMaker","upgrade","compare","cover","linkedin"]) {
      const l = limits[f] ?? 0;
      summary[f] = { used: used[f]||0, limit:l, remaining: l===-1?"∞":Math.max(0,l-(used[f]||0)) };
    }
    return { plan, usage: summary };
  }, 60);
  res.json(data);
});

module.exports = router;
