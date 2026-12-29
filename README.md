# Customer360 AI — RFM Customer Intelligence & Predictive Marketing Analytics Platform

## Public repository guide

Customer360 AI is a retail analytics application with two local interfaces:

- A React + TypeScript web application served by an Express server with Vite middleware.
- A separate Python + Streamlit analytics application.

The applications provide customer segmentation, RFM analysis, predictive analytics, synthetic demos, and downloadable reports. The project includes authentication and optional AI/email integrations; these require private environment configuration and are not enabled by repository placeholders alone.

### Technology and architecture

- **Web UI:** React 19, TypeScript, Vite, Tailwind CSS.
- **Node API/server:** Express, SQLite auth store, optional MySQL adapter and migration tooling, Nodemailer SMTP, optional Resend and Gemini APIs.
- **Python app:** Streamlit, pandas, NumPy, scikit-learn, Plotly, SQLAlchemy and MySQL Connector.
- **Privacy model:** the React app keeps uploaded datasets in browser memory; Streamlit uses session-scoped memory and temporary workspace storage. Do not upload real customer data to public demos or tests.

The Python interface is Streamlit; this repository does not contain a FastAPI application.

### Quick start — React and Express

Requirements: Node.js compatible with the installed Vite release and npm.

```powershell
npm ci
npm run dev
```

Open `http://localhost:3000`. To type-check and create production frontend assets:

```powershell
npm run lint
npm run build
```

The dev command starts Express and Vite together. `npm start` starts the production Express server and expects a prior build.

### Python setup and launch

