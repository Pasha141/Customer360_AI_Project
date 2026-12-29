# Customer360 AI — Complete Beginner-Friendly User Manual

Welcome to **Customer360 AI**, an RFM Customer Intelligence, Segmentation, Churn Prediction, and Business Analytics platform built for retail, e-commerce, and D2C teams.

> **Privacy & Storage Architecture at a Glance:**
> - **Account Records Only (Auth-Only SQLite):** Only login accounts, active sessions, verification tokens, and 6-digit OTP verification records are stored in `database/customer360.db`.
> - **Temporary In-Session Dataset Processing:** Every `.csv`, `.tsv`, `.txt`, `.xlsx`, or `.xls` file you upload—along with cleaned transactions, RFM scores, K-Means clusters, churn probabilities, Smart Alerts, and previews—lives **strictly inside your active browser session memory** (or isolated temporary session memory in Streamlit). Nothing is saved permanently to disk, and signing out clears your uploaded data immediately.

---

## Complete Order of Operations (20 Steps)

Follow these 20 steps in exact order when using Customer360 AI for the first time.

---

### Step 1 — Open the Application and Sign Up

- **Where to click:** Top-right header button **`Sign In`** → Modal tab **`Register`** (or link **`Need an account? Register`**).
- **What to do:**
  1. Open the application URL in your browser. By default, Customer360 AI boots into the **`Executive Dashboard`** with the **`Indian Retail Synthetic Demo (INR)`** loaded so you can preview the workspace immediately.
  2. Click **`Sign In`** in the top-right corner, then click the **`Register`** tab (`Create Private Workspace Account`).
  3. Fill in **`Full Name`**, **`Email Address`**, optional **`Company`** and **`Job Title`**, **`Password`** (must meet all 4 strength checks: at least 8 characters, 1 uppercase letter, 1 lowercase letter, 1 number), and **`Confirm Password`**.
  4. If this is the very first account created on a fresh workspace, keep **`Initialize Workspace Admin`** checked so you claim the Admin role. Subsequent users automatically receive the **`Analyst`** role.
  5. Check **`I accept the Terms of Service & Privacy Policy`**, then click **`Register & Send OTP`**.
- **What result should appear:** A green confirmation notice appears, and the dialog automatically switches to the **`Verify OTP`** tab (`Verify Your Email (6-Digit OTP)`), showing your registered email address and a 6-box code input.
- **What the result means in simple English:** Your user profile has been created in a "pending verification" state, and Customer360 AI has sent a real 6-digit one-time security code to your inbox using the configured email provider. You cannot sign in until you prove you own that email address.
- **What to do next:** Open your email inbox and proceed to **Step 2 (Email Verification Using OTP)**.
- **Common mistakes and how to fix them:**
  - *Error: "Email Delivery Not Configured" / Register button disabled:* Confirm `EMAIL_PROVIDER` and its required credentials are configured. For Gmail, use `GMAIL_USER`, a Gmail App Password in `GMAIL_APP_PASSWORD`, and the matching `EMAIL_FROM`; for Resend, configure `RESEND_API_KEY` and a valid sender.
  - *"Passwords do not match yet" or weak password:* Ensure your password has 8+ characters, uppercase, lowercase, and at least one digit (for example, `RetailAI2026`).
  - *Forgot to check Terms:* Tick **`I accept the Terms of Service & Privacy Policy`** before submitting.

---

### Step 2 — Email Verification Using OTP

- **Where to click:** **`Verify OTP`** tab inside the **`Customer360 AI`** account dialog → 6-digit OTP boxes → button **`Verify Email`**.
- **What to do:**
  1. Check your email inbox (and Spam/Promotions folder) for the 6-digit numeric code (valid for **5 minutes**).
  2. Type or paste the 6 digits into the **`6-digit verification code`** boxes.
  3. Click **`Verify Email`** (or click **`Resend OTP`** after the cooldown timer if your code expired).
- **What result should appear:** Your account is verified and signed in automatically (`Account verified`), closing the dialog and displaying your **`Full Name`** and role badge (`ADMIN` or `ANALYST`) in the top-right header.
- **What the result means in simple English:** Your email ownership is confirmed and your browser now holds a secure `HttpOnly` session cookie plus an in-memory CSRF protection token.
- **What to do next:** Inspect your account status and role access in **Step 3**.
- **Common mistakes and how to fix them:**
  - *Code expired after 5 minutes:* Click **`Resend OTP`** on the `Verify OTP` tab to receive a fresh 6-digit code.
  - *Typed wrong email:* Confirm the **`Registered Email Address`** field matches the exact email you used during registration.

---

### Step 3 — Login and Admin / Analyst Dashboard Access

- **Where to click:** Top-right **`Sign In`** button (if signed out) → **`Sign In`** tab, OR top-right user badge / left sidebar **`Account & Admin`** once signed in.
- **What to do:**
  1. To sign in later, click **`Sign In`**, enter **`Email Address`** and **`Password`**, optionally tick **`Remember me (30 days)`**, and click **`Sign In`** (use **`Forgot password?`** if you ever need OTP password recovery).
  2. Click **`Account & Admin`** in the left sidebar (or your name badge in the top-right header) to verify your role (`ADMIN` vs `ANALYST`) and active device sessions.
  3. **If you are an `ADMIN`:** Scroll down to **`Admin Console — Registered Users & Access Control`** to search users, change roles (`Admin` / `Analyst`), or activate/deactivate accounts.
