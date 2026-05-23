import { NextResponse } from "next/server";
import { importJson } from "../../../../lib/store";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const store = await importJson(body);
    return NextResponse.json({ ok: true, counts: {
      campaigns: store.campaigns.length,
      routes: store.routes.length,
      groups: store.groups.length,
      warmupActions: store.warmupActions.length,
      scheduledPosts: store.scheduledPosts.length,
      leads: store.leads.length,
      skillRuns: store.skillRuns.length
    }});
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