Use an isolated virtual environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
streamlit run app.py
```

The Python app runs independently of the React/Express app. Follow Streamlit's displayed local URL.

### Environment configuration

Copy `.env.example` to a private `.env` only for local development and fill in only the integrations you intend to use. `.env` is ignored by Git. Never commit credentials or paste them into issues, logs, screenshots or test output.

- `OTP_HASH_PEPPER` is required for OTP hashing; provide a stable high-entropy secret through a local secret manager/environment.
- Gmail requires `EMAIL_PROVIDER=gmail`, `GMAIL_USER`, a Gmail App Password in `GMAIL_APP_PASSWORD`, and matching `EMAIL_FROM`. A normal Gmail password is not supported.
- Resend is optional and selected explicitly with `EMAIL_PROVIDER=resend`.
- Gemini calls require `GEMINI_API_KEY`; missing configuration fails safely.
- Google OAuth requires its client ID and secret.
- SQLite is the local auth default. MySQL configuration and migrations are provided, but read the database/auth notes below before using MySQL; do not assume configuration alone moves runtime auth queries.

No live email, database or AI integration is exercised by the automated tests.

### Tests

```powershell
npm run lint
npm run build
npx tsx tests/auth_saas_test.ts
npx tsx tests/gmail_smtp_test.ts
npx tsx tests/sqlite_persistence_test.ts
npx tsx tests/mysql_adapter_test.ts
npx tsx tests/mysql_runtime_integration_test.ts
npx tsx tests/test_frontend_engine.ts
python -m pytest tests/ -q
```

`tests/ai_security_test.ts` requires an isolated test-only `OTP_HASH_PEPPER` of at least 32 bytes. Never reuse a production pepper. The email, MySQL and Gemini test suites use mocks/in-memory test doubles; do not point them at production services.

### Demo and sample data

The React app starts with built-in synthetic retail datasets. The Streamlit app also offers synthetic/demo workflows. Upload CSV or Excel files from the Data Management area; for public demonstrations, use synthetic or explicitly anonymized data only. Large MP4 guide videos and AI Studio working artifacts are intentionally not included in this repository copy.

### Security and privacy

- Keep `.env`, local databases, customer datasets, credentials, backups and generated exports out of Git.
- The repository `.env.example` contains placeholders only.
- OTPs are hashed and protected with an environment-supplied pepper.
- Email provider choice is explicit; delivery failures do not fall back to another provider.
- Do not enable live email, OAuth, Gemini or MySQL credentials in automated tests.
- Report suspected vulnerabilities privately according to [SECURITY.md](./SECURITY.md).

### Known limitations

- Live Gmail, MySQL/TiDB, Google OAuth, Gemini and deployment behavior have not been verified by the local mock-based suite.
- The TypeScript auth runtime currently uses SQLite; the MySQL adapter/migration components should not be treated as proof that all runtime auth queries have moved to MySQL. Review the existing database note below.
- Some production frontend chunks may remain above Vite's recommended size threshold.
- Features that require credentials remain unavailable until configured by the operator.

**Customer360 AI** is a universal, dataset-driven retail analytics platform combining a **Python + Streamlit** analytics engine with an interactive **React + TypeScript + Express** web application styled in the **Olive Vintage** design system.

Upload any retail transaction dataset (CSV / Excel) or explore built-in **synthetic demo datasets** (`Synthetic Indian Retail Demo (INR)` and `Global E-Commerce Demo`). Customer360 AI keeps uploaded datasets strictly temporary inside your active session memory—never writing customer transactions, RFM scores, or reports to permanent database storage—while using lightweight SQLite strictly for authentication and user management.

---

## Dual-Stack Architecture

```text
├── app.py                              # Python/Streamlit entry point & 8-page router
├── server.ts                           # Express + Vite server (port 3000), Auth APIs & PII-safe Gemini AI proxies
├── server/
│   ├── authService.ts                  # Email auth, bcrypt, 6-digit OTP, HttpOnly cookies, CSRF & active sessions
│   ├── mysqlAuthAdapter.ts             # Pooled MySQL 8 auth-only adapter, migrations & sanitized health checks
│   ├── emailService.ts                 # Gmail SMTP / optional Resend transactional email
│   └── emailTemplates.ts               # Responsive Olive Vintage HTML & text templates (OTP + security emails)
├── package.json                        # React 19, Vite, TypeScript, Nodemailer, optional Resend, bcryptjs, mysql2
├── requirements.txt                    # Streamlit, pandas, numpy, scikit-learn, plotly, openpyxl, SQLAlchemy
├── .env.example                        # Runtime & auth DB placeholders (GMAIL_*, RESEND_*, GOOGLE_*, MYSQL_*)
│
├── src/                                # React + TypeScript + Vite Interactive Web Application
│   ├── App.tsx                         # Main app shell, dataset switcher, HttpOnly cookie hydration & router
│   ├── types/auth.ts                   # AuthUser, UserRole, SessionInfo & AdminUserRecord models
│   ├── utils/authClient.ts             # Credentialed CSRF fetch client & password strength evaluator
│   ├── components/
│   │   ├── AuthModal.tsx               # Sign In, Register, 6-digit OTP verify, Forgot/Reset Password modal
│   │   ├── DiagnosticReportPanel.tsx   # Automated 7-part (A–G) AI Dataset Diagnostic Report view
│   │   ├── IndiaGeoMap.tsx             # d3-geo Mercator map over 36 Indian States/UTs GeoJSON
│   │   ├── OliveCharts.tsx             # Revenue trend, 11-segment donut & horizontal bar charts
│   │   ├── AiInsightsPanel.tsx         # AI Smart Alerts, Ask Your Data, 9-area AI Analyst & Copilot Q&A
│   │   ├── BusinessActionCenter.tsx    # Deterministic executive action signals
│   │   ├── BusinessStory.tsx           # Plain-English narrative banner & chart stories
│   │   ├── CurrencyGate.tsx            # Currency provenance & FX confirmation prompt
│   │   └── ...                         # Sidebar, KpiCard, GuidedTourGlossary, PreviewCard
│   ├── data/
│   │   ├── universalEngine.ts          # Universal CSV/XLSX parser, cleaner, RFM, K-Means & predictive engine
│   │   ├── diagnosticEngine.ts         # Automated 7-part Dataset Diagnostic Report (Tukey IQR, quality, solutions)
│   │   ├── advancedAnalyticsEngine.ts  # Market Basket, Cosine Similarity, MAD anomalies, Seasonal Forecast, What-If
│   │   ├── currencyEngine.ts           # Currency detection, FX conversion & provenance tracking
│   │   ├── aiAnalystEngine.ts          # PII-scrubbed analytics summary & local fallback Q&A
│   │   ├── reportExportEngine.ts       # 12-Section AI Intelligence PDF, Data Quality PDF & Executive PDF (jsPDF)
│   │   ├── indiaStatesGeoJson.ts       # Verified 36-state/UT India GeoJSON (topology-simplified)
│   │   └── sampleData.ts               # Shared interfaces & 11-segment definitions
│   └── pages/                          # 9 React workspace views + embedded SalesAnalytics drilldown
│
├── config/
│   ├── settings.py                     # Paths, Indian numbering, column aliases, currencies & 11-segment rules
│   └── theme.py                        # Olive Vintage palette & Plotly chart tokens
├── core/                               # Pure Python analytics & ML modules (Streamlit-independent)
│   ├── data_loader.py                  # CSV / XLSX / XLS parsing & SHA-256 fingerprinting
│   ├── data_cleaning.py                # Collision-safe column mapping, ID normalization & quality audit
│   ├── diagnostics.py                  # Pure-Python Dataset Diagnostic Report (Parts A–G)
│   ├── advanced_analytics.py           # Pure-Python Market Basket, MAD Anomalies & What-If Simulator
│   ├── currency.py                     # Multi-currency detection, FX rates & provenance
│   ├── rfm_engine.py                   # Calendar-day Recency, Frequency, Monetary & 1–5 scoring
│   ├── segmentation.py                 # Exhaustive 11-segment priority-ordered RFM rules
│   ├── ml_clustering.py                # Signed log1p + StandardScaler K-Means & Joblib persistence
│   ├── customer_analytics.py           # Customer 360° lookup, repeat cadence, CLV & cohort retention
│   ├── sales_analytics.py              # Monthly/yearly trends, SKU returns, India geo rollup & Pareto 80/20
│   ├── predictive_analytics.py         # Churn classification, revenue & product demand forecasting, ROI simulator
│   ├── retention_marketing.py          # Segment playbooks & campaign scenario modeling
│   ├── ai_bi.py                        # Privacy-safe AI insights & Gemini integration
│   ├── insights.py                     # Deterministic plain-English executive insights
│   ├── report_generator.py             # Formula-safe CSV, Excel, Data Quality PDF & 12-Section AI Intelligence PDF
│   ├── powerbi_exporter.py             # Power BI star-schema export bundle
│   ├── workspace_session.py            # Ephemeral per-session workspace & TTL temp-dir cleanup
│   └── sample_generator.py             # Synthetic Indian Retail Demo (INR) generator
├── database/
│   ├── connection.py                   # SQLite context manager (WAL mode + foreign keys)
│   ├── schema.py                       # Auth-only SQLite tables (users, sessions, tokens, OTPs)
│   ├── operations.py                   # Auth-only SQLite diagnostics & expired record cleanup
│   ├── migrations/
│   │   ├── 001_init_mysql_auth.sql     # Idempotent MySQL 8 InnoDB DDL (strictly 4 auth tables + schema_migrations)
│   │   └── 002_expand_otp_hash.sql     # Expands stored salted OTP hash capacity without changing existing records
│   ├── migrate_sqlite_to_mysql.ts      # Safe non-destructive SQLite → MySQL auth migration & parity verifier
│   ├── mysql_compat.py                 # Optional passive MySQL 8 DDL reference helper
│   └── mysql_schema.sql                # Optional MySQL 8 InnoDB reference schema
├── components/                         # Reusable Streamlit Olive Vintage layout, cards & Plotly charts
├── pages/                              # Streamlit application pages (app.py router + settings/sales sub-views)
└── tests/                              # Unit, contract, auth-only SQLite, RFM, segmentation, ML & report tests
```

---

## Application Pages & Capabilities

Both the **React + Express** interface and the **Python + Streamlit** application share the 8 core analytical modules (with the React web app also offering an integrated **Account & Admin** workspace and in-memory authenticated dataset isolation):

1. **Executive Dashboard** — Period-compared KPI cards, plain-English 5-question narrative summary, monthly net revenue trend, 11-segment donut chart, 8-signal Business Action Center, interactive **India State Footprint** map (36 States/UTs projected via `d3-geo` Mercator GeoJSON with state filtering), Executive Summary PDF & **12-Section AI Intelligence PDF** export, **Sales, Category & Regional** drilldown (**Market Basket Analysis** + **Cosine Similarity Product Recommender**), and **AI Business Intelligence** (**AI Smart Alerts** synced per-user, **Ask Your Data** structured query runner, 9-area analyst, and Gemini Copilot).
2. **Data Management** — Native CSV and `.xlsx`/`.xls` Excel workbook ingestion, automatic alias detection across `CustomerID`, `InvoiceNo`, `InvoiceDate`, `Quantity`, `UnitPrice`, `StockCode`, `Description`, `Category`, `City`, `State`, `Country`, `PaymentMethod`, `Discount`, `TotalAmount`, and `Currency`; manual mapping override; currency detection/FX confirmation; and automatic 7-part **AI Dataset Diagnostic Report** (`Parts A–G` with Tukey IQR outliers, separated Verified Facts vs AI Hypotheses, and Data Quality PDF download).
3. **RFM Analytics** — Calendar-day Recency, Frequency, and Net Monetary scoring (1–5 scale via tie-safe percentile ranks or equal-frequency quintiles) paired with exploratory K-Means clustering (`signed log1p` + `StandardScaler` + elbow chart).
4. **Customer Segmentation** — Priority-ordered 11-segment classification cards, 5×5 Recency × Frequency heatmap, segment revenue vs. buyer share reconciliation, and tailored marketing actions.
5. **Customer 360°** — Individual customer profile lookup, purchase timeline, historical CLV estimate (`Observed AOV × Completed Orders`), repeat purchase cadence, and cohort retention heatmaps.
6. **Predictive Analytics** — Time-based train/test churn risk scoring, **Smart Churn Prevention Save Queue** (Churn Prob × 12M CLV), **Seasonal Sales Forecasting** (Seasonal Indices + Damped Trend + 80%/95% CI + MAPE), **AI Anomaly Detection** (MAD Modified Z-Score), **Customer Journey Intelligence** funnel, and SKU demand forecasting.
7. **Retention & Marketing** — Actionable campaign scenarios, segment target lists, multi-lever **What-If Business Profit Simulator**, and **Automated Business Action Matrix (Impact × Urgency)**.
8. **Reports & Settings** — Formula-safe CSV exports, styled multi-sheet Excel workbooks, Executive Summary PDF, **12-Section AI Intelligence PDF**, **Data Quality PDF**, Power BI dataset bundles, session RFM preferences, temporary workspace status & clear controls, and auth-only SQLite diagnostics.
9. **Account & Admin (React + Express)** — SaaS email registration with password strength meter, Terms acceptance, real 6-digit OTP verification (5-min expiry, 60-sec resend cooldown, max 5 attempts), `bcryptjs` cost-12 hashing, `HttpOnly` cookie sessions with Remember Me (30d vs 24h) & CSRF/Origin protection, 2-step OTP password reset, OTP-verified Change Email workflow, Active Device Session management, Admin/Analyst RBAC, and Admin user management (instant session revocation).

---

## The 11 Priority-Ordered Customer Segments

Evaluated top-to-bottom over 1–5 `(R, F, M)` scores so **100% of the 125 `(R, F, M)` combinations** map to exactly one segment with zero overlaps:

| Priority | Segment | Rule (`R, F, M` on 1–5 scale) | Summary |
|---:|---|---|---|
| 1 | **Champions** | `R >= 4, F >= 4, M >= 4` | Bought recently, purchase often, and spend the most. |
| 2 | **Loyal Customers** | `R >= 3, F >= 4` (not Champions) | Consistent repeat buyers responsive to ongoing engagement. |
| 3 | **Cannot Lose Them** | `R <= 2, F >= 4, M >= 4` | Historically high-spending frequent buyers who have gone quiet. |
| 4 | **At Risk** | `R <= 2, F >= 3` (not Cannot Lose Them) | Frequent past buyers whose recent engagement has dropped sharply. |
| 5 | **Potential Loyalists** | `R >= 4, 2 <= F <= 3` | Recent customers with repeat purchases who can become loyalists. |
| 6 | **New Customers** | `R == 5, F == 1` | Very recent first-time buyers. |
| 7 | **Promising Customers** | `R == 4, F == 1` | Recent first-time buyers who need an incentive to return. |
| 8 | **About To Sleep** | `R == 3, F == 1` | Below-average recency single-order buyers drifting toward inactivity. |
| 9 | **Customers Needing Attention** | `R == 3, 2 <= F <= 3` | Average-recency repeat buyers whose reorder pace is cooling down. |
| 10 | **Hibernating** | `R == 2, F <= 2` | Low-frequency buyers who have not purchased for a long time. |
| 11 | **Lost Customers** | `R == 1, F <= 2` | Lowest recency and low historical purchase frequency. |

---

## Data Storage & Retention Architecture (Auth-Only Persistent DB + Temporary Processing)

- **Persistent Authentication Storage (strictly 4 tables):**
  - Persists **only**: `users`, `auth_sessions`, `verification_tokens`, and `otp_verifications`.
  - **Optional external MySQL 8 adapter:** The adapter (`server/mysqlAuthAdapter.ts`) provides pooled SSL/TLS connectivity, idempotent migrations under `database/migrations/`, and fails closed instead of silently falling back to local SQLite when MySQL mode is selected. See the runtime limitation below before treating it as the active authentication store.
  - **Local SQLite (`database/customer360.db` — excluded from Git):** Active runtime store for `server/authService.ts` today.
  - **External MySQL 8 Setup & Runtime Note:** `server/mysqlAuthAdapter.ts`, `database/migrations/001_init_mysql_auth.sql`, and `database/migrate_sqlite_to_mysql.ts` are ready to provision tables, safely migrate existing user accounts/password hashes/sessions/tokens/OTPs, and power `/api/health` readiness checks. **Important:** `server/authService.ts` still reads/writes SQLite at runtime until its query layer is switched to the MySQL adapter—setting `AUTH_DB_DRIVER=mysql` alone enables MySQL health checks and migration scripts, not live login query routing.
- **Migrating Existing Auth Records from SQLite to MySQL:**
  1. Provision an external MySQL 8 database and configure `AUTH_DB_DRIVER=mysql`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, and `MYSQL_SSL=true` (or `MYSQL_URL`).
  2. Run the non-destructive migration script (backs up SQLite first, migrates all 4 auth tables transactionally with `ON DUPLICATE KEY UPDATE`, and verifies password-hash parity without logging emails, tokens, or hashes):
     ```bash
     npx tsx database/migrate_sqlite_to_mysql.ts
     ```
  3. Confirm readiness via `GET /api/health` (`authDb.healthy === true`, `authDb.driver === "mysql"`).
- **Temporary In-Session Dataset Processing (Zero Permanent Customer Storage):**
  - Uploaded CSV/Excel files, cleaned transactions, RFM scores, K-Means clusters, predictive churn outputs, analysis logs, report logs, and Smart Alerts are processed **temporarily inside isolated session memory** (React browser state and Streamlit `SessionWorkspaceStore`).
  - Nothing from uploaded datasets is stored in MySQL, SQLite, `localStorage`, `sessionStorage`, or persistent `.joblib` model files.
  - All temporary workspace data is automatically cleared on **Sign Out**, **Clear Temporary Session Data**, tab close, or idle TTL expiration (60 minutes).
- **Built-In User Guide (Text Guide + Video Guides):**
  - Clicking **User Guide** in the top navigation opens two clear choices: **Text Guide** (8-step walkthrough + searchable Business Glossary) and **Video Guides** (embedded HTML5 player for the English Live Browser Demo and Hinglish Product Overview).
  - Thumbnails (`*.jpg`) and subtitles (`*.srt`) are bundled inside the project; large `*.mp4` binaries are excluded from Git/ZIP to keep the repository lightweight.
  - **Self-Hosted Video Portability:** When deploying outside AI Studio, either:
    1. **External hosting (recommended for cloud deploys):** Upload both MP4s to Cloudflare R2, AWS S3, Bunny/CDN, or a GitHub Release asset and set `GUIDE_VIDEO_ENGLISH_URL` and `GUIDE_VIDEO_HINGLISH_URL` (HTTPS direct MP4 URLs).
    2. **Local/volume hosting:** Copy `customer360_ai_live_demo_en_1080p.mp4` into `live_demo_en_output/` and `customer360_ai_demo_1080p.mp4` into `demo_video_output/` (or point `GUIDE_VIDEO_DIR` to a mounted directory containing both filenames).
- **GitHub Repository Safety:**
  - `.gitignore` excludes `.env*` (preserving `.env.example` placeholders), local SQLite `*.db*` files, backups, `.joblib` artifacts, generated PDF/XLSX/CSV reports, temporary render folders, Playwright artifacts, and large video binaries (`*.mp4`, `*.webm`).
  - All bundled demo data is 100% synthetic (`core/sample_generator.py` & `src/data/universalEngine.ts`).

---

## Visual Design System — Olive Vintage

- **Sidebar:** `#343B27` | **Background:** `#E9DFC9` | **Cards:** `#F8F4E9`
- **Primary (Antique Gold):** `#A58A5A` | **Walnut:** `#76543B` | **Sage Accent:** `#78836A`
- **Text:** `#343126` | **Muted Text:** `#827968` | **Borders:** `#D5C8AF`
- **Typography:** `Playfair Display` headings & `Inter` body text.

