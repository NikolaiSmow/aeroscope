"use client";

import { useQuery } from "@tanstack/react-query";
import { Database, Plane, X } from "lucide-react";
import { useState } from "react";
import { useFlightStore } from "@/lib/store";
import type { AircraftMetadata, FlightRoute } from "@/lib/aerodatabox";
import type { Aircraft } from "@/lib/opensky";

const CLIENT_METADATA_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CLIENT_ROUTE_TTL_MS = 12 * 60 * 60 * 1000;
const QUERY_CACHE_TTL_MS = 24 * 24 * 60 * 60 * 1000;
const ENRICHMENT_REQUEST_GAP_MS = 1_100;
const metadataCacheKey = (icao24: string) => `ft:aircraft:v3:${icao24.toLowerCase()}`;
const routeCacheKey = (icao24: string, callsign?: string | null) =>
  `ft:route:v2:${(callsign || icao24).toLowerCase()}`;

type MetadataErrorResponse = {
  error?: string;
};

async function fetchMetadata(icao24: string): Promise<AircraftMetadata | null> {
  const key = metadataCacheKey(icao24);
  const cached = window.localStorage.getItem(key);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as { at: number; data: AircraftMetadata | null };
      if (Date.now() - parsed.at < CLIENT_METADATA_TTL_MS) return parsed.data;
    } catch {
      window.localStorage.removeItem(key);
    }
  }

  const res = await fetch(`/api/aircraft/${icao24}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as MetadataErrorResponse | null;
    throw new Error(body?.error ?? "Unable to load aircraft details");
  }
  const data = (await res.json()) as AircraftMetadata | null;
  if (data?.registration || data?.model) {
    window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } else {
    window.localStorage.removeItem(key);
  }
  return data;
}

async function fetchRoute(aircraft: Aircraft): Promise<FlightRoute | null> {
  const key = routeCacheKey(aircraft.icao24, aircraft.callsign);
  const cached = window.localStorage.getItem(key);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as { at: number; data: FlightRoute | null };
      if (Date.now() - parsed.at < CLIENT_ROUTE_TTL_MS) return parsed.data;
    } catch {
      window.localStorage.removeItem(key);
    }
  }

  const params = aircraft.callsign ? `?callsign=${encodeURIComponent(aircraft.callsign)}` : "";
  const res = await fetch(`/api/flight-route/${aircraft.icao24}${params}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as MetadataErrorResponse | null;
    throw new Error(body?.error ?? "Unable to load route");
  }
  const data = (await res.json()) as FlightRoute | null;
  if (data?.departure && data?.arrival) {
    window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } else {
    window.localStorage.removeItem(key);
  }
  return data;
}

/* ── Formatting helpers ── */

function metersToFeet(m: number | null): number | null {
  return m === null ? null : Math.round(m * 3.28084);
}

function mpsToKnots(v: number | null): number | null {
  return v === null ? null : Math.round(v * 1.94384);
}

function verticalRateFpm(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Math.round(v * 196.85);
}

function formatUtcTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function parseAeroDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDurationShort(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
  return `${minutes}m`;
}

function routeTimeLabel(label: "Departed" | "Lands", value: string | null): string | null {
  const date = parseAeroDate(value);
  if (!date) return null;
  const diff = date.getTime() - Date.now();
  if (label === "Departed") {
    return diff <= 0 ? `Departed ${formatDurationShort(Math.abs(diff))} ago` : `Departs in ${formatDurationShort(diff)}`;
  }
  return diff <= 0 ? `Landed ${formatDurationShort(Math.abs(diff))} ago` : `Lands in ${formatDurationShort(diff)}`;
}

function formatDistance(nm: number | null, km: number | null): string | null {
  if (nm === null && km === null) return null;
  if (nm !== null) return `${Math.round(nm).toLocaleString()} nm`;
  return `${Math.round(km ?? 0).toLocaleString()} km`;
}

function haversineNm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const radiusNm = 3440.065;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const deltaLat = toRad(to.latitude - from.latitude);
  const deltaLon = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return radiusNm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function routeProgress(route: FlightRoute | null | undefined, selected: Aircraft | null): number | null {
  if (!route || !selected) return null;
  const totalNm =
    route.distanceNm ??
    haversineNm(route.departure, route.arrival);
  if (!totalNm) return null;
  const remainingNm = haversineNm(selected, route.arrival);
  return Math.max(0, Math.min(100, Math.round(((totalNm - remainingNm) / totalNm) * 100)));
}

function airportCode(airport: FlightRoute["departure"]): string {
  return airport.iata ?? airport.icao ?? airport.name;
}

function airportName(airport: FlightRoute["departure"]): string {
  return airport.municipalityName ?? airport.name;
}

