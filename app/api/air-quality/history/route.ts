import { connection } from "next/server";
import { cityFromParam } from "@/lib/cities/registry";
import { localHistory } from "@/lib/live-data/local-pipeline";

/**
 * Recorded history (last 24 h) for the timeline: from the AWS pipeline's
 * DynamoDB records when deployed, else what this server has recorded since it
 * started. `?city=mumbai` selects the city (default Delhi).
 */
export async function GET(request: Request) {
  await connection();
  const headers = { "cache-control": "no-store" };
  const city = cityFromParam(new URL(request.url).searchParams.get("city"));
  if (!city) return Response.json({ points: [], error: "Unknown city" }, { status: 400, headers });
  const apiUrl = process.env.AEROSCOPE_API_URL?.trim().replace(/\/$/, "");
  try {
    if (apiUrl) {
      const res = await fetch(`${apiUrl}/v1/air/history?hours=24&city=${city}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`AWS history endpoint responded ${res.status}`);
      return new Response(res.body, { status: 200, headers: { ...headers, "content-type": "application/json" } });
    }
    return Response.json({ points: localHistory(city) }, { headers });
  } catch (err) {
    return Response.json({ points: [], error: err instanceof Error ? err.message : "History unavailable" }, { status: 200, headers });
  }
}
