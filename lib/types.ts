export type Role = "user" | "assistant";

export type Message = {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  model?: string;
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
};

export type Theme = "light" | "dark";

export type Settings = {
  modelId: string;
  systemPrompt: string;
  temperature: number;
  theme: Theme;
};

export type ModelInfo = {
  id: string;
  label: string;
  provider: string;
  providerLabel: string;
  /** False when the provider's API key is not set; the picker shows these dimmed. */
  available: boolean;
};