---

## Installation & Execution

### 1. React + Express Web Application (Port 3000)

```bash
# Install Node.js dependencies
npm install

# Run development server (Express + Vite middleware on http://localhost:3000)
npm run dev

# Type-check and build production bundle
npm run lint
npm run build

# Run production Express server (after npm run build)
npm start
```

Optional AI Insights & Intelligence endpoints (`/api/ai/insights`, `/api/ai/analyst`, `/api/ai/strategy`, `/api/ai/diagnostics`) use `GEMINI_API_KEY` from the server environment (`server.ts`) with per-IP rate limiting, timeout guards, and date-preserving PII scrubbing; when unavailable, the UI provides transparent local analytical fallback responses.

### 2. Transactional Email & Authentication Setup

Authentication email uses the explicitly selected `EMAIL_PROVIDER` for registration/resend OTPs, password-reset OTPs, password notifications, email-change confirmations, and security alerts. Supported values are `gmail` (Nodemailer SMTP) and `resend`; provider failures never trigger a fallback to the other provider. Verification codes are never exposed in API responses.

**Gmail SMTP (recommended local setup):**

1. Enable 2-Step Verification on the Gmail account, then create a Google **App Password** for this application. Use that generated App Password, not the normal Gmail password.
2. Configure these environment variables for the local server:
   - `EMAIL_PROVIDER=gmail`
   - `GMAIL_USER`: the Gmail account address.
   - `GMAIL_APP_PASSWORD`: its App Password. Keep it secret and do not commit it.
   - `EMAIL_FROM`: the same account address, for example `Customer360 AI <account@gmail.com>`. Verified aliases are not currently supported.
   - `GMAIL_SMTP_PORT=465` (implicit TLS, default), or `587` (STARTTLS).
   - `GMAIL_SMTP_TIMEOUT_MS=20000` (connection/delivery timeout, default).
   - `OTP_HASH_PEPPER`: a stable secret with at least 32 bytes of entropy. Do not reuse the email password or commit the value; rotating it invalidates outstanding OTPs but does not affect verified accounts.
