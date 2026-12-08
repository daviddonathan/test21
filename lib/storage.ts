import { DEFAULT_MODEL_ID } from "./constants";
import type { Conversation, Message, Settings, Theme } from "./types";

export const STORAGE_KEYS = {
  conversations: "openchat.conversations.v1",
  active: "openchat.active.v1",
  settings: "openchat.settings.v1",
} as const;

export const DEFAULT_SYSTEM_PROMPT =
  "You are OpenChat, a helpful and knowledgeable assistant. Be clear and direct. Use Markdown, including fenced code blocks with a language tag, when it helps.";

export const DEFAULT_SETTINGS: Settings = {
  modelId: DEFAULT_MODEL_ID,
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  temperature: 0.7,
  theme: "light",
};

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled: the session keeps working in memory.
  }
}

export function deriveTitle(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return "New chat";
  return line.length > 44 ? `${line.slice(0, 44).trimEnd()}…` : line;
}

export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

function sanitizeMessages(value: unknown): Message[] {
  if (!Array.isArray(value)) return [];
  const messages: Message[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<Message>;
    if (candidate.role !== "user" && candidate.role !== "assistant") continue;
    if (typeof candidate.content !== "string") continue;
    // Drop empty assistant placeholders left behind by an interrupted stream.
    if (candidate.role === "assistant" && !candidate.content.trim()) continue;
    messages.push({
      id: typeof candidate.id === "string" && candidate.id ? candidate.id : newId(),
      role: candidate.role,
      content: candidate.content,
      createdAt: typeof candidate.createdAt === "number" ? candidate.createdAt : Date.now(),
      model: typeof candidate.model === "string" ? candidate.model : undefined,
    });
  }
  return messages;
}

export function sanitizeConversations(value: unknown): Conversation[] {
  if (!Array.isArray(value)) return [];
  const conversations: Conversation[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<Conversation>;
    if (typeof candidate.id !== "string" || !candidate.id) continue;
    const messages = sanitizeMessages(candidate.messages);
    if (!messages.length) continue;
    conversations.push({
      id: candidate.id,
      title: typeof candidate.title === "string" && candidate.title.trim() ? candidate.title : deriveTitle(messages[0].content),
      createdAt: typeof candidate.createdAt === "number" ? candidate.createdAt : Date.now(),
      updatedAt: typeof candidate.updatedAt === "number" ? candidate.updatedAt : Date.now(),
      messages,
    });
  }
  return conversations;
}
