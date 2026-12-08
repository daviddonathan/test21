"use client";

import type { ModelInfo, Settings } from "@/lib/types";
import { CloseIcon } from "./icons";

type Props = {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  models: ModelInfo[];
  onChange: (patch: Partial<Settings>) => void;
};

export default function SettingsPanel({ open, onClose, settings, models, onChange }: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <section className="space-y-2">
            <label htmlFor="settings-model" className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Model
            </label>
            <select
              id="settings-model"
              value={settings.modelId}
              onChange={(event) => onChange({ modelId: event.target.value })}
              disabled={!models.length}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
            >
              {models.length === 0 ? <option value="">No models configured</option> : null}
              {models.map((model) => (
                <option key={model.id} value={model.id} disabled={!model.available}>
                  {model.label} · {model.providerLabel}
                  {model.available ? "" : " (no key)"}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              OpenAI models come from your key&apos;s own model list. Entries marked
              &ldquo;no key&rdquo; are dimmed until that provider&apos;s env var is set in{" "}
              <code className="font-mono">.env.local</code>.
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="settings-system" className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                System prompt
              </label>
              <button
                type="button"
                onClick={() => onChange({ systemPrompt: "" })}
                className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Clear
              </button>
            </div>
            <textarea
              id="settings-system"
              value={settings.systemPrompt}
              onChange={(event) => onChange({ systemPrompt: event.target.value })}
              rows={7}
              placeholder="Instructions sent with every request. Leave empty to send none."
              className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              It is passed to the provider as the system message; nothing is added or rewritten on the way.
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="settings-temperature" className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Temperature
              </label>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {settings.temperature.toFixed(1)}
              </span>
            </div>
            <input
              id="settings-temperature"
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={settings.temperature}
              onChange={(event) => onChange({ temperature: Number(event.target.value) })}
              className="w-full accent-slate-900 dark:accent-slate-200"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              0 is deterministic, 2 is most varied. Anthropic models cap this at 1.
            </p>
          </section>

          <section className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Theme
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["light", "dark"] as const).map((theme) => (
                <button
                  key={theme}
                  type="button"
                  onClick={() => onChange({ theme })}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium capitalize transition-colors ${
                    settings.theme === theme
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                  }`}
                >
                  {theme}
                </button>
              ))}
            </div>
          </section>

          {models.length === 0 ? (
            <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                Add a provider
              </h3>
              <p className="text-xs leading-5 text-amber-900 dark:text-amber-200">
                Create <code className="font-mono">.env.local</code> in the project root with any of
                these, then restart <code className="font-mono">npm run dev</code>:
              </p>
              <pre className="overflow-x-auto rounded bg-white/70 p-2 font-mono text-[11px] leading-5 text-amber-950 dark:bg-slate-900/60 dark:text-amber-100">{`OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GROQ_API_KEY=gsk_...
OPENROUTER_API_KEY=sk-or-...`}</pre>
            </section>
          ) : null}

          <section className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
            <p className="font-medium text-slate-600 dark:text-slate-300">How this works</p>
            <p className="mt-1">
              Settings and conversations are stored in this browser&apos;s localStorage. API keys live
              only on the server and are never sent to the client.
            </p>
          </section>
        </div>

        <div className="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
