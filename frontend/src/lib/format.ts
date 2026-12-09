import type {
  EdgeRef,
  Items,
  RunMode,
  Sku,
} from "../api/types";
import { SKUS } from "../api/types";

export interface SkuMeta {
  label: string;
  shortLabel: string;
  unit: string;
}

export const SKU_META: Record<Sku, SkuMeta> = {
  drinking_water: {
    label: "drinking water",
    shortLabel: "water",
    unit: "L",
  },
  food_kits: { label: "food kits", shortLabel: "food kits", unit: "kits" },
  medical_kits: {
    label: "medical kits",
    shortLabel: "medical kits",
    unit: "kits",
  },
  blankets: { label: "blankets", shortLabel: "blankets", unit: "blankets" },
};

export const SCENARIOS = [
  {
    id: "S1",
    label: "Baseline run",
    shortLabel: "S1 Baseline",
    description: "No disruption. Water follows the direct bridge route.",
  },
  {
    id: "S2",
    label: "Flood the bridge",
    shortLabel: "S2 Flood the bridge",
    description: "The bridge closes and the truck takes the open bypass.",
  },
  {
    id: "S3",
    label: "Supplier stockout",
    shortLabel: "S3 Supplier stockout",
    description: "S01 water disappears and a replacement order is sourced.",
  },
  {
    id: "S4",
    label: "Vehicle breakdown",
    shortLabel: "S4 Vehicle breakdown",
    description: "V01 breaks at the junction and cargo transfers to V03.",
  },
  {
    id: "S5",
    label: "Cascade closure",
    shortLabel: "S5 Cascade closure",
    description: "Both bridge keys close while demand rises; one job is held.",
  },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]["id"];

export const MODES: Array<{
  id: RunMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "live_groq",
    label: "Live Groq",
    shortLabel: "Groq",
    description: "Groq GPT-OSS 120B primary, with Command Code DeepSeek secondary.",
  },
  {
    id: "live_deepseek",
    label: "Live DeepSeek",
    shortLabel: "DeepSeek",
    description: "Command Code DeepSeek V4.1 Flash for live reasoning.",
  },
  {
    id: "live_gemini",
    label: "Live Gemini",
    shortLabel: "Gemini",
    description: "Direct Google Gemini through the shared ADK workflow.",
  },
  {
    id: "offline_sim",
    label: "Offline simulation",
    shortLabel: "Offline",
    description: "Local deterministic rules and scripted reasoning.",
  },
  {
    id: "replay",
    label: "Recorded replay",
    shortLabel: "Replay",
    description: "Recorded log playback. Incident and approval actions are off.",
  },
];

export const MODE_BY_ID = new Map(MODES.map((mode) => [mode.id, mode]));
export const SCENARIO_BY_ID = new Map(
  SCENARIOS.map((scenario) => [scenario.id, scenario]),
);

export function scenarioLabel(id: string | null | undefined): string {
  if (!id) {
    return "No scenario";
  }
  return SCENARIOS.find((scenario) => scenario.id === id)?.label ?? id;
}

export function modeLabel(id: RunMode | null | undefined): string {
  if (!id) {
    return "No mode";
  }
  return MODE_BY_ID.get(id)?.label ?? id;
}

export function modeShortLabel(id: RunMode | null | undefined): string {
  return id ? (MODE_BY_ID.get(id)?.shortLabel ?? id) : "—";
}

export function isInteractiveMode(mode: RunMode | null | undefined): boolean {
  return (
    mode === "live_groq" ||
    mode === "live_deepseek" ||
    mode === "live_gemini" ||
    mode === "offline_sim"
  );
}

export function formatQuantity(quantity: number | null | undefined): string {
  if (quantity === null || quantity === undefined || !Number.isFinite(quantity)) {
    return "—";
  }
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(quantity);
}

export function formatItems(
  items: Items | null | undefined,
  options: { withUnits?: boolean } = {},
): string {
  if (!items) {
    return "—";
  }
  const parts = SKUS.flatMap((sku) => {
    const quantity = items[sku] ?? 0;
    if (quantity <= 0) {
      return [];
    }
    const meta = SKU_META[sku];
    if (options.withUnits === false) {
      return [`${formatQuantity(quantity)} ${meta.label}`];
    }
    const unitPart =
      meta.unit === "kits" || meta.unit === meta.label ? "" : `${meta.unit} `;
    return [`${formatQuantity(quantity)} ${unitPart}${meta.label}`];
  });
  return parts.length > 0 ? parts.join(" · ") : "—";
}

export function formatItemQuantity(
  sku: string,
  quantity: number | null | undefined,
): string {
  const meta = SKU_META[sku as Sku];
  if (!meta) {
    return `${formatQuantity(quantity)} ${sku}`;
  }
  const unitPart =
    meta.unit === "kits" || meta.unit === meta.label ? "" : `${meta.unit} `;
  return `${formatQuantity(quantity)} ${unitPart}${meta.label}`;
}

export function formatEdge(edge: EdgeRef | null): string {
  return edge ? `[${edge[0]},${edge[1]},${edge[2]}]` : "—";
}

export function formatSimClock(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return "--:--";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatEta(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return "Infeasible";
  }
  if (ms < 60_000) {
    const seconds = ms / 1000;
    return `${new Intl.NumberFormat("en-IN", {
      maximumFractionDigits: 1,
    }).format(seconds)} s`;
  }
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes} m ${String(seconds).padStart(2, "0")} s`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return "—";
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  return formatEta(ms);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value)}%`;
}

export function formatPercentagePoints(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value)} pp`;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatInr(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) {
    return "—";
  }
  return inrFormatter.format(paise / 100);
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatStatus(status: string | null | undefined): string {
  if (!status) {
    return "No active run";
  }
  return status.replaceAll("_", " ");
}

export function formatAge(
  observedAt: string | null | undefined,
  now: number = Date.now(),
): string {
  if (!observedAt) {
    return "age unknown";
  }
  const timestamp = Date.parse(observedAt);
  if (!Number.isFinite(timestamp)) {
    return "age unknown";
  }
  const delta = Math.max(0, now - timestamp);
  if (delta < 60_000) {
    return `${Math.round(delta / 1000)} s ago`;
  }
  if (delta < 3_600_000) {
    return `${Math.round(delta / 60_000)} min ago`;
  }
  return `${Math.round(delta / 3_600_000)} h ago`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export function formatPriority(priority: number | null | undefined): string {
  if (priority === 1) {
    return "P1 critical";
  }
  if (priority === 2) {
    return "P2 high";
  }
  if (priority === 3) {
    return "P3 normal";
  }
  return "Priority unknown";
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`;
}