- **What result should appear:** **`Profile Settings`**, **`Change Email Address (OTP Verified)`**, **`Password & Account Deletion`**, and **`Active Device Sessions`** appear for all signed-in users; **`Admin Console — Registered Users & Access Control`** appears exclusively for `ADMIN` users.
- **What the result means in simple English:** Role-Based Access Control (RBAC) is active—everyone gets private analytics and profile security, while only Admins can manage team roles or revoke user accounts.
- **What to do next:** Return to **`Executive Dashboard`** in the left sidebar and learn the workspace layout in **Step 4**.
- **Common mistakes and how to fix them:**
  - *"Invalid email or password" after several tries:* Use **`Forgot password?`** on the **`Sign In`** tab to reset via 6-digit OTP.
  - *Admin Console missing:* You are signed in with an **`ANALYST`** role; only the workspace **`ADMIN`** can view the user management table.

---

### Step 4 — Understand the Dashboard and Navigation Menu

- **Where to click:** Left sidebar navigation menu (`Executive Dashboard`, `Data Management`, `RFM Analytics`, `Customer Segmentation`, `Customer 360°`, `Predictive Analytics`, `Retention & Marketing`, `Reports & Settings`, `Account & Admin`) and top header buttons (`Upload / Switch Dataset`, `Glossary`, `User Guide`).
- **What to do:**
  1. Read the **top status bar** to always know which dataset is currently active (`SYNTHETIC DEMO DATA`, `DEMO DATA`, or `USER-UPLOADED DATA`), its filename, active currency, and cleaned row count.
  2. Use the **`Switch active dataset`** dropdown in the left sidebar whenever multiple datasets are loaded in your session.
  3. Click **`Open 8-Step Guide`** (in the welcome strip) or **`User Guide`** / **`Glossary`** in the top header whenever you want plain-English definitions of business terms.
- **What result should appear:** Clicking any sidebar item loads that module instantly in the main workspace without reloading the browser page. On mobile screens (`390px`), click the **`Open navigation`** menu icon (`☰`) in the top-left corner to slide out the sidebar.
- **What the result means in simple English:** Every module in the left sidebar follows the natural data-science workflow—from uploading clean transactions (`Data Management`), scoring loyalty (`RFM Analytics` & `Customer Segmentation`), drilling into buyers (`Customer 360°`), forecasting risk (`Predictive Analytics`), planning campaigns (`Retention & Marketing`), to downloading reports (`Reports & Settings`).
- **What to do next:** Prepare a sample CSV or Excel file in **Step 5**.
- **Common mistakes and how to fix them:**
  - *Confusing Demo Data with Company Data:* Always check the badge (`SYNTHETIC DEMO DATA` vs `USER-UPLOADED DATA`) in the top bar before exporting executive reports.

---

### Step 5 — Download or Prepare a Sample CSV / XLSX Dataset

- **Where to click:** Left sidebar **`Data Management`** → **`Saved & Isolated Datasets`** preset buttons (**`Indian Retail Demo (INR)`** or **`Legacy UK Sample`**), or prepare your own `.csv`, `.tsv`, `.txt`, `.xlsx`, or `.xls` spreadsheet.
- **What to do:**
  1. Ensure your file contains these **5 required retail columns** (any common naming variation is auto-detected):
     - **Customer ID** (e.g., `CustomerID`, `Client_ID`, `UserID`, `BuyerId`)
     - **Invoice / Order No** (e.g., `InvoiceNo`, `Order_No`, `OrderID`, `BillNo`)
     - **Invoice / Order Date** (e.g., `InvoiceDate`, `Order_Date`, `PurchaseDate` — ISO `YYYY-MM-DD`, `DD/MM/YYYY`, or native Excel Date cells)
     - **Quantity** (e.g., `Quantity`, `Qty`, `Units`)
     - **Unit Price** *(or **Total Amount**)* (e.g., `UnitPrice`, `SellingPrice`, `MRP`, or `TotalAmount`)
  2. Include **optional retail columns** whenever available for richer insights: `StockCode`/`SKU`, `Description`/`ProductName`, `Category`, `City`, `State`, `Country`, `PaymentMethod`, `Discount`, and `Currency`.
  3. **CSV format notes:** Supports comma `,`, semicolon `;`, tab `\t`, or pipe `|` delimiters, up to **50 MB**.
  4. **XLSX / XLS format notes:** Put your headers in Row 1 of the **first worksheet** (`SheetNames[0]`). Native Excel Date cells are automatically normalized to `YYYY-MM-DD`.
