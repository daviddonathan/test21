"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_MODEL_ID } from "./constants";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  applyTheme,
  deriveTitle,
  loadJSON,
  newId,
  sanitizeConversations,
  saveJSON,
} from "./storage";
import type { Conversation, Message, ModelInfo, Settings } from "./types";

export function useOpenChat() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [streaming, setStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Restore local state once, on mount (keeps SSR markup stable).
  useEffect(() => {
    const stored = sanitizeConversations(loadJSON<unknown>(STORAGE_KEYS.conversations, []));
    setConversations(stored);

    let active: string | null = null;
    const rawActive = window.localStorage.getItem(STORAGE_KEYS.active);
    if (rawActive === null) {
      active = stored[0]?.id ?? null;
    } else {
      try {
        active = JSON.parse(rawActive) as string | null;
      } catch {
        active = null;
      }
    }
    if (active && !stored.some((conversation) => conversation.id === active)) active = null;
    setActiveId(active);

    const saved = loadJSON<Partial<Settings>>(STORAGE_KEYS.settings, {});
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    setSettings({
      ...DEFAULT_SETTINGS,
      ...saved,
      theme:
        saved.theme === "light" || saved.theme === "dark" ? saved.theme : prefersDark ? "dark" : "light",
    });

    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.conversations, conversations);
  }, [conversations, hydrated]);

  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.active, activeId);
  }, [activeId, hydrated]);

  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.settings, settings);
  }, [settings, hydrated]);

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/models")
      .then((response) => (response.ok ? response.json() : { models: [] }))
      .then((data: { models?: ModelInfo[] }) => {
        if (cancelled) return;
        setModels(Array.isArray(data.models) ? data.models : []);
        setModelsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setModelsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the selected model valid: prefer the stored choice, then gpt-4o-mini,
  // then any provider that has a key. If nothing is configured we keep the
  // default id so the error can name OPENAI_API_KEY.
  useEffect(() => {
    if (!models.length) return;
    setSettings((previous) => {
      const next = chooseModelId(models, previous.modelId);
      return next === previous.modelId ? previous : { ...previous, modelId: next };
    });
  }, [models]);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [conversations, activeId],
  );

  const streamReply = useCallback(async (conversationId: string, history: Message[], modelId: string) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    const assistantId = newId();

    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              updatedAt: Date.now(),
              messages: [
                ...conversation.messages,
                {
                  id: assistantId,
                  role: "assistant",
                  content: "",
                  createdAt: Date.now(),
                  model: modelId,
                },
              ],
            }
          : conversation,
      ),
    );

    const patch = (update: (content: string) => string) => {
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                updatedAt: Date.now(),
                messages: conversation.messages.map((message) =>
                  message.id === assistantId ? { ...message, content: update(message.content) } : message,
                ),
              }
            : conversation,
        ),
      );
    };

    const dropIfEmpty = () => {
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: conversation.messages.filter(
                  (message) => message.id !== assistantId || message.content.trim().length > 0,
                ),
              }
            : conversation,
        ),
      );
    };

    try {
      const { systemPrompt, temperature } = settingsRef.current;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelId,
          systemPrompt,
          temperature,
          messages: history.map((message) => ({ role: message.role, content: message.content })),
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        patch(() => data?.error || `Request failed with status ${response.status}.`);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk) patch((content) => content + chunk);
      }

      patch((content) => (content.trim() ? content : "_(The model returned an empty response.)_"));
    } catch (error) {
      const name = (error as Error)?.name;
      if (name === "AbortError") {
        dropIfEmpty();
      } else {
        const message = (error as Error)?.message || "Network error.";
        patch((content) =>
          content.trim() ? `${content}\n\n---\n_Stopped: ${message}_` : `⚠️ ${message}`,
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || streaming) return;

      const existing = activeId
        ? conversations.find((conversation) => conversation.id === activeId)
        : undefined;
      const userMessage: Message = {
        id: newId(),
        role: "user",
        content,
        createdAt: Date.now(),
      };

      if (!existing) {
        const conversation: Conversation = {
          id: newId(),
          title: deriveTitle(content),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [userMessage],
        };
        setConversations((previous) => [conversation, ...previous]);
        setActiveId(conversation.id);
        await streamReply(conversation.id, [userMessage], settingsRef.current.modelId);
        return;
      }

      const history = [...existing.messages, userMessage];
      const hadUserMessage = existing.messages.some((message) => message.role === "user");

      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === existing.id
            ? {
                ...conversation,
                title: hadUserMessage ? conversation.title : deriveTitle(content),
                messages: history,
                updatedAt: Date.now(),
              }
            : conversation,
        ),
      );
      setActiveId(existing.id);
      await streamReply(existing.id, history, settingsRef.current.modelId);
    },
    [activeId, conversations, streamReply, streaming],
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const regenerate = useCallback(
    async (messageId: string) => {
      if (streaming) return;
      const conversation = conversations.find((candidate) => candidate.id === activeId);
      if (!conversation) return;

      const index = conversation.messages.findIndex((message) => message.id === messageId);
      if (index < 0) return;

      const history = conversation.messages.slice(0, index);
      if (!history.some((message) => message.role === "user")) return;

      setConversations((previous) =>
        previous.map((candidate) =>
          candidate.id === conversation.id
            ? { ...candidate, messages: candidate.messages.slice(0, index), updatedAt: Date.now() }
            : candidate,
        ),
      );
      await streamReply(conversation.id, history, settingsRef.current.modelId);
    },
    [activeId, conversations, streamReply, streaming],
  );

  const editAndResend = useCallback(
    async (messageId: string, newContent: string) => {
      const content = newContent.trim();
      if (!content || streaming) return;
      const conversation = conversations.find((candidate) => candidate.id === activeId);
      if (!conversation) return;

      const index = conversation.messages.findIndex((message) => message.id === messageId);
      if (index < 0) return;
      const target = conversation.messages[index];
      if (target.role !== "user") return;

      const edited: Message = { ...target, content, createdAt: Date.now() };
      const history = [...conversation.messages.slice(0, index), edited];

      setConversations((previous) =>
        previous.map((candidate) =>
          candidate.id === conversation.id
            ? {
                ...candidate,
                messages: [...candidate.messages.slice(0, index), edited],
                updatedAt: Date.now(),
              }
            : candidate,
        ),
      );
      await streamReply(conversation.id, history, settingsRef.current.modelId);
    },
    [activeId, conversations, streamReply, streaming],
  );

  const deleteMessage = useCallback((messageId: string) => {
    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === activeId
          ? {
              ...conversation,
              messages: conversation.messages.filter((message) => message.id !== messageId),
              updatedAt: Date.now(),
            }
          : conversation,
      ),
    );
  }, [activeId]);

  const newChat = useCallback(() => {
    abortRef.current?.abort();
    setActiveId(null);
  }, []);

  const selectConversation = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const renameConversation = useCallback((id: string, title: string) => {
    const nextTitle = title.trim() || "Untitled chat";
    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === id ? { ...conversation, title: nextTitle } : conversation,
      ),
    );
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      const remaining = conversations.filter((conversation) => conversation.id !== id);
      setConversations(remaining);
      if (activeId === id) {
        abortRef.current?.abort();
        setActiveId(remaining[0]?.id ?? null);
      }
    },
    [activeId, conversations],
  );

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((previous) => ({
      ...previous,
      theme: previous.theme === "dark" ? "light" : "dark",
    }));
  }, []);

  return {
    conversations,
    activeId,
    activeConversation,
    settings,
    models,
    modelsLoaded,
    streaming,
    hydrated,
    sendMessage,
    stopGeneration,
    regenerate,
    editAndResend,
    deleteMessage,
    newChat,
    selectConversation,
    renameConversation,
    deleteConversation,
    updateSettings,
    toggleTheme,
  };
}

function chooseModelId(models: ModelInfo[], current: string): string {
  if (models.some((model) => model.id === current && model.available)) return current;

  const preferred = models.find((model) => model.id === DEFAULT_MODEL_ID && model.available);
  if (preferred) return preferred.id;

  const anyAvailable = models.find((model) => model.available);
  if (anyAvailable) return anyAvailable.id;

  return current || DEFAULT_MODEL_ID;
}

export type OpenChat = ReturnType<typeof useOpenChat>;
