import { connection } from "next/server";
import { localSnapshot } from "@/lib/live-data/local-pipeline";
import { NoLiveDataError } from "@/lib/live-data/snapshot";

/**
 * Live air-quality snapshot for the dashboard.
 *
 * - With AEROSCOPE_API_URL set (deployed): proxies `GET /v1/air/live` on the AWS
 *   API, which serves the snapshot the scheduled ingestion Lambda stored in
 *   DynamoDB. The browser never talks to the data providers directly.
 * - Without it (local development): builds the snapshot in this server process
 *   from the same library (lib/live-data/local-pipeline.ts).
 */
export async function GET() {
  await connection();
  const apiUrl = process.env.AEROSCOPE_API_URL?.trim().replace(/\/$/, "");
  const headers = { "cache-control": "no-store" };
  try {
    if (apiUrl) {
      const res = await fetch(`${apiUrl}/v1/air/live`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`AWS live endpoint responded ${res.status}`);
      return new Response(res.body, { status: 200, headers: { ...headers, "content-type": "application/json" } });
    }
    return Response.json(await localSnapshot(), { headers });
  } catch (err) {
    const detail = err instanceof NoLiveDataError ? err.sources : undefined;
    return Response.json({ error: err instanceof Error ? err.message : "Live data unavailable", sources: detail }, { status: 503, headers });
  }
}