- **What result should appear:** A clean tabular file ready to upload (for example, `retail_orders.csv` or `wholesale_orders.xlsx`). If you do not have a file yet, click **`Indian Retail Demo (INR)`** to practice on 180 synthetic Indian customers across 14 months.
- **What the result means in simple English:** Customer360 AI needs to know *who* bought (`CustomerID`), *which order* (`InvoiceNo`), *when* (`InvoiceDate`), *how many* (`Quantity`), and *at what price* (`UnitPrice`) to calculate accurate RFM scores and financial totals.
- **What to do next:** Upload your `.csv` or `.xlsx` file in **Step 6**.
- **Common mistakes and how to fix them:**
  - *Excel file has a title banner in Rows 1–3:* Remove extra title rows above the table so Row 1 contains your column headers.
  - *Zero-byte or >50 MB file:* Keep browser uploads under 50 MB and non-empty.

---

### Step 6 — Upload a Dataset

- **Where to click:** Left sidebar **`Data Management`** → card **`Upload Retail Transaction Dataset`** → button **`Choose CSV or Excel Dataset`**.
- **What to do:**
  1. Click **`Choose CSV or Excel Dataset`**.
  2. Select your `.csv` (or `.tsv`/`.txt`) or `.xlsx`/`.xls` file from your computer.
- **What result should appear:**
  - For CSV: A green status banner reads: `Parsed X rows and Y columns from "<filename>". Verify mapping below and click Clean & Activate Dataset.`
  - For Excel: A green status banner reads: `Parsed Excel sheet "<SheetName>" (X rows, Y columns) from "<filename>". Verify mapping below and click Clean & Activate Dataset.`
  - Below the dropzone, a new card **`Column Mapping & Currency — <filename>`** opens automatically.
- **What the result means in simple English:** The browser has read your file into temporary memory (never uploading raw transactions to any database) and inspected the column headers and currency values. It is now waiting for you to confirm the mapping before running data cleaning.
- **What to do next:** Inspect and confirm your column mapping and currency in **Step 7**.
- **Common mistakes and how to fix them:**
  - *"Unsupported file format":* Save Google Sheets or Numbers files as `.csv` or `.xlsx` before uploading.
  - *"Sheet ... is empty":* Ensure your transaction table is on the **first tab** of your `.xlsx` workbook.

---

### Step 7 — Understand Automatic Column Detection and Mapping

- **Where to click:** Inside **`Column Mapping & Currency — <filename>`** → dropdowns under **`Required Fields (All 5 Required)`**, **`Optional Fields`**, and **`Currency Configuration`**.
- **What to do:**
  1. Check all **5 Required Fields** (`Customer ID`, `Invoice / Order No`, `Invoice / Order Date`, `Quantity`, `Unit Price`). Any field highlighted with a brown border (`-- Select column --`) must be matched manually using its dropdown. *(Note: Mapping `Total Amount` under Optional Fields satisfies `Unit Price` automatically if unit price is absent.)*
  2. Check **`Optional Fields`** (`SKU / Stock Code`, `Product Description`, `Category`, `City`, `State`, `Country`, `Payment Method`, `Discount`, `Total Amount`, `Currency`).
  3. Check **`Currency Configuration`**:
     - If your dataset has a single currency code/symbol (e.g., `INR` or `USD`), you will see **`Auto-detected single currency from mapped column: INR (₹)`**.
     - If no currency column exists—or mixed currencies appear—choose your reporting currency from the **`Select dataset currency`** dropdown (or pick **`Other (Custom)`**).
- **What result should appear:** Every required field points to a **unique** source column, no duplicate-mapping warning appears, and the **`Clean & Activate Dataset`** button becomes enabled (dark olive green).
- **What the result means in simple English:** You are telling Customer360 AI which columns in your company spreadsheet correspond to standard retail concepts, and confirming what currency your prices represent so money is never mislabeled.
- **What to do next:** Run cleaning and activate your dataset in **Step 8**.
- **Common mistakes and how to fix them:**
  - *"`Clean & Activate Dataset` button is disabled":* Either one of the 5 required fields is still `-- Select column --`, OR two fields are mapped to the **exact same source column** ("Each mapped field must point to a distinct column in your file").
  - *Currency Gate prompt appears on dashboards later:* You left currency as `Select currency later...`—simply pick your currency in the Currency Gate banner on any page.

---

### Step 8 — Validate, Clean and Activate the Dataset

- **Where to click:** Bottom right of **`Column Mapping & Currency`** → button **`Clean & Activate Dataset`**.
- **What to do:** Click **`Clean & Activate Dataset`**.
- **What result should appear:**
  1. A green confirmation message appears: `Activated "<filename>" (X cleaned rows across Y customers). All modules and the AI Dataset Diagnostic Report now reflect this dataset.`
  2. Your file appears at the top of **`Saved & Isolated Datasets`** marked **`USER-UPLOADED`** and **`Active`**.
  3. Four KPI cards update immediately: **`Source Rows`**, **`Cleaned Rows`**, **`Duplicates Removed`**, and **`Returns & Cancellations`**, alongside **`Active Dataset Quality Breakdown`**, **`Active Column Mapping`**, and **`Cleaned Transactions Preview (Top 10)`**.
