# Customer360 AI by Junaid

**Understand Every Customer. Predict Churn Early. Act With Privacy.**

A full-stack, privacy-first Customer Intelligence & Predictive Marketing Analytics platform designed to turn raw retail CSV/Excel sales logs into actionable KPIs, 11 RFM segments, signed-log K-Means clusters, temporal churn predictions, and executive reports.

Built with React, TypeScript, Tailwind CSS, Express, SQLite / MySQL 8 / TiDB Cloud, Google Gemini AI, and optional Python + Streamlit integration.

[Features](#features) · [Technology Stack](#technology-stack) · [Architecture](#architecture) · [Installation](#installation-and-setup) · [Configuration](#environment-configuration) · [Optional Streamlit App](#optional-python--streamlit-analytics-app) · [Testing](#testing) · [Deployment](#deployment)

---

## Overview

Customer360 AI by Junaid is a full-stack web application that helps retail teams, analysts, and small businesses transform raw transaction spreadsheets into retention-ready insights without permanently storing customer data on the server.

The platform combines automated CSV/Excel cleaning, RFM scoring, 11 priority-ordered customer segments, exploratory K-Means clustering, leak-free 90-day churn prediction, campaign ROI simulation, India regional analytics, and executive PDF/Excel exports inside one clean workspace styled in the **Olive Vintage** design system.

The primary backend is Express. Uploaded customer datasets stay strictly **in volatile session memory** and are **never** written to a persistent database. SQLite (default for local dev) or MySQL 8 / TiDB Cloud Starter (production) stores **strictly authentication metadata** (`users`, `auth_sessions`, `verification_tokens`, and `otp_verifications`). Google Gemini provides optional PII-scrubbed AI summaries through server-side proxy routes. An optional Python + Streamlit application mirrors the core analytics engine.

## Demo Video

Watch the complete English live demonstration of Customer360 AI, including the application interface, customer analytics, dashboards, and reporting workflows.

[▶ Watch Customer360 AI – English Live Demo](https://drive.google.com/file/d/1xbfnMr2pKLXR08d0qvZxADqqETvjGFi1/view?usp=sharing)

*Video hosted on Google Drive. Set sharing access to “Anyone with the link – Viewer” so visitors can watch it.*

---

## Features

### Data Management & Diagnostics
- Drag-and-drop upload for CSV and Excel (`.xlsx` / `.xls`) files, plus built-in **synthetic demo datasets** (`Synthetic Indian Retail Demo (INR)` and `Global E-Commerce Demo`).
- Automatic column alias detection with manual mapping override.
- Deduplication, return/refund handling, currency detection & FX confirmation.
- Automated 7-part (`Parts A–G`) **AI Dataset Diagnostic Report** with Tukey IQR outlier checks and downloadable Data Quality PDF.

### Executive Dashboard & Regional Footprint
- Period-compared KPI cards (revenue, orders, active buyers, AOV, repeat purchase rate).
- Plain-English executive narrative summary and deterministic Business Action Center.
- Monthly net revenue trends, 11-segment donut chart, and Pareto 80/20 breakdown.
- Interactive **India State Footprint** map (`d3-geo` Mercator over 36 States/UTs GeoJSON).
- Sales, Category & Regional drilldown with Market Basket Analysis and Cosine Similarity Product Recommender.

### RFM Analytics & 11-Segment Classification
- Calendar-day Recency, Frequency, and Net Monetary scoring (1–5 scale).
- Exhaustive, priority-ordered **11 customer segments** covering 100% of `(R, F, M)` combinations with zero overlap (`Champions`, `Loyal Customers`, `Cannot Lose Them`, `At Risk`, `Potential Loyalists`, `New Customers`, `Promising Customers`, `About To Sleep`, `Customers Needing Attention`, `Hibernating`, and `Lost Customers`).
- 5×5 Recency × Frequency heatmap and segment revenue vs. buyer share reconciliation.
- Exploratory **K-Means clustering** using `signed log1p` + `StandardScaler` with Elbow, Silhouette, and Calinski-Harabasz validation.

### Customer 360° & Retention Cohorts
- Individual buyer profile lookup, lifetime order timeline, repeat purchase cadence, and historical CLV estimate (`Observed AOV × Completed Orders`).
- Cohort retention heatmaps and segment transition views.

### Predictive Analytics & Marketing Action
- Strict **temporal split** 90-day churn prediction (no future data leakage) with confusion matrix, ROC-AUC, precision, recall, and accuracy.
- Smart Churn Prevention Save Queue prioritized by risk and CLV.
- Seasonal sales forecasting, MAD anomaly detection, and SKU demand projections.
- Segment retention playbooks and interactive **What-If Profit / Campaign ROI Simulator**.

### Reports & Exports
- Branded **Executive Summary PDF**, **12-Section AI Intelligence PDF**, and **Data Quality PDF** (`jsPDF`).
- Formula-safe CSV exports and multi-sheet Excel workbooks (`SheetJS / xlsx`).
- Built-in **User Guide** with searchable Business Glossary and optional Video Guides.

### Authentication & Security
- Email/password registration and sign-in with `bcryptjs` hashing and password strength evaluation.
- 6-digit **email OTP verification**, 2-step password reset, and OTP-verified email change (salted HMAC-SHA256 `97`-char hash stored safely in `VARCHAR(128)`).
- **Google OAuth 2.0 PKCE** sign-in/sign-up with server-side verification and CSRF/Origin protection.
- `HttpOnly` cookie sessions (`Remember Me` 30d vs 24h), active device session list, and instant revocation.
- Role-Based Access Control (`Admin` / `Analyst`), rate limiting on AI/auth routes, and fail-closed email sender checks.
- **Zero persistent customer PII**: uploaded CSV/Excel data clears on sign-out, manual reset, tab close, or idle TTL.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript 7, Vite 8 |
| Styling & Icons | Tailwind CSS 4, Lucide React, Motion |
| Charts & Maps | Custom SVG Charts, `d3-geo` (India 36 States/UTs GeoJSON) |
| Export Engines | `jsPDF` (PDF briefs), `xlsx` / SheetJS (Excel workbooks) |
| Backend | Node.js (20/22+), Express 4, `tsx` |
| Auth Database (Auth Tables Only) | SQLite (local default), MySQL 8 / TiDB Cloud Starter (`mysql2`) |
| AI Integration | Google Gemini API (`@google/genai`, server-side proxy only) |
| Transactional Email | Resend API (`resend`, verified custom domain required for public OTP) |
| Authentication | `bcryptjs`, `HttpOnly` sessions, Salted HMAC-SHA256 OTP, Google OAuth 2.0 PKCE |
| Optional Analytics App | Python 3.10+, Streamlit, pandas, NumPy, scikit-learn, Plotly |
| Testing | TypeScript / `tsx` test suites, Python `unittest` / `pytest` |
| Version Control | Git, GitHub |

---

## Architecture

```text
                       USER / BROWSER
                             |
                             v
               React 19 + TypeScript + Vite
            (In-Session CSV Cleaning, RFM, K-Means,
              Churn ML, Geo Map, PDF/Excel Export)
                             |
                             v
                    Express API Gateway
             (Auth, OTP, OAuth PKCE, CSRF, RBAC,
                  Rate Limits, AI Proxies)
                             |
          +------------------+------------------+
          |                  |                  |
          v                  v                  v
  Auth DB Adapter      Gemini API         Resend Email
  (SQLite / MySQL 8 /  (PII-scrubbed      (6-digit OTP &
   TiDB Cloud TLS)      aggregates only)   security mail)
  [4 Auth Tables ONLY]

         Optional Standalone Analytics App:
             Python + Streamlit (app.py)
```

**Backend responsibilities**

- **Browser Analytics Engine** processes uploaded CSV/Excel files strictly in temporary session RAM—nothing is saved to SQL or browser `localStorage`.
- **Express** manages authentication, OTPs, password recovery, Google OAuth PKCE, sessions, RBAC, CSRF checks, file downloads, and rate-limited Gemini AI proxy requests.
- **Auth Database (`server/authDbStore.ts`)** stores **strictly 4 auth tables** (`users`, `auth_sessions`, `verification_tokens`, `otp_verifications`) plus `schema_migrations`.
- **Gemini API** receives only PII-scrubbed, aggregated summary metrics—never raw customer rows or emails.
- **Resend** delivers real transactional OTP and security emails once configured with a verified custom sending domain.

Private API credentials and database passwords must always remain on the server.

---

## Installation and Setup

Follow these instructions to run the project on your local computer.

### 1. Prerequisites

Install the following software before starting:

| Software | Requirement | Official Download |
|---|---|---|
| Node.js | Version 20 or later (22+ recommended for `npm start`) | https://nodejs.org/ |
| npm | Included with Node.js | Included with Node.js |
| Git | Latest stable version | https://git-scm.com/downloads |
| MySQL 8 / TiDB Cloud | Optional for production (SQLite works out of the box locally) | https://dev.mysql.com/downloads/mysql/ or https://tidbcloud.com/ |
| Python | Version 3.10+ (optional Streamlit app & pytest) | https://www.python.org/downloads/ |
| VS Code | Recommended editor | https://code.visualstudio.com/ |

**Verify installation**

Open Command Prompt or a terminal:

```cmd
node --version
npm --version
git --version
python --version
```

If a command is not recognized, verify that the corresponding software is installed and added to `PATH`.

### 2. Clone the GitHub Repository

Open Command Prompt and run (replace `<your-customer360-repo>` with your actual repository name):

```cmd
git clone https://github.com/Pasha141/<your-customer360-repo>.git
```

Enter the project directory:

```cmd
cd <your-customer360-repo>
```

### 3. Install Node.js Dependencies

From the project root:

```cmd
npm install
```

Wait until installation completes.

### 4. Configure Environment Variables

Create your local environment file:

```cmd
if not exist .env copy .env.example .env
```

On macOS / Linux:

```bash
cp .env.example .env
```

Open `.env` in a text editor and configure the values you need (see [Environment Configuration](#environment-configuration) below).

**Important:** Never upload `.env` to GitHub. Keep `.env.example` strictly for placeholder values.

### 5. Configure Authentication Database (Choose One)

**Option A — Zero-Setup Local SQLite (Default)**

Leave `AUTH_DB_DRIVER="sqlite"` in `.env`. On startup, the app automatically creates the local auth-only SQLite database (`database/customer360.db`, excluded from Git). No extra installation is needed.

**Option B — MySQL 8 or TiDB Cloud Starter (Recommended for Production)**

1. Provision a MySQL 8 server or free-tier **TiDB Cloud Starter** cluster (no credit card required).
2. Create the database (for example, `customer360_auth`):

```sql
CREATE DATABASE customer360_auth CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

3. Apply the versioned, idempotent auth-only migrations **in order** (after confirming backups on any existing database):
   - `database/migrations/001_init_mysql_auth.sql` — creates `schema_migrations` and the 4 auth tables (`users`, `auth_sessions`, `verification_tokens`, `otp_verifications`).
   - `database/migrations/002_expand_otp_hash.sql` — widens `otp_verifications.otp_hash` from `CHAR(64)` to `VARCHAR(128)` to fit the 97-character `<32-hex-salt>:<64-hex-HMAC-SHA256>` hash without truncation.
4. Set `AUTH_DB_DRIVER="mysql"` and fill `MYSQL_*` (or `MYSQL_URL`) in `.env`. For **TiDB Cloud Starter**, set `MYSQL_PORT="4000"`, `MYSQL_SSL="true"`, and `MYSQL_CONNECT_TIMEOUT_MS="20000"`.
5. *(Optional)* To migrate existing local SQLite auth users safely into MySQL/TiDB (backs up SQLite first, non-destructive `ON DUPLICATE KEY UPDATE`):

```cmd
npx tsx database/migrate_sqlite_to_mysql.ts
```

> **Note:** When `AUTH_DB_DRIVER="mysql"`, the server **fails closed** (`503 AUTH_DB_UNAVAILABLE`) if credentials are missing or the database is unreachable—it never silently falls back to SQLite.

### 6. Start the Application

```cmd
npm run dev
```

Open your browser:

http://localhost:3000

The development server serves both the React frontend and the Express API.

---

## Environment Configuration

Configure these variables in your local `.env` file (or in your hosting provider's secret settings):

| Variable | Purpose |
|---|---|
| `APP_URL` | Public URL of the app (email links & origin checks) |
| `SESSION_SECRET` | Optional high-entropy signing secret (random per boot if omitted) |
| `GEMINI_API_KEY` | Optional Google Gemini API key for server-side AI insights |
| `RESEND_API_KEY` | Resend API key (`re_...`) for transactional OTP & security emails |
| `EMAIL_FROM` | Verified custom-domain sender, e.g. `Customer360 AI <no-reply@yourdomain.com>` |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID (Sign in with Google) |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Web Client Secret (server-side only) |
| `AUTH_DB_DRIVER` | `sqlite` (local default) or `mysql` (MySQL 8 / TiDB Cloud) |
| `MYSQL_HOST` | MySQL / TiDB hostname |
| `MYSQL_PORT` | `3306` (standard MySQL) or `4000` (TiDB Cloud Starter) |
| `MYSQL_USER` | Database username |
| `MYSQL_PASSWORD` | Database password |
| `MYSQL_DATABASE` | Auth database name |
| `MYSQL_URL` | Optional full connection URL (alternative to individual `MYSQL_*` fields) |
| `MYSQL_SSL` | Set `true` for cloud MySQL / TiDB TLS connections |
| `MYSQL_SSL_CA` | Optional custom CA certificate path/content |
| `MYSQL_SSL_REJECT_UNAUTHORIZED` | Set `true` (default) to enforce TLS certificate verification |
| `MYSQL_POOL_LIMIT` | Connection pool size (default `10`) |
| `MYSQL_CONNECT_TIMEOUT_MS` | Connection timeout in ms (use `20000` for TiDB auto-resume) |
| `GUIDE_VIDEO_DIR` | Optional local folder containing guide MP4 videos |
| `GUIDE_VIDEO_ENGLISH_URL` | Optional HTTPS URL for English live demo MP4 |
| `GUIDE_VIDEO_HINGLISH_URL` | Optional HTTPS URL for Hinglish overview MP4 |
| `GUIDE_VIDEO_ENGLISH_THUMB_URL` | Optional HTTPS URL for English video thumbnail |
| `GUIDE_VIDEO_HINGLISH_THUMB_URL` | Optional HTTPS URL for Hinglish video thumbnail |

### Generate a Secure Session Secret

Run this command locally:

```cmd
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste the generated value into your local `.env` as `SESSION_SECRET`.

### Gemini API Key (Optional)

Get a key from https://aistudio.google.com/apikey and store it strictly in your server-side `.env`. When omitted, the UI transparently provides deterministic local analytical summaries.

### Transactional Email & Sandbox Restriction (Resend)

Customer360 AI uses **Resend** for real 6-digit OTP emails and security notifications:
- Add your custom domain in **Resend → Domains**, publish the **SPF** and **DKIM** DNS records, and verify it.
- Set `RESEND_API_KEY` and `EMAIL_FROM="Customer360 AI <no-reply@yourdomain.com>"`.
- **Important (Zero-Cost Limitation):** Without a verified custom domain, Resend's sandbox sender (`resend.dev`) cannot deliver OTP emails to arbitrary public users. The server safely **fails closed** with `503 EMAIL_SENDER_SANDBOX_RESTRICTED` (or `503 EMAIL_SERVICE_UNCONFIGURED` if missing). In a zero-cost setup without a purchased domain, use **Google OAuth** as the primary login flow and let users set a local password from **Profile → Privacy & Security → Set Initial Password**.

**Security note:** Never commit or screenshot real `.env` values, API keys, tokens, or database passwords.

---

## Optional: Python + Streamlit Analytics App

Customer360 AI includes a parallel Python + Streamlit interface (`app.py`) sharing the same 11-segment RFM methodology, synthetic demo generator, and pure-Python core modules.

```cmd
# Create and activate a virtual environment
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt

# Launch Streamlit app
streamlit run app.py
```

The Streamlit workspace stores uploaded datasets in ephemeral per-session memory (`core/workspace_session.py`) with automatic TTL cleanup.

---

## Testing

Run the automated test suites from the project root:

### TypeScript Check

```cmd
npm run lint
```

### Node / TypeScript Suites

```cmd
# MySQL adapter, migrations (001 & 002), TiDB timeout & Resend classification tests
npx tsx tests/mysql_adapter_test.ts

# MySQL runtime integration suite (column widths, OTP, OAuth, RBAC, fail-closed 503, sandbox guard)
npx tsx tests/mysql_runtime_integration_test.ts

# SQLite persistence, WAL checkpoint & hybrid auth suite
npx tsx tests/sqlite_persistence_test.ts

# AI security, CSRF, RBAC, PII scrubbing & spoofing protection suite
npx tsx tests/ai_security_test.ts

# SaaS Auth, OTP, cooldown, expiry, template & session isolation suite
npx tsx tests/auth_saas_test.ts

# Frontend CSV/Excel parser, cleaner, RFM, formula-safe export & 20k-row stress test
npx tsx tests/test_frontend_engine.ts
```

### Python Tests

```cmd
# Standard-library contract & auth-only database tests (no extra installs)
python3 -m unittest tests/test_contracts.py tests/test_database.py -v

# Full Python analytics, RFM, 11-segment, ML & report suite (after pip install -r requirements.txt)
pytest tests/ -v
```

---

## Production Build

Create the production frontend bundle:

```cmd
npm run build
```

Built static assets are written to `dist/`. Start the production server with:

```cmd
npm start
```

Check server health and auth database status at:

```text
GET /api/health
```

---

## Deployment

The application can be deployed on any Node.js hosting provider such as **Render**.

### Render Web Service

1. Create an account at https://render.com/.
2. Select **New → Web Service**.
3. Connect your GitHub account and select your Customer360 AI repository.
4. Configure the service:

| Setting | Value |
|---|---|
| Runtime | Node |
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

5. Add your environment variables in the **Render Dashboard → Environment** (`APP_URL`, `SESSION_SECRET`, `AUTH_DB_DRIVER=mysql`, `MYSQL_*`, optional `GEMINI_API_KEY`, `GOOGLE_CLIENT_*`, `RESEND_API_KEY`, `EMAIL_FROM`).
6. Deploy and verify `GET /api/health` returns `authDb.healthy === true`, `authDb.driver === "mysql"`, and `authDb.migrationVersion === "002_expand_otp_hash"`.

### Production Database

Cloud Node hosts like Render have ephemeral filesystems, so **do not rely on local SQLite in production**. Connect an external MySQL 8 or free-tier **TiDB Cloud Starter** database over TLS (`MYSQL_PORT=4000`, `MYSQL_SSL=true`, `MYSQL_CONNECT_TIMEOUT_MS=20000`) and apply migrations `001` then `002`.

### Portable Video Guide Hosting

Large `.mp4` binaries are excluded from Git. To enable the built-in Video Guides in cloud deployments, upload both MP4 files to Cloudflare R2, S3, CDN, or GitHub Releases and set `GUIDE_VIDEO_ENGLISH_URL` and `GUIDE_VIDEO_HINGLISH_URL` (HTTPS).

---

## Security Considerations

- Keep all API keys, OAuth secrets, session secrets, and DB passwords out of Git.
- Never expose `GEMINI_API_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, or `MYSQL_*` in frontend code or `VITE_*` variables.
- Uploaded customer CSV/Excel rows are **never persisted** in SQLite, MySQL, `localStorage`, or sent raw to Gemini.
- Use HTTPS in production so `HttpOnly`, `Secure`, and `SameSite` session cookies stay protected.
- Preserve CSRF/Origin verification, rate limiting, and RBAC checks on protected endpoints.
- Do **not** use Resend's `resend.dev` sandbox sender for public OTP signup.
- Always back up production databases before executing migrations.

---

## Troubleshooting

| Problem | What to Check |
|---|---|
| `node` or `npm` is not recognized | Install Node.js 20/22+ and verify `PATH` |
| `npm install` fails | Check Node.js version, disk space, and network connection |
| Port `3000` is already in use | Stop the conflicting process before running `npm run dev` |
| `503 AUTH_DB_UNAVAILABLE` | Check `AUTH_DB_DRIVER`, `MYSQL_HOST`, `MYSQL_PORT` (`3306`/`4000`), `MYSQL_SSL`, credentials & firewall |
| `ER_DATA_TOO_LONG` on `otp_hash` | Apply migration `002_expand_otp_hash.sql` (`CHAR(64)` → `VARCHAR(128)`) |
| `503 EMAIL_SENDER_SANDBOX_RESTRICTED` | `EMAIL_FROM` still uses `resend.dev`; verify a custom domain in Resend or use Google OAuth |
| `503 EMAIL_SERVICE_UNCONFIGURED` | Set `RESEND_API_KEY` and custom-domain `EMAIL_FROM` on the server |
| AI insights use local fallback | Verify server-side `GEMINI_API_KEY` and API quota |
| Google Sign-In fails | Verify `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `/auth/callback` redirect URI |
| Videos don't play after cloud deploy | Set `GUIDE_VIDEO_ENGLISH_URL` and `GUIDE_VIDEO_HINGLISH_URL` HTTPS links |
| Health check fails on Render | Inspect deploy logs and open `/api/health` response |

---

## Project Structure

```text
customer360-ai/
│
├── server.ts                  # Express + Vite server (port 3000), Auth APIs & AI proxies
├── server/                    # authDbStore, authService, mysqlAuthAdapter, Resend email service & templates
├── src/                       # React 19 + TypeScript frontend (pages, components, analytics engines)
├── database/
│   ├── migrations/            # 001_init_mysql_auth.sql, 002_expand_otp_hash.sql
│   ├── migrate_sqlite_to_mysql.ts
│   └── schema.py / mysql_schema.sql
├── config/                    # Python settings & Olive Vintage theme tokens
├── core/                      # Pure-Python analytics, RFM, K-Means, churn & report engine
├── components/ & pages/       # Optional Streamlit UI modules
├── app.py                     # Optional Streamlit entry point
├── tests/                     # TypeScript (tsx) & Python (unittest/pytest) test suites
├── .env.example               # Safe environment variable placeholder template
├── .gitignore                 # Excludes .env*, *.db*, reports, binaries & temp files
├── package.json               # Node.js dependencies & scripts
├── requirements.txt           # Optional Python dependencies
└── README.md                  # Project documentation
```

---

## Contributing

Contributions, suggestions, and bug reports are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make focused changes.
4. Run the relevant TypeScript and Python tests.
5. Submit a pull request describing your changes.

Please do **not** include `.env` files, real customer CSV datasets, credentials, database dumps, or personal documents in pull requests.

---

## Author

**Mohammed Junaid Pasha**

Computer Science & Engineering Graduate | Full-Stack Project Developer

GitHub: https://github.com/Pasha141

Project Repository: `https://github.com/Pasha141/<your-customer360-repo>` *(replace with your actual repo link)*

---

## License

Check the repository for the applicable license before using, modifying, or redistributing this project.

---

**Customer360 AI by Junaid**

*Understand Every Customer. Predict Churn Early. Act With Privacy.*
