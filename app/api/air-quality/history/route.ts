import { connection } from "next/server";
import { localHistory } from "@/lib/live-data/local-pipeline";

/**
 * Recorded history (last 24 h) for the timeline: from the AWS pipeline's
 * DynamoDB records when deployed, else what this server has recorded since it started.
 */
export async function GET() {
  await connection();
  const apiUrl = process.env.AEROSCOPE_API_URL?.trim().replace(/\/$/, "");
  const headers = { "cache-control": "no-store" };
  try {
    if (apiUrl) {
      const res = await fetch(`${apiUrl}/v1/air/history?hours=24`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`AWS history endpoint responded ${res.status}`);
      return new Response(res.body, { status: 200, headers: { ...headers, "content-type": "application/json" } });
    }
    return Response.json({ points: localHistory() }, { headers });
  } catch (err) {
    return Response.json({ points: [], error: err instanceof Error ? err.message : "History unavailable" }, { status: 200, headers });
  }
}