- **What the result means in simple English:** Customer360 AI automatically stripped rows missing a Customer ID or valid date, removed exact duplicate invoice lines, flagged negative quantities or `C`-prefixed invoices as returns/cancellations (keeping them only for Net Revenue math while excluding them from RFM loyalty counts), and activated your dataset across all 8 analytics pages.
- **What to do next:** Scroll slightly down on **`Data Management`** to review the automatic Data Quality Diagnostics in **Step 9**.
- **Common mistakes and how to fix them:**
  - *Cleaned rows = 0:* Verify your `Invoice / Order Date` and `Quantity` columns were mapped to the right columns in Step 7 (not swapped with text columns).

---

### Step 9 — Run Data Quality Diagnostics

- **Where to click:** On **`Data Management`**, scroll to **`AI Dataset Diagnostic Report (Parts A–G) — <filename>`**. Top-right action buttons: **`Download Data Quality Report (PDF)`**, **`Download AI Intelligence Report (PDF)`**, and **`Enhance Root Cause with Gemini`**.
- **What to do:**
  1. Review the subtitle badge: **`Dataset Health: <Score>/100 (<Grade>) · Generated ... · Auto-generated on upload`**.
  2. Optionally click **`Enhance Root Cause with Gemini`** to enrich Part D hypotheses and Part E solutions via Gemini AI (uses strictly non-PII aggregated metrics; falls back gracefully to deterministic analysis if `GEMINI_API_KEY` is not set).
  3. Click **`Download Data Quality Report (PDF)`** to save a standalone audit PDF.
- **What result should appear:** All 7 diagnostic panels (**Parts A through G**) populate automatically for your newly activated CSV or XLSX dataset, and clicking the PDF button downloads `<filename>_data_quality_report.pdf`.
- **What the result means in simple English:** Instead of forcing you to hunt through spreadsheets for broken records, outlier orders, or revenue drops, Customer360 AI performs an automatic statistical health check immediately on activation.
- **What to do next:** Read through Parts A–G carefully in **Step 10**.
- **Common mistakes and how to fix them:**
  - *"Gemini endpoint unavailable — displaying deterministic diagnostic analysis":* This is harmless; all deterministic math and verified facts remain 100% functional even without a live Gemini API key.

---

### Step 10 — Understand All 7 Diagnostic Sections and How to Fix Issues

- **Where to click:** Cards **`A`** through **`G`** inside **`AI Dataset Diagnostic Report (Parts A–G)`** on **`Data Management`**.
- **What to do:** Inspect each of the 7 sections in order:
  - **A. Dataset Health & Outlier Audit:** Shows retention %, exact duplicates stripped, missing Customer IDs dropped, date span in days, mapped vs unmapped optional dimensions, and IQR upper-fence outliers for line totals and quantities.
  - **B. Business Performance Summary:** Summarizes Net Revenue, Completed Orders / Active Buyers, AOV / Repeat %, Gross Sales, Refunds, Discounts, Top SKU, Leading Market, and Top Category.
  - **C. Diagnosed Problems:** Lists automatically detected operational risks ranked by **High / Medium / Low Severity** with exact metric evidence (for example, heavy return rates, high one-time buyer drop-off, or missing optional dimensions).
  - **D. Root Cause Analysis (Verified Evidence vs. AI Hypotheses):** Strictly separates **Verified Data Evidence (Deterministic)** from **AI Operational Hypotheses** so numbers and interpretations never mix.
  - **E. AI Recommendations & Solutions:** Concrete recommendations paired with **Expected Impact**.
  - **F. Predictive Summary & Outlook:** Summarizes Churn Risk ML readiness, Revenue Projection, SKU Demand Forecast, and Reorder Cadence & CLV Leader.
  - **G. Phased Business Action Plan (Immediate / 30 / 60 / 90 Days):** Four time-boxed execution cards for your team.
- **What result should appear:** Every diagnosed issue shows both the exact data metric causing the warning and the recommended fix.
- **What the result means in simple English:**
  - *How to fix low Retention / High Missing IDs:* Ensure guest checkout orders capture a consistent Customer ID in your POS/ERP export.
  - *How to fix Unmapped Optional Dimensions:* Re-upload with `Category`, `City`, `State`, or `PaymentMethod` columns included to unlock regional and payment breakdowns.
  - *How to fix IQR Outliers:* Inspect top wholesale orders—bulk B2B orders are legitimate if expected, or data-entry typos (`Quantity = 9999`) if accidental.
- **What to do next:** Open **`RFM Analytics`** in the left sidebar for **Step 11**.
- **Common mistakes and how to fix them:**
  - *Treating AI Operational Hypotheses as proven facts:* Always verify hypotheses against the deterministic box directly above them in Part D.

---

### Step 11 — Perform RFM Analysis and Understand R, F, and M Scores

- **Where to click:** Left sidebar **`RFM Analytics`** → **`RFM Scoring Parameters`** (`Reference Analysis Date`, `Scoring Method`, **`Download RFM CSV`**).
- **What to do:**
  1. Set **`Reference Analysis Date`** (defaults to the latest transaction date in your dataset—usually keep this default so "days since last order" is accurate).
  2. Choose **`Scoring Method`**:
     - **`Tie-safe percentile ranks`** *(Recommended default)* — handles heavy ties cleanly (such as many 1-order customers).
     - **`Equal-frequency quintiles`** — splits buyers into five equal 20% buckets.
  3. Inspect the 4 KPI cards (**`Eligible RFM Customers`**, **`Mean Recency`**, **`Mean Frequency`**, **`Silhouette Score`**) and **`Combined RFM Score Distribution`** bar chart (scores range from `3` to `15`).
  4. Optionally click **`Download RFM CSV`** for raw customer-level RFM scores.
