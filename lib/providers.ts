import type { ModelInfo } from "./types";

export type ProviderId = "openai" | "anthropic" | "groq" | "openrouter" | "custom";

export type ProviderConfig = {
  id: ProviderId;
  label: string;
  /** Env var holding the API key. */
  keyEnv: string;
  /** Optional env var overriding the base URL. */
  baseUrlEnv?: string;
  defaultBaseUrl: string;
  api: "openai" | "anthropic";
  /** False for self-hosted endpoints that may not need a key. */
  requiresKey: boolean;
  models: { model: string; label: string }[];
};

export type CatalogEntry = Omit<ModelInfo, "available"> & {
  providerId: ProviderId;
  model: string;
  keyEnv: string;
  requiresKey: boolean;
  available: boolean;
};

/**
 * The only OpenAI models OpenChat offers. When the key can list models we keep the
 * ones this account actually has; otherwise we fall back to this list.
 */
const OPENAI_PREFERRED_MODELS = [
  { model: "gpt-4o-mini", label: "GPT-4o mini" },
  { model: "gpt-4o", label: "GPT-4o" },
  { model: "o3-mini", label: "o3-mini" },
];

const OPENAI_MODEL_CACHE_MS = 5 * 60_000;
const OPENAI_MODEL_RETRY_MS = 60_000;

let openAiModelsCache: { key: string; at: number; ids: string[] | null } | null = null;

function readEnv(name: string | undefined): string {
  if (!name) return "";
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function customModels(): string[] {
  return (process.env.CUSTOM_MODEL_NAMES ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

export function getProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [
    {
      id: "openai",
      label: "OpenAI",
      keyEnv: "OPENAI_API_KEY",
      baseUrlEnv: "OPENAI_BASE_URL",
      defaultBaseUrl: "https://api.openai.com/v1",
      api: "openai",
      requiresKey: true,
      models: OPENAI_PREFERRED_MODELS.map((model) => ({ ...model })),
    },
    {
      id: "anthropic",
      label: "Anthropic",
      keyEnv: "ANTHROPIC_API_KEY",
      baseUrlEnv: "ANTHROPIC_BASE_URL",
      defaultBaseUrl: "https://api.anthropic.com/v1",
      api: "anthropic",
      requiresKey: true,
      models: [
        { model: "claude-sonnet-4-5", label: "Claude Sonnet 4.5" },
        { model: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
      ],
    },
    {
      id: "groq",
      label: "Groq",
      keyEnv: "GROQ_API_KEY",
      baseUrlEnv: "GROQ_BASE_URL",
      defaultBaseUrl: "https://api.groq.com/openai/v1",
      api: "openai",
      requiresKey: true,
      models: [
        { model: "llama-3.3-70b-versatile", label: "Llama 3.3 70B" },
        { model: "llama-3.1-8b-instant", label: "Llama 3.1 8B" },
      ],
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      keyEnv: "OPENROUTER_API_KEY",
      baseUrlEnv: "OPENROUTER_BASE_URL",
      defaultBaseUrl: "https://openrouter.ai/api/v1",
      api: "openai",
      requiresKey: true,
      models: [
        { model: "openrouter/auto", label: "OpenRouter Auto" },
        { model: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B Instruct" },
        { model: "deepseek/deepseek-chat", label: "DeepSeek Chat" },
      ],
    },
  ];

  if (readEnv("CUSTOM_BASE_URL")) {
    const names = customModels();
    providers.push({
      id: "custom",
      label: "Custom",
      keyEnv: "CUSTOM_API_KEY",
      baseUrlEnv: "CUSTOM_BASE_URL",
      defaultBaseUrl: readEnv("CUSTOM_BASE_URL"),
      api: "openai",
      requiresKey: false,
      models: (names.length ? names : ["default"]).map((name) => ({ model: name, label: name })),
    });
  }

  return providers;
}

export function getProvider(id: string): ProviderConfig | undefined {
  return getProviders().find((provider) => provider.id === id);
}

export function providerBaseUrl(provider: ProviderConfig): string {
  return readEnv(provider.baseUrlEnv) || provider.defaultBaseUrl;
}

export function providerApiKey(provider: ProviderConfig): string {
  return readEnv(provider.keyEnv);
}

export function isProviderConfigured(provider: ProviderConfig): boolean {
  return !provider.requiresKey || providerApiKey(provider).length > 0;
}

/** Every model we know about, without contacting any provider. Used to validate requests. */
export function getModelCatalog(): CatalogEntry[] {
  return getProviders().flatMap(toEntries);
}

function toEntries(provider: ProviderConfig): CatalogEntry[] {
  const available = isProviderConfigured(provider);
  return provider.models.map((entry) => ({
    id: `${provider.id}:${entry.model}`,
    label: entry.label,
    provider: provider.id,
    providerLabel: provider.label,
    providerId: provider.id,
    model: entry.model,
    keyEnv: provider.keyEnv,
    requiresKey: provider.requiresKey,
    available,
  }));
}

async function fetchOpenAiModelIds(apiKey: string, baseUrl: string): Promise<string[] | null> {
  const now = Date.now();
  if (openAiModelsCache && openAiModelsCache.key === apiKey) {
    const maxAge = openAiModelsCache.ids ? OPENAI_MODEL_CACHE_MS : OPENAI_MODEL_RETRY_MS;
    if (now - openAiModelsCache.at < maxAge) return openAiModelsCache.ids;
  }

  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      openAiModelsCache = { key: apiKey, at: now, ids: null };
      return null;
    }

    const payload = (await response.json()) as { data?: { id?: unknown }[] };
    const ids = Array.isArray(payload.data)
      ? payload.data.map((entry) => entry.id).filter((id): id is string => typeof id === "string")
      : [];
    openAiModelsCache = { key: apiKey, at: now, ids };
    return ids;
  } catch {
    // Unreachable / timed out: keep the static list so the picker still works.
    openAiModelsCache = { key: apiKey, at: now, ids: null };
    return null;
  }
}

/**
 * Catalog for the picker. OpenAI's list is narrowed to the models the key can
 * actually reach (from GET /v1/models), falling back to the static list on failure.
 * Every entry carries `available` so missing providers can be shown dimmed.
 */
export async function modelCatalog(): Promise<CatalogEntry[]> {
  const providers = getProviders();

  const openai = providers.find((provider) => provider.id === "openai");
  if (openai) {
    const apiKey = providerApiKey(openai);
    if (apiKey) {
      const reachable = await fetchOpenAiModelIds(apiKey, providerBaseUrl(openai));
      if (reachable && reachable.length) {
        const known = openai.models.filter((entry) => reachable.includes(entry.model));
        if (known.length) openai.models = known;
      }
    }
  }

  return providers.flatMap(toEntries);
}
