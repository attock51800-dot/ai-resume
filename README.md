# AeroResume Enterprise — Full Stack Setup

## Architecture

```
Browser → Nginx → Express API → Redis (cache/queue)
                             → BullMQ Workers (AI, Email)
                             → Supabase (Auth + DB)
                             → Stripe / Moyasar (payments)
                             → SMTP / AWS SES (email)
```

## Project Structure

```
aeroresume3/
├── docker-compose.yml          ← Run everything with one command
├── nginx/nginx.conf            ← Reverse proxy + rate limiting
├── .github/workflows/ci-cd.yml ← Auto test + deploy on push
├── backend/
│   ├── Dockerfile              ← API container
│   ├── Dockerfile.worker       ← Worker container
│   ├── database.sql            ← Run in Supabase SQL Editor first
│   ├── .env.example            ← Copy to .env
│   └── src/
│       ├── server.js           ← Express entry point
│       ├── config/supabase.js  ← DB client (service role)
│       ├── middleware/
│       │   ├── requireAuth.js  ← JWT verification
│       │   ├── validate.js     ← DOMPurify + express-validator
│       │   └── rbac.js         ← Role-based access control
│       ├── services/
│       │   ├── cache.js        ← Redis caching
│       │   ├── queue.js        ← BullMQ queues
│       │   ├── email.js        ← Email templates + SMTP
│       │   ├── pdf.js          ← PDFKit PDF generator
│       │   ├── ats.js          ← ATS scoring engine
│       │   └── stripe.js       ← Stripe payments
│       ├── routes/
│       │   ├── auth.js         ← Register/Login/Reset
│       │   ├── ai.js           ← AI generation (queued)
│       │   ├── cvs.js          ← CV CRUD + PDF + ATS
│       │   ├── plans.js        ← Stripe + Moyasar
│       │   ├── analytics.js    ← User + admin stats
│       │   └── admin.js        ← Admin panel API
│       └── workers/
│           ├── aiWorker.js     ← Processes AI jobs
│           └── emailWorker.js  ← Sends emails
└── frontend/src/
    ├── api.js                  ← HTTP client (no secret keys)
    ├── .env.example
    └── components/
        ├── Auth.jsx            ← Login/Register
        └── AnalyticsDashboard.jsx ← Charts + stats
```

---

## Step 1 — Supabase

1. supabase.com → New Project
2. SQL Editor → paste + run `backend/database.sql`
3. Settings → API → copy:
   - Project URL → `SUPABASE_URL`
   - **service_role** key → `SUPABASE_SERVICE_KEY` (backend only!)

---

## Step 2 — Redis

**Free cloud Redis:** redis.io/try-free → get connection URL
**Or local:** included in docker-compose automatically

---

## Step 3 — Stripe (global payments)

1. stripe.com → Developers → API Keys → copy Secret Key
2. Create 3 products: Starter ($4), Pro ($10), Elite ($150)
3. Copy each Price ID to `.env`
4. Webhooks → Add endpoint: `https://your-api.com/api/plans/stripe/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.deleted`
5. Copy webhook signing secret → `STRIPE_WEBHOOK_SECRET`

---

## Step 4 — Moyasar (Saudi Arabia payments)

1. moyasar.com → Register → API Keys
2. Publishable key → `frontend/.env` as `REACT_APP_MOYASAR_KEY`
3. Secret key → `backend/.env` as `MOYASAR_SECRET_KEY`

Both Stripe + Moyasar work simultaneously — Saudi users use Moyasar (Mada/STC Pay), everyone else uses Stripe.

---

## Step 5 — Email

**Gmail (easiest):**
- Google Account → Security → App Passwords → generate
- `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`
- `SMTP_USER=your@gmail.com`, `SMTP_PASS=app_password`

**AWS SES (production):**
- Set `EMAIL_PROVIDER=ses` and add AWS credentials

---

## Step 6 — Run with Docker

```bash
cp backend/.env.example backend/.env
# fill in all values in .env

docker-compose up -d
# Starts: API + AI Worker + Email Worker + Redis + Nginx
```

---

## Step 7 — Run without Docker (development)

```bash
# Terminal 1: API
cd backend && npm install && npm run dev

# Terminal 2: AI Worker
cd backend && node src/workers/aiWorker.js

# Terminal 3: Email Worker
cd backend && node src/workers/emailWorker.js

# Terminal 4: Frontend
cd frontend && npm install && npm start
```

---

## Step 8 — CI/CD (GitHub Actions)

Add these secrets in GitHub → Settings → Secrets:
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`
- `RAILWAY_TOKEN` (from railway.app)
- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`

Every push to `main` → runs tests → builds Docker image → deploys backend (Railway) + frontend (Vercel)

---

## Roles

| Role       | Access                              |
|------------|-------------------------------------|
| user       | Free features only                  |
| premium    | Pro/Elite features                  |
| admin      | Admin panel, user management        |
| superadmin | Full access                         |

To make yourself admin:
```sql
update profiles set role = 'admin' where id = 'your-user-id';
```

---

## API Endpoints

```
POST /api/auth/register
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/forgot-password

POST /api/ai/generate          → returns { jobId }
GET  /api/ai/status/:jobId     → poll result
GET  /api/ai/usage

GET  /api/cvs
GET  /api/cvs/:id
POST /api/cvs
DELETE /api/cvs/:id
GET  /api/cvs/:id/pdf
GET  /api/cvs/:id/ats
POST /api/cvs/ats/preview

POST /api/plans/stripe/checkout
POST /api/plans/stripe/portal
POST /api/plans/stripe/webhook
POST /api/plans/moyasar/activate
GET  /api/plans/my

GET  /api/analytics/me
GET  /api/analytics/admin      (admin only)

GET  /api/admin/users          (admin only)
PATCH /api/admin/users/:id/plan
PATCH /api/admin/users/:id/role
```