- **What result should appear:** Every customer with at least 1 completed order receives individual **R**, **F**, and **M** scores from **1 to 5** (`5` is always best) and a combined score from **3** (`1+1+1`) to **15** (`5+5+5`).
- **What the result means in simple English:**
  - **Recency (R):** How recently the customer bought (`5` = bought very recently; `1` = bought long ago).
  - **Frequency (F):** How often they buy (`5` = frequent repeat shopper; `1` = rare/one-time shopper).
  - **Monetary (M):** How much net money they spent (`5` = highest spenders; `1` = lowest spenders).
- **What to do next:** Scroll down on **`RFM Analytics`** for K-Means (**Step 13**) or click **`Customer Segmentation`** in the sidebar (**Step 12**).
- **Common mistakes and how to fix them:**
  - *Setting `Reference Analysis Date` months after your dataset ends:* Every customer looks artificially inactive/churned. Keep it on or near the dataset's `maxDate`.

---

### Step 12 — Understand All 11 Customer Segments

- **Where to click:** Left sidebar **`Customer Segmentation`** (and **`Reports & Settings` → `Settings & Database` → `11-Segment Priority Rules Reference`**).
- **What to do:**
  1. Browse **`Visual Customer Segment Cards`**, **`Customer Share Across 11 Segments`**, and **`Net Revenue Contribution by Segment`**.
  2. Click any segment card, donut slice, or bar to filter the **`Customer Explorer`** table below (or filter by minimum Recency score / `Filter by Customer ID...`).
- **What result should appear:** Every scored buyer is assigned to **one mutually exclusive segment** evaluated in priority order 1–11:
  1. **Champions** (`R >= 4, F >= 4, M >= 4`) — Best recent, frequent, high-spend VIPs.
  2. **Loyal Customers** (`R >= 3, F >= 4`) — Steady repeat buyers.
  3. **Cannot Lose Them** (`R <= 2, F >= 4, M >= 4`) — Former VIP whales slipping away; win back immediately.
  4. **At Risk** (`R <= 2, F >= 3`) — Regular buyers whose visits slowed down.
  5. **Potential Loyalists** (`R >= 4, 2 <= F <= 3`) — Recent repeaters building a habit.
  6. **New Customers** (`R == 5, F == 1`) — Brand-new first-time buyers.
  7. **Promising Customers** (`R == 4, F == 1`) — Recent 1-time buyers needing a 2nd-order nudge.
  8. **About to Sleep** (`R == 3, F == 1`) — One-time buyers starting to drift.
  9. **Customers Needing Attention** (`R == 3, 2 <= F <= 3`) — Mid-tier repeaters with widening order gaps.
  10. **Hibernating** (`R == 2, F <= 2`) — Months-inactive infrequent buyers.
  11. **Lost Customers** (`R == 1, F <= 2`) — Long-inactive accounts; keep ad spend minimal.
- **What the result means in simple English:** Instead of blasting one generic coupon to everyone, you know exactly *who* deserves VIP treatment, *who* needs urgent win-back outreach, and *where* not to waste ad budget.
- **What to do next:** Explore unsupervised ML clusters (**Step 13**) or click any Customer ID to open **Customer 360°** (**Step 14**).
- **Common mistakes and how to fix them:**
  - *Expecting every dataset to populate all 11 segments:* Small or single-month datasets may only populate 4–7 segments; empty segments simply show `0` buyers honestly.

---

### Step 13 — Run K-Means Clustering

- **Where to click:** Left sidebar **`RFM Analytics`** → scroll to **`Exploratory K-Means Evaluation (Elbow & Silhouette)`** → drag the **`k = ...`** slider (between `2` and `8`, based on buyer count).
- **What to do:**
  1. Inspect the Elbow/Silhouette chart across candidate `k` values (`k = 2..8`) to find the `k` with high **`Silhouette Score`** and a visible "elbow" bend in inertia.
  2. Drag the **`k =`** slider to that optimal cluster count and inspect the cluster profile table (customer count, average Recency, average Frequency, average Monetary).
- **What result should appear:** Both the KPI card **`Silhouette Score`** (`At k = N K-Means clusters`) and the cluster profile summary update instantaneously in browser memory (never writing persistent `.joblib` files to disk).
- **What the result means in simple English:** While Step 12 uses business rules, K-Means lets Machine Learning automatically group customers with mathematically similar buying habits—helping you confirm whether your customer base naturally splits into 3, 4, or 5 behavioral tiers. A Silhouette Score closer to `+1.0` means cleaner separation between groups.
- **What to do next:** Click **`Customer 360°`** in the left sidebar for **Step 14**.
- **Common mistakes and how to fix them:**
  - *Slider disabled or max k < 8:* Datasets with very few buyers automatically cap `maxK` to `customers - 1` so K-Means never crashes on tiny samples.

---

### Step 14 — Explore Customer 360 Profiles and Cohort Analysis

