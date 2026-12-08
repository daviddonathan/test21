"use client";

import { useEffect, useRef } from "react";
import type { Message, ModelInfo } from "@/lib/types";
import MessageItem from "./MessageItem";
import { ChatIcon } from "./icons";

type Props = {
  messages: Message[];
  models: ModelInfo[];
  streaming: boolean;
  onSend: (text: string) => void;
  onRegenerate: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, content: string) => void;
};

const SUGGESTIONS = [
  "Explain how HTTP streaming works in a Next.js route handler",
  "Write a Python script that renames photos by capture date",
  "Draft a friendly follow-up email after a job interview",
];

export default function MessageList({
  messages,
  models,
  streaming,
  onSend,
  onRegenerate,
  onDelete,
  onEdit,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || !stickToBottom.current) return;
    element.scrollTop = element.scrollHeight;
  }, [messages, streaming]);

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    stickToBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 120;
  };

  return (
    <div ref={containerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
        {messages.length === 0 ? (
          <div className="flex min-h-[55vh] flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <ChatIcon className="h-6 w-6" />
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">OpenChat</h2>
            <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Ask anything. No account, no limits, no filters of ours — replies come straight from
              the model you pick in the header.
            </p>
            <div className="mt-6 flex w-full max-w-lg flex-col gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => onSend(suggestion)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {messages.map((message, index) => (
              <MessageItem
                key={message.id}
                message={message}
                models={models}
                streaming={streaming && index === messages.length - 1 && message.role === "assistant"}
                onRegenerate={onRegenerate}
                onDelete={onDelete}
                onEdit={onEdit}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
