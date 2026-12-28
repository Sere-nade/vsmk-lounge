"use client";

import { useState } from "react";

export const buttonClass =
  "rounded border border-[#6c757d] bg-[#343a40] px-3 py-1.5 text-sm text-white hover:bg-[#1b6ec2] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#343a40]";
export const activeButtonClass = `${buttonClass} !bg-[#1b6ec2]`;

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="lounge-panel min-w-0 space-y-3 p-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function CopyButton({
  text,
  label,
  className = buttonClass,
  disabled,
}: {
  text: () => string;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setStatus("Copied!");
    } catch {
      setStatus("Copying was blocked");
    }
    setTimeout(() => setStatus(null), 1500);
  }
  return (
    <button type="button" className={className} disabled={disabled} onClick={copy}>
      {status ?? label}
    </button>
  );
}
