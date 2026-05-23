import { NextResponse } from "next/server";
import { upsertBatch } from "../../../../lib/store";
import type { BatchEntity } from "../../../../lib/types";

const allowed = new Set(["campaigns", "routes", "groups", "warmup-actions", "posts", "leads"]);

type Params = { params: Promise<{ entity: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const { entity } = await params;
    if (!allowed.has(entity)) {
      return NextResponse.json({ error: `Unsupported entity: ${entity}` }, { status: 404 });
    }
    const body = await request.json();
    const records = Array.isArray(body) ? body : body.records;
    if (!Array.isArray(records)) {
      return NextResponse.json({ error: "Expected an array or { records: [...] }" }, { status: 400 });
    }
    const result = await upsertBatch(entity as BatchEntity, records);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
