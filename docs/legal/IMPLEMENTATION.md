# FaithSouls legal center — implementation record

Date of this implementation review: 22 December 2026.

This document is internal. It is not a legal opinion and it is not a published policy.

## Architecture

- Product name: **FaithSouls**. Operating entity named in public documents: **Future Block LLP**.
- Registered office, LLPIN, telephone, tax registration, and officer designations are not published until verified against official records and approved.
- Authored document text lives in `src/legal/content/` and is assembled by `src/legal/documents.ts`.
- Every authored document remains `pending_legal_review` in the publication workflow. Public pages show the authored text when no published database snapshot exists.
- Public routes are `/legal` and `/legal/[slug]`. `/terms` and `/privacy` redirect to the legal-center routes.
- Public legal pages are indexable and use the canonical origin `https://www.faithsouls.com`.
- Super-admin publishing stays at `/super-admin/legal`.

## Outstanding owner decisions

See the production legal report for the current checklist. Do not publish unverified registry details from `src/legal/placeholders.ts`.
