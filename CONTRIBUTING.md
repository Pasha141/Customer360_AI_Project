# Contributing

Thank you for helping improve Customer360 AI. Keep contributions focused, tested, and privacy-conscious.

## Before opening a change

1. Discuss large architectural or dependency changes in an issue before implementing them.
2. Do not include real customer files, local databases, exported reports, credentials, `.env` files, or backups.
3. Keep authentication, OTP, database and email changes covered by the existing isolated tests.
4. Do not point automated tests at live Gmail, MySQL/TiDB, OAuth or Gemini services.

## Local development

The React/Express app uses npm:

```powershell
npm ci
npm run dev
```

The Python/Streamlit app uses an isolated Python environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
streamlit run app.py
```

## Validation

Run the relevant regression tests and, before submitting, run:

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

The AI security test needs an isolated test-only `OTP_HASH_PEPPER` with at least 32 bytes. Never use a production value.

## Pull requests

- Explain the behavior change and security/privacy impact.
- Include actual command outcomes; do not describe skipped tests as passed.
- Avoid unrelated formatting or generated output.
- Do not commit `dist/`, `node_modules/`, temporary files, or customer datasets.
