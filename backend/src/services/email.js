// src/services/email.js — Email service (SMTP or AWS SES)
const nodemailer = require("nodemailer");
const logger     = require("../utils/logger");

// ── Build transporter ──
function createTransporter() {
  if (process.env.EMAIL_PROVIDER === "ses") {
    const { SESClient, SendEmailCommand } = require("@aws-sdk/client-ses");
    // Use nodemailer-ses-transport in production
    // For now, fall through to SMTP
  }
  return nodemailer.createTransport({
    host:   process.env.SMTP_HOST || "smtp.gmail.com",
    port:   parseInt(process.env.SMTP_PORT || "587"),
    secure: process.env.SMTP_PORT === "465",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

const transporter = createTransporter();

// ── Base HTML template ──
function baseTemplate(title, bodyHtml) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <style>
    body { margin:0; padding:0; background:#f4f6fb; font-family:'Segoe UI',Arial,sans-serif; }
    .wrap { max-width:600px; margin:32px auto; }
    .header { background:#06090f; border-radius:12px 12px 0 0; padding:28px 32px; text-align:center; }
    .logo-text { color:#F5C518; font-size:22px; font-weight:900; letter-spacing:1px; }
    .tagline { color:rgba(255,255,255,0.5); font-size:11px; letter-spacing:3px; margin-top:4px; }
    .body { background:#ffffff; padding:32px; }
    .btn { display:inline-block; background:linear-gradient(135deg,#F5C518,#e6a800); color:#06090f; text-decoration:none; padding:14px 32px; border-radius:8px; font-weight:800; font-size:15px; margin:20px 0; }
    .footer { background:#f4f6fb; border-radius:0 0 12px 12px; padding:18px 32px; text-align:center; color:#aaa; font-size:11px; }
    h2 { color:#06090f; margin-top:0; }
    p { color:#444; line-height:1.7; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div class="logo-text">✈️ AeroResume</div>
      <div class="tagline">AVIATION CAREER PLATFORM</div>
    </div>
    <div class="body">${bodyHtml}</div>
    <div class="footer">
      © 2025 AeroResume · Aviation · GSE · MRO · Global<br>
      <a href="${process.env.FRONTEND_URL}/unsubscribe" style="color:#aaa;">Unsubscribe</a>
    </div>
  </div>
</body>
</html>`;
}

// ── Send helper ──
async function send(to, subject, html) {
  try {
    await transporter.sendMail({
      from:    `"${process.env.EMAIL_FROM_NAME || "AeroResume"}" <${process.env.EMAIL_FROM || "noreply@aeroresume.com"}>`,
      to,
      subject,
      html,
    });
    logger.info("Email sent", { to, subject });
  } catch (e) {
    logger.error("Email send failed", { to, subject, error: e.message });
    throw e;
  }
}

// ── Email templates ──
const emailService = {
  async sendWelcome(to, name) {
    await send(to, "Welcome to AeroResume ✈️", baseTemplate("Welcome", `
      <h2>Welcome, ${name}! 🎉</h2>
      <p>Your AeroResume account is ready. Start building a professional aviation CV in minutes.</p>
      <p><strong>What you can do now:</strong></p>
      <ul>
        <li>✨ Build an ATS-optimised CV with AI</li>
        <li>⚡ Upgrade your existing CV</li>
        <li>🔗 Optimise your LinkedIn profile</li>
        <li>✈️ Browse aviation & GSE jobs</li>
      </ul>
      <a href="${process.env.FRONTEND_URL}" class="btn">Go to AeroResume →</a>
    `));
  },

  async sendCVReady(to, name, cvTitle, downloadUrl) {
    await send(to, `Your CV is ready: ${cvTitle}`, baseTemplate("CV Ready", `
      <h2>Your CV is ready, ${name}! 📄</h2>
      <p>Your AI-generated CV <strong>"${cvTitle}"</strong> has been created and saved to your account.</p>
      <a href="${downloadUrl || process.env.FRONTEND_URL + "/mycvs"}" class="btn">View & Download CV →</a>
      <p style="color:#888;font-size:13px;">Tip: Use the CV Compare feature to see how much it improved from your old version.</p>
    `));
  },

  async sendPlanActivated(to, name, plan) {
    const planNames = { starter:"Starter", pro:"Pro", elite:"Elite" };
    await send(to, `${planNames[plan] || plan} Plan activated! 🚀`, baseTemplate("Plan Activated", `
      <h2>You're on ${planNames[plan]}! 🚀</h2>
      <p>Hi ${name}, your <strong>${planNames[plan]} plan</strong> is now active.</p>
      <p>You now have access to all ${planNames[plan]} features including AI CV generation, upgrades, and more.</p>
      <a href="${process.env.FRONTEND_URL}" class="btn">Start Building →</a>
    `));
  },

  async sendPasswordReset(to, resetUrl) {
    await send(to, "Reset your AeroResume password", baseTemplate("Password Reset", `
      <h2>Password Reset Request 🔑</h2>
      <p>We received a request to reset your password. Click the button below. This link expires in 1 hour.</p>
      <a href="${resetUrl}" class="btn">Reset Password →</a>
      <p style="color:#888;font-size:13px;">If you didn't request this, you can safely ignore this email.</p>
    `));
  },

  async sendUsageWarning(to, name, feature, remaining) {
    const featureNames = { cvMaker:"CV builds", upgrade:"CV upgrades", cover:"cover letters" };
    await send(to, `Low credits: ${remaining} ${featureNames[feature]||feature} remaining`, baseTemplate("Usage Warning", `
      <h2>Running low on credits ⚠️</h2>
      <p>Hi ${name}, you have only <strong>${remaining} ${featureNames[feature]||feature}</strong> remaining on your current plan.</p>
      <p>Upgrade to Pro or Elite for more credits and unlimited access.</p>
      <a href="${process.env.FRONTEND_URL}/pricing" class="btn">Upgrade Plan →</a>
    `));
  },
};

module.exports = emailService;
