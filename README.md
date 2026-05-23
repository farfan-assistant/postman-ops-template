# Postman Ops Public Clone

This is a sanitized clone of the internal Postman Ops campaign dashboard. It keeps the operating structure an agent needs to track a shared-postcard campaign, without private runtime data, local machine setup, live automation scripts, evidence screenshots, or account-specific settings.

What is included:

- Campaign dashboard and progress tracking
- EDDM route table
- Facebook group sourcing and join/warmup state
- Warmup action log
- Scheduled post calendar
- Advertiser lead CRM
- Category reservation tracker
- Skill run history
- JSON import and batch API routes for agent-driven updates

What was intentionally removed:

- Skill Control Center UI and API
- Campaign Timeline panel
- Live automation scripts and launch/tunnel helpers
- Private data stores, backups, screenshots, and evidence files
- Local environment settings and machine-specific paths

Run locally:

1. Install dependencies with npm install.
2. Start the app with npm run dev.
3. Open http://127.0.0.1:3020.

The app falls back to neutral demo data from lib/seed.ts when data/postman-ops-store.json does not exist. To give an agent its own working state, create data/postman-ops-store.json using the shape in lib/types.ts or use the import API.

Useful API endpoints:

- POST /api/import/json merges a partial ops store.
- POST /api/{entity}/batch upserts records for campaigns, routes, groups, warmup-actions, posts, or leads.
- POST /api/skill-runs appends or updates skill run records.
- GET /api/categories-taken returns reserved categories.

This clone is meant to transfer the operating framework, not the internal campaign data.
