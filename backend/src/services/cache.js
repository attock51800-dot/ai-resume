// src/services/cache.js — Redis caching with ioredis
const Redis  = require("ioredis");
const logger = require("../utils/logger");

// ── Redis connection ──
const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379", {
  password:         process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 100, 3000),
  lazyConnect: true,
});

redis.on("connect",  () => logger.info("Redis connected"));
redis.on("error",    (e) => logger.error("Redis error", { error: e.message }));
redis.on("reconnecting", () => logger.warn("Redis reconnecting..."));

// ── Cache helpers ──
const cache = {
  // Get cached value (returns null if miss or error)
  async get(key) {
    try {
      const val = await redis.get(key);
      return val ? JSON.parse(val) : null;
    } catch (e) {
      logger.warn("Cache get failed", { key, error: e.message });
      return null;
    }
  },

  // Set value with TTL in seconds
  async set(key, value, ttlSeconds = 300) {
    try {
      await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch (e) {
      logger.warn("Cache set failed", { key, error: e.message });
    }
  },

  // Delete a key
  async del(key) {
    try {
      await redis.del(key);
    } catch (e) {
      logger.warn("Cache del failed", { key, error: e.message });
    }
  },

  // Delete all keys matching a pattern
  async delPattern(pattern) {
    try {
      const keys = await redis.keys(pattern);
      if (keys.length) await redis.del(...keys);
    } catch (e) {
      logger.warn("Cache delPattern failed", { pattern, error: e.message });
    }
  },

  // Cache-aside helper: get from cache or run fn and cache result
  async wrap(key, fn, ttlSeconds = 300) {
    const cached = await this.get(key);
    if (cached !== null) return cached;
    const result = await fn();
    await this.set(key, result, ttlSeconds);
    return result;
  },

  // TTL constants
  TTL: {
    USER_PROFILE:  300,   //  5 min
    USAGE:         60,    //  1 min  (usage changes often)
    CV_LIST:       120,   //  2 min
    ANALYTICS:     600,   // 10 min
    JOB_LIST:      3600,  //  1 hour (rarely changes)
    ATS_SCORE:     1800,  // 30 min
  },
};

module.exports = { redis, cache };