- **Where to click:** Left sidebar **`Customer 360°`** (or click any Customer ID row from `Customer Segmentation` or `Predictive Analytics`).
- **What to do:**
  1. Type a Customer ID in **`Customer 360° Visual Profile`** (or click one of the quick-pick buttons / **`Top Customers by Net Spend`** / **`Churn Risk Watchlist`** rows).
  2. Review that buyer's lifecycle metrics, invoice timeline, historical vs **Estimated 12M CLV**, and recommended next action.
  3. Scroll down to **`Monthly Cohort Retention Heatmap`** to inspect `M+0` through `M+6` retention percentages.
- **What result should appear:** You see an individual customer's full order timeline alongside the cohort heatmap showing what percentage of first-month buyers returned 1, 2, 3... 6 months later.
- **What the result means in simple English:**
  - **Customer 360°** answers *"Why is this specific VIP slowing down, and what did they buy last?"*
  - **Cohort Retention** shows whether newer customer batches are sticking around better or worse than older batches after their first purchase.
- **What to do next:** Open **`Predictive Analytics`** in the left sidebar for **Step 15**.
- **Common mistakes and how to fix them:**
  - *Cohort columns showing `—` or `Requires 2+ months of orders`:* A dataset spanning only 1 calendar month has no `M+1` follow-up month yet.

---

### Step 15 — Run Churn Prediction, Demand Forecasting and Market Basket Analysis

- **Where to click:**
  - **Churn & Demand:** Left sidebar **`Predictive Analytics`** → top split buttons (**`30-Day Split`**, **`60-Day Split`**, **`90-Day Split`**, **`120-Day Split`**) + **`Export Churn Scores CSV`**.
  - **Market Basket Analysis:** Left sidebar **`Executive Dashboard`** → top-right tab **`Sales, Category & Regional`** → scroll to **`Market Basket Analysis (Support, Confidence & Lift)`**.
- **What to do:**
  1. On **`Predictive Analytics`**, choose a chronological holdout window (default **`90-Day Split`**). Inspect **`Holdout Model Comparison`** (`ROC-AUC`, accuracy), **`Standardized Feature Weights`**, **`Customer Churn Probability Scores`** (filter by `All`, `High`, `Medium`, `Low`), **`Next-Purchase Timing Windows`**, **`Smart Churn Prevention — Priority Win-Back Save Queue`**, **`Seasonal Sales Forecasting`**, **`AI Anomaly Detection`**, and **`Model Predictions — Product Demand Forecasting (Top SKUs, Next 3 Months)`**.
  2. On **`Executive Dashboard` → `Sales, Category & Regional`**, inspect **`Market Basket Analysis (Support, Confidence & Lift)`** and AI product recommendations.
- **What result should appear:**
  - When transaction history spans enough months with both repeat and non-repeat behavior after the cutoff date, real chronological holdout churn probabilities and ROC-AUC appear; otherwise, Customer360 AI displays an honest availability notice rather than fake scores.
  - Top SKUs show projected next-3-month units & 90% confidence intervals, and multi-item invoices produce **Support %**, **Confidence %**, and **Lift** product pairs (e.g., `Item A → Item B`).
- **What the result means in simple English:**
  - **Churn Prediction** ranks who is most likely *not* to return based strictly on past behavior predicting future behavior (zero data leakage).
  - **Demand Forecasting** projects how many units of top products to stock over the next 3 months.
  - **Market Basket Analysis** discovers which products are frequently bought together in the same basket (`Lift > 1.0` means strong bundle potential).
- **What to do next:** Turn predictions into budgets and playbooks in **Step 16**.
- **Common mistakes and how to fix them:**
  - *"Predictive Churn Modeling Unavailable" on Legacy UK Sample:* The bundled UK KPI summary has no row-level transactions; switch to **`Indian Retail Demo (INR)`** or upload your own CSV/XLSX.
  - *Empty Market Basket table:* Your uploaded file has only 1 item per `InvoiceNo`; multi-item invoices are needed to compute co-purchase pairs.

---

### Step 16 — Explore Sales Analytics, Retention Playbooks, ROI and What-If Simulators

- **Where to click:**
  - **Sales Analytics:** **`Executive Dashboard`** → tab **`Sales, Category & Regional`**.
  - **Retention, Playbooks & Simulators:** Left sidebar **`Retention & Marketing`**.
- **What to do:**
  1. On **`Sales, Category & Regional`**, review monthly revenue trends, Category & Payment Method breakdowns, top/returned SKUs, and geographic sales.
  2. On **`Retention & Marketing`**, inspect **`Inactivity Risk Bands`** (`91–180 days`, `181+ days`), adjust the **Campaign Budget & ROI Simulator** sliders (target segment, discount %, expected response %, uplift, fixed cost, budget cap), review **`11-Segment Retention & Campaign Playbooks`**, test levers in **`What-If Business Profit Simulator`** (repeat lift %, AOV lift %, churn reduction %, margin %), and check **`Automated Business Action Matrix (Impact × Urgency)`**.
