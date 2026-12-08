"use client";

import { useMemo, useState } from "react";
import Composer from "./Composer";
import FirstRun from "./FirstRun";
import MessageList from "./MessageList";
import ModelPicker from "./ModelPicker";
import SettingsPanel from "./SettingsPanel";
import Sidebar from "./Sidebar";
import ThemeToggle from "./ThemeToggle";
import { MenuIcon, SettingsIcon } from "./icons";
import { useOpenChat } from "@/lib/useOpenChat";

export default function ChatApp() {
  const chat = useOpenChat();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [continueWithoutKey, setContinueWithoutKey] = useState(false);

  const sortedConversations = useMemo(
    () => [...chat.conversations].sort((a, b) => b.updatedAt - a.updatedAt),
    [chat.conversations],
  );

  const messages = chat.activeConversation?.messages ?? [];
  const hasUsableModel = chat.models.some((model) => model.available);
  const needsSetup = chat.modelsLoaded && !hasUsableModel && !continueWithoutKey;

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar
        conversations={sortedConversations}
        activeId={chat.activeId}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={() => {
          chat.newChat();
          setSidebarOpen(false);
        }}
        onSelect={(id) => {
          chat.selectConversation(id);
          setSidebarOpen(false);
        }}
        onRename={chat.renameConversation}
        onDelete={chat.deleteConversation}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-2 dark:border-slate-800 dark:bg-slate-950 md:px-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open conversations"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 md:hidden"
          >
            <MenuIcon className="h-[18px] w-[18px]" />
          </button>

          <h1 className="min-w-0 flex-1 truncate px-1 text-sm font-medium text-slate-600 dark:text-slate-300">
            {chat.activeConversation?.title ?? "New chat"}
          </h1>

          <ModelPicker
            models={chat.models}
            value={chat.settings.modelId}
            onChange={(modelId) => chat.updateSettings({ modelId })}
          />
          <ThemeToggle theme={chat.settings.theme} onToggle={chat.toggleTheme} />
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <SettingsIcon className="h-[18px] w-[18px]" />
          </button>
        </header>

        {needsSetup ? (
          <FirstRun onContinue={() => setContinueWithoutKey(true)} />
        ) : (
          <>
            <MessageList
              messages={messages}
              models={chat.models}
              streaming={chat.streaming}
              onSend={chat.sendMessage}
              onRegenerate={chat.regenerate}
              onDelete={chat.deleteMessage}
              onEdit={chat.editAndResend}
            />

            <Composer
              onSend={chat.sendMessage}
              onStop={chat.stopGeneration}
              streaming={chat.streaming}
            />
          </>
        )}
      </div>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={chat.settings}
        models={chat.models}
        onChange={chat.updateSettings}
      />
    </div>
  );
}
