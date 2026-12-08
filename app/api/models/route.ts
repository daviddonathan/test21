import { DEFAULT_MODEL_ID } from "@/lib/constants";
import { modelCatalog } from "@/lib/providers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const catalog = await modelCatalog();

  const models = catalog.map(({ id, label, provider, providerLabel, available }) => ({
    id,
    label,
    provider,
    providerLabel,
    available,
  }));

  return Response.json(
    {
      models,
      configured: models.some((model) => model.available),
      defaultModelId: DEFAULT_MODEL_ID,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
