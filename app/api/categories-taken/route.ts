import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import type { CategoryReservation, OpsStore } from "../../../lib/types";

const storePath = path.join(process.cwd(), "data", "postman-ops-store.json");

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "category";
}

function normalizeCategory(value?: string) {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function slotEquivalent(value: string) {
  return /\b(double|2x|two\s+spots?|2\s+spots?)\b/i.test(value) ? 2 : 1;
}

function splitCategoryLine(line: string) {
  const pipe = line.split("|").map((part) => part.trim());
  if (pipe.length > 1) {
    return { category: pipe[0], businessName: pipe[1] || "", notes: pipe.slice(2).filter(Boolean).join(" | ") };
  }

  const match = line.match(/^(.+?)\s+(?:-|--|—|:)\s+(.+)$/);
  if (!match) return { category: line, businessName: "", notes: "" };

  const rest = match[2].trim();
  const restParts = rest.split(/\s+(?:-|--|—)\s+/).map((part) => part.trim()).filter(Boolean);
  return {
    category: match[1].trim(),
    businessName: restParts[0] || "",
    notes: restParts.slice(1).join(" - ")
  };
}

function parseCategories(text: string, campaignId: string, previous: CategoryReservation[]) {
  const previousByKey = new Map(previous.map((item) => [`${normalizeCategory(item.category)}:${slug(item.businessName || "")}`, item]));
  const now = new Date().toISOString();

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line, index) => {
      const parsed = splitCategoryLine(line);
      const category = parsed.category.replace(/^[-*•]\s*/, "").trim();
      const businessName = parsed.businessName.trim();
      const key = `${normalizeCategory(category)}:${slug(businessName)}`;
      const existing = previousByKey.get(key);
      const reservation: CategoryReservation = {
        id: existing?.id || `cat-${slug(campaignId)}-${slug(category)}-${businessName ? slug(businessName) : index + 1}`,
        category,
        normalizedCategory: normalizeCategory(category),
        businessName,
        package: /\bdouble\b/i.test(line) ? "double" : undefined,
        slotEquivalent: slotEquivalent(line),
        status: "manual_taken",
        source: "manual",
        notes: parsed.notes || undefined,
        rawText: line,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      return reservation;
    })
    .filter((item) => item.category);
}

async function readStore() {
  return JSON.parse(await fs.readFile(storePath, "utf8")) as OpsStore;
}

async function writeStore(store: OpsStore, campaignId: string) {
  const backup = storePath + `.bak-categories-taken-${slug(campaignId)}-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}`;
  await fs.copyFile(storePath, backup);
  const tmp = storePath + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(store, null, 2) + "\n");
  await fs.rename(tmp, storePath);
  return backup;
}

function reservationKey(item: CategoryReservation) {
  return item.normalizedCategory || normalizeCategory(item.category) || item.id;
}

function recomputeSlots(campaign: OpsStore["campaigns"][number]) {
  const slots = new Map<string, number>();
  for (const item of campaign.categoriesTaken || []) {
    if (["released", "cancelled"].includes(item.status || "")) continue;
    slots.set(reservationKey(item), Math.max(slots.get(reservationKey(item)) || 0, Number(item.slotEquivalent || 1)));
  }
  for (const item of campaign.checkout?.categoryLocks || []) {
    if (!["paid", "reserved"].includes(item.status || "")) continue;
    slots.set(reservationKey(item), Math.max(slots.get(reservationKey(item)) || 0, Number(item.slotEquivalent || 1)));
  }
  const sold = [...slots.values()].reduce((sum, value) => sum + value, 0);
  const target = Number(campaign.targetSlots || 16);
  campaign.soldSlots = sold;
  campaign.openSlots = Math.max(0, target - sold);
}

export async function POST(request: Request) {
  const form = await request.formData();
  const campaignId = clean(form.get("campaignId"));
  const categoriesText = clean(form.get("categoriesText"));
  const returnTo = clean(form.get("returnTo")) || "/";

  if (!campaignId) {
    return NextResponse.json({ error: "campaignId is required" }, { status: 400 });
  }

  const store = await readStore();
  const campaign = store.campaigns.find((item) => item.id === campaignId);
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  campaign.categoriesTakenText = categoriesText;
  campaign.categoriesTaken = parseCategories(categoriesText, campaignId, campaign.categoriesTaken || []);
  campaign.updatedAt = new Date().toISOString();
  recomputeSlots(campaign);

  await writeStore(store, campaignId);
  return NextResponse.redirect(new URL(returnTo, request.url), 303);
}
