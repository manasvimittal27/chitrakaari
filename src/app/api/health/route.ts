/** Liveness probe. Static and dependency-free on purpose. */
export function GET() {
  return Response.json({ ok: true, service: "chitrakaari" });
}
