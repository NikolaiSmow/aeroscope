"use client";

import { useFlightStore } from "@/lib/store";

const LABELS: Record<string, { text: string; dotColor: string }> = {
  idle: { text: "Idle", dotColor: "oklch(0.58 0.025 250)" },
  connecting: { text: "Connecting", dotColor: "var(--warning)" },
  live: { text: "Live", dotColor: "var(--signal)" },
  "rate-limited": { text: "Rate limited", dotColor: "var(--warning)" },
  error: { text: "Error", dotColor: "oklch(0.63 0.22 28)" },
};

export function StatusBar() {
  const status = useFlightStore((s) => s.connectionStatus);
  const count = useFlightStore((s) => s.aircraft.length);
  const lastUpdate = useFlightStore((s) => s.lastUpdate);
  const meta = LABELS[status];

  return (
    <div className="overlay-surface flex h-14 w-full items-center gap-3 rounded-xl px-4 text-sm sm:w-auto">
      <span
        className="inline-block h-2.5 w-2.5 rounded-full"
        style={{
          backgroundColor: meta.dotColor,
          boxShadow: status === "live" ? `0 0 0 4px oklch(0.67 0.17 154 / 0.14), 0 0 8px ${meta.dotColor}` : undefined,
        }}
      />
      <span className="font-bold" style={{ color: status === "live" ? "var(--signal)" : "var(--text-secondary)" }}>{meta.text}</span>
      <span style={{ color: "var(--border)" }}>·</span>
      <span>
        <span className="font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>{count.toLocaleString()}</span>
        <span style={{ color: "var(--text-secondary)" }}> aircraft</span>
      </span>
      {lastUpdate && (
        <>
          <span style={{ color: "var(--border)" }}>·</span>
          <span className="font-medium tabular-nums" style={{ color: "var(--text-tertiary)" }}>
            {new Date(lastUpdate * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
        </>
      )}
    </div>
  );
}
