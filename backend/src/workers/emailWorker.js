// src/workers/emailWorker.js — Email job processor
require("dotenv").config();
const { Worker }      = require("bullmq");
const { redis }       = require("../services/cache");
const emailService    = require("../services/email");
const logger          = require("../utils/logger");

const worker = new Worker(
  "email-jobs",
  async (job) => {
    const { to, data } = job.data;
    logger.info("Processing email job", { type: job.name, to });

    switch (job.name) {
      case "welcome":
        await emailService.sendWelcome(to, data.name);
        break;
      case "cv_ready":
        await emailService.sendCVReady(to, data.name, data.cvTitle, data.downloadUrl);
        break;
      case "plan_activated":
        await emailService.sendPlanActivated(to, data.name, data.plan);
        break;
      case "reset_password":
        await emailService.sendPasswordReset(to, data.resetUrl);
        break;
      case "usage_warning":
        await emailService.sendUsageWarning(to, data.name, data.feature, data.remaining);
        break;
      default:
        logger.warn("Unknown email job type", { type: job.name });
    }
    logger.info("Email sent", { type: job.name, to });
  },
  { connection: redis, concurrency: 5 }
);

worker.on("failed", (job, err) => {
  logger.error("Email worker failed", { jobId: job?.id, error: err.message });
});

logger.info("Email Worker started...");
process.on("SIGTERM", async () => { await worker.close(); process.exit(0); });
