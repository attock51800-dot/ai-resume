// src/routes/cvs.js — CV CRUD + PDF + ATS scoring
const express      = require("express");
const requireAuth  = require("../middleware/requireAuth");
const { validateSaveCV } = require("../middleware/validate");
const { generatePDF }    = require("../services/pdf");
const { scoreCV }        = require("../services/ats");
const { cache }          = require("../services/cache");
const { jobs }           = require("../services/queue");
const supabase           = require("../config/supabase");
const logger             = require("../utils/logger");

const router = express.Router();
router.use(requireAuth);

const CV_LIMITS = { starter:10, pro:100, elite:99999 };

// GET /api/cvs — list user's CVs
router.get("/", async (req, res) => {
  const cacheKey = `cvs:list:${req.user.id}`;
  const data     = await cache.wrap(cacheKey, async () => {
    const { data, error } = await supabase
      .from("cvs").select("id,title,type,ats_score,created_at")
      .eq("user_id", req.user.id).order("created_at", { ascending:false }).limit(100);
    if (error) throw error;
    return data;
  }, cache.TTL.CV_LIST);
  res.json(data);
});

// GET /api/cvs/:id — get full CV
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error:"Invalid ID" });
  const cacheKey = `cvs:${id}`;
  const data     = await cache.wrap(cacheKey, async () => {
    const { data, error } = await supabase.from("cvs").select("*")
      .eq("id", id).eq("user_id", req.user.id).single();
    if (error || !data) throw new Error("not_found");
    return data;
  }, cache.TTL.CV_LIST);
  if (!data) return res.status(404).json({ error:"CV not found" });
  res.json(data);
});

// POST /api/cvs — save CV
router.post("/", validateSaveCV, async (req, res) => {
  const { title, type, content } = req.body;

  // Check plan limit
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", req.user.id).single();
  const limit = CV_LIMITS[profile?.plan] || 0;
  const { count } = await supabase.from("cvs").select("*", { count:"exact", head:true }).eq("user_id", req.user.id);
  if (count >= limit) return res.status(403).json({ error:`CV limit reached (${limit}). Upgrade plan.` });

  // ATS score
  const atsResult = scoreCV(content);

  const { data, error } = await supabase.from("cvs")
    .insert({ user_id:req.user.id, title, type, content, ats_score: atsResult.overall })
    .select("id,title,type,ats_score,created_at").single();
  if (error) { logger.error("Save CV error", { error:error.message }); return res.status(500).json({ error:"Failed to save CV" }); }

  // Invalidate cache
  await cache.delPattern(`cvs:list:${req.user.id}`);

  // Track event + send email notification
  await jobs.trackEvent("cv_saved", req.user.id, { type, ats: atsResult.overall });

  res.status(201).json({ ...data, ats: atsResult });
});

// DELETE /api/cvs/:id
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error:"Invalid ID" });
  const { error } = await supabase.from("cvs").delete().eq("id", id).eq("user_id", req.user.id);
  if (error) return res.status(500).json({ error:"Failed to delete CV" });
  await cache.delPattern(`cvs:*:${req.user.id}`);
  await cache.del(`cvs:${id}`);
  res.json({ message:"CV deleted" });
});

// GET /api/cvs/:id/pdf — download PDF
router.get("/:id/pdf", async (req, res) => {
  const { id } = req.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error:"Invalid ID" });

  const { data: cv } = await supabase.from("cvs").select("*")
    .eq("id", id).eq("user_id", req.user.id).single();
  if (!cv) return res.status(404).json({ error:"CV not found" });

  // Only Pro/Elite can download PDF
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", req.user.id).single();
  if (!["pro","elite"].includes(profile?.plan)) {
    return res.status(403).json({ error:"PDF download requires Pro or Elite plan.", code:"upgrade_required" });
  }

  try {
    const pdfBuffer = await generatePDF(cv.content, cv.title, cv.type);
    res.setHeader("Content-Type",        "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(cv.title)}.pdf"`);
    res.setHeader("Content-Length",      pdfBuffer.length);
    res.send(pdfBuffer);
    await jobs.trackEvent("pdf_downloaded", req.user.id, { cvId: id });
  } catch (e) {
    logger.error("PDF generation failed", { cvId:id, error:e.message });
    res.status(500).json({ error:"PDF generation failed" });
  }
});

// GET /api/cvs/:id/ats — ATS score for a CV
router.get("/:id/ats", async (req, res) => {
  const { id } = req.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error:"Invalid ID" });

  const cacheKey = `ats:${id}`;
  const result   = await cache.wrap(cacheKey, async () => {
    const { data: cv } = await supabase.from("cvs").select("content")
      .eq("id", id).eq("user_id", req.user.id).single();
    if (!cv) throw new Error("not_found");
    return scoreCV(cv.content);
  }, cache.TTL.ATS_SCORE);

  if (!result) return res.status(404).json({ error:"CV not found" });
  res.json(result);
});

// POST /api/cvs/ats/preview — score text without saving
router.post("/ats/preview", async (req, res) => {
  const { text } = req.body;
  if (!text || text.length < 50) return res.status(400).json({ error:"Text too short" });
  const result = scoreCV(text.slice(0, 20000));
  res.json(result);
});

module.exports = router;
