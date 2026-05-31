// src/middleware/rbac.js — Role-Based Access Control
// Roles: user | premium | admin | superadmin

const supabase = require("../config/supabase");
const { cache } = require("../services/cache");
const logger   = require("../utils/logger");

// Role hierarchy (higher = more permissions)
const ROLE_LEVEL = { user:1, premium:2, admin:3, superadmin:4 };

// Plan → role mapping
const PLAN_ROLE = { starter:"user", pro:"premium", elite:"premium" };

// ── Get effective role ──
async function getUserRole(userId) {
  const cacheKey = `role:${userId}`;
  const cached   = await cache.get(cacheKey);
  if (cached) return cached;

  const { data } = await supabase
    .from("profiles")
    .select("role, plan")
    .eq("id", userId)
    .single();

  // Explicit role overrides plan-based role
  const role = data?.role || PLAN_ROLE[data?.plan] || "user";
  await cache.set(cacheKey, role, 300);
  return role;
}

// ── Middleware: require minimum role ──
function requireRole(minRole) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });

    try {
      const role  = await getUserRole(req.user.id);
      const level = ROLE_LEVEL[role] || 0;
      const min   = ROLE_LEVEL[minRole] || 0;

      if (level < min) {
        logger.warn("RBAC denied", { userId: req.user.id, role, required: minRole });
        return res.status(403).json({ error: `This action requires ${minRole} access.` });
      }

      req.userRole = role;
      next();
    } catch (e) {
      logger.error("RBAC error", { error: e.message });
      res.status(500).json({ error: "Access check failed" });
    }
  };
}

// ── Middleware: require specific plan ──
function requirePlan(...plans) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });

    const { data } = await supabase
      .from("profiles").select("plan").eq("id", req.user.id).single();

    if (!data?.plan || !plans.includes(data.plan)) {
      return res.status(403).json({
        error: `This feature requires ${plans.join(" or ")} plan.`,
        code:  "upgrade_required",
      });
    }
    req.userPlan = data.plan;
    next();
  };
}

// ── Admin: get all users ──
const adminGuard   = requireRole("admin");
const premiumGuard = requireRole("premium");

module.exports = { requireRole, requirePlan, getUserRole, adminGuard, premiumGuard };
