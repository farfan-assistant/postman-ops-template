import { existsSync } from "fs";
import { join } from "path";
import { firstTouchBy as getFirstTouchBy, leadDirection as getLeadDirection, leadSource as getLeadSource } from "../lib/lead-dedupe";
import { formatMoney, formatNumber, readStore } from "../lib/store";
import type { Campaign, CategoryReservation, Evidence, FacebookGroup, Lead, LeadInteraction, OpsStore, ScheduledPost, WarmupAction } from "../lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PageProps = {
  searchParams?: Promise<{ campaign?: string }>;
};

type CampaignData = ReturnType<typeof getCampaignData>;

function prettyStatus(status: string) {
  const labels: Record<string, string> = {
    complete: "Done",
    done: "Done",
    in_progress: "Working",
    pending: "Not yet",
    blocked: "Blocked",
    needs_action: "Needs action",
    failed: "Problem",
    selling: "Working",
    planned: "Not yet",
    joined: "Joined",
    not_joined: "Not joined",
    requested: "Requested",
    inaccessible: "Can’t access",
    unknown: "Check status",
    warming_up: "Warming up",
    observed: "Observed only",
    commented: "Comment made",
    nice_post_submitted: "Joined",
    warmed_waiting_approval: "Warmed, waiting approval",
    warmed_up: "Warmed",
    not_started: "Not started",
    drafted_not_posted: "Draft ready",
    scheduled: "Scheduled",
    pending_approval: "Pending",
    moved_to_pending: "Moved to pending",
    tentative: "Tentative",
    posted: "Posted",
    declined: "Declined",
    removed: "Removed",
    skipped: "Skipped",
    rule_violation: "Rule issue",
    new: "New lead",
    needs_sync: "Needs sync",
    contacted: "Messaged",
    in_conversation: "Talking",
    ready_to_reserve: "Ready",
    deposit_paid: "Paid",
    lost: "Lost",
    archived: "Archived",
    verified: "Verified",
    approved: "Approved",
    submitted: "Sent",
    issue: "Issue",
    needs_review: "Needs review",
    tested: "Tested",
    ready: "Ready",
    approval_required: "Needs approval",
    manual_only: "Manual only",
    active: "Active",
    running: "Running",
    off: "Off",
    gap: "Skill gap"
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

function Badge({ value }: { value: string }) {
  return <span className={`badge ${value}`}>{prettyStatus(value)}</span>;
}

function evidenceItems(evidence?: Evidence[] | Evidence | null) {
  if (!evidence) return [];
  return Array.isArray(evidence) ? evidence : [evidence];
}

function evidenceUrlWorks(item: Evidence) {
  if (!item.url) return false;
  if (/^https?:\/\//i.test(item.url)) return true;
  if (!item.url.startsWith("/")) return false;
  return existsSync(join(process.cwd(), "public", item.url.replace(/^\//, "")));
}

function uniqueEvidence(evidence?: Evidence[] | Evidence | null) {
  return [...new Map(evidenceItems(evidence).filter(evidenceUrlWorks).map((item) => [item.url || item.id, item])).values()];
}

function normalizeCategory(value?: string) {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function categoryReservationKey(item: CategoryReservation) {
  return item.normalizedCategory || normalizeCategory(item.category) || item.id;
}

function activeCategoryReservations(campaign: Campaign) {
  const byKey = new Map<string, CategoryReservation & { displaySource: string }>();
  const add = (item: CategoryReservation, displaySource: string) => {
    if (["released", "cancelled"].includes(item.status || "")) return;
    const key = categoryReservationKey(item);
    const existing = byKey.get(key);
    const currentSlots = Number(existing?.slotEquivalent || 0);
    const nextSlots = Number(item.slotEquivalent || 1);
    if (!existing || nextSlots >= currentSlots) byKey.set(key, { ...item, displaySource });
  };

  for (const item of campaign.categoriesTaken || []) add(item, "Manual");
  for (const item of campaign.checkout?.categoryLocks || []) {
    if (!["paid", "reserved"].includes(item.status || "")) continue;
    add(item, item.source === "stripe" || item.checkoutSessionId ? "Stripe" : "Payment");
  }

  return [...byKey.values()].sort((a, b) => (a.category || "").localeCompare(b.category || ""));
}

function categoryReservationSlots(reservations: CategoryReservation[]) {
  return reservations.reduce((sum, item) => sum + Number(item.slotEquivalent || 1), 0);
}

function categoriesTakenText(campaign: Campaign) {
  if (campaign.categoriesTakenText !== undefined) return campaign.categoriesTakenText;
  return (campaign.categoriesTaken || []).map((item) => {
    const parts = [item.category, item.businessName, item.notes].filter(Boolean);
    return parts.join(" - ");
  }).join("\n");
}

function categoryStatusLabel(item: CategoryReservation) {
  if (item.status === "paid") return "Paid";
  if (item.status === "reserved") return "Reserved";
  return "Taken";
}

function withGroupPostNumbers(posts: ScheduledPost[]) {
  const keyed = new Map<string, ScheduledPost[]>();
  for (const post of posts) {
    const key = `${post.campaignId}:${post.groupId || post.groupName}`;
    keyed.set(key, [...(keyed.get(key) ?? []), post]);
  }
  const computed = new Map<string, number>();
  for (const groupPosts of keyed.values()) {
    groupPosts
      .sort((a, b) => (a.scheduledAt || "").localeCompare(b.scheduledAt || "") || (a.id || "").localeCompare(b.id || ""))
      .forEach((post, index) => computed.set(post.id, index + 1));
  }
  return posts.map((post) => ({ ...post, groupPostNumber: post.groupPostNumber ?? computed.get(post.id) }));
}

function actualWarmupProof(action: WarmupAction, item: Evidence) {
  if (!["comment", "nice_post"].includes(action.actionType)) return false;
  if (!evidenceUrlWorks(item)) return false;
  const text = `${item.title || ""} ${item.notes || ""} ${item.url || ""}`.toLowerCase();
  if (/draft|dry[- ]?run|rehearsal|composer|pre[-_ ]|before/.test(text)) return false;
  return true;
}

function evidenceTitle(title: string) {
  return title.replace(/\bcron\b/gi, "scheduled").replace(/OpenClaw/gi, "system").replace(/live recheck/gi, "status check");
}

function ProofLinks({ evidence, empty = "No evidence attached yet." }: { evidence?: Evidence[]; empty?: string }) {
  const items = uniqueEvidence(evidence);
  if (!items.length) return <p className="proof-note">{empty}</p>;
  return (
    <div className="proof-links">
      {items.slice(0, 4).map((item) => (
        <a href={item.url} key={item.id} target="_blank">Evidence: {evidenceTitle(item.title)}</a>
      ))}
    </div>
  );
}

function ActionProofLinks({ action }: { action: WarmupAction }) {
  const items = [...new Map(evidenceItems(action.evidence).filter((item) => actualWarmupProof(action, item)).map((item) => [item.url || item.id, item])).values()];
  if (!items.length) return null;
  return <div className="action-proof-links">{items.slice(0, 2).map((item) => <a href={item.url} key={item.id} target="_blank">Evidence</a>)}</div>;
}

function getCampaignData(store: OpsStore, campaign: Campaign) {
  const routes = store.routes.filter((route) => route.campaignId === campaign.id && route.selected);
  const groups = store.groups.filter((group) => group.campaignId === campaign.id).sort(compareGroupAttention);
  const warmups = store.warmupActions.filter((action) => action.campaignId === campaign.id);
  const posts = withGroupPostNumbers(store.scheduledPosts.filter((post) => post.campaignId === campaign.id)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const leads = store.leads.filter((lead) => lead.campaignId === campaign.id);
  const activeLeadRecords = leads.filter((lead) => lead.stage !== "lost" && lead.stage !== "archived");
  const archivedLeads = leads.filter((lead) => lead.stage === "archived");
  const inboundLeads = activeLeadRecords.filter((lead) => getLeadDirection(lead) === "inbound");
  const outboundLeads = activeLeadRecords.filter((lead) => getLeadDirection(lead) === "outbound");
  const manualLeadRecords = activeLeadRecords.filter((lead) => ["manual", "unknown"].includes(getLeadDirection(lead)));
  const runs = store.skillRuns.filter((run) => run.campaignId === campaign.id);
  const categoryReservations = activeCategoryReservations(campaign);
  const categorySlotsTaken = categoryReservationSlots(categoryReservations);
  const categorySlotsOpen = Math.max(0, Number(campaign.targetSlots || 16) - categorySlotsTaken);
  const totalHomes = routes.reduce((sum, route) => sum + route.mailpieces, 0) || campaign.exactMailpieceCount || 0;
  const weightedIncome = totalHomes && routes.length
    ? Math.round(routes.reduce((sum, route) => sum + route.mailpieces * route.medianIncome, 0) / totalHomes)
    : 0;
  const joinedGroups = groups.filter((group) => group.joinStatus === "joined").length;
  const requestedGroups = groups.filter((group) => group.joinStatus === "requested").length;
  const joinedOpenGroups = groups.filter((group) => group.joinStatus === "joined" && !["commented", "warmed_waiting_approval", "warmed_up"].includes(group.warmupStatus)).length;
  const joinedNeedCommentAndPostGroups = groups.filter((group) => group.joinStatus === "joined" && !["commented", "nice_post_submitted", "warmed_waiting_approval", "warmed_up"].includes(group.warmupStatus)).length;
  const joinedNeedCommentOnlyGroups = groups.filter((group) => group.joinStatus === "joined" && group.warmupStatus === "nice_post_submitted").length;
  const commentedGroups = groups.filter((group) => group.joinStatus === "joined" && group.warmupStatus === "commented").length;
  const warmedGroups = groups.filter((group) => group.warmupStatus === "warmed_up").length;
  const waitingApprovalGroups = groups.filter((group) => group.warmupStatus === "warmed_waiting_approval").length;
  const observedGroups = groups.filter((group) => group.warmupStatus === "observed").length;
  const actionNeededGroups = groups.filter((group) => groupNeedsAction(group)).length;
  const openWarmupWrites = commentedGroups + joinedNeedCommentOnlyGroups + joinedNeedCommentAndPostGroups * 2;
  const plannedPosts = posts.length;
  const draftPosts = posts.filter((post) => post.status === "drafted_not_posted").length;
  const livePosts = posts.filter((post) => post.status === "posted").length;
  const paidLeads = activeLeadRecords.filter((lead) => lead.stage === "deposit_paid").length;
  const activeLeads = activeLeadRecords.length;
  const leadsNeedingSync = activeLeadRecords.filter(leadNeedsMessengerSync).length;
  const notContactedLeads = activeLeadRecords.filter((lead) => lead.stage === "new").length;
  const outboundNotContactedLeads = outboundLeads.filter((lead) => lead.stage === "new").length;
  const waitingReplyLeads = activeLeadRecords.filter((lead) => lead.stage === "contacted").length;
  const talkingLeads = activeLeadRecords.filter((lead) => ["in_conversation", "ready_to_reserve"].includes(lead.stage)).length;
  const lostLeads = leads.filter((lead) => lead.stage === "lost").length;
  return { routes, groups, warmups, posts, leads, activeLeadRecords, archivedLeads, inboundLeads, outboundLeads, manualLeadRecords, runs, categoryReservations, categorySlotsTaken, categorySlotsOpen, totalHomes, weightedIncome, joinedGroups, requestedGroups, joinedOpenGroups, joinedNeedCommentAndPostGroups, joinedNeedCommentOnlyGroups, commentedGroups, warmedGroups, waitingApprovalGroups, observedGroups, actionNeededGroups, openWarmupWrites, plannedPosts, draftPosts, livePosts, paidLeads, activeLeads, leadsNeedingSync, notContactedLeads, outboundNotContactedLeads, waitingReplyLeads, talkingLeads, lostLeads };
}

function nextAction(data: CampaignData) {
  if (!data.routes.length) return "Pick the route.";
  if (!data.groups.length) return "Build the warmup list.";
  if (data.actionNeededGroups) return "Work the Facebook group attention queue from top to bottom.";
  if (!data.livePosts) return "Start the first selling posts.";
  if (!data.leads.length) return "Find advertiser leads.";
  if (!data.paidLeads) return "Close the first full payment.";
  return "Keep filling spots until the card is ready to print.";
}

function selectedRouteLabel(routes: CampaignData["routes"]) {
  if (!routes.length) return "Not picked";
  const byZip = new Map<string, string[]>();
  for (const route of routes) byZip.set(route.zip, [...(byZip.get(route.zip) ?? []), route.crid]);
  return [...byZip.entries()].map(([zip, crids]) => `${zip}: ${crids.join(", ")}`).join(" · ");
}

function uspsEddmUrl(routes: CampaignData["routes"]) {
  const zip = routes[0]?.zip;
  return zip ? `https://eddm.usps.com/eddm/select-routes.htm?zip=${encodeURIComponent(zip)}` : "https://eddm.usps.com/eddm/select-routes.htm";
}

function SetupRouteStat({ campaign, data }: { campaign: Campaign; data: CampaignData }) {
  const hasRoutes = data.routes.length > 0;
  const income = data.weightedIncome ? formatMoney(data.weightedIncome).replace(".00", "") : campaign.avgIncomeClaim;
  return (
    <div className="simple-stat setup-route-stat">
      <span>Route</span>
      <strong>{hasRoutes ? `${formatNumber(data.totalHomes)} homes` : "Not picked"}</strong>
      <p>{hasRoutes ? `${selectedRouteLabel(data.routes)} · avg income ${income}` : "Pick EDDM routes before selling this card."}</p>
      {hasRoutes ? <a className="stat-link" href={uspsEddmUrl(data.routes)} target="_blank" rel="noreferrer" title="USPS may still require manually selecting the listed routes.">Open USPS EDDM ↗</a> : null}
    </div>
  );
}

function workflowStatus(step: "route" | "groups" | "posts" | "leads", data: CampaignData) {
  if (step === "route") return data.routes.length ? "complete" : "pending";
  if (step === "groups") return data.actionNeededGroups ? "in_progress" : data.groups.length ? "complete" : "pending";
  if (step === "posts") return data.livePosts ? "in_progress" : data.plannedPosts ? "scheduled" : "pending";
  return data.leads.length ? "in_progress" : "pending";
}

function campaignProgress(campaign: Campaign, key: keyof Campaign["progress"], fallback: "complete" | "in_progress" | "blocked" | "pending" = "pending") {
  return campaign.progress?.[key] ?? fallback;
}

function fullWorkflowSteps(campaign: Campaign, data: CampaignData) {
  return [
    {
      key: "setup",
      title: "Campaign setup",
      number: campaign.city,
      caption: `${campaign.postcardSize} · ${campaign.buyerFacingHomeCount} · ${campaign.status}`,
      status: "complete",
      href: "#campaign-setup"
    },
    {
      key: "routePicked",
      title: "Route + economics",
      number: data.totalHomes ? formatNumber(data.totalHomes) : "Not picked",
      caption: data.totalHomes ? `${campaign.zone} · avg income ${data.weightedIncome ? formatMoney(data.weightedIncome).replace(".00", "") : campaign.avgIncomeClaim}` : "Pick EDDM routes and confirm breakeven.",
      status: campaignProgress(campaign, "routePicked", workflowStatus("route", data) as "complete" | "pending"),
      href: "#campaign-setup"
    },
    {
      key: "groupsSourced",
      title: "Groups sourced",
      number: data.groups.length ? formatNumber(data.groups.length) : "None yet",
      caption: "Build the approved Facebook group list for the market.",
      status: campaignProgress(campaign, "groupsSourced", data.groups.length ? "complete" : "pending"),
      href: "#groups"
    },
    {
      key: "groupsJoined",
      title: "Groups joined",
      number: `${data.joinedGroups}/${data.groups.length}`,
      caption: `${data.requestedGroups} requested · ${data.actionNeededGroups} need attention.`,
      status: campaignProgress(campaign, "groupsJoined", data.joinedGroups ? "in_progress" : "pending"),
      href: "#groups"
    },
    {
      key: "warmup",
      title: "Warmup",
      number: `${data.warmedGroups}/${data.groups.length}`,
      caption: `${data.commentedGroups} commented · ${data.openWarmupWrites} writes left.`,
      status: campaignProgress(campaign, "warmup", data.warmedGroups ? "in_progress" : "pending"),
      href: "#groups"
    },
    {
      key: "posting",
      title: "Selling posts",
      number: `${data.livePosts}/${data.plannedPosts}`,
      caption: "Scheduled, pending, and live Facebook group posts.",
      status: campaignProgress(campaign, "posting", workflowStatus("posts", data) === "scheduled" ? "in_progress" : workflowStatus("posts", data) as "in_progress" | "pending"),
      href: "#posts"
    },
    {
      key: "leads",
      title: "Lead acquisition + replies",
      number: formatNumber(data.activeLeads),
      caption: `${data.inboundLeads.length} inbound · ${data.outboundLeads.length} outbound · ${data.talkingLeads} active conversations.`,
      status: campaignProgress(campaign, "leads", data.activeLeads ? "in_progress" : "pending"),
      href: "#leads"
    },
    {
      key: "deposits",
      title: "Full payments / category reservations",
      number: formatNumber(data.categorySlotsTaken),
      caption: `${formatNumber(data.categorySlotsOpen)} open of ${formatNumber(campaign.targetSlots || 16)} target slots.`,
      status: campaignProgress(campaign, "deposits", data.categorySlotsTaken ? "in_progress" : "pending"),
      href: "#categories-taken"
    },
    {
      key: "creative",
      title: "Ad intake + creative",
      number: campaignProgress(campaign, "creative") === "complete" ? "Ready" : "Not yet",
      caption: "Collect assets, offers, QR targets, and advertiser approvals.",
      status: campaignProgress(campaign, "creative"),
      href: "#production"
    },
    {
      key: "print",
      title: "Print approval",
      number: campaignProgress(campaign, "print") === "complete" ? "Approved" : "Not yet",
      caption: "Final design proof, vendor quote, and mailing files.",
      status: campaignProgress(campaign, "print"),
      href: "#production"
    },
    {
      key: "mailed",
      title: "Mailed",
      number: campaignProgress(campaign, "mailed") === "complete" ? "Mailed" : "Not yet",
      caption: "Mail drop completed and results tracking started.",
      status: campaignProgress(campaign, "mailed"),
      href: "#production"
    }
  ];
}

function campaignTimezone(campaign: Campaign) {
  if (campaign.state === "TX") return "America/Chicago";
  if (campaign.state === "NM" || campaign.state === "CO") return "America/Denver";
  return "America/Chicago";
}

function statusDot(status: string) {
  if (["complete", "done", "joined", "posted", "deposit_paid", "verified"].includes(status)) return "✓";
  if (["blocked", "failed", "needs_review", "inaccessible"].includes(status)) return "!";
  return "•";
}

function StageRow({ title, number, caption, status, href }: { title: string; number: string; caption: string; status: string; href: string }) {
  return (
    <a className={`stage-row ${status}`} href={href}>
      <div className="stage-icon">{statusDot(status)}</div>
      <div className="stage-main">
        <div className="flow-top"><span>{title}</span><Badge value={status} /></div>
        <strong>{number}</strong>
        <p>{caption}</p>
      </div>
    </a>
  );
}

function SimpleStat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="simple-stat"><span>{label}</span><strong>{value}</strong>{note ? <p>{note}</p> : null}</div>;
}

function groupWarmups(group: FacebookGroup, warmups: WarmupAction[]) {
  return warmups.filter((action) => action.groupId === group.id || action.groupName === group.name);
}

function actionTime(action: WarmupAction) {
  return Date.parse(action.createdAt || "") || 0;
}

function actionTimeLabel(value?: string) {
  if (!value) return "Time unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace("T", " ").replace(/:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/, "");
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function relativeTimeLabel(value?: string | null) {
  if (!value) return "Not checked yet";
  const then = Date.parse(value);
  if (!then) return `Checked ${value}`;
  const diffMs = Date.now() - then;
  const absMs = Math.abs(diffMs);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (absMs < hour) return `Checked ${rtf.format(Math.round(-diffMs / minute), "minute")}`;
  if (absMs < day) return `Checked ${rtf.format(Math.round(-diffMs / hour), "hour")}`;
  return `Checked ${rtf.format(Math.round(-diffMs / day), "day")}`;
}

function postCheckLabel(post: ScheduledPost) {
  return post.lastCheckedAt ? relativeTimeLabel(post.lastCheckedAt).replace(/^Checked /, "Last checked ") : "Last checked: never";
}

function postNextCheckLabel(post: ScheduledPost) {
  if (!post.nextCheckAt) return "";
  return relativeTimeLabel(post.nextCheckAt).replace(/^Checked /, "Next check ");
}

function groupCheckLabel(group: FacebookGroup) {
  return group.lastCheckedAt ? relativeTimeLabel(group.lastCheckedAt).replace(/^Checked /, "Last checked ") : "Last checked: never";
}

function displayWarmupActions(actions: WarmupAction[]) {
  const unique = [...new Map(actions.map((action) => [action.id || `${action.createdAt}-${action.actionType}-${action.status}-${action.actionText || action.notes || ""}`, action])).values()];
  const sorted = unique.sort((a, b) => actionTime(b) - actionTime(a));
  const seenReal = new Set<string>();
  const realActions = sorted.filter((action) => {
    if (action.actionType === "observe") return false;
    const key = `${action.actionType}:${(action.actionText || action.notes || "").replace(/\s+/g, " ").trim().toLowerCase()}`;
    if (seenReal.has(key)) return false;
    seenReal.add(key);
    return true;
  });
  return realActions.sort((a, b) => actionTime(b) - actionTime(a));
}

function warmupActionLabel(action: WarmupAction) {
  if (action.actionType === "observe") return "Status check";
  if (action.actionType === "comment") return "Comment";
  if (action.actionType === "nice_post") return "Nice post";
  return prettyStatus(action.status);
}

function cleanNote(note?: string) {
  return (note || "").replaceAll("_", " ").replace(/\s+/g, " ").trim();
}

function nowInTimezoneKey(timezone?: string) {
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date()).replace(" ", "T");
  } catch {
    return new Date().toISOString().slice(0, 16);
  }
}

function postIsPastDue(post: ScheduledPost) {
  const scheduled = (post.scheduledAt || "").slice(0, 16);
  if (!scheduled) return false;
  return scheduled < nowInTimezoneKey(post.timezone);
}

function latestAttemptAgeMinutes(posts: ScheduledPost[]) {
  const times = posts.map((post) => Date.parse(post.attemptedAt || "")).filter((value) => !Number.isNaN(value));
  if (!times.length) return null;
  return Math.max(0, (Date.now() - Math.max(...times)) / 60000);
}

function groupReadinessLabel(group?: FacebookGroup) {
  if (!group) return "Group record missing";
  return `${prettyStatus(group.joinStatus)} · ${prettyStatus(group.warmupStatus)}${group.postingStatus ? ` · ${prettyStatus(group.postingStatus)}` : ""}`;
}

function postStatusDetail(post: ScheduledPost, group?: FacebookGroup, recentAttemptAgeMin?: number | null) {
  const note = cleanNote(post.notes).toLowerCase();
  // Trust the reconciled status first. Older notes may include Facebook's
  // initial approval toast even after the post later becomes visible.
  if (post.status === "posted") return post.postUrl ? "Live post captured. Ready for comment monitoring/manual follow-up." : "Live/published, but permalink still needs capture.";
  if (post.status === "pending_approval") return "Submitted successfully; waiting on group admin approval.";
  if (post.status === "moved_to_pending") return "Was live, then moved back to admin review. Treat as soft-removed until approved again.";
  if (post.status === "declined") return "Admins declined it. Pause this group and review rules before retrying.";
  if (post.status === "removed") return "Removed/no longer visible. Pause this group and review before posting again.";
  if (post.status === "rule_violation") return post.ruleViolationRule ? `Rule issue: ${post.ruleViolationRule}` : "Rule issue suspected. Review the group rules/admin feedback before posting again.";
  if (post.status === "blocked") {
    if (group?.joinStatus && group.joinStatus !== "joined") return `Not posted because the group is ${prettyStatus(group.joinStatus)}. Join/access is still required.`;
    return "Not posted because a safety gate failed. Fix the blocker, then reschedule intentionally.";
  }
  if (post.status === "skipped") {
    if (/latest campaign post status is removed|posting paused.*removed|status is removed/.test(note)) return "Skipped because the last campaign post in this group was removed. We paused this group until rules are reviewed instead of posting again blindly.";
    if (/latest campaign post status is declined|posting paused.*declined|status is declined|not approved/.test(note)) return "Skipped because the last campaign post in this group was declined/not approved. Review the group rules before retrying.";
    if (/posting paused for group pending rules review|needs_rules_review|pending rules review/.test(note)) return "Skipped because this group is paused for rules review. Clear the group before the scheduler posts there again.";
    if (/group not joined|join control visible|missing group url/.test(note)) return "Skipped because the group was not safely postable from the current session. Fix access before retrying.";
    if (/campaign sold out|print-ready/.test(note)) return "Skipped because the campaign is sold out or print-ready. No more selling posts are needed for this row.";
    return "Skipped by a safety rule before posting. Open raw log only if you need the detailed audit trail.";
  }
  if (post.status === "failed") {
    if (/confirm identity|required for the current page\/profile voice|page identity/.test(note)) return "Not submitted: Facebook opened/kept the composer in Page voice and blocked publishing.";
    if (/participation review|participation prompt|group questions|questions prompt|request to participate|leave page/.test(note)) return "Not submitted: a group participation/review prompt blocked publishing.";
    if (/composer not found|composer not opened/.test(note)) return "Publishing issue: Facebook composer did not open. Not a group rejection.";
    if (/copy insertion not verified|copy not inserted/.test(note)) return "Publishing issue: copy did not land in the composer. Not a group rejection.";
    if (/friction|checkpoint|captcha|login|temporarily blocked/.test(note)) return "Facebook friction detected. Stop and review before more posts.";
    if (/enabled post button not found|post button disabled/.test(note)) return "Publishing issue: the Post button was not available; no post was submitted.";
    return "Publishing issue. Open details to see what happened.";
  }
  if (/pending admin approval|submitted to group admins|submitted for approval|thanks for your post/.test(note)) return "Submitted successfully; waiting on group admin approval.";
  if (/status reconciliation via facebook your content: declined|found under declined|admins declined|declined\/not approved/.test(note)) return "Admins declined it. Review group rules before retrying.";
  if (/status reconciliation via facebook your content: removed|found under removed|removed\/no longer visible/.test(note)) return "Removed/no longer visible. Review before posting again in this group.";
  if (post.status === "scheduled") {
    if (postIsPastDue(post)) {
      if (recentAttemptAgeMin !== null && recentAttemptAgeMin !== undefined && recentAttemptAgeMin < 12) return "Due now, queued behind the spacing guard so Facebook does not see rapid-fire posts.";
      return "Past scheduled time and waiting for the watchdog/runner to pick it up.";
    }
    return `Waiting for its scheduled ${post.timezone || "audience-local"} posting time.`;
  }
  if (post.status === "drafted_not_posted") return "Draft tested only. Not published.";
  return cleanNote(post.notes) || "No extra status detail logged yet.";
}

function postNextAction(post: ScheduledPost, group?: FacebookGroup, recentAttemptAgeMin?: number | null) {
  if (post.status === "posted") return post.nextCheckAt ? postNextCheckLabel(post) : "Monitor replies/comments";
  if (["pending_approval", "moved_to_pending"].includes(post.status)) return post.nextCheckAt ? postNextCheckLabel(post) : "Keep checking Your Content";
  if (["declined", "removed"].includes(post.status)) return "Review rules before retry";
  if (post.status === "rule_violation") return post.adminMessageDraft ? "Approve/send admin draft" : "Review rules before retry";
  if (post.status === "blocked") {
    const note = cleanNote(post.notes).toLowerCase();
    if (/participation review|participation prompt|group questions|questions prompt|request to participate|leave page/.test(note)) return "Review/clear group prompt, then reschedule";
    if (group?.joinStatus && group.joinStatus !== "joined") return "Join/access group, then reschedule";
    return "Fix blocker, then reschedule";
  }
  if (post.status === "scheduled" && postIsPastDue(post)) {
    if (recentAttemptAgeMin !== null && recentAttemptAgeMin !== undefined && recentAttemptAgeMin < 12) return "Queued; spacing active";
    return "Watchdog should post next";
  }
  if (post.status === "failed") return "Manual review";
  return "No action yet";
}

function humanNote(note?: string) {
  const cleaned = cleanNote(note);
  if (!cleaned) return "";
  if (/^retry for safe comment\.?$/i.test(cleaned)) return "No natural comment was found yet. Try again later only if there is a normal, useful comment to make.";
  if (/^observed · observed no safe comment$/i.test(cleaned)) return "Observed, but no safe/natural comment was found.";
  if (/^joined unwarmed · observe\/comment\.?$/i.test(cleaned)) return "Joined, but not warmed yet. Observe the group and comment only if there is a natural fit.";
  if (/^pending approval · not warmable yet$/i.test(cleaned)) return "Waiting for group approval. We cannot warm this group up until we have access.";
  if (/^not joined · not warmable yet$/i.test(cleaned)) return "Not joined yet. Apply/request access before trying any warmup action.";
  return cleaned;
}

function displayNote(note?: string) {
  const cleaned = humanNote(note);
  if (!cleaned) return "";
  if (/TEMP|browser harness|OpenClaw|selfJob|cron_checked|cron passive|cron live|No Facebook write action|passive Your content/i.test(cleaned)) {
    return "Status checked; no new action was needed.";
  }
  return cleaned
    .replace(/Facebook Your content|Your content\/Manage posts|Your content\/Manage content/g, "Facebook activity log")
    .replace(/proof/gi, "evidence")
    .replace(/manual legacy/gi, "earlier")
    .replace(/CRM/g, "pipeline");
}

function groupAttentionRank(group: FacebookGroup) {
  if (group.joinStatus === "requested") return 3;
  if (group.joinStatus === "blocked" || group.joinStatus === "inaccessible" || group.warmupStatus === "blocked") return 0;
  if (group.joinStatus === "unknown") return 1;
  if (group.joinStatus === "not_joined") return 2;
  if (group.joinStatus === "joined" && group.warmupStatus === "not_started") return 4;
  if (group.joinStatus === "joined" && group.warmupStatus === "warming_up") return 5;
  if (group.joinStatus === "joined" && group.warmupStatus === "observed") return 6;
  if (group.joinStatus === "joined" && group.warmupStatus === "commented") return 7;
  if (group.joinStatus === "joined" && group.warmupStatus === "nice_post_submitted") return 7;
  return 8;
}

function groupPerformanceScore(group: FacebookGroup, data: CampaignData) {
  const posts = data.posts.filter((post) => post.groupId === group.id || post.groupName === group.name);
  const livePosts = posts.filter((post) => post.status === "posted").length;
  const postUrls = new Set(posts.map((post) => post.postUrl).filter(Boolean));
  const leads = data.leads.filter((lead) =>
    (lead.sourceUrl && postUrls.has(lead.sourceUrl)) ||
    lead.sourceUrl === group.url ||
    lead.proofSummary?.toLowerCase().includes(group.name.toLowerCase())
  );
  const paid = leads.filter((lead) => lead.stage === "deposit_paid").length;
  const active = leads.filter((lead) => !["lost", "archived"].includes(lead.stage)).length;
  const score = paid * 30 + active * 10 + livePosts * 2 - posts.filter((post) => ["declined", "removed", "failed"].includes(post.status)).length * 4;
  const label = leads.length ? `${score} score · ${leads.length} leads · ${livePosts} live posts` : `${score} score · ${livePosts} live posts`;
  return { score, leads: leads.length, paid, livePosts, label };
}

function groupStageSortRank(group: FacebookGroup) {
  if (group.joinStatus === "requested") return 1;
  if (group.joinStatus === "blocked" || group.joinStatus === "inaccessible" || group.warmupStatus === "blocked") return 0;
  if (group.joinStatus === "joined" && ["warmed_up", "warmed_waiting_approval", "commented"].includes(group.warmupStatus) === false) return 2;
  if (group.joinStatus === "joined" && group.warmupStatus === "commented") return 3;
  if (group.joinStatus === "joined" && group.warmupStatus === "warmed_waiting_approval") return 4;
  if (group.joinStatus === "joined" && group.warmupStatus === "warmed_up") return 5;
  return 6;
}

function compareGroupAttention(a: FacebookGroup, b: FacebookGroup) {
  const stageRank = groupStageSortRank(a) - groupStageSortRank(b);
  if (stageRank) return stageRank;
  return a.name.localeCompare(b.name);
}

function groupNeedsAction(group: FacebookGroup) {
  return groupAttentionRank(group) < 8;
}

function groupPrimaryStatus(group: FacebookGroup) {
  if (group.joinStatus === "requested") return "requested";
  if (group.joinStatus === "blocked" || group.joinStatus === "inaccessible" || group.warmupStatus === "blocked") return "needs_action";
  if (group.joinStatus === "joined" && group.warmupStatus === "warmed_up") return "warmed_up";
  if (group.joinStatus === "joined" && group.warmupStatus === "warmed_waiting_approval") return "warmed_waiting_approval";
  if (group.joinStatus === "joined" && group.warmupStatus === "nice_post_submitted") return "joined";
  if (group.joinStatus === "joined" && group.warmupStatus === "commented") return "commented";
  if (group.joinStatus === "joined") return "joined";
  if (group.joinStatus === "not_joined" || group.joinStatus === "unknown") return group.joinStatus;
  return group.joinStatus;
}

function groupStatusLine(group: FacebookGroup) {
  if (group.joinStatus !== "joined") return `Join is ${prettyStatus(group.joinStatus)}. Warmup waits until access is confirmed.`;
  return `Join is Joined · warmup is ${prettyStatus(group.warmupStatus)}`;
}

function groupShortNextAction(group: FacebookGroup) {
  if (group.joinStatus === "requested") return "Wait for approval";
  if (group.joinStatus === "blocked" || group.joinStatus === "inaccessible" || group.warmupStatus === "blocked") return "Needs review";
  if (group.joinStatus === "not_joined" || group.joinStatus === "unknown") return "Confirm access";
  if (group.warmupStatus === "commented") return "Make warmup post";
  if (group.warmupStatus === "nice_post_submitted") return "Make one comment";
  if (["not_started", "warming_up", "observed"].includes(group.warmupStatus)) return "Make one comment";
  if (group.warmupStatus === "warmed_waiting_approval") return "Waiting approval";
  if (group.warmupStatus === "warmed_up") return "Ready for posting";
  return "Check group";
}

function latestWarmupSummary(actions: WarmupAction[]) {
  const latest = displayWarmupActions(actions).find((action) => action.actionType !== "observe") ?? displayWarmupActions(actions)[0];
  if (!latest) return "No action logged yet";
  const text = displayNote(latest.actionText || latest.notes);
  return text ? `${warmupActionLabel(latest)} · ${text}` : warmupActionLabel(latest);
}

function groupStageLabel(group: FacebookGroup) {
  if (group.joinStatus !== "joined") return `Join stage: ${prettyStatus(group.joinStatus)}`;
  if (group.warmupStatus === "commented") return "Joined → commented";
  if (group.warmupStatus === "nice_post_submitted") return "Joined";
  if (group.warmupStatus === "warmed_waiting_approval") return "Joined → warmed, waiting approval";
  if (group.warmupStatus === "warmed_up") return "Joined → warmed";
  if (group.warmupStatus === "blocked") return "Joined → needs action";
  return "Joined";
}

function groupNextStep(group: FacebookGroup, actions: WarmupAction[]) {
  const latest = actions.at(-1);
  const note = humanNote(latest?.notes || latest?.actionText || group.proofSummary);
  if (group.joinStatus === "blocked") return "Facebook did not give normal access. Open the group, confirm what button/error appears, then mark it joined, requested, not joined, or skip.";
  if (group.joinStatus === "requested") return "The last run thought a join request was pending. Open it: if you see Cancel request, wait; if you see Join/Apply, request access again and mark this Not joined until submitted.";
  if (group.joinStatus === "not_joined") return "Not joined right now. Open the group and apply/request access if it still looks worth joining.";
  if (group.joinStatus === "unknown") return "Status is unclear. Open the group and confirm whether we are joined, pending, not joined, or blocked.";
  if (group.joinStatus === "inaccessible") return "Facebook did not allow access. Verify the URL/account, or remove this group from the active list.";
  if (group.warmupStatus === "not_started") return "We are joined, but no warmup action is logged. Start warmup: open the group, observe recent posts, and comment only if there is a natural fit.";
  if (group.warmupStatus === "blocked") return note ? `Needs action because there is a real blocker: ${note}.` : "Needs action: check the real blocker before any warmup write.";
  if (group.warmupStatus === "warming_up") return "Warmup is in progress. Make one natural low-risk comment when possible. If it goes pending, still make the harmless warmup post when the group allows it.";
  if (group.warmupStatus === "observed") {
    if (!note) return "We looked at the group but did not leave a comment or warmup post yet. Next run should make the best safe comment available, then make the harmless warmup post instead of waiting for approval.";
    if (note.startsWith("No natural comment") || note.startsWith("Observed,")) return `${note} Retry for a safe comment, but do not let lack of approval block the nice-post step once a comment is made.`;
    return `We looked at the group but did not finish our two warmup actions. ${note}. Next run should make the missing comment and/or nice post.`;
  }
  if (group.warmupStatus === "commented") {
    if (/participation|request to participate|gate/i.test(note)) return "A natural comment was made/submitted. Wait for the participation/admin gate to clear, then submit the harmless warmup post.";
    return "A natural comment was made/submitted. Submit the harmless non-promotional warmup post next, even if the comment is still pending approval.";
  }
  if (group.warmupStatus === "nice_post_submitted") return "A harmless warmup post was made/submitted. If no comment is logged, make the natural comment next. If a comment is already logged, mark warmed waiting approval.";
  if (group.warmupStatus === "warmed_waiting_approval") return "Our side is complete: comment and nice post were both submitted. Wait for Facebook/admin approval or visibility proof; do not keep this in the warmup action queue.";
  return "This group is warmed and can be considered for posting when the schedule reaches it.";
}

function groupPlanSteps(group: FacebookGroup) {
  const accessDone = group.joinStatus === "joined";
  const accessPending = group.joinStatus === "requested";
  const observedDone = accessDone && ["observed", "commented", "nice_post_submitted", "warmed_waiting_approval", "warmed_up"].includes(group.warmupStatus);
  const commentDone = accessDone && ["commented", "warmed_waiting_approval", "warmed_up"].includes(group.warmupStatus);
  const postDone = accessDone && ["nice_post_submitted", "warmed_waiting_approval", "warmed_up"].includes(group.warmupStatus);
  const approvedDone = accessDone && group.warmupStatus === "warmed_up";
  return [
    { label: "Confirm access", detail: accessDone ? "Joined/access confirmed" : accessPending ? "Wait for approval, then re-check" : "Open Facebook and confirm join/apply/error state", done: accessDone, active: !accessDone },
    { label: "Observe group", detail: observedDone ? "Recent posts/rules checked" : accessDone ? "Check recent posts and rules" : "Starts after access is confirmed", done: observedDone, active: accessDone && !observedDone },
    { label: "Comment attempt", detail: commentDone ? "One natural comment was made/submitted" : accessDone ? "Leave one safe, specific comment when possible" : "Wait until joined", done: commentDone, active: accessDone && observedDone && !commentDone },
    { label: "Warmup post attempt", detail: postDone ? "One harmless post was made/submitted" : commentDone ? "Post: “I just want to thank all the local businesses for the value they provide to the community.”" : "Do this after the comment attempt, even if the comment is pending", done: postDone, active: commentDone && !postDone },
    { label: "Approved", detail: approvedDone ? "Both actions are approved/visible" : group.warmupStatus === "warmed_waiting_approval" ? "Waiting on Facebook/admin approval" : "Only required for full warmed status", done: approvedDone, active: group.warmupStatus === "warmed_waiting_approval" }
  ];
}

function groupAgentPlan(group: FacebookGroup) {
  if (group.warmupStatus === "warmed_up") return "No agent action needed. This group has 1 approved comment and 1 approved non-promotional warmup post.";
  if (group.warmupStatus === "warmed_waiting_approval") return "No warmup write action needed. Our side is complete; only passive approval/visibility checks remain.";
  if (group.joinStatus === "requested") return "Agent re-checks approval on the next warmup loop. If approved, it moves to observe/comment. If still pending, it waits.";
  if (group.joinStatus === "not_joined" || group.joinStatus === "unknown" || group.joinStatus === "blocked" || group.joinStatus === "inaccessible") return "Agent checks live Facebook state first. It updates this card to joined, requested, not joined, or blocked before trying warmup.";
  if (group.warmupStatus === "not_started") return "Next loop: observe recent posts, find one safe comment opportunity, then continue toward the nice post without waiting on approval.";
  if (group.warmupStatus === "warming_up" || group.warmupStatus === "observed") return "Next loop: make a natural comment if possible, then submit the harmless nice post when safe. Pending approval is not a blocker.";
  if (group.warmupStatus === "commented") return "Next loop: submit the harmless thank-you warmup post. If either action is pending/unverified, mark Warmed waiting approval.";
  if (group.warmupStatus === "nice_post_submitted") return "Next loop: make the missing natural comment if needed. If both actions are now submitted, mark Warmed waiting approval.";
  return "Agent will resolve the current blocker first, then continue the warmup path.";
}

function postDay(post: ScheduledPost) {
  return post.scheduledAt.slice(0, 10);
}

function ordinalNumber(value?: number) {
  if (!value || value < 1) return "";
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  const suffix = value % 10 === 1 ? "st" : value % 10 === 2 ? "nd" : value % 10 === 3 ? "rd" : "th";
  return `${value}${suffix}`;
}

function postGroupNumberLabel(post: ScheduledPost) {
  const label = ordinalNumber(post.groupPostNumber);
  return label ? `${label} in group` : "Group post #";
}

function timezoneLabel(timezone?: string) {
  if (!timezone) return "local";
  if (timezone === "America/Denver") return "Denver";
  return timezone.replace("America/", "").replaceAll("_", " ");
}

function postTime(post: ScheduledPost) {
  const time = post.scheduledAt.slice(11, 16) || "time TBD";
  return `${time} ${timezoneLabel(post.timezone)}`;
}

function dateLabel(day: string) {
  const date = new Date(`${day}T12:00:00`);
  return date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

function dateBucket(day: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (day < today) return "Past";
  if (day === today) return "Today";
  return "Future";
}

function postDaySummary(posts: ScheduledPost[]) {
  const orderedStatuses: ScheduledPost["status"][] = ["posted", "pending_approval", "moved_to_pending", "rule_violation", "declined", "removed", "blocked", "skipped", "scheduled", "drafted_not_posted", "failed"];
  const counts = new Map<ScheduledPost["status"], number>();
  for (const post of posts) counts.set(post.status, (counts.get(post.status) ?? 0) + 1);
  const statusParts = orderedStatuses
    .map((status) => {
      const count = counts.get(status);
      return count ? `${count} ${prettyStatus(status).toLowerCase()}` : null;
    })
    .filter(Boolean)
    .slice(0, 3);
  return `${posts.length} ${posts.length === 1 ? "post" : "posts"}${statusParts.length ? ` · ${statusParts.join(" · ")}` : ""}`;
}

function postsByDay(posts: ScheduledPost[]) {
  const grouped = new Map<string, ScheduledPost[]>();
  for (const post of posts) {
    const day = postDay(post);
    grouped.set(day, [...(grouped.get(day) ?? []), post]);
  }
  return [...grouped.entries()];
}

function leadInteractions(lead: Lead): LeadInteraction[] {
  if (lead.interactions?.length) return lead.interactions;
  const foundSummary = lead.evidence[0]?.notes || lead.proofSummary || "Lead was found and added to the campaign.";
  const interactions: LeadInteraction[] = [{ id: `${lead.id}-found`, type: "found", status: "logged", summary: foundSummary }];
  if (lead.stage === "new") interactions.push({ id: `${lead.id}-next`, type: "note", status: "not_started", summary: "No outreach or reply is logged yet." });
  if (lead.stage === "contacted") interactions.push({ id: `${lead.id}-contacted`, type: "messaged", status: "sent", summary: "Message sent. No reply logged yet." });
  if (lead.stage === "in_conversation") interactions.push({ id: `${lead.id}-talking`, type: "reply", status: "active", summary: "Conversation is active. Read the full thread before replying." });
  if (lead.stage === "ready_to_reserve") interactions.push({ id: `${lead.id}-ready`, type: "follow_up", status: "ready", summary: "Lead is close to reserving. Send the full-payment checkout link." });
  if (lead.stage === "deposit_paid") interactions.push({ id: `${lead.id}-paid`, type: "payment", status: "paid", summary: "Full payment logged." });
  if (lead.nextFollowUp) interactions.push({ id: `${lead.id}-follow`, type: "follow_up", status: "scheduled", summary: lead.nextFollowUp });
  return interactions;
}

function interactionTime(interaction: LeadInteraction) {
  return Date.parse(interaction.occurredAt || "") || 0;
}

function latestLeadInteraction(lead: Lead) {
  return [...leadInteractions(lead)].sort((a, b) => interactionTime(b) - interactionTime(a))[0];
}

function hasMessengerTouch(lead: Lead) {
  return leadInteractions(lead).some((interaction) => ["messaged", "reply", "seen", "follow_up", "payment"].includes(interaction.type));
}

function hasMessengerSync(lead: Lead) {
  return leadInteractions(lead).some((interaction) => interaction.type === "sync");
}

function leadNeedsMessengerSync(lead: Lead) {
  return !hasMessengerSync(lead) && !hasMessengerTouch(lead);
}

function leadNextAction(lead: Lead) {
  if (lead.stage === "archived") return "Archived lead";
  if (leadNeedsMessengerSync(lead)) return "Sync Messenger thread";
  if (lead.stage === "new") return lead.nextFollowUp || "Not contacted yet";
  if (lead.stage === "contacted") return lead.nextFollowUp || "Wait for reply / follow up";
  if (lead.stage === "in_conversation") return "Read full thread, then reply";
  if (lead.stage === "ready_to_reserve") return "Collect full payment / reserve category";
  if (lead.stage === "deposit_paid") return "Collect assets and approve ad";
  return "No action unless reactivated";
}

function leadLastTouch(lead: Lead) {
  const latest = latestLeadInteraction(lead);
  if (!latest) return "No touch logged";
  const when = latest.occurredAt ? actionTimeLabel(latest.occurredAt) : latest.type === "found" ? "Found" : latest.type;
  return `${when}: ${latest.status}`;
}

function leadFitLabel(lead: Lead) {
  const match = lead.proofSummary?.match(/fit\s*(\d\s*\/\s*5)/i);
  return match ? `Fit ${match[1].replace(/\s+/g, "")}` : "Fit not scored";
}

function directionLabel(lead: Lead) {
  const labels: Record<NonNullable<Lead["leadDirection"]>, string> = {
    inbound: "Inbound",
    outbound: "Outbound",
    manual: "Manual",
    unknown: "Unknown"
  };
  return labels[getLeadDirection(lead)];
}

function sourceLabel(lead: Lead) {
  const labels: Record<NonNullable<Lead["leadSource"]>, string> = {
    facebook_group_post: "Facebook group post",
    facebook_post_comment: "Facebook post comment",
    facebook_dm: "Facebook DM",
    group_lead_finder: "Group lead finder",
    leadmap_search: "LeadMap search",
    manual: "Manual",
    referral: "Referral",
    other: "Other"
  };
  return labels[getLeadSource(lead)];
}

function firstTouchLabel(lead: Lead) {
  const labels: Record<NonNullable<Lead["firstTouchBy"]>, string> = {
    lead: "They came to us",
    postman: "We found/reached out",
    unknown: "Unknown"
  };
  return labels[getFirstTouchBy(lead)];
}

function leadPrimaryBadge(lead: Lead) {
  return leadNeedsMessengerSync(lead) ? "needs_sync" : lead.stage;
}

function validLeadUrl(url?: string) {
  return !!url && /^https?:\/\//i.test(url);
}

function LeadCard({ lead, archived = false }: { lead: Lead; archived?: boolean }) {
  return (
    <details className={`detail-card lead-card ${archived ? "archived-lead" : ""}`} key={lead.id}>
      <summary>
        <div><strong>{lead.businessName}</strong><p>{lead.personName ? `${lead.personName} · ` : ""}{lead.category}</p></div>
        <div className="lead-summary-side">
          <span>{archived ? "Archived lead" : leadNextAction(lead)}</span>
          <div className="status-stack"><Badge value={getLeadDirection(lead)} /><Badge value={archived ? "archived" : leadPrimaryBadge(lead)} /></div>
        </div>
      </summary>
      <div className="detail-body">
        <div className="crm-grid">
          <div><span>{archived ? "Archived" : "Next action"}</span><strong>{archived ? lead.archivedAt ? actionTimeLabel(lead.archivedAt) : "Archived" : leadNextAction(lead)}</strong></div>
          <div><span>Direction</span><strong>{directionLabel(lead)} · {firstTouchLabel(lead)}</strong></div>
          <div><span>Source</span><strong>{sourceLabel(lead)} · {archived && lead.crmCohort === "manual_legacy" ? "Archived batch" : leadFitLabel(lead)}</strong></div>
          <div><span>{archived ? "Prior stage" : "Package"}</span><strong>{archived ? lead.archivedFromStage ? prettyStatus(lead.archivedFromStage) : "Archived" : lead.packageInterest ? prettyStatus(lead.packageInterest) : "Unknown"}</strong></div>
        </div>
        {!archived ? <div className="crm-grid single-row"><div><span>Last touch</span><strong>{leadLastTouch(lead)}</strong></div></div> : null}
        <div className="lead-links">
          {validLeadUrl(lead.profileUrl) ? <a href={lead.profileUrl} target="_blank">Open profile</a> : null}
          {validLeadUrl(lead.sourceUrl) ? <a href={lead.sourceUrl} target="_blank">Open source post</a> : null}
          {validLeadUrl(lead.messengerUrl) ? <a href={lead.messengerUrl} target="_blank">Open Messenger</a> : null}
          {!validLeadUrl(lead.profileUrl) && !validLeadUrl(lead.sourceUrl) && !validLeadUrl(lead.messengerUrl) ? <span>No openable source links yet.</span> : null}
        </div>
        <p><b>{archived ? "Archive note" : "Fit/source"}:</b> {displayNote(archived ? lead.archivedReason || "Archived from an earlier outreach batch." : lead.proofSummary)}</p>
        {!archived ? <div className="interactions">
          {leadInteractions(lead).map((interaction) => (
            <div className="interaction" key={interaction.id}><span>{interaction.occurredAt || interaction.type}</span><strong>{interaction.status}</strong><p>{displayNote(interaction.summary)}</p></div>
          ))}
        </div> : null}
        {!archived ? <ProofLinks evidence={lead.evidence} empty="No lead evidence attached yet." /> : null}
      </div>
    </details>
  );
}

function CategoryTakenPanel({ campaign, data }: { campaign: Campaign; data: CampaignData }) {
  const returnTo = "/?campaign=" + encodeURIComponent(campaign.id) + "#categories-taken";
  return (
    <details className="panel collapsible-panel categories-panel" id="categories-taken" open>
      <summary className="panel-summary">
        <div className="section-title">
          <div><p className="eyebrow">Inventory</p><h3>Categories taken</h3><p>Manual source of truth for sold or reserved categories on this card.</p></div>
          <div className="section-actions"><Badge value={data.categorySlotsOpen ? "in_progress" : "complete"} /></div>
        </div>
      </summary>
      <div className="route-big three">
        <SimpleStat label="Taken" value={formatNumber(data.categorySlotsTaken)} note="Standard-equivalent slots." />
        <SimpleStat label="Open" value={formatNumber(data.categorySlotsOpen)} note={formatNumber(campaign.targetSlots || 16) + " target slots."} />
        <SimpleStat label="Reserved categories" value={formatNumber(data.categoryReservations.length)} note="Manual entries plus payment locks." />
      </div>
      <div className="categories-layout">
        <form className="categories-form" action="/api/categories-taken" method="post">
          <input type="hidden" name="campaignId" value={campaign.id} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <label htmlFor="categoriesText">Manual categories taken</label>
          <textarea
            id="categoriesText"
            name="categoriesText"
            rows={Math.max(6, Math.min(14, (campaign.categoriesTaken || []).length + 3))}
            defaultValue={categoriesTakenText(campaign)}
            placeholder={"Roofing - ABC Roofing\nHVAC - Air Service of NM\nCleaning - Kayle's Cleaning LLC - double"}
          />
          <p className="proof-note">One category per line. Use Category - Business - note or Category | Business | note. Add double on the line for a double slot.</p>
          <button type="submit">Save categories</button>
        </form>
        <div className="categories-list">
          {data.categoryReservations.length ? data.categoryReservations.map((item) => {
            const slots = Number(item.slotEquivalent || 1);
            return (
              <div className="category-row" key={item.id}>
                <div>
                  <strong>{item.category}</strong>
                  <p>{item.businessName || "Business not entered"}{item.notes ? " · " + item.notes : ""}</p>
                </div>
                <div className="category-row-meta">
                  <Badge value={item.status === "paid" ? "deposit_paid" : item.status === "reserved" ? "ready" : "manual"} />
                  <span>{categoryStatusLabel(item)} · {slots} slot{slots === 1 ? "" : "s"} · {item.displaySource}</span>
                </div>
              </div>
            );
          }) : <div className="empty-state">No taken categories entered yet. Add sold/reserved categories in the box and save.</div>}
        </div>
      </div>
    </details>
  );
}

export default async function Home({ searchParams }: PageProps) {
  const store = await readStore();
  const params = searchParams ? await searchParams : {};
  const selectedCampaign = store.campaigns.find((campaign) => campaign.id === params.campaign) ?? store.campaigns[0];
  const data = getCampaignData(store, selectedCampaign);
  const groupById = new Map(data.groups.map((group) => [group.id, group]));

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand-block">
          <div className="logo">📬</div>
          <div>
            <p className="eyebrow">Postman Ops</p>
            <h1>Campaign dashboard</h1>
          </div>
        </div>
      </header>

      <section className="campaign-strip" aria-label="Campaigns">
        {store.campaigns.map((campaign) => {
          const campaignData = getCampaignData(store, campaign);
          const active = campaign.id === selectedCampaign.id;
          const progress = [campaignData.routes.length, campaignData.joinedGroups, campaignData.warmedGroups, campaignData.livePosts, campaignData.leads.length].filter(Boolean).length * 20;
          return (
            <a className={`campaign-card ${active ? "active" : ""}`} href={`/?campaign=${campaign.id}`} key={campaign.id}>
              <div className="card-top"><span>{campaign.city}, {campaign.state}</span><Badge value={campaign.status === "selling" ? "in_progress" : campaign.status === "mailed" ? "complete" : "pending"} /></div>
              <h2>{campaign.name}</h2>
              <p>{campaign.buyerFacingHomeCount} · {campaign.postcardSize}</p>
              <div className="mini-progress"><i style={{ width: `${progress}%` }} /></div>
              <small>{progress}% through workflow · {campaignData.leads.length} leads · {campaignData.groups.length} groups</small>
            </a>
          );
        })}
      </section>

      <section className="hero-panel">
        <div>
          <p className="eyebrow">Selected campaign</p>
          <h2>{selectedCampaign.name}</h2>
          <p className="hero-text">{selectedCampaign.zone} · {selectedCampaign.buyerFacingHomeCount}</p>
        </div>
        <div className="big-next">
          <span>Next step</span>
          <strong>{nextAction(data)}</strong>
        </div>
      </section>

      <details className="panel collapsible-panel" id="campaign-setup" open>
        <summary className="panel-summary">
          <div className="section-title"><div><p className="eyebrow">Campaign setup</p><h3>Campaign facts</h3><p>The standard snapshot for every market before selling the card.</p></div><div className="section-actions"><Badge value="complete" /></div></div>
        </summary>
        <div className="route-big four">
          <SimpleStat label="Market" value={`${selectedCampaign.city}, ${selectedCampaign.state}`} note={selectedCampaign.zone} />
          <SetupRouteStat campaign={selectedCampaign} data={data} />
          <SimpleStat label="Format" value={selectedCampaign.postcardSize} note={selectedCampaign.buyerFacingHomeCount} />
          <SimpleStat label="Standard slot" value={formatMoney(selectedCampaign.standardPrice)} note={`Double: ${formatMoney(selectedCampaign.doublePrice)}`} />
        </div>
      </details>

      <CategoryTakenPanel campaign={selectedCampaign} data={data} />

      <details className="workflow-panel collapsible-panel" open>
        <summary className="panel-summary">
          <div className="section-title compact">
            <div><p className="eyebrow">Campaign workflow</p><h3>Execution checklist</h3></div>
          </div>
        </summary>
        <div className="workflow vertical">
          {fullWorkflowSteps(selectedCampaign, data).map((step) => (
            <StageRow title={step.title} number={step.number} caption={step.caption} status={step.status} href={step.href} key={step.key} />
          ))}
        </div>
      </details>

      <details className="panel collapsible-panel" id="groups" open>
        <summary className="panel-summary">
          <div className="section-title"><div><p className="eyebrow">Warmup</p><h3>Requested → joined → commented → warmed</h3></div><div className="section-actions"><Badge value={data.actionNeededGroups ? "in_progress" : "complete"} /></div></div>
        </summary>
        <div className="route-big five">
          <SimpleStat label="Requested" value={formatNumber(data.requestedGroups)} />
          <SimpleStat label="Joined" value={formatNumber(data.joinedOpenGroups)} />
          <SimpleStat label="Commented" value={formatNumber(data.commentedGroups)} />
          <SimpleStat label="Waiting approval" value={formatNumber(data.waitingApprovalGroups)} />
          <SimpleStat label="Warmed" value={formatNumber(data.warmedGroups)} />
        </div>
        <div className="card-list">
          {data.groups.map((group) => {
            const actions = groupWarmups(group, data.warmups);
            const displayActions = displayWarmupActions(actions);
            const hiddenActionCount = actions.length - displayActions.length;
            const performance = groupPerformanceScore(group, data);
            return (
              <details className="detail-card" key={group.id}>
                <summary>
                  <div><strong>{group.name}</strong><p>{groupStageLabel(group)} · {group.members} members · {group.activitySignal || "activity unknown"} · {performance.label}</p></div>
                  <div className="group-card-actions">
                    <span className="check-freshness">{groupCheckLabel(group)}</span>
                    <a className="card-link" href={group.url} target="_blank" rel="noreferrer">Facebook group ↗</a>
                    <Badge value={groupPrimaryStatus(group)} />
                  </div>
                </summary>
                <div className="detail-body">
                  <div className="operator-row">
                    <div className="operator-next"><span>Next</span><strong>{groupShortNextAction(group)}</strong></div>
                    <div className="operator-next"><span>Group score</span><strong>{performance.score}</strong><p>{performance.leads} leads · {performance.paid} paid · {performance.livePosts} live posts</p></div>
                    <div className="operator-meta"><span>Last action</span><p>{latestWarmupSummary(actions)}</p></div>
                    <a className="open-link" href={group.url} target="_blank">Open group</a>
                  </div>
                  <div className="warmup-strip">
                    {groupPlanSteps(group).filter((step) => step.label !== "Observe group").map((step) => (
                      <div className={`strip-step ${step.done ? "done" : step.active ? "active" : "waiting"}`} key={step.label} title={step.detail}>
                        <span>{step.done ? "✓" : step.active ? "•" : "○"}</span>
                        <b>{step.label.replace(" attempt", "").replace("Confirm ", "")}</b>
                      </div>
                    ))}
                  </div>
                  <details className="more-card-details">
                    <summary>Actions</summary>
                    <div className="more-card-body">
                      {displayActions.length ? <div className="interactions">{displayActions.map((action) => (
                        <div className="interaction" key={action.id}><span>{actionTimeLabel(action.createdAt)}</span><strong>{warmupActionLabel(action)}</strong><p>{displayNote(action.actionText || action.notes)}</p><ActionProofLinks action={action} /></div>
                      ))}{hiddenActionCount > 0 ? <p className="muted-note">Showing latest activity only; {hiddenActionCount} older checks hidden.</p> : null}</div> : <p>No warmup activity recorded for this group yet.</p>}
                    </div>
                  </details>
                </div>
              </details>
            );
          })}
        </div>
      </details>

      <details className="panel collapsible-panel" id="posts" open>
        <summary className="panel-summary">
          <div className="section-title"><div><p className="eyebrow">Posts</p><h3>Post calendar</h3><p>Past and future Facebook group posts with their current status.</p></div><div className="section-actions"><Badge value={data.livePosts ? "in_progress" : data.plannedPosts ? "scheduled" : "pending"} /></div></div>
        </summary>
        <div className="calendar">
          {postsByDay(data.posts).map(([day, posts]) => {
            const recentAttemptAgeMin = latestAttemptAgeMinutes(data.posts);
            const bucket = dateBucket(day);
            return (
              <details className="calendar-day" key={day} open={bucket === "Today"}>
                <summary className="calendar-head">
                  <div className="calendar-date-copy"><strong>{dateLabel(day)}</strong><span>{postDaySummary(posts)}</span></div>
                  <Badge value={bucket.toLowerCase()} />
                </summary>
                <div className="post-list">
                  {posts.map((post) => {
                    const group = groupById.get(post.groupId);
                    const performance = group ? groupPerformanceScore(group, data) : null;
                    return (
                      <details className="post-card" key={post.id}>
                        <summary>
                          <div className="post-time-block"><time>{postTime(post)}</time><span>{postGroupNumberLabel(post)}</span></div>
                          <div className="post-title-block"><strong>{post.groupName}</strong><p>{postStatusDetail(post, group, recentAttemptAgeMin)}</p></div>
                          <div className="post-card-actions">
                            <Badge value={post.status} />
                            {group?.url ? <a className="card-link" href={group.url} target="_blank" rel="noreferrer">Group ↗</a> : null}
                          </div>
                        </summary>
                        <div className="detail-body">
                          <div className="post-info-grid">
                            <div className={`post-status-note ${post.status}`}><span>Status</span><strong>{prettyStatus(post.status)}</strong><p>{postStatusDetail(post, group, recentAttemptAgeMin)}</p></div>
                            <div className="post-status-note"><span>Next</span><strong>{postNextAction(post, group, recentAttemptAgeMin)}</strong><p>{postCheckLabel(post)}{post.nextCheckAt ? ` · ${postNextCheckLabel(post)}` : ""}</p></div>
                            <div className="post-status-note"><span>Group post number</span><strong>{ordinalNumber(post.groupPostNumber) || "Not set"}</strong><p>Running count for this Facebook group across the campaign.</p></div>
                            <div className="post-status-note"><span>Group readiness</span><strong>{groupReadinessLabel(group)}</strong><p>{post.weeklyTarget} · {post.timezone}{performance ? ` · ${performance.label}` : ""}</p></div>
                          </div>
                          {post.status === "rule_violation" ? (
                            <div className="rule-review-box">
                              <div><span>Rule flagged</span><strong>{post.ruleViolationRule || "Specific rule unknown until reviewed."}</strong></div>
                              {post.adminMessageDraft ? <div><span>Admin draft</span><p>{post.adminMessageDraft}</p><small>{post.adminMessageDraftStatus === "needs_review" ? "Needs manual approval before sending." : prettyStatus(post.adminMessageDraftStatus || "needs_review")}</small></div> : null}
                              {post.adminFollowUpAt ? <div><span>Follow-up</span><p>If admins do not reply by {actionTimeLabel(post.adminFollowUpAt)}, draft a visible admin-facing clarification post for manual approval.</p></div> : null}
                            </div>
                          ) : null}
                          <div className="post-link-row">
                            {post.postUrl ? <a className="open-link" href={post.postUrl} target="_blank" rel="noreferrer">Open live post</a> : null}
                            {group?.url ? <a className="open-link" href={group.url} target="_blank" rel="noreferrer">Open Facebook group</a> : null}
                          </div>
                          {displayNote(post.notes) ? <details className="raw-note"><summary>Show raw log notes</summary><p>{displayNote(post.notes)}</p></details> : null}
                          <ProofLinks evidence={post.evidence} empty="No post evidence yet." />
                        </div>
                      </details>
                    );
                  })}
                </div>
              </details>
            );
          })}
          {!data.posts.length ? <div className="empty-state">No posts scheduled yet.</div> : null}
        </div>
      </details>

      <details className="panel collapsible-panel" id="leads" open>
        <summary className="panel-summary">
          <div className="section-title"><div><p className="eyebrow">Lead pipeline</p><h3>Inbound vs outbound leads</h3><p>Inbound leads come from our posts and replies. Outbound prospects are businesses we found and contacted directly.</p></div><div className="section-actions"><Badge value={data.activeLeadRecords.length ? "in_progress" : "pending"} /></div></div>
        </summary>
        <div className="route-big five crm-stats">
          <SimpleStat label="Inbound" value={formatNumber(data.inboundLeads.length)} note="They came to us." />
          <SimpleStat label="Outbound" value={formatNumber(data.outboundLeads.length)} note={`${data.outboundNotContactedLeads} not contacted yet.`} />
          <SimpleStat label="Needs sync" value={formatNumber(data.leadsNeedingSync)} note="Thread not reflected here yet." />
          <SimpleStat label="Waiting reply" value={formatNumber(data.waitingReplyLeads)} note="Messaged, no reply logged." />
          <SimpleStat label="Paid" value={formatNumber(data.paidLeads)} note={`${data.archivedLeads.length} archived.`} />
        </div>
        <div className="lead-view">
          <details className="lead-segment inbound-segment" open>
            <summary className="segment-head">
              <div className="segment-copy"><p className="eyebrow">Inbound</p><h4>From our Facebook posts</h4><span>{formatNumber(data.inboundLeads.length)} {data.inboundLeads.length === 1 ? "lead" : "leads"}</span></div>
              <Badge value="inbound" />
            </summary>
            <div className="card-list">
              {data.inboundLeads.map((lead) => <LeadCard lead={lead} key={lead.id} />)}
              {!data.inboundLeads.length ? <div className="empty-state">No inbound leads yet. These will be people who comment or DM from our campaign posts.</div> : null}
            </div>
          </details>
          <details className="lead-segment outbound-segment" open>
            <summary className="segment-head">
              <div className="segment-copy"><p className="eyebrow">Outbound</p><h4>Found through group scans / outreach</h4><span>{formatNumber(data.outboundLeads.length)} {data.outboundLeads.length === 1 ? "prospect" : "prospects"} · {formatNumber(data.outboundNotContactedLeads)} not contacted</span></div>
              <Badge value="outbound" />
            </summary>
            <div className="card-list">
              {data.outboundLeads.map((lead) => <LeadCard lead={lead} key={lead.id} />)}
              {!data.outboundLeads.length ? <div className="empty-state">No outbound prospects yet. Sourced group leads and LeadMap outreach will appear here.</div> : null}
            </div>
          </details>
          {data.manualLeadRecords.length ? (
            <section className="lead-segment manual-segment">
              <div className="segment-head"><div><p className="eyebrow">Unsorted leads</p><h4>Needs review</h4></div><Badge value="manual" /></div>
              <div className="card-list">{data.manualLeadRecords.map((lead) => <LeadCard lead={lead} key={lead.id} />)}</div>
            </section>
          ) : null}
        </div>
        {data.archivedLeads.length ? (
          <details className="archive-panel">
            <summary><strong>Archived leads</strong><Badge value="archived" /><span>{formatNumber(data.archivedLeads.length)} hidden from active pipeline</span></summary>
            <div className="card-list archive-list">
              {data.archivedLeads.map((lead) => <LeadCard lead={lead} archived key={lead.id} />)}
            </div>
          </details>
        ) : null}
      </details>

      <details className="panel collapsible-panel" id="production" open>
        <summary className="panel-summary">
          <div className="section-title"><div><p className="eyebrow">Production</p><h3>Creative, print, and mailout</h3><p>The campaign is not done when the leads are sold. This keeps the fulfillment finish line visible.</p></div><div className="section-actions"><Badge value={campaignProgress(selectedCampaign, "mailed")} /></div></div>
        </summary>
        <div className="route-big three">
          <SimpleStat label="Ad creative" value={prettyStatus(campaignProgress(selectedCampaign, "creative"))} note="Assets, offer, QR target, advertiser approval." />
          <SimpleStat label="Print" value={prettyStatus(campaignProgress(selectedCampaign, "print"))} note="Final vendor proof and mailing files." />
          <SimpleStat label="Mailed" value={prettyStatus(campaignProgress(selectedCampaign, "mailed"))} note="Mail drop and follow-up tracking." />
        </div>
      </details>
      <script dangerouslySetInnerHTML={{ __html: "setTimeout(() => { if (!document.hidden) location.reload(); }, 60000);" }} />
    </main>
  );
}
