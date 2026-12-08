"use client";

import type { ModelInfo } from "@/lib/types";

type Props = {
  models: ModelInfo[];
  value: string;
  onChange: (id: string) => void;
};

export default function ModelPicker({ models, value, onChange }: Props) {
  if (!models.length) {
    return (
      <span className="hidden rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500 sm:inline">
        No model configured
      </span>
    );
  }

  const groups = new Map<string, ModelInfo[]>();
  for (const model of models) {
    const list = groups.get(model.providerLabel) ?? [];
    list.push(model);
    groups.set(model.providerLabel, list);
  }

  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label="Model"
      title="Model"
      className="max-w-[46vw] cursor-pointer truncate rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 outline-none transition-colors hover:border-slate-400 focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 md:max-w-none md:text-sm"
    >
      {Array.from(groups.entries()).map(([providerLabel, entries]) => (
        <optgroup key={providerLabel} label={providerLabel}>
          {entries.map((model) => (
            <option key={model.id} value={model.id} disabled={!model.available}>
              {model.label}
              {model.available ? "" : " (no key)"}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
