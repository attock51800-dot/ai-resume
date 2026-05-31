// src/services/stripe.js — Stripe payment integration
// Works globally (use alongside Moyasar for Saudi users)
const Stripe = require("stripe");
const logger = require("../utils/logger");

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2023-10-16",
});

const PRICE_IDS = {
  starter: process.env.STRIPE_STARTER_PRICE_ID,
  pro:     process.env.STRIPE_PRO_PRICE_ID,
  elite:   process.env.STRIPE_ELITE_PRICE_ID,
};

const stripeService = {
  // Create Stripe Checkout session
  async createCheckoutSession(userId, userEmail, planId, successUrl, cancelUrl) {
    const priceId = PRICE_IDS[planId];
    if (!priceId) throw new Error("Invalid plan");

    const session = await stripe.checkout.sessions.create({
      mode:               "subscription",
      payment_method_types: ["card"],
      customer_email:     userEmail,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url:        `${successUrl}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:         cancelUrl,
      metadata:           { userId, planId },
      subscription_data: {
        metadata: { userId, planId },
      },
    });

    logger.info("Stripe session created", { sessionId: session.id, userId, planId });
    return { sessionId: session.id, url: session.url };
  },

  // Create Stripe Customer Portal (manage subscription)
  async createPortalSession(customerId, returnUrl) {
    const session = await stripe.billingPortal.sessions.create({
      customer:   customerId,
      return_url: returnUrl,
    });
    return { url: session.url };
  },

  // Verify webhook signature and parse event
  constructWebhookEvent(rawBody, signature) {
    return stripe.webhooks.constructEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  },

  // Handle webhook events
  async handleWebhookEvent(event, supabase, jobs) {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const { userId, planId } = session.metadata;
        if (session.payment_status === "paid") {
          await supabase.from("profiles").update({
            plan:                 planId,
            usage:                {},
            stripe_customer_id:   session.customer,
            plan_activated_at:    new Date().toISOString(),
          }).eq("id", userId);

          // Get user email for welcome email
          const { data: profile } = await supabase
            .from("profiles").select("name").eq("id", userId).single();
          const { data: authUser } = await supabase.auth.admin.getUserById(userId);

          if (authUser?.user?.email) {
            await jobs.addEmailJob("plan_activated", authUser.user.email, {
              name: profile?.name || "there",
              plan: planId,
            });
          }
          logger.info("Stripe payment confirmed", { userId, planId });
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub    = event.data.object;
        const userId = sub.metadata?.userId;
        if (userId) {
          await supabase.from("profiles").update({ plan: null }).eq("id", userId);
          logger.info("Stripe subscription cancelled", { userId });
        }
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object;
        logger.warn("Stripe payment failed", { customerId: invoice.customer });
        // Could send email warning here
        break;
      }
    }
  },
};

module.exports = stripeService;
