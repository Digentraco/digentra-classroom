# Security Policy

## Reporting a vulnerability

Please report security issues privately by email to **info@digentralabs.com**
with the subject line `SECURITY: digentra-classroom`. Do not open a public
issue or pull request for a vulnerability.

Include, where possible:

- a description of the issue and its impact,
- steps to reproduce or a proof of concept,
- the affected files, routes or commit.

We will acknowledge the report, investigate, and coordinate a fix and
disclosure with you.

## Scope and status

This project is not production-ready (see `README.md`). There is no hosted
production service operated from this repository; reports about the code
itself are welcome.

Never commit real credentials. Configuration belongs in a local `.env` file
(ignored by git); `.env.example` and `.env.production.example` contain only
placeholder names.
