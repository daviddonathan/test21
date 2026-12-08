"use client";

import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { getDesktopBridge } from "@/lib/desktop";
import { ChatIcon, CheckIcon, CopyIcon } from "./icons";

type Props = {
  onContinue: () => void;
};

const KEY_URL = "https://platform.openai.com/api-keys";

export default function FirstRun({ onContinue }: Props) {
  const bridge = getDesktopBridge();
  const [keyPath, setKeyPath] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"open" | "restart" | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    bridge
      .keyFilePath()
      .then((value) => {
        if (!cancelled) setKeyPath(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  const openKeyFile = async () => {
    if (!bridge) return;
    setBusy("open");
    setStatus("");
    try {
      const result = await bridge.openKeyFile();
      setStatus(
        result.ok
          ? "Key file opened. Paste your key, save, then restart OpenChat."
          : `Could not launch an editor. The file is at ${result.path}`,
      );
    } catch {
      setStatus("Could not open the key file.");
    } finally {
      setBusy(null);
    }
  };

  // On failure the main process reloads the window itself when the server is up.
  const restart = async () => {
    if (!bridge) {
      window.location.reload();
      return;
    }
    setBusy("restart");
    setStatus("");
    try {
      const result = await bridge.restartServer();
      if (!result.ok) setStatus(result.error ?? "Restart failed.");
    } catch {
      setStatus("Restart failed.");
    } finally {
      setBusy(null);
    }
  };

  const copyPath = async () => {
    const ok = await copyText(keyPath);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-1 items-start justify-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
          <ChatIcon className="h-6 w-6" />
        </div>

        <h2 className="text-2xl font-semibold tracking-tight">Add a model provider</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          OpenChat talks to OpenAI directly. Your API key stays on this machine, is read only by the
          local server, and is never sent to the interface or bundled into the app.
        </p>

        {bridge ? (
          <div className="mt-6 space-y-4">
            <ol className="space-y-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  1
                </span>
                <span>
                  Click <strong>Set API key…</strong> to open{" "}
                  <code className="break-all font-mono text-[12px]">.env.local</code> in your editor.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  2
                </span>
                <span>
                  Paste <code className="font-mono text-[12px]">OPENAI_API_KEY=sk-...</code> and
                  save the file.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  3
                </span>
                <span>
                  Click <strong>Restart OpenChat</strong> so the local server picks up the key.
                </span>
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openKeyFile}
                disabled={busy !== null}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
              >
                {busy === "open" ? "Opening…" : "Set API key…"}
              </button>
              <button
                type="button"
                onClick={restart}
                disabled={busy !== null}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {busy === "restart" ? "Restarting…" : "Restart OpenChat"}
              </button>
            </div>

            {keyPath ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                <code className="min-w-0 flex-1 break-all font-mono text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                  {keyPath}
                </code>
                <button
                  type="button"
                  onClick={copyPath}
                  title="Copy key file path"
                  aria-label="Copy key file path"
                  className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
                </button>
              </div>
            ) : null}

            {status ? (
              <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">{status}</p>
            ) : null}
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <p className="text-sm leading-6 text-slate-700 dark:text-slate-200">
              Create <code className="font-mono text-[12px]">.env.local</code> in the project root
              with your key, then restart <code className="font-mono text-[12px]">npm run dev</code>.
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-6 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">{`OPENAI_API_KEY=sk-...`}</pre>
            <button
              type="button"
              onClick={restart}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
            >
              Reload page
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
          <a
            href={KEY_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="text-blue-600 underline underline-offset-2 hover:text-blue-500 dark:text-blue-400"
          >
            Get an OpenAI API key
          </a>
          <button
            type="button"
            onClick={onContinue}
            className="underline underline-offset-2 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Continue without a key
          </button>
        </div>
      </div>
    </div>
  );
}
