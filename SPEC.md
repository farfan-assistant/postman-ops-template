# Ops Tracker Template Spec

## Purpose

Portable campaign operations tracker for another agent or operator. It provides the structure for tracking stages without depending on the original machine, OpenClaw settings, credentials, or private campaign state.

## Included Modules

- Dashboard: editable goal, open stages, tasks today, and blockers.
- Projects: kanban board for stage movement.
- Revenue: simple client/payment tracking.
- Intel: notes and market observations.
- Meetings: checkpoints, agendas, and actions.
- YouTube: reusable content calendar module.
- Notes: free-form operating log.
- Docs: local `docs/` browser and search.
- System: local server/data health.
- CRM: advertiser or stakeholder pipeline.
- Pipeline: ideas and campaign experiments.

## Removed From The Clone

- Agent/skill control center.
- Campaign timeline tab.
- Reads from `~/.openclaw/openclaw.json`.
- Reads from local agent workspaces.
- Bundled private data exports.

## Backend

- `server.js` serves `public/index.html`.
- `/api/docs/*` reads only the local docs root.
- `/api/data` stores browser backup JSON in the local data directory.
- `/api/system` reports local template health only.

## Config

Optional environment variables:

- `PORT`
- `OPS_TRACKER_DATA_DIR`
- `OPS_TRACKER_DOCS_ROOT`
