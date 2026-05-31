// src/workers/aiWorker.js — BullMQ AI job processor
// Run separately: node src/workers/aiWorker.js
require("dotenv").config();
const { Worker }   = require("bullmq");
const Anthropic    = require("@anthropic-ai/sdk");
const { redis }    = require("../services/cache");
const supabase     = require("../config/supabase");
const logger       = require("../utils/logger");

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const PLAN_LIMITS = {
  starter: { cvMaker:3,  upgrade:2,  compare:1,  cover:0,  linkedin:-1 },
  pro:     { cvMaker:50, upgrade:20, compare:10, cover:20, linkedin:-1 },
  elite:   { cvMaker:-1, upgrade:-1, compare:-1, cover:-1, linkedin:-1 },
};

function buildPrompt(feature, data) {
  switch (feature) {
    case "cvMaker":
      return `Create a complete ATS-optimised aviation CV:\nName: ${data.name}\nTitle: ${data.title||"Aviation Professional"}\nEmail: ${data.email||""}\nPhone: ${data.phone||""}\nLocation: ${data.location||""}\nEducation: ${data.education||""}\nCertifications: ${data.certs||""}\nSkills: ${data.skills||""}\nExperience: ${data.exp||""}\n\nWrite:\n1. PROFESSIONAL SUMMARY (4 sentences)\n2. CORE COMPETENCIES (14 keywords in 2 columns)\n3. WORK EXPERIENCE (quantified achievements with numbers)\n4. EDUCATION & CERTIFICATIONS\n5. TECHNICAL SKILLS\n\nATS-ready, powerful, quantified.`;
    case "upgrade":
      return `Completely rewrite this CV for ${data.market||"Middle East Aviation"}. ATS-optimised, quantified achievements, strong action verbs.\n\nOriginal:\n${data.text||""}`;
    case "compare":
      return `Compare these two aviation CVs. Score /10 each:\n1.Summary 2.Experience 3.Skills 4.ATS Keywords 5.Achievements 6.Formatting 7.Industry Relevance\n\nThen: TOP 5 IMPROVEMENTS · GAPS · Overall Old X/70 → New Y/70\n\nOLD:\n${data.old||""}\n\nNEW:\n${data.nw||""}`;
    case "cover":
      return `Write a professional cover letter for ${data.name||""} applying for ${data.role||""}${data.company?" at "+data.company:""}. Target: ${data.market||"Middle East"}. Experience: ${data.exp||""}. Skills: ${data.skills||""}. Strong opening, specific achievement, value proposition, strong close.`;
    case "linkedin":
      return `LinkedIn expert for aviation/GSE. Analyse:\nName: ${data.name||""}\nHeadline: ${data.headline||""}\nAbout: ${data.about||""}\n\nProvide:\n1. OPTIMISED HEADLINE (220 chars)\n2. OPTIMISED ABOUT (300-500 words)\n3. TOP 10 KEYWORDS\n4. PROFILE SCORE /100\n5. 5 QUICK WINS`;
    default:
      throw new Error(`Unknown feature: ${feature}`);
  }
}

// Process AI jobs
const worker = new Worker(
  "ai-jobs",
  async (job) => {
    const { userId, feature, data } = job.data;
    logger.info("Processing AI job", { jobId: job.id, userId, feature });

    // 1. Get user plan from DB
    const { data: profile } = await supabase
      .from("profiles")
      .select("plan, usage")
      .eq("id", userId)
      .single();

    if (!profile?.plan) throw new Error("no_plan");

    const limits = PLAN_LIMITS[profile.plan];
    const limit  = limits?.[feature];
    if (limit === 0) throw new Error("feature_not_in_plan");

    if (limit !== -1) {
      const used = (profile.usage || {})[feature] || 0;
      if (used >= limit) throw new Error("limit_reached");
    }

    // 2. Update job progress
    await job.updateProgress(20);

    // 3. Call Claude AI
    const message = await client.messages.create({
      model:      "claude-sonnet-4-20250514",
      max_tokens: 1500,
      system:     "You are a world-class aviation career consultant specialising in ATS-optimised CVs for GSE, MRO, and airline sectors.",
      messages:   [{ role: "user", content: buildPrompt(feature, data) }],
    });

    const result = message.content?.[0]?.text;
    if (!result) throw new Error("AI returned empty response");

    await job.updateProgress(80);

    // 4. Increment usage in DB
    if (limit !== -1) {
      const usage    = profile.usage || {};
      usage[feature] = (usage[feature] || 0) + 1;
      await supabase.from("profiles").update({ usage }).eq("id", userId);
    }

    // 5. Invalidate usage cache
    await redis.del(`usage:${userId}`);

    await job.updateProgress(100);
    logger.info("AI job completed", { jobId: job.id, userId, feature });
    return { result };
  },
  {
    connection: redis,
    concurrency: 3, // process 3 jobs simultaneously
    limiter: {
      max:      10,  // max 10 jobs
      duration: 60000, // per minute (Anthropic rate limit)
    },
  }
);

worker.on("failed", (job, err) => {
  logger.error("AI worker job failed", { jobId: job?.id, error: err.message });
});

logger.info("AI Worker started — listening for jobs...");

// Graceful shutdown
process.on("SIGTERM", async () => {
  await worker.close();
  process.exit(0);
});
