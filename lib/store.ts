import { promises as fs } from "fs";
import path from "path";
import { seedStore } from "./seed";
import { mergeLeadsByDedupe } from "./lead-dedupe";
import type { BatchEntity, OpsStore } from "./types";

const storePath = path.join(process.cwd(), "data", "postman-ops-store.json");

export async function readStore(): Promise<OpsStore> {
  try {
    const raw = await fs.readFile(storePath, "utf8");
    return JSON.parse(raw) as OpsStore;
  } catch {
    return seedStore;
  }
}

export async function writeStore(store: OpsStore) {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(store, null, 2));
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    byId.set(item.id, { ...(byId.get(item.id) ?? {}), ...item });
  }
  return Array.from(byId.values());
}

export async function appendSkillRun(skillRun: OpsStore["skillRuns"][number]) {
  const store = await readStore();
  store.skillRuns = mergeById(store.skillRuns, [skillRun]);
  await writeStore(store);
  return skillRun;
}

export async function upsertBatch(entity: BatchEntity, records: unknown[]) {
  const store = await readStore();

  switch (entity) {
    case "campaigns":
      store.campaigns = mergeById(store.campaigns, records as OpsStore["campaigns"]);
      break;
    case "routes":
      store.routes = mergeById(store.routes, records as OpsStore["routes"]);
      break;
    case "groups":
      store.groups = mergeById(store.groups, records as OpsStore["groups"]);
      break;
    case "warmup-actions":
      store.warmupActions = mergeById(store.warmupActions, records as OpsStore["warmupActions"]);
      break;
    case "posts":
      store.scheduledPosts = mergeById(store.scheduledPosts, records as OpsStore["scheduledPosts"]);
      break;
    case "leads":
      store.leads = mergeLeadsByDedupe(store.leads, records as OpsStore["leads"]);
      break;
    default:
      throw new Error(`Unsupported entity: ${entity}`);
  }

  await writeStore(store);
  return { entity, count: records.length };
}

export async function importJson(payload: Partial<OpsStore>) {
  const store = await readStore();
  if (payload.campaigns) store.campaigns = mergeById(store.campaigns, payload.campaigns);
  if (payload.routes) store.routes = mergeById(store.routes, payload.routes);
  if (payload.groups) store.groups = mergeById(store.groups, payload.groups);
  if (payload.warmupActions) store.warmupActions = mergeById(store.warmupActions, payload.warmupActions);
  if (payload.scheduledPosts) store.scheduledPosts = mergeById(store.scheduledPosts, payload.scheduledPosts);
  if (payload.leads) store.leads = mergeLeadsByDedupe(store.leads, payload.leads);
  if (payload.skillRuns) store.skillRuns = mergeById(store.skillRuns, payload.skillRuns);
  await writeStore(store);
  return store;
}

export function formatMoney(amount: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

export function formatNumber(amount: number) {
  return new Intl.NumberFormat("en-US").format(amount);
}
