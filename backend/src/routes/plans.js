// src/routes/plans.js — Stripe + Moyasar payment routes
const express      = require("express");
const requireAuth  = require("../middleware/requireAuth");
const { validatePlan } = require("../middleware/validate");
const stripeService    = require("../services/stripe");
const { jobs }         = require("../services/queue");
const { cache }        = require("../services/cache");
const supabase         = require("../config/supabase");
const logger           = require("../utils/logger");

const router = express.Router();

// ─────────────────────────────────────
// POST /api/plans/stripe/checkout
// Creates Stripe checkout session
// ─────────────────────────────────────
router.post("/stripe/checkout", requireAuth, async (req, res) => {
  const { planId } = req.body;
  if (!["starter","pro","elite"].includes(planId)) return res.status(400).json({ error:"Invalid plan" });

  try {
    const { data: authUser } = await supabase.auth.admin.getUserById(req.user.id);
    const session = await stripeService.createCheckoutSession(
      req.user.id,
      authUser.user.email,
      planId,
      `${process.env.FRONTEND_URL}/?payment=success`,
      `${process.env.FRONTEND_URL}/pricing?payment=cancelled`,
    );
    res.json(session);
  } catch (e) {
    logger.error("Stripe checkout error", { error:e.message });
    res.status(500).json({ error:"Payment setup failed" });
  }
});

// ─────────────────────────────────────
// POST /api/plans/stripe/portal
// Customer portal to manage subscription
// ─────────────────────────────────────
router.post("/stripe/portal", requireAuth, async (req, res) => {
  const { data: profile } = await supabase.from("profiles")
    .select("stripe_customer_id").eq("id", req.user.id).single();

  if (!profile?.stripe_customer_id) return res.status(400).json({ error:"No active subscription" });

  try {
    const session = await stripeService.createPortalSession(
      profile.stripe_customer_id,
      `${process.env.FRONTEND_URL}/profile`
    );
    res.json(session);
  } catch (e) {
    res.status(500).json({ error:"Portal setup failed" });
  }
});

// ─────────────────────────────────────
// POST /api/plans/stripe/webhook
// ⚠️  Must use raw body — set up BEFORE express.json()
// ─────────────────────────────────────
router.post("/stripe/webhook",
  express.raw({ type: "application/json" }), // raw body for signature verification
  async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;
    try {
      event = stripeService.constructWebhookEvent(req.body, sig);
    } catch (e) {
      logger.warn("Stripe webhook signature invalid", { error: e.message });
      return res.status(400).json({ error: "Invalid webhook signature" });
    }
    try {
      await stripeService.handleWebhookEvent(event, supabase, jobs);
      res.json({ received: true });
    } catch (e) {
      logger.error("Stripe webhook handling failed", { error: e.message });
      res.status(500).json({ error: "Webhook handling failed" });
    }
  }
);

// ─────────────────────────────────────
// POST /api/plans/moyasar/activate
// Moyasar payment verification (Saudi)
// ─────────────────────────────────────
router.post("/moyasar/activate", requireAuth, validatePlan, async (req, res) => {
  const { planId, paymentToken } = req.body;
  const VALID_PLANS = {
    starter: { price_sar:15 },
    pro:     { price_sar:37 },
    elite:   { price_sar:562 },
  };
  const plan = VALID_PLANS[planId];
  if (!plan) return res.status(400).json({ error:"Invalid plan" });

  // Verify with Moyasar API
  let verified = false;
  if (process.env.MOYASAR_SECRET_KEY) {
    try {
      const r = await fetch(`https://api.moyasar.com/v1/payments/${paymentToken}`, {
        headers: { Authorization: "Basic " + Buffer.from(process.env.MOYASAR_SECRET_KEY + ":").toString("base64") },
      });
      const payment = await r.json();
      verified = payment.status === "paid";
    } catch (e) {
      logger.error("Moyasar verify error", { error:e.message });
    }
  } else {
    verified = true; // dev mode
  }

  if (!verified) return res.status(402).json({ error:"Payment not verified" });

  await supabase.from("profiles").update({
    plan, usage:{}, plan_activated_at: new Date().toISOString()
  }).eq("id", req.user.id);

  await supabase.from("transactions").insert({
    user_id:req.user.id, plan:planId, payment_id:paymentToken,
    amount_sar:plan.price_sar, status:"paid", created_at:new Date().toISOString()
  });

  // Send plan activation email
  const { data: authUser } = await supabase.auth.admin.getUserById(req.user.id);
  const { data: profile }  = await supabase.from("profiles").select("name").eq("id", req.user.id).single();
  if (authUser?.user?.email) {
    await jobs.addEmailJob("plan_activated", authUser.user.email, { name: profile?.name||"there", plan:planId });
  }

  await cache.delPattern(`usage:${req.user.id}`);
  await cache.del(`role:${req.user.id}`);

  logger.info("Moyasar plan activated", { userId:req.user.id, planId });
  res.json({ message:"Plan activated", plan:planId });
});

// GET /api/plans/my
router.get("/my", requireAuth, async (req, res) => {
  const { data } = await supabase.from("profiles")
    .select("plan,usage,plan_activated_at").eq("id",req.user.id).single();
  res.json({ plan:data?.plan||null, usage:data?.usage||{}, activatedAt:data?.plan_activated_at });
});

module.exports = router;
