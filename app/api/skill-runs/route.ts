import { NextResponse } from "next/server";
import { appendSkillRun } from "../../../lib/store";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body?.id || !body?.campaignId || !body?.skillName) {
      return NextResponse.json({ error: "id, campaignId, and skillName are required" }, { status: 400 });
    }
    const saved = await appendSkillRun(body);
    return NextResponse.json({ ok: true, skillRun: saved });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