- **What result should appear:** Projected incremental revenue, campaign cost, remaining budget, net profit lift, and expected ROI % recalculate instantaneously as you move sliders.
- **What the result means in simple English:** Before spending real marketing money on a 15% discount campaign, you can test whether the expected extra orders actually cover the discount and fixed costs profitably.
- **What to do next:** Ask plain-English questions and inspect prioritized alerts in **Step 17**.
- **Common mistakes and how to fix them:**
  - *Negative ROI in the simulator:* Your simulated discount % or fixed cost is too high for the target segment's average spend—lower the discount or target higher-value `Cannot Lose Them` / `At Risk` buyers.

---

### Step 17 — Use AI Business Intelligence and Smart Alerts

- **Where to click:** Left sidebar **`Executive Dashboard`** → top-right tab **`AI Business Intelligence`**.
- **What to do:**
  1. Read the **9 Strategic Area Findings** (separating `What happened?`, `Verified Data Facts`, `AI Interpretation`, `Affected customers / products / regions`, and `What should the business do next?`). Optionally click **`Enrich with Gemini AI`** (if configured).
  2. Scroll to **`Ask Your Business AI (Multi-Turn Assistant)`**, click a suggested question or type your own (or enter a specific `Customer ID` for on-device lookup), and click **`Ask Customer360 AI`**.
  3. Try **`Ask Your Data — Natural-Language Search`** presets (e.g., `High churn risk accounts`, `Top returned products`, `Payment mode mix`).
  4. Review **`Smart Business Alerts`** (session-local alerts highlighting overdue VIPs, revenue concentration, return spikes, and dormancy risk).
- **What result should appear:** Answers clearly separate deterministic **`Verified Data Facts`** from **`AI Interpretation & Recommended Actions`**, and Smart Alerts remain strictly in browser memory (`Session-local Smart Alerts active in browser memory`).
- **What the result means in simple English:** Customer360 AI never sends raw customer PII (`CustomerID`, email, phone, raw rows) to Gemini—only anonymized aggregate metrics—and always grounds AI commentary in exact computed numbers.
- **What to do next:** Practice slicing dashboards and reading KPIs in **Step 18**.
- **Common mistakes and how to fix them:**
  - *Asking for individual customer details via Gemini:* Specific Customer ID lookups intentionally stay strictly **on-device** so PII never leaves your browser.

---

### Step 18 — Apply Filters and Understand Charts and KPIs

- **Where to click:** **`Executive Dashboard`** → **`Executive Overview`** tab (`Location / City` dropdown, **`All Months`** / **`Last 6 Months`** / **`Last 3 Months`**, interactive **India State Map** regions, segment filter pills, and **`Reset Filters`** button).
- **What to do:**
  1. Select a specific city/country from the location filter—or click a state on the India Geo Map—and switch the time horizon (**`Last 6 Months`** or **`Last 3 Months`**).
  2. Hover over chart tooltips (`?` info tips next to KPI cards and `ChartStoryBox` boxes below charts) to read *What it shows*, *Observation*, *Why it matters*, and *Action*.
  3. Click **`Reset Filters`** whenever you want to return to `All Locations` and `All Months`.
- **What result should appear:** KPI cards (`Total Net Revenue`, `Completed Orders`, `Active Buyers`, `Average Order Value`, `Repeat Purchase Rate`), monthly revenue bars, top SKUs, and segment distributions immediately recalculate for your filtered scope.
- **What the result means in simple English:** Filters let you isolate whether a revenue dip came from one city, one recent quarter, or one segment—instead of guessing from company-wide averages.
- **What to do next:** Export polished executive reports in **Step 19**.
- **Common mistakes and how to fix them:**
  - *Forgetting an active filter before reading numbers:* Check the **`Active Filters`** chip or click **`Reset Filters`** to confirm you are viewing all locations and all months.

---

### Step 19 — Generate and Download Every PDF, Excel, CSV and Power BI Report

- **Where to click:** Left sidebar **`Reports & Settings`** → tabs **`7 Reports (PDF/XLSX/CSV)`**, **`Power BI Pack`**, and **`Settings & Database`**.
- **What to do:**
  1. On **`7 Reports (PDF/XLSX/CSV)`**:
     - Click **`Download AI Intelligence Report (PDF)`** for the full 12-section multi-page PDF brief.
     - Click **`Download Data Quality Report (PDF)`** for the dataset cleaning & outlier audit PDF.
     - Choose any of the **7 Report Types** from the **`Report Type`** dropdown (`AI Executive Report`, `Customer RFM Report`, `Customer Segmentation Report`, `Sales Analytics Report`, `Customer Retention Report`, `High-Value Customer Report`, `Predictive Churn Report`), optionally filter by **`Location Scope`**, **`Start Date`**, **`End Date`**, and click **`Download Selected PDF`**, **`Download Excel (.xlsx)`**, or **`Download CSV`**.
  2. On **`Power BI Pack`**:
     - Click **`Download`** on each normalized star-schema file (`fact_transactions.csv`, `dim_customers_rfm.csv`, `dim_products.csv`, `powerbi_data_dictionary.txt`, `powerbi_dax_measures.dax`).
  3. On **`Settings & Database`**:
     - Review active dataset currency / FX rates or click **`Export Snapshot (.json)`** to save a lightweight metadata manifest.
