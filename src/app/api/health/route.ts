import { createHealthCheck } from "../../../server/health";

export const dynamic = "force-dynamic";
const health = createHealthCheck();

export async function GET() {
  const status = await health();
  return Response.json(
    { status },
    {
      status: status === "unavailable" ? 503 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
