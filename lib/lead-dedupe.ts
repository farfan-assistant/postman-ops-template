import type { Lead } from "./types";

export function leadDirection(lead: Partial<Lead>): NonNullable<Lead["leadDirection"]> {
  if (lead.leadDirection) return lead.leadDirection;
  if (lead.crmCohort === "manual_legacy" || lead.sourceType === "manual") return "manual";
  if (lead.sourceType === "comment" || lead.sourceType === "dm") return "inbound";
  if (lead.sourceType === "group_post") return "outbound";
  return "unknown";
}

export function leadSource(lead: Partial<Lead>): NonNullable<Lead["leadSource"]> {
  if (lead.leadSource) return lead.leadSource;
  const direction = leadDirection(lead);
  if (lead.sourceType === "comment") return "facebook_post_comment";
  if (lead.sourceType === "dm") return "facebook_dm";
  if (lead.sourceType === "group_post") return direction === "outbound" ? "group_lead_finder" : "facebook_group_post";
  if (lead.sourceType === "manual") return "manual";
  return "other";
}

export function firstTouchBy(lead: Partial<Lead>): NonNullable<Lead["firstTouchBy"]> {
  if (lead.firstTouchBy) return lead.firstTouchBy;
  const direction = leadDirection(lead);
  if (direction === "inbound") return "lead";
  if (direction === "outbound") return "postman";
  return "unknown";
}

function normalizeLeadMetadata(lead: Lead): Lead {
  return {
    ...lead,
    leadDirection: leadDirection(lead),
    leadSource: leadSource(lead),
    firstTouchBy: firstTouchBy(lead)
  };
}

function clean(value?: string) {
  return (value || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function compact(value?: string) {
  return clean(value).replace(/\s+/g, "");
}

function profileIds(value?: string) {
  if (!value) return [];
  const ids = new Set<string>();
  for (const match of value.matchAll(/(?:user\/|profile\.php\?id=|\/t\/|\/e2ee\/t\/|profile-)(\d{8,})/gi)) {
    ids.add(match[1]);
  }
  return [...ids];
}

function messengerThread(value?: string) {
  const match = (value || "").match(/\/(?:e2ee\/)?t\/([^/?#]+)/i);
  return match?.[1];
}

export function leadDedupeKeys(lead: Partial<Lead>) {
  const keys = new Set<string>();
  const urls = [lead.profileUrl, lead.messengerUrl, lead.sourceUrl, lead.id].filter(Boolean) as string[];

  for (const value of urls) {
    for (const id of profileIds(value)) keys.add(`profile:${id}`);
    const thread = messengerThread(value);
    if (thread) keys.add(`thread:${thread.toLowerCase()}`);
  }

  const business = compact(lead.businessName);
  const person = compact(lead.personName);
  if (business && business.length >= 5) keys.add(`business:${business}`);
  if (person && person.length >= 5) keys.add(`person:${person}`);
  if (business && person && business !== person) keys.add(`business_person:${business}:${person}`);

  return [...keys];
}

function mergeLead(existing: Lead, incoming: Lead): Lead {
  const merged: Lead = normalizeLeadMetadata({ ...existing, ...incoming, id: existing.id });

  // Archived/do-not-contact records are suppression records. Preserve that state
  // even if a future scan/import sees the same person/business again.
  if (existing.stage === "archived" || existing.doNotAutoContact) {
    merged.stage = existing.stage;
    merged.crmCohort = existing.crmCohort;
    merged.archivedAt = existing.archivedAt;
    merged.archivedReason = existing.archivedReason;
    merged.archivedFromStage = existing.archivedFromStage;
    merged.doNotAutoContact = true;
    merged.leadDirection = existing.leadDirection;
    merged.leadSource = existing.leadSource;
    merged.firstTouchBy = existing.firstTouchBy;
    merged.nextFollowUp = existing.nextFollowUp || "Archived/manual legacy lead. Do not auto-contact.";
  }

  const evidence = new Map((existing.evidence || []).map((item) => [item.id || item.url, item]));
  for (const item of incoming.evidence || []) evidence.set(item.id || item.url, item);
  merged.evidence = [...evidence.values()];

  const interactions = new Map((existing.interactions || []).map((item) => [item.id, item]));
  for (const item of incoming.interactions || []) interactions.set(item.id, item);
  merged.interactions = [...interactions.values()];

  return merged;
}

export function mergeLeadsByDedupe(current: Lead[], incoming: Lead[]) {
  const byId = new Map(current.map((lead) => {
    const normalized = normalizeLeadMetadata(lead);
    return [normalized.id, normalized];
  }));
  const keyToId = new Map<string, string>();

  const indexLead = (lead: Lead) => {
    for (const key of leadDedupeKeys(lead)) keyToId.set(key, lead.id);
  };

  for (const lead of current) indexLead(lead);

  for (const rawLead of incoming) {
    const lead = normalizeLeadMetadata(rawLead);
    const matchedId = byId.has(lead.id) ? lead.id : leadDedupeKeys(lead).map((key) => keyToId.get(key)).find(Boolean);
    if (matchedId && byId.has(matchedId)) {
      const merged = mergeLead(byId.get(matchedId)!, lead);
      byId.set(matchedId, merged);
      indexLead(merged);
    } else {
      byId.set(lead.id, lead);
      indexLead(lead);
    }
  }

  return [...byId.values()];
}
