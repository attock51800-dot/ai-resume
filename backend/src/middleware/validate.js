// src/middleware/validate.js
const { body, validationResult } = require("express-validator");
const { JSDOM } = require("jsdom");
const createDOMPurify = require("dompurify");

const window    = new JSDOM("").window;
const DOMPurify = createDOMPurify(window);

function clean(str) {
  if (typeof str !== "string") return "";
  return DOMPurify.sanitize(str, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim();
}

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
  next();
}

const validateAI = [
  body("feature").isIn(["cvMaker","upgrade","compare","cover","linkedin","jobCover"]).withMessage("Invalid feature"),
  body("data").isObject().withMessage("Data must be an object"),
  handleValidation,
  (req, _res, next) => {
    const sanitized = {};
    for (const [k, v] of Object.entries(req.body.data || {})) {
      sanitized[k] = typeof v === "string" ? clean(v).slice(0, 5000) : v;
    }
    req.body.data = sanitized;
    next();
  },
];

const validateSaveCV = [
  body("title").isString().isLength({ min:1, max:200 }).withMessage("Title 1-200 chars"),
  body("type").isIn(["cv_maker","cv_upgrade","cover_letter"]).withMessage("Invalid type"),
  body("content").isString().isLength({ min:10, max:50000 }).withMessage("Content 10-50000 chars"),
  handleValidation,
  (req, _res, next) => {
    req.body.title   = clean(req.body.title);
    req.body.content = clean(req.body.content);
    next();
  },
];

const validatePlan = [
  body("planId").isIn(["starter","pro","elite"]).withMessage("Invalid plan"),
  body("paymentToken").isString().isLength({ min:1, max:500 }).withMessage("Payment token required"),
  handleValidation,
];

module.exports = { validateAI, validateSaveCV, validatePlan, clean };