3. `APP_URL` is optional and supplies links in email templates.

For exact placeholder names, see [.env.example](./.env.example). Never put real credentials in that template or commit them in `.env`.

**Optional Resend compatibility:** Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and a valid `EMAIL_FROM`. Resend's `onboarding@resend.dev` test sender additionally requires `RESEND_TEST_RECIPIENT`, and delivery remains restricted to that registered account address; the app does not redirect to an alternate recipient.

> **Note:** Until the selected provider is fully configured, registration, OTP resend, forgot-password, and email-change requests fail closed (`503 EMAIL_SERVICE_UNCONFIGURED`) rather than issuing fake or simulated emails.
>
> Server logs identify email purpose and provider acceptance; Gmail SMTP failures are logged only as a safe failure category. App Passwords, OTPs, SMTP authentication responses, and full recipients are not logged. SMTP acceptance does not prove inbox delivery.
>
> Startup logs and `/api/health` expose only sanitized configuration diagnostics (provider, credential-presence flags, SMTP port, and validity). Configuration validity does not mean email was delivered; `verifyConnection()` can separately test SMTP connection/authentication without sending a message, and returns sanitized results.
>
> OTP hashes use the configured pepper and a per-code salt. The startup diagnostic reports only whether the pepper is configured and meets the minimum length; neither the pepper nor OTP values are logged. Existing unexpired legacy OTP hashes remain verifiable during rollout.

### 3. Python + Streamlit Analytics Application

```bash
# Create and activate virtual environment
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

# Install Python dependencies
pip install -r requirements.txt

# Launch Streamlit application
streamlit run app.py
```

### 4. Running Tests

```bash
# Injected SMTP transport only; never sends real email
npx tsx tests/gmail_smtp_test.ts

# React/TypeScript auth, OTP, RBAC, session & SQLite isolation suite
npx tsx tests/auth_saas_test.ts

# MySQL adapter contract and in-memory runtime lifecycle tests
npx tsx tests/mysql_adapter_test.ts
npx tsx tests/mysql_runtime_integration_test.ts

# TypeScript CSV/Excel ingestion, cleaning, RFM, formula-safe export & 20k-row scale suite
npx tsx tests/test_frontend_engine.ts

# Standard-library Python architecture, auth-only SQLite & session workspace tests
python3 -m unittest tests/test_contracts.py tests/test_database.py -v

# Full Python analytics, RFM, 11-segment, ML & report test suite (after pip install -r requirements.txt)
pytest tests/ -v
```
