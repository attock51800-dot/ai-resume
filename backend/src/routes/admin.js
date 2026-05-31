// src/routes/admin.js — Admin-only routes
const express      = require("express");
const requireAuth  = require("../middleware/requireAuth");
const { adminGuard } = require("../middleware/rbac");
const supabase     = require("../config/supabase");
const { cache }    = require("../services/cache");

const router = express.Router();
router.use(requireAuth, adminGuard);

// GET /api/admin/users — list all users
router.get("/users", async (req, res) => {
  const page  = parseInt(req.query.page  || "1");
  const limit = parseInt(req.query.limit || "50");
  const from  = (page - 1) * limit;

  const { data, count, error } = await supabase
    .from("profiles")
    .select("id,name,plan,role,created_at", { count:"exact" })
    .range(from, from + limit - 1)
    .order("created_at", { ascending:false });

  if (error) return res.status(500).json({ error:"Failed to fetch users" });
  res.json({ users:data, total:count, page, pages:Math.ceil((count||0)/limit) });
});

// PATCH /api/admin/users/:id/plan — change user plan
router.patch("/users/:id/plan", async (req, res) => {
  const { plan } = req.body;
  if (!["starter","pro","elite",null].includes(plan)) return res.status(400).json({ error:"Invalid plan" });
  await supabase.from("profiles").update({ plan, usage:{} }).eq("id", req.params.id);
  await cache.del(`usage:${req.params.id}`);
  await cache.del(`role:${req.params.id}`);
  res.json({ message:"Plan updated" });
});

// PATCH /api/admin/users/:id/role — change user role
router.patch("/users/:id/role", async (req, res) => {
  const { role } = req.body;
  if (!["user","premium","admin"].includes(role)) return res.status(400).json({ error:"Invalid role" });
  await supabase.from("profiles").update({ role }).eq("id", req.params.id);
  await cache.del(`role:${req.params.id}`);
  res.json({ message:"Role updated" });
});

// DELETE /api/admin/users/:id — delete user
router.delete("/users/:id", async (req, res) => {
  await supabase.auth.admin.deleteUser(req.params.id);
  res.json({ message:"User deleted" });
});

// POST /api/admin/cache/flush — flush all cache
router.post("/cache/flush", async (req, res) => {
  await cache.delPattern("*");
  res.json({ message:"Cache flushed" });
});

module.exports = router;
