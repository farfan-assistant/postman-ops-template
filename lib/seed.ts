import type { OpsStore } from "./types";

export const seedStore: OpsStore = {
  campaigns: [
    {
      id: "cmp-sample-shared-postcard",
      name: "Sample Shared Postcard Campaign",
      city: "Sample City",
      state: "ST",
      zone: "Northside homeowner routes",
      status: "selling",
      postcardSize: "6x11",
      buyerFacingHomeCount: "2,500+ homes",
      exactMailpieceCount: 2500,
      avgIncomeClaim: "~$125K avg household income",
      standardPrice: 199,
      doublePrice: 349,
      depositAmount: 0,
      paymentMode: "full_upfront",
      targetSlots: 16,
      soldSlots: 1,
      openSlots: 15,
      categoriesTakenText: "HVAC - Sample HVAC Co - reserved",
      categoriesTaken: [
        {
          id: "cat-sample-hvac",
          category: "HVAC",
          normalizedCategory: "hvac",
          businessName: "Sample HVAC Co",
          package: "Done For You",
          slotEquivalent: 1,
          status: "reserved",
          source: "manual",
          notes: "Demo reserved category for the public clone."
        }
      ],
      progress: {
        routePicked: "complete",
        groupsSourced: "complete",
        groupsJoined: "in_progress",
        warmup: "in_progress",
        posting: "pending",
        leads: "in_progress",
        deposits: "pending",
        creative: "pending",
        print: "pending",
        mailed: "pending"
      },
      postingCadence: "Two posts per approved group per week during local business hours.",
      postingStopCondition: "Pause when the card is sold out or a group flags the post.",
      soldOutDefinition: "16 standard slots or equivalent paid/reserved inventory.",
      postingMode: "manual_review",
      postingNotes: "Demo campaign data only. Replace with a private store before operating live."
    }
  ],
  routes: [
    { id: "route-sample-001", campaignId: "cmp-sample-shared-postcard", zip: "00000", crid: "C001", residentialCount: 520, businessCount: 4, totalCount: 524, mailpieces: 520, medianIncome: 118000, medianAge: 41, selected: true, evidence: [] },
    { id: "route-sample-002", campaignId: "cmp-sample-shared-postcard", zip: "00000", crid: "C002", residentialCount: 610, businessCount: 2, totalCount: 612, mailpieces: 610, medianIncome: 132000, medianAge: 44, selected: true, evidence: [] },
    { id: "route-sample-003", campaignId: "cmp-sample-shared-postcard", zip: "00000", crid: "C003", residentialCount: 475, businessCount: 0, totalCount: 475, mailpieces: 475, medianIncome: 127000, medianAge: 39, selected: true, evidence: [] },
    { id: "route-sample-004", campaignId: "cmp-sample-shared-postcard", zip: "00000", crid: "C004", residentialCount: 895, businessCount: 8, totalCount: 903, mailpieces: 895, medianIncome: 123000, medianAge: 46, selected: true, evidence: [] }
  ],
  groups: [
    { id: "grp-sample-business", campaignId: "cmp-sample-shared-postcard", name: "Sample Local Business Network", url: "https://example.com/sample-local-business-network", members: "5K", activitySignal: "20 posts/day", areaTier: "core", bucket: "business/networking", joinDecision: "join", joinStatus: "joined", warmupStatus: "commented", proofSummary: "Demo row showing a joined local business group with one verified warmup touch.", evidence: [] },
    { id: "grp-sample-community", campaignId: "cmp-sample-shared-postcard", name: "Sample Community Bulletin", url: "https://example.com/sample-community-bulletin", members: "12K", activitySignal: "50 posts/day", areaTier: "core", bucket: "local/community", joinDecision: "join", joinStatus: "joined", warmupStatus: "observed", proofSummary: "Demo row showing a community group that is joined and being watched.", evidence: [] },
    { id: "grp-sample-home", campaignId: "cmp-sample-shared-postcard", name: "Sample Home Services Exchange", url: "https://example.com/sample-home-services-exchange", members: "8K", activitySignal: "15 posts/day", areaTier: "adjacent", bucket: "home-services", joinDecision: "join", joinStatus: "requested", warmupStatus: "not_started", proofSummary: "Demo row showing a pending join request for a home-services-heavy group.", evidence: [] },
    { id: "grp-sample-excluded", campaignId: "cmp-sample-shared-postcard", name: "Sample Off-Topic Marketplace", url: "https://example.com/sample-off-topic-marketplace", members: "30K", activitySignal: "high volume", areaTier: "excluded", bucket: "marketplace", joinDecision: "exclude", joinStatus: "not_joined", warmupStatus: "not_started", proofSummary: "Demo excluded row for audit visibility.", evidence: [] }
  ],
  warmupActions: [
    { id: "warm-sample-001", campaignId: "cmp-sample-shared-postcard", groupId: "grp-sample-business", groupName: "Sample Local Business Network", actionType: "comment", status: "verified", actionText: "Looks great. Always good to see local businesses helping each other.", notes: "Demo warmup action used to show the operating log shape.", createdAt: "2026-06-01T10:00:00-05:00", evidence: [] },
    { id: "warm-sample-002", campaignId: "cmp-sample-shared-postcard", groupId: "grp-sample-community", groupName: "Sample Community Bulletin", actionType: "observe", status: "observed", notes: "Demo observation row before promotional posting starts.", createdAt: "2026-06-01T13:30:00-05:00", evidence: [] }
  ],
  scheduledPosts: [
    { id: "post-sample-001", campaignId: "cmp-sample-shared-postcard", groupId: "grp-sample-business", groupName: "Sample Local Business Network", scheduledAt: "2026-06-03T09:00:00-05:00", timezone: "America/Chicago", slot: "1 of 2", groupPostNumber: 1, weeklyTarget: "2 posts/week", status: "scheduled", copyVariant: "Copy A", notes: "Demo scheduled post row.", evidence: [] },
    { id: "post-sample-002", campaignId: "cmp-sample-shared-postcard", groupId: "grp-sample-community", groupName: "Sample Community Bulletin", scheduledAt: "2026-06-03T13:00:00-05:00", timezone: "America/Chicago", slot: "1 of 2", groupPostNumber: 1, weeklyTarget: "2 posts/week", status: "drafted_not_posted", copyVariant: "Copy A", notes: "Demo composer rehearsal row. No live publish action is wired in this clone.", evidence: [] }
  ],
  leads: [
    {
      id: "lead-sample-001",
      campaignId: "cmp-sample-shared-postcard",
      sourceType: "comment",
      leadDirection: "inbound",
      leadSource: "facebook_post_comment",
      firstTouchBy: "lead",
      personName: "Alex Example",
      businessName: "Sample Dental Studio",
      category: "Dentist",
      stage: "in_conversation",
      packageInterest: "done_for_you",
      estimatedValue: 349,
      proofSummary: "Demo lead interested in category exclusivity for the shared postcard.",
      evidence: [],
      interactions: [
        { id: "int-sample-001", type: "reply", status: "interested", summary: "Asked whether the dentist category is still open.", occurredAt: "2026-06-03T11:00:00-05:00" }
      ]
    },
    {
      id: "lead-sample-002",
      campaignId: "cmp-sample-shared-postcard",
      sourceType: "manual",
      leadDirection: "manual",
      leadSource: "manual",
      firstTouchBy: "unknown",
      businessName: "Sample Roofing Co",
      category: "Roofing",
      stage: "new",
      packageInterest: "unknown",
      proofSummary: "Demo manually added prospect awaiting outreach.",
      evidence: []
    }
  ],
  skillRuns: [
    { id: "run-sample-route", campaignId: "cmp-sample-shared-postcard", skillName: "route-picker", status: "done", summary: "Selected sample homeowner routes totaling 2,500 mailpieces.", startedAt: "2026-06-01", completedAt: "2026-06-01", evidence: [] },
    { id: "run-sample-group-search", campaignId: "cmp-sample-shared-postcard", skillName: "group-search", status: "done", summary: "Produced a sample join list plus one excluded audit row.", startedAt: "2026-06-01", completedAt: "2026-06-01", evidence: [] },
    { id: "run-sample-warmup", campaignId: "cmp-sample-shared-postcard", skillName: "warmup", status: "running", summary: "Tracking demo warmup actions before campaign posting starts.", startedAt: "2026-06-02", evidence: [] },
    { id: "run-sample-posting", campaignId: "cmp-sample-shared-postcard", skillName: "posting", status: "blocked", summary: "Demo posting calendar is ready, but publishing requires manual review in this public clone.", startedAt: "2026-06-02", evidence: [] }
  ]
};
