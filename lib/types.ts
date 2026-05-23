export type Evidence = {
  id: string;
  title: string;
  type: "screenshot" | "source" | "document" | "log" | "asset" | "url";
  url: string;
  notes?: string;
  capturedAt?: string;
};

export type Campaign = {
  id: string;
  name: string;
  city: string;
  state: string;
  zone: string;
  status: string;
  postcardSize: string;
  buyerFacingHomeCount: string;
  exactMailpieceCount: number;
  avgIncomeClaim: string;
  standardPrice: number;
  doublePrice: number;
  depositAmount: number;
  paymentMode?: "full_upfront" | "deposit_then_balance";
  standardPaymentLink?: string;
  doublePaymentLink?: string;
  paymentNotes?: string;
  progress: Partial<Record<
    | "routePicked"
    | "groupsSourced"
    | "groupsJoined"
    | "warmup"
    | "posting"
    | "leads"
    | "deposits"
    | "creative"
    | "print"
    | "mailed",
    "complete" | "in_progress" | "blocked" | "pending"
  >>;
  targetSlots?: number;
  soldSlots?: number;
  openSlots?: number;
  categoriesTakenText?: string;
  categoriesTaken?: CategoryReservation[];
  checkout?: {
    categoryLocks?: CategoryReservation[];
    [key: string]: unknown;
  };
  postingCadence?: string;
  postingStopCondition?: string;
  soldOutDefinition?: string;
  postingMode?: string;
  postingNotes?: string;
  lastCronSyncAt?: string;
  updatedAt?: string;
  lastCheckedAt?: string | null;
};

export type CategoryReservation = {
  id: string;
  category: string;
  normalizedCategory?: string;
  businessName?: string;
  package?: string;
  slotEquivalent?: number;
  status?: "manual_taken" | "reserved" | "paid" | "released" | "cancelled";
  source?: "manual" | "stripe" | "payment" | "lead" | "other";
  notes?: string;
  rawText?: string;
  leadId?: string;
  checkoutSessionId?: string;
  lockedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type Route = {
  id: string;
  campaignId: string;
  zip: string;
  crid: string;
  residentialCount: number;
  businessCount: number;
  totalCount: number;
  mailpieces: number;
  medianIncome: number;
  medianAge: number;
  selected: boolean;
  evidence: Evidence[];
};

export type FacebookGroup = {
  id: string;
  campaignId: string;
  name: string;
  url: string;
  members: string;
  activitySignal: string;
  areaTier: string;
  bucket: string;
  joinDecision: "join" | "exclude";
  joinStatus: "not_joined" | "requested" | "joined" | "blocked" | "inaccessible" | "unknown";
  warmupStatus: "not_started" | "warming_up" | "observed" | "commented" | "nice_post_submitted" | "warmed_waiting_approval" | "warmed_up" | "blocked";
  postingStatus?: "active" | "needs_rules_review" | "paused";
  postingPauseReason?: string;
  ruleNotes?: string;
  lastRuleCheckAt?: string | null;
  proofSummary: string;
  lastCheckedAt?: string | null;
  evidence: Evidence[];
};

export type WarmupAction = {
  id: string;
  campaignId: string;
  groupId: string;
  groupName: string;
  actionType: "observe" | "comment" | "nice_post" | "join" | "blocked" | "skipped";
  status: "verified" | "approved" | "visible" | "submitted" | "submitted_unverified" | "pending_approval" | "pending_admin_approval" | "nice_post_submitted" | "post_unverified" | "not_verified" | "checked" | "observed" | "blocked" | "needs_review";
  actionText?: string;
  notes: string;
  createdAt: string;
  evidence: Evidence[];
};

export type ScheduledPost = {
  id: string;
  campaignId: string;
  groupId: string;
  groupName: string;
  scheduledAt: string;
  timezone: string;
  slot: string;
  groupPostNumber?: number;
  weeklyTarget: string;
  status: "scheduled" | "drafted_not_posted" | "pending_approval" | "posted" | "failed" | "declined" | "removed" | "moved_to_pending" | "blocked" | "skipped" | "rule_violation";
  copyVariant: string;
  postUrl?: string;
  attemptedAt?: string | null;
  publishedAt?: string | null;
  lastCheckedAt?: string | null;
  nextCheckAt?: string | null;
  everPublished?: boolean;
  previousStatus?: string | null;
  statusChangedAt?: string | null;
  statusCheckCount?: number;
  ruleViolationRule?: string | null;
  adminMessageDraft?: string | null;
  adminMessageDraftStatus?: "needs_review" | "approved" | "sent" | "not_needed" | null;
  adminFollowUpAt?: string | null;
  notes: string;
  evidence: Evidence[];
};

export type LeadInteraction = {
  id: string;
  type: "found" | "messaged" | "reply" | "seen" | "follow_up" | "payment" | "note" | "sync" | "archive";
  status: string;
  summary: string;
  occurredAt?: string;
  evidence?: Evidence[];
};

export type Lead = {
  id: string;
  campaignId: string;
  sourceType: "group_post" | "comment" | "dm" | "manual";
  leadDirection?: "inbound" | "outbound" | "manual" | "unknown";
  leadSource?: "facebook_group_post" | "facebook_post_comment" | "facebook_dm" | "group_lead_finder" | "leadmap_search" | "manual" | "referral" | "other";
  firstTouchBy?: "lead" | "postman" | "unknown";
  sourceUrl?: string;
  profileUrl?: string;
  messengerUrl?: string;
  phone?: string;
  email?: string;
  personName?: string;
  businessName: string;
  category: string;
  stage: "new" | "contacted" | "in_conversation" | "ready_to_reserve" | "deposit_paid" | "lost" | "archived";
  crmCohort?: "manual_legacy" | "automated";
  archivedAt?: string;
  archivedReason?: string;
  archivedFromStage?: string;
  doNotAutoContact?: boolean;
  packageInterest?: "basic" | "done_for_you" | "unknown";
  nextFollowUp?: string;
  owner?: string;
  estimatedValue?: number;
  proofSummary: string;
  evidence: Evidence[];
  interactions?: LeadInteraction[];
};

export type SkillRun = {
  id: string;
  campaignId: string;
  skillName: string;
  status: "done" | "running" | "blocked" | "failed";
  summary: string;
  startedAt: string;
  completedAt?: string;
  evidence: Evidence[];
};

export type OpsStore = {
  campaigns: Campaign[];
  routes: Route[];
  groups: FacebookGroup[];
  warmupActions: WarmupAction[];
  scheduledPosts: ScheduledPost[];
  leads: Lead[];
  skillRuns: SkillRun[];
};

export type BatchEntity = "routes" | "groups" | "warmup-actions" | "posts" | "leads" | "campaigns";
