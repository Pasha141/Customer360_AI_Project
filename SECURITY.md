# Security Policy

## Scope and support

This repository is provided for review and development. Do not use it with real customer data or production credentials unless you have independently validated the complete deployment, authentication, database and data-retention configuration.

## Reporting a vulnerability

Please do not publish exploitable details, credentials, personal information, or proof-of-concept data in a public issue. Contact the repository maintainer privately through the security reporting channel configured for the GitHub repository. Include affected versions, impact, and safe reproduction details. Do not include real account data or secrets.

## Secret handling

- Never commit `.env`, API keys, passwords, App Passwords, OAuth client secrets, OTP peppers, session secrets, tokens, private keys or database credentials.
- Use a private secret manager or local environment variables; `.env.example` contains placeholders only.
- If a credential is exposed, revoke/rotate it immediately, review provider access logs, and remove it from repository history. Deleting the visible file alone does not revoke a credential.
- Automated tests must use mocks, temporary databases and test-only ephemeral secrets. Do not send live email or connect to live databases from tests.

## Data privacy

Use synthetic or explicitly anonymized data in issues, pull requests, screenshots and demos. Never commit uploaded customer CSV/Excel files, local SQLite/MySQL dumps, generated reports containing customer information, or model artifacts derived from private data.

## Current verification boundary

Mock-based tests do not certify live Gmail, MySQL/TiDB, Google OAuth, Gemini, hosting, TLS or deployment configuration. These integrations require separately authorized verification.
