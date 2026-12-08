export const dynamic = "force-dynamic";

/** Health check target for Render (render.yaml healthCheckPath). No secrets in the response. */
export function GET(): Response {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