/* ── Sub-components ── */

function Metric({ label, value, unit, span }: { label: string; value: string | number | null; unit?: string; span?: boolean }) {
  if (value === null) return null;
  return (
    <div className={span ? "col-span-2 border-[var(--border-subtle)] p-4" : "min-h-[82px] border-r border-b border-[var(--border-subtle)] p-4"}>
      <div className="text-[13px] font-medium tracking-normal" style={{ color: "var(--text-secondary)" }}>
        {label}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-[22px] font-bold tabular-nums leading-none tracking-normal" style={{ color: "var(--text-primary)" }}>
          {typeof value === "number" ? value.toLocaleString() : value}
        </span>
        {unit && (
          <span className="text-[13px] font-semibold" style={{ color: "var(--text-secondary)" }}>{unit}</span>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 px-4 text-[14px]" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
      <span className="font-medium" style={{ color: "var(--text-secondary)" }}>{label}</span>
      <span className="font-semibold text-right tabular-nums" style={{ color: "var(--text-primary)" }}>{value}</span>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2.5 mt-5 text-[11px] font-bold uppercase tracking-[0.12em] first:mt-0" style={{ color: "var(--text-tertiary)" }}>
      {children}
    </div>
  );
}

function RouteProgressWidget({
  route,
  progress,
}: {
  route: FlightRoute;
  progress: number;
}) {
  const departureTime = route.departureRevisedUtc ?? route.departureScheduledUtc;
  const arrivalTime = route.arrivalRevisedUtc ?? route.arrivalScheduledUtc;
  const markerPosition = Math.max(12, Math.min(88, progress));

  return (
    <div className="hairline-panel rounded-xl p-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        <div className="min-w-0">
          <div className="truncate text-2xl font-bold leading-none tracking-normal" style={{ color: "var(--text-primary)" }}>{airportCode(route.departure)}</div>
          <div className="mt-1.5 truncate text-[11px] font-semibold" style={{ color: "var(--text-tertiary)" }}>
            {airportName(route.departure)}
          </div>
        </div>
        <div
          className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-full"
          style={{ background: "var(--accent-dim)", color: "var(--accent-strong)" }}
        >
          <Plane size={18} fill="currentColor" strokeWidth={0} />
        </div>
        <div className="min-w-0 text-right">
          <div className="truncate text-2xl font-bold leading-none tracking-normal" style={{ color: "var(--text-primary)" }}>{airportCode(route.arrival)}</div>
          <div className="mt-1.5 truncate text-[11px] font-semibold" style={{ color: "var(--text-tertiary)" }}>
            {airportName(route.arrival)}
          </div>
        </div>
      </div>

      <div className="relative mt-5 h-1.5 rounded-full" style={{ background: "oklch(0.82 0.025 250)" }}>
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{ width: `${progress}%`, background: "var(--warning)" }}
        />
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-700"
          style={{
            left: `${markerPosition}%`,
            background: "var(--warning)",
            boxShadow: `0 0 0 3px oklch(1 0 0 / 0.92), 0 0 8px var(--warning)`,
          }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-[12px] font-semibold" style={{ color: "var(--text-secondary)" }}>
        <span className="min-w-0 truncate">{routeTimeLabel("Departed", departureTime) ?? "Departure unknown"}</span>
        <span className="min-w-0 truncate text-right">{routeTimeLabel("Lands", arrivalTime) ?? route.status ?? "Arrival unknown"}</span>
      </div>
    </div>
  );
}

/* ── Main panel ── */

export function AircraftPanel() {
  const selectedIcao24 = useFlightStore((s) => s.selectedIcao24);
  const aircraft = useFlightStore((s) => s.aircraft);
  const select = useFlightStore((s) => s.select);
  const setSelectedRoute = useFlightStore((s) => s.setSelectedRoute);

  const selected: Aircraft | null = selectedIcao24
    ? aircraft.find((a) => a.icao24 === selectedIcao24) ?? null
    : null;
  const [loadedMeta, setLoadedMeta] = useState<{ icao24: string; data: AircraftMetadata | null } | null>(null);
  const [loadedRoute, setLoadedRoute] = useState<{ icao24: string; callsign: string | null; data: FlightRoute | null } | null>(null);
  const [isLoadingEnrichment, setIsLoadingEnrichment] = useState(false);

  const {
    data: meta,
    isError,
    isFetched,
    isFetching,
    error,
  } = useQuery({
    queryKey: ["aircraft", selectedIcao24],
    queryFn: () => fetchMetadata(selectedIcao24 as string),
    enabled: false,
    gcTime: QUERY_CACHE_TTL_MS,
    staleTime: QUERY_CACHE_TTL_MS,
  });

  const {
    data: route,
    isError: isRouteError,
    isFetched: isRouteFetched,
    isFetching: isRouteFetching,
    error: routeError,
  } = useQuery({
    queryKey: ["flight-route", selectedIcao24, selected?.callsign],
    queryFn: async () => {
      if (!selected) return null;
      const data = await fetchRoute(selected);
      setSelectedRoute(data);
      return data;
    },
    enabled: false,
    gcTime: CLIENT_ROUTE_TTL_MS,
    staleTime: CLIENT_ROUTE_TTL_MS,
  });

  const errorMessage = error instanceof Error ? error.message : null;
  const routeErrorMessage = routeError instanceof Error ? routeError.message : null;
  const selectedCallsign = selected?.callsign ?? null;
  const loadedMetaForSelected = loadedMeta?.icao24 === selectedIcao24 ? loadedMeta.data : undefined;
  const loadedRouteForSelected =
    loadedRoute?.icao24 === selectedIcao24 && loadedRoute.callsign === selectedCallsign
      ? loadedRoute.data
      : undefined;
  const panelMeta = loadedMetaForSelected !== undefined ? loadedMetaForSelected : meta;
  const panelRoute = loadedRouteForSelected !== undefined ? loadedRouteForSelected : route;
  const metadataFetched = loadedMetaForSelected !== undefined || isFetched;
  const routeFetched = loadedRouteForSelected !== undefined || isRouteFetched;
  const needsMetadata = !metadataFetched || isError || (!panelMeta?.model && !panelMeta?.registration);
  const needsRoute = !routeFetched || isRouteError || !panelRoute;
  const isLoadingAeroData = isFetching || isRouteFetching || isLoadingEnrichment;
  const progress = routeProgress(panelRoute, selected);

  const loadAeroData = async () => {
    if (!selected || !selectedIcao24) return;
    setIsLoadingEnrichment(true);
    try {
      if (needsMetadata) {
        const data = await fetchMetadata(selectedIcao24);
        setLoadedMeta({ icao24: selectedIcao24, data });
      }
      if (needsMetadata && needsRoute) {
        await new Promise((resolve) => setTimeout(resolve, ENRICHMENT_REQUEST_GAP_MS));
      }
      if (needsRoute) {
        const data = await fetchRoute(selected);
        setLoadedRoute({ icao24: selectedIcao24, callsign: selectedCallsign, data });
        setSelectedRoute(data);
      }
    } finally {
      setIsLoadingEnrichment(false);
    }
  };

  if (!selectedIcao24) return null;

  const alt = metersToFeet(selected?.geoAltitude ?? selected?.baroAltitude ?? null);
  const spd = mpsToKnots(selected?.velocity ?? null);
  const hdg = selected?.trueTrack !== null && selected?.trueTrack !== undefined ? Math.round(selected.trueTrack) : null;
  const vsi = verticalRateFpm(selected?.verticalRate);

  return (
    <aside
      className="glass-panel panel-enter absolute inset-x-3 bottom-3 top-[13rem] z-10 overflow-y-auto rounded-xl p-4 sm:inset-x-auto sm:right-3 sm:top-[5.4rem] sm:w-[396px]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[28px] font-bold leading-none tracking-normal" style={{ color: "var(--text-primary)" }}>
            {selected?.callsign || panelMeta?.registration || selectedIcao24.toUpperCase()}
          </h2>
          <div className="mt-2 flex min-w-0 items-center gap-2 text-[15px]">
            {panelMeta?.airline && <span className="truncate font-semibold" style={{ color: "var(--text-secondary)" }}>{panelMeta.airline}</span>}
            {panelMeta?.model && (
              <>
                {panelMeta?.airline && <span style={{ color: "var(--border)" }}>·</span>}
                <span className="truncate" style={{ color: "var(--text-secondary)" }}>{panelMeta.model}</span>
              </>
            )}
            {!panelMeta?.airline && !panelMeta?.model && selected?.originCountry && (
              <span style={{ color: "var(--text-tertiary)" }}>{selected.originCountry}</span>
            )}
          </div>
        </div>
        <button
          onClick={() => select(null)}
          className="shrink-0 rounded-lg p-2 transition-colors duration-150 hover:bg-sky-50"
          style={{ color: "var(--text-primary)" }}
          aria-label="Close"
        >
          <X size={20} />
        </button>
      </div>

      {panelMeta?.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={panelMeta.imageUrl}
          alt={panelMeta.model ?? "Aircraft"}
          className="mt-4 w-full rounded-xl object-cover"
          style={{ border: "1px solid var(--border)", maxHeight: 168 }}
        />
      )}

      {(needsMetadata || needsRoute) && (
        <button
          type="button"
          onClick={() => void loadAeroData()}
          disabled={isLoadingAeroData || !selected}
          className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-3 text-[13px] font-bold transition-colors duration-150 disabled:cursor-wait disabled:opacity-50"
          style={{
            background: "oklch(0.94 0.04 205 / 0.78)",
            color: "var(--accent-strong)",
            border: "1px solid oklch(0.66 0.13 205 / 0.25)",
          }}
        >
          <Database size={14} />
          {isLoadingAeroData
            ? "Loading..."
            : metadataFetched || routeFetched
              ? "Load missing data"
              : "Load details and route"}
        </button>
      )}

      <SectionLabel>Live telemetry</SectionLabel>
      <div
        className="grid grid-cols-2 overflow-hidden rounded-xl"
        style={{ background: "oklch(1 0 0 / 0.56)", border: "1px solid var(--border-subtle)" }}
      >
        <Metric label="Altitude" value={alt} unit="ft" />
        <Metric label="Speed" value={spd} unit="kts" />
        <Metric label="Heading" value={hdg !== null ? `${hdg}°` : null} />
        <Metric
          label="Vertical rate"
          value={vsi}
          unit="ft/min"
        />
        <Metric label="Squawk" value={selected?.squawk ?? null} />
        <Metric label="On ground" value={selected?.onGround ? "Yes" : "No"} />
      </div>
      {selected && (
        <div className="mt-2 text-right text-[11px] font-mono tabular-nums" style={{ color: "var(--text-tertiary)" }}>
          {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
        </div>
      )}

      {(panelRoute || isRouteFetching || routeFetched) && (
        <>
          <SectionLabel>Route</SectionLabel>
          {panelRoute && progress !== null && <RouteProgressWidget route={panelRoute} progress={progress} />}
          {panelRoute && (
            <div className="mt-2.5 overflow-hidden rounded-xl" style={{ background: "oklch(1 0 0 / 0.46)", border: "1px solid var(--border-subtle)" }}>
              <Row label="Flight" value={panelRoute.number ?? panelRoute.callSign ?? null} />
              <Row label="Status" value={panelRoute.status ?? null} />
              <Row label="Distance" value={formatDistance(panelRoute.distanceNm, panelRoute.distanceKm)} />
              <Row label="Depart" value={formatUtcTime(panelRoute.departureRevisedUtc ?? panelRoute.departureScheduledUtc ?? null)} />
              <Row label="Arrive" value={formatUtcTime(panelRoute.arrivalRevisedUtc ?? panelRoute.arrivalScheduledUtc ?? null)} />
              <Row label="Terminals" value={panelRoute.departureTerminal || panelRoute.arrivalTerminal ? `${panelRoute.departureTerminal ?? "?"} → ${panelRoute.arrivalTerminal ?? "?"}` : null} />
            </div>
          )}
          {isRouteFetching && <div className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>Loading route...</div>}
          {!isRouteFetching && isRouteError && (
            <div className="mt-2 text-xs" style={{ color: "oklch(0.78 0.14 85)" }}>
              {routeErrorMessage?.includes("429") ? "Rate limited. Wait before retrying." : "No route data for this flight."}
            </div>
          )}
          {routeFetched && !isRouteFetching && !isRouteError && !panelRoute && (
            <div className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>No route found.</div>
          )}
        </>
      )}

      <SectionLabel>Aircraft</SectionLabel>
      <div className="overflow-hidden rounded-xl" style={{ background: "oklch(1 0 0 / 0.46)", border: "1px solid var(--border-subtle)" }}>
        <Row label="ICAO24" value={selectedIcao24.toUpperCase()} />
        <Row label="Origin" value={selected?.originCountry ?? null} />
        <Row label="Registration" value={panelMeta?.registration ?? null} />
        <Row label="Type" value={panelMeta?.model ?? null} />
        <Row label="Manufacturer" value={panelMeta?.productionLine ?? panelMeta?.manufacturer ?? null} />
      </div>
      {isFetching && <div className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>Loading metadata...</div>}
      {!isFetching && isError && (
        <div className="mt-2 text-xs" style={{ color: "oklch(0.78 0.14 85)" }}>
          {errorMessage?.includes("not subscribed")
            ? "API key not subscribed. Subscribe on RapidAPI."
            : errorMessage?.includes("429")
              ? "Rate limited. Wait before retrying."
              : "No details returned."}
        </div>
      )}
      {metadataFetched && !isFetching && !isError && !panelMeta?.model && !panelMeta?.registration && (
        <div className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>No extended metadata available.</div>
      )}

      <div className="h-6" />
    </aside>
  );
}
