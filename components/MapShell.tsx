"use client";

import dynamic from "next/dynamic";
import { QueryProvider } from "@/components/QueryProvider";
import { SearchBar } from "@/components/SearchBar";
import { StatusBar } from "@/components/StatusBar";
import { AircraftPanel } from "@/components/AircraftPanel";
import { FlightStream } from "@/components/FlightStream";

const FlightMap = dynamic(() => import("@/components/FlightMap").then((m) => m.FlightMap), {
  ssr: false,
  loading: () => (
    <div
      className="h-full w-full"
      style={{ background: "linear-gradient(135deg, var(--background), oklch(0.88 0.045 220))" }}
    />
  ),
});

export function MapShell() {
  return (
    <QueryProvider>
      <main className="relative h-dvh w-screen overflow-hidden" style={{ background: "var(--background)", color: "var(--foreground)" }}>
        <FlightMap />
        <FlightStream />
        <AircraftPanel />

        <header className="pointer-events-none absolute left-0 top-0 z-10 flex w-full flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
            <div className="overlay-surface flex h-14 w-full shrink-0 items-center gap-2.5 rounded-xl px-3 sm:w-auto">
              <AeroScopeMark />
              <div>
                <h1 className="text-[15px] font-bold leading-tight tracking-normal" style={{ color: "var(--text-primary)" }}>AeroScope</h1>
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-tertiary)" }}>
                  Flight intelligence
                </p>
              </div>
            </div>
            <SearchBar />
          </div>
          <div className="pointer-events-auto sm:mr-[3.25rem]">
            <StatusBar />
          </div>
        </header>
      </main>
    </QueryProvider>
  );
}

function AeroScopeMark() {
  return (
    <svg
      aria-hidden="true"
      className="h-9 w-9 shrink-0"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="64" height="64" rx="15" fill="oklch(0.20 0.065 260)" />
      <path
        d="M32 9a23 23 0 1 1 0 46 23 23 0 0 1 0-46Z"
        stroke="oklch(0.96 0.02 220 / 0.28)"
        strokeWidth="2"
      />
      <path d="M32 8v8M32 48v8M8 32h8M48 32h8" stroke="oklch(0.96 0.02 220 / 0.36)" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 45 45 20" stroke="oklch(0.84 0.14 195)" strokeWidth="1.4" strokeLinecap="round" opacity=".34" />
      <path d="M32 32 50 16" stroke="url(#aeroscope-gradient)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M43.6 18.9 53.7 13.4 49.2 24.1l-2.4-4-4.4-.3Z" fill="url(#aeroscope-gradient)" />
      <circle cx="32" cy="32" r="3.2" fill="oklch(0.20 0.065 260)" stroke="oklch(0.82 0.14 160)" strokeWidth="2" />
      <defs>
        <linearGradient
          id="aeroscope-gradient"
          x1="10"
          y1="8"
          x2="54"
          y2="56"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="oklch(0.80 0.14 195)" />
          <stop offset=".52" stopColor="oklch(0.72 0.18 155)" />
          <stop offset="1" stopColor="oklch(0.96 0.005 250)" />
        </linearGradient>
      </defs>
    </svg>
  );
}
