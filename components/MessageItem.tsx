"use client";

import { useState } from "react";
import { copyText } from "@/lib/clipboard";
import type { Message, ModelInfo } from "@/lib/types";
import Markdown from "./Markdown";
import { CheckIcon, CopyIcon, PencilIcon, RefreshIcon, TrashIcon } from "./icons";

type Props = {
  message: Message;
  models: ModelInfo[];
  streaming: boolean;
  onRegenerate: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, content: string) => void;
};

function ActionButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
    >
      {children}
    </button>
  );
}

export default function MessageItem({
  message,
  models,
  streaming,
  onRegenerate,
  onDelete,
  onEdit,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const isUser = message.role === "user";
  const modelLabel = message.model
    ? models.find((model) => model.id === message.model)?.label ?? message.model.split(":").slice(1).join(":")
    : "";

  const onCopy = async () => {
    const ok = await copyText(message.content);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const saveEdit = () => {
    const value = draft.trim();
    if (!value) return;
    setEditing(false);
    onEdit(message.id, value);
  };

  const actions = (
    <div
      className={`flex items-center gap-0.5 opacity-70 transition-opacity focus-within:opacity-100 group-hover:opacity-100 ${
        isUser ? "justify-end" : ""
      }`}
    >
      <ActionButton label={copied ? "Copied" : "Copy message"} onClick={onCopy}>
        {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
      </ActionButton>
      {isUser ? (
        <ActionButton
          label="Edit and resend"
          onClick={() => {
            setDraft(message.content);
            setEditing(true);
          }}
        >
          <PencilIcon className="h-4 w-4" />
        </ActionButton>
      ) : (
        <ActionButton label="Regenerate" onClick={() => onRegenerate(message.id)}>
          <RefreshIcon className="h-4 w-4" />
        </ActionButton>
      )}
      <ActionButton label="Delete message" onClick={() => onDelete(message.id)}>
        <TrashIcon className="h-4 w-4" />
      </ActionButton>
    </div>
  );

  if (isUser) {
    return (
      <div className="group flex flex-col items-end gap-1">
        {editing ? (
          <div className="w-full rounded-2xl border border-slate-300 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <textarea
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setEditing(false);
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  saveEdit();
                }
              }}
              rows={Math.min(12, Math.max(2, draft.split("\n").length))}
              className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-7 text-slate-900 outline-none dark:text-slate-100"
            />
            <div className="flex justify-end gap-2 p-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                disabled={!draft.trim()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
              >
                Save &amp; resend
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-slate-900 px-4 py-2.5 text-[15px] leading-7 text-white dark:bg-slate-100 dark:text-slate-900">
            {message.content}
          </div>
        )}
        {!editing && actions}
      </div>
    );
  }

  return (
    <div className="group flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
        <span className="text-slate-500 dark:text-slate-400">OpenChat</span>
        {modelLabel ? <span className="truncate">· {modelLabel}</span> : null}
      </div>
      <div className="text-[15px]">
        {message.content ? (
          <Markdown content={message.content} />
        ) : (
          <span className="inline-block h-4 w-2 animate-blink rounded-sm bg-slate-400 align-middle dark:bg-slate-500" />
        )}
        {streaming && message.content ? (
          <span className="ml-0.5 inline-block h-4 w-2 animate-blink rounded-sm bg-slate-400 align-middle dark:bg-slate-500" />
        ) : null}
      </div>
      {actions}
    </div>
  );
}
