# Postman Ops Template

Portable local ops tracker for stage-based campaign management.

This is a clean template clone of the old Mission Control-style app. It keeps the useful operating structure and removes setup-specific dependencies:

- no OpenClaw config reads
- no agent/skill control center
- no campaign timeline tab
- no local machine paths required
- no credentials required
- no bundled private campaign data

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3333.

Use `PORT` if 3333 is busy:

```bash
PORT=3340 npm run dev
```

## What Carries Over

- Dashboard with editable operating metrics
- Project/stage kanban
- Revenue tracker
- Intel notes
- Meetings/checkpoints
- Content calendar
- Notes
- Local docs browser
- System health page
- CRM pipeline
- Idea/campaign pipeline

## Storage

The app stores working data in browser `localStorage` and backs it up to `data/ops-tracker-data.json` when the server is running.

Override local paths if needed:

```bash
OPS_TRACKER_DATA_DIR=/path/to/data OPS_TRACKER_DOCS_ROOT=/path/to/docs npm run dev
```

## Handing To Another Agent

Give the receiving agent this folder plus [docs/agent-bootstrap.md](docs/agent-bootstrap.md). They can replace the demo data through the UI and add their own docs under `docs/`.
