// src/services/queue.js — BullMQ job queues
const { Queue, Worker, QueueEvents } = require("bullmq");
const { redis } = require("./cache");
const logger    = require("../utils/logger");

const connection = { connection: redis };

// ── Queue definitions ──
const aiQueue      = new Queue("ai-jobs",      connection);
const emailQueue   = new Queue("email-jobs",   connection);
const pdfQueue     = new Queue("pdf-jobs",     connection);
const analyticsQ   = new Queue("analytics",    connection);

// ── Queue event listeners (logging) ──
function attachEvents(queue) {
  const events = new QueueEvents(queue.name, connection);
  events.on("completed", ({ jobId })     => logger.info(`Queue: job completed`, { queue: queue.name, jobId }));
  events.on("failed",    ({ jobId, failedReason }) => logger.error(`Queue: job failed`, { queue: queue.name, jobId, reason: failedReason }));
  events.on("stalled",   ({ jobId })     => logger.warn(`Queue: job stalled`,   { queue: queue.name, jobId }));
}

attachEvents(aiQueue);
attachEvents(emailQueue);
attachEvents(pdfQueue);

// ── Helpers to add jobs ──
const jobs = {
  // Add AI generation job — returns jobId for polling
  async addAIJob(userId, feature, data, priority = 0) {
    const job = await aiQueue.add(
      "generate",
      { userId, feature, data },
      {
        priority,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { age: 3600 },
        removeOnFail:     { age: 86400 },
      }
    );
    logger.info("AI job queued", { jobId: job.id, userId, feature });
    return job.id;
  },

  // Add email job
  async addEmailJob(type, to, data, delay = 0) {
    return emailQueue.add(
      type,
      { to, data },
      {
        delay,
        attempts: 3,
        backoff: { type: "fixed", delay: 5000 },
        removeOnComplete: { age: 86400 },
      }
    );
  },

  // Add PDF generation job
  async addPDFJob(userId, cvId, content, name, type) {
    return pdfQueue.add(
      "generate",
      { userId, cvId, content, name, type },
      {
        attempts: 2,
        removeOnComplete: { age: 3600 },
      }
    );
  },

  // Track analytics event (fire and forget)
  async trackEvent(event, userId, meta = {}) {
    return analyticsQ.add(
      "event",
      { event, userId, meta, timestamp: Date.now() },
      { removeOnComplete: { age: 86400 } }
    ).catch(() => {}); // non-blocking
  },
};

// ── Get job status ──
async function getJobStatus(jobId) {
  const job   = await aiQueue.getJob(jobId);
  if (!job) return { status: "not_found" };
  const state = await job.getState();
  return {
    status:   state,
    progress: job.progress,
    result:   state === "completed" ? job.returnvalue : null,
    error:    state === "failed"    ? job.failedReason : null,
  };
}

module.exports = { aiQueue, emailQueue, pdfQueue, analyticsQ, jobs, getJobStatus };
