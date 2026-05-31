// src/routes/analytics.js — Analytics dashboard API
const express      = require("express");
const requireAuth  = require("../middleware/requireAuth");
const { adminGuard } = require("../middleware/rbac");
const { cache }    = require("../services/cache");
const supabase     = require("../config/supabase");
const logger       = require("../utils/logger");

const router = express.Router();
router.use(requireAuth);

// ─────────────────────────────────────
// GET /api/analytics/me — user's own stats
// ─────────────────────────────────────
router.get("/me", async (req, res) => {
  const userId   = req.user.id;
  const cacheKey = `analytics:user:${userId}`;

  const data = await cache.wrap(cacheKey, async () => {
    const [cvsResult, profileResult] = await Promise.all([
      supabase.from("cvs")
        .select("type, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase.from("profiles")
        .select("plan, usage, created_at")
        .eq("id", userId)
        .single(),
    ]);

    const cvs     = cvsResult.data || [];
    const profile = profileResult.data || {};

    // CV breakdown by type
    const byType = cvs.reduce((acc, cv) => {
      acc[cv.type] = (acc[cv.type] || 0) + 1;
      return acc;
    }, {});

    // Activity by month (last 6 months)
    const now      = new Date();
    const activity = [];
    for (let i = 5; i >= 0; i--) {
      const d     = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const label = d.toLocaleString("default", { month: "short" });
      const count = cvs.filter(cv => {
        const created = new Date(cv.created_at);
        return created.getMonth() === d.getMonth() && created.getFullYear() === d.getFullYear();
      }).length;
      activity.push({ month: label, cvs: count });
    }

    return {
      totalCVs:      cvs.length,
      byType,
      activity,
      usage:         profile.usage  || {},
      plan:          profile.plan   || null,
      memberSince:   profile.created_at,
      latestCVDate:  cvs[0]?.created_at || null,
    };
  }, cache.TTL.ANALYTICS);

  res.json(data);
});

// ─────────────────────────────────────
// GET /api/analytics/admin — site-wide (admin only)
// ─────────────────────────────────────
router.get("/admin", adminGuard, async (req, res) => {
  const cacheKey = "analytics:admin";

  const data = await cache.wrap(cacheKey, async () => {
    const [usersResult, cvsResult, plansResult] = await Promise.all([
      supabase.from("profiles").select("plan, created_at", { count: "exact" }),
      supabase.from("cvs").select("type, created_at",      { count: "exact" }),
      supabase.from("transactions").select("plan, amount_sar, created_at"),
    ]);

    const users  = usersResult.data  || [];
    const cvs    = cvsResult.data    || [];
    const txns   = plansResult.data  || [];

    // User plan breakdown
    const planBreakdown = users.reduce((acc, u) => {
      const p = u.plan || "free";
      acc[p] = (acc[p] || 0) + 1;
      return acc;
    }, {});

    // Revenue (last 30 days)
    const thirtyDaysAgo  = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentRevenue  = txns
      .filter(t => new Date(t.created_at) > thirtyDaysAgo)
      .reduce((sum, t) => sum + (t.amount_sar || 0), 0);

    // Signups last 7 days
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const newUsers7d   = users.filter(u => new Date(u.created_at) > sevenDaysAgo).length;

    // CV types breakdown
    const cvTypes = cvs.reduce((acc, cv) => {
      acc[cv.type] = (acc[cv.type] || 0) + 1;
      return acc;
    }, {});

    // Monthly signups (last 6 months)
    const now            = new Date();
    const monthlySignups = [];
    for (let i = 5; i >= 0; i--) {
      const d     = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const label = d.toLocaleString("default", { month: "short" });
      const count = users.filter(u => {
        const c = new Date(u.created_at);
        return c.getMonth() === d.getMonth() && c.getFullYear() === d.getFullYear();
      }).length;
      monthlySignups.push({ month: label, users: count });
    }

    return {
      totalUsers:     usersResult.count || users.length,
      totalCVs:       cvsResult.count   || cvs.length,
      newUsers7d,
      planBreakdown,
      cvTypes,
      revenueLastMonth: recentRevenue,
      totalRevenue:   txns.reduce((sum, t) => sum + (t.amount_sar || 0), 0),
      monthlySignups,
    };
  }, cache.TTL.ANALYTICS);

  res.json(data);
});

// ─────────────────────────────────────
// POST /api/analytics/event — track custom event
// ─────────────────────────────────────
router.post("/event", async (req, res) => {
  const { event, meta } = req.body;
  if (!event) return res.status(400).json({ error: "event required" });

  // Store in DB (non-blocking)
  supabase.from("events").insert({
    user_id:   req.user.id,
    event:     event.slice(0, 100),
    meta:      meta || {},
    created_at: new Date().toISOString(),
  }).then(() => {}).catch(() => {});

  res.json({ ok: true });
});

module.exports = router;