- **What result should appear:** Valid `.pdf`, multi-sheet `.xlsx`, formula-safe `.csv`, and Power BI files download straight to your computer's Downloads folder with a green confirmation banner showing file size and row count.
- **What the result means in simple English:** Every CSV and Excel export automatically neutralizes spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`), and PDFs sanitize currency symbols cleanly (`INR `, `$`, `GBP `, `EUR `) so leadership reports open reliably in Adobe Acrobat, Excel, and Power BI Desktop.
- **What to do next:** Protect privacy and clean up your temporary workspace in **Step 20**.
- **Common mistakes and how to fix them:**
  - *Excel export has multiple tabs on AI Executive Report:* That is intentional—`AI Executive Report (.xlsx)` writes 5 structured worksheets (`1_Executive_Summary`, `2_AI_Analyst_9_Areas`, `3_11_Segment_Analysis`, `4_Products_Regions`, `5_Product_Demand_Forecast`).
  - *Power BI tab says demo summary has no rows:* Switch to `Indian Retail Demo (INR)` or your uploaded CSV/XLSX dataset first.

---

### Step 20 — Clear Session Workspace, Logout and Understand Temporary Data Deletion

- **Where to click:**
  - **Delete single uploaded dataset:** **`Data Management`** → **`Saved & Isolated Datasets`** → Trash icon (`Delete <filename>`).
  - **Sign out & purge all uploaded session datasets:** Top-right header **`Sign out`** icon button (or **`Account & Admin`** → **`Sign Out`**).
  - *(Streamlit Python app `/app.py`:)* Left sidebar **`Clear Temporary Session Data`** or **`Settings` → `Clear All Temporary Session Data`**.
- **What to do:**
  1. When finished analyzing sensitive company files, click the Trash icon next to any uploaded dataset, **or** click **`Sign out`** in the top-right header (or close/refresh the browser tab).
  2. To verify your account remains safe while datasets are wiped, sign back in with your email and password: your **`ADMIN`** / **`ANALYST`** account and profile still exist in `database/customer360.db`, while previously uploaded CSV/XLSX files are completely gone.
- **What result should appear:** All uploaded datasets, cleaned rows, RFM snapshots, churn scores, and Smart Alerts vanish immediately from the workspace, reverting cleanly to the built-in demo datasets (`Indian Retail Synthetic Demo (INR)`).
- **What the result means in simple English:** Customer360 AI follows an **Auth-Only SQLite + Temporary In-Session Processing** model. Only your login identity (`users`, `auth_sessions`, `verification_tokens`, `otp_verifications`) persists on the server—your private business transactions never remain behind after your session ends.
- **What to do next:** Re-upload fresh monthly/weekly CSV or XLSX files whenever you start a new analysis cycle.
- **Common mistakes and how to fix them:**
  - *Expecting uploaded datasets to still be there after signing out or refreshing:* By design, temporary session data is erased on sign-out or page reload; export any PDF, `.xlsx`, or `.csv` deliverables in **Step 19** *before* signing out.

---

## Complete End-to-End Sample Walkthrough (Upload → Final Report)

Follow this quick 5-minute walkthrough using either a **CSV** or **Excel (.xlsx)** file:

1. **Prepare Sample Data:**
   - **CSV (`sample_retail.csv`):**
     ```csv
     CustomerID,InvoiceNo,InvoiceDate,Quantity,UnitPrice,Category,City,State,PaymentMethod,Currency,Description
     IND-001,INV-101,2026-01-12,2,899,Electronics,Mumbai,Maharashtra,UPI,INR,Wireless Mouse
     IND-001,INV-102,2026-03-18,1,649,Home & Kitchen,Mumbai,Maharashtra,UPI,INR,Steel Flask
     IND-002,INV-103,2026-04-05,3,1299,Apparel,Bengaluru,Karnataka,Credit Card,INR,Cotton Kurta
     ```
   - **XLSX (`sample_wholesale.xlsx`):** Put those exact same column headers in Row 1 of Sheet 1 (`WholesaleOrders`) with native Excel dates or `YYYY-MM-DD` strings and save as `.xlsx`.
2. **Sign In:** Click **`Sign In`**, register/verify via 6-digit OTP (or explore immediately in guest demo mode).
3. **Upload & Map:** Go to **`Data Management`** → **`Choose CSV or Excel Dataset`** → pick `sample_retail.csv` or `sample_wholesale.xlsx`. Verify all 5 required columns and auto-detected currency (`INR` or `USD`).
4. **Clean & Diagnose:** Click **`Clean & Activate Dataset`** → inspect **`AI Dataset Diagnostic Report (Parts A–G)`**.
5. **Analyze:** Review **`Executive Dashboard`**, **`RFM Analytics`**, **`Customer Segmentation`**, **`Customer 360°`**, **`Predictive Analytics`**, and **`Retention & Marketing`**.
6. **Export & Clean Up:** Open **`Reports & Settings`** → download **`AI Executive Report`** as PDF, `.xlsx`, and `.csv` + **`Power BI Pack`** → return to header **`Sign out`** (or Trash icon) to clear all temporary uploaded data cleanly.
