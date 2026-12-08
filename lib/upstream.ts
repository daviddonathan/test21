import type { ProviderConfig } from "./providers";
import type { Role } from "./types";

export type UpstreamMessage = { role: Role; content: string };

export type StreamOptions = {
  provider: ProviderConfig;
  model: string;
  apiKey: string;
  baseUrl: string;
  messages: UpstreamMessage[];
  systemPrompt: string;
  temperature: number;
  signal: AbortSignal;
};

export type StreamResult =
  | { ok: true; stream: ReadableStream<Uint8Array> }
  | { ok: false; status: number; error: string };

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readErrorDetail(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed?.error === "string") return parsed.error;
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.message) return parsed.message;
  } catch {
    // Plain-text error body.
  }
  return raw;
}

async function describeFailure(response: Response, provider: ProviderConfig): Promise<string> {
  const raw = await response.text().catch(() => "");
  const detail = readErrorDetail(raw).trim().slice(0, 600);
  const status = response.status;

  if (status === 401 || status === 403) {
    return `${provider.label} rejected the API key (${status}). Check ${provider.keyEnv} in .env.local — it may be wrong, revoked, or belong to another account.`;
  }

  if (status === 429) {
    return detail
      ? `Rate limited by ${provider.label}: ${detail}`
      : `Rate limited by ${provider.label} (429). Wait a moment and try again.`;
  }

  if (status === 404) {
    return detail
      ? `${provider.label} could not find that model (404): ${detail}`
      : `${provider.label} could not find that model (404).`;
  }

  return detail
    ? `${provider.label} error ${status}: ${detail}`
    : `${provider.label} returned HTTP ${status}.`;
}

/** OpenAI reasoning models (o1/o3/o4) take no temperature and use a developer message. */
function isReasoningModel(model: string): boolean {
  return /^o\d/.test(model);
}

/** Turns an SSE byte stream into a plain UTF-8 text stream of reply deltas. */
function sseToText(
  source: ReadableStream<Uint8Array>,
  extract: (json: Record<string, unknown>) => string | null,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = source.getReader();
      let buffer = "";

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          for (;;) {
            const newline = buffer.indexOf("\n");
            if (newline === -1) break;
            const line = buffer.slice(0, newline).replace(/\r$/, "");
            buffer = buffer.slice(newline + 1);

            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (!data || data === "[DONE]") continue;

            let json: Record<string, unknown>;
            try {
              json = JSON.parse(data) as Record<string, unknown>;
            } catch {
              continue;
            }

            const text = extract(json);
            if (text) controller.enqueue(encoder.encode(text));
          }
        }
        controller.close();
      } catch (error) {
        try {
          controller.error(error);
        } catch {
          // Stream already closed by the client.
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // Ignore.
        }
      }
    },
    cancel(reason) {
      source.cancel(reason).catch(() => {});
    },
  });
}

function openAiDelta(json: Record<string, unknown>): string | null {
  const error = json.error as { message?: string } | undefined;
  if (error?.message) throw new Error(error.message);

  const choices = json.choices as
    | { delta?: { content?: unknown }; message?: { content?: unknown } }[]
    | undefined;
  const choice = choices?.[0];
  const delta = choice?.delta?.content ?? choice?.message?.content;
  return typeof delta === "string" && delta ? delta : null;
}

function anthropicDelta(json: Record<string, unknown>): string | null {
  const type = json.type;
  if (type === "error") {
    const error = json.error as { message?: string } | undefined;
    throw new Error(error?.message ?? "Anthropic stream error.");
  }
  if (type !== "content_block_delta") return null;
  const delta = json.delta as { type?: string; text?: unknown } | undefined;
  if (delta?.type !== "text_delta") return null;
  return typeof delta.text === "string" && delta.text ? delta.text : null;
}

async function streamOpenAiCompatible(options: StreamOptions): Promise<StreamResult> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;

  const reasoning = isReasoningModel(options.model);
  const messages: { role: string; content: string }[] = options.systemPrompt.trim()
    ? [
        { role: reasoning ? "developer" : "system", content: options.systemPrompt },
        ...options.messages,
      ]
    : options.messages;

  const payload: Record<string, unknown> = { model: options.model, messages, stream: true };
  // o-series models reject temperature; they always run at the default.
  if (!reasoning) payload.temperature = options.temperature;

  const response = await fetch(joinUrl(options.baseUrl, "/chat/completions"), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: options.signal,
    cache: "no-store",
  });

  if (!response.ok || !response.body) {
    return { ok: false, status: 502, error: await describeFailure(response, options.provider) };
  }

  return { ok: true, stream: sseToText(response.body, openAiDelta) };
}

/** Anthropic needs alternating turns that start and end with the user. */
function anthropicMessages(messages: UpstreamMessage[]): UpstreamMessage[] {
  const cleaned: UpstreamMessage[] = [];

  for (const message of messages) {
    if (!message.content.trim()) continue;
    const previous = cleaned[cleaned.length - 1];
    if (previous && previous.role === message.role) {
      previous.content = `${previous.content}\n\n${message.content}`;
    } else {
      cleaned.push({ ...message });
    }
  }

  while (cleaned.length && cleaned[0].role === "assistant") cleaned.shift();
  while (cleaned.length && cleaned[cleaned.length - 1].role === "assistant") cleaned.pop();
  return cleaned;
}

async function streamAnthropic(options: StreamOptions): Promise<StreamResult> {
  const messages = anthropicMessages(options.messages);
  if (!messages.length) {
    return { ok: false, status: 400, error: "There is no user message to send." };
  }

  const maxTokens = Number(process.env.OPENCHAT_MAX_TOKENS);
  const payload = {
    model: options.model,
    max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.floor(maxTokens) : 4096,
    temperature: clamp(options.temperature, 0, 1),
    stream: true,
    messages,
    ...(options.systemPrompt.trim() ? { system: options.systemPrompt } : {}),
  };

  const response = await fetch(joinUrl(options.baseUrl, "/messages"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(payload),
    signal: options.signal,
    cache: "no-store",
  });

  if (!response.ok || !response.body) {
    return { ok: false, status: 502, error: await describeFailure(response, options.provider) };
  }

  return { ok: true, stream: sseToText(response.body, anthropicDelta) };
}

export async function createProviderStream(options: StreamOptions): Promise<StreamResult> {
  try {
    return options.provider.api === "anthropic"
      ? await streamAnthropic(options)
      : await streamOpenAiCompatible(options);
  } catch (error) {
    if ((error as Error)?.name === "AbortError") {
      return { ok: false, status: 499, error: "Request cancelled." };
    }
    return {
      ok: false,
      status: 502,
      error: `Could not reach ${options.provider.label}: ${(error as Error)?.message ?? "unknown error"}`,
    };
  }
}
