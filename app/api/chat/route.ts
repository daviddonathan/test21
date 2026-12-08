import { getModelCatalog, getProvider, providerApiKey, providerBaseUrl } from "@/lib/providers";
import { createProviderStream, type UpstreamMessage } from "@/lib/upstream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sanitizeMessages(value: unknown): UpstreamMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: UpstreamMessage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { role?: unknown; content?: unknown };
    if (candidate.role !== "user" && candidate.role !== "assistant") continue;
    if (typeof candidate.content !== "string" || !candidate.content.trim()) continue;
    messages.push({ role: candidate.role, content: candidate.content });
  }
  return messages;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const payload = (body ?? {}) as {
    model?: unknown;
    systemPrompt?: unknown;
    temperature?: unknown;
    messages?: unknown;
  };

  const modelId = typeof payload.model === "string" ? payload.model : "";
  const entry = getModelCatalog().find((candidate) => candidate.id === modelId);
  if (!entry) {
    return Response.json({ error: "Unknown model. Pick one in the header." }, { status: 400 });
  }

  const provider = getProvider(entry.providerId);
  if (!provider) {
    return Response.json({ error: "Unknown provider." }, { status: 400 });
  }

  const apiKey = providerApiKey(provider);
  if (entry.requiresKey && !apiKey) {
    return Response.json(
      {
        error: `No API key for ${provider.label}. Add ${entry.keyEnv} to .env.local (or this deployment's environment variables), then restart.`,
      },
      { status: 400 },
    );
  }

  const messages = sanitizeMessages(payload.messages);
  if (!messages.length) {
    return Response.json({ error: "There is no message to send." }, { status: 400 });
  }

  const systemPrompt =
    typeof payload.systemPrompt === "string" ? payload.systemPrompt.slice(0, 20000) : "";
  const temperature =
    typeof payload.temperature === "number" && Number.isFinite(payload.temperature)
      ? clamp(payload.temperature, 0, 2)
      : 0.7;

  const result = await createProviderStream({
    provider,
    model: entry.model,
    apiKey,
    baseUrl: providerBaseUrl(provider),
    messages,
    systemPrompt,
    temperature,
    signal: request.signal,
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status === 499 ? 499 : result.status });
  }

  return new Response(result.stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
