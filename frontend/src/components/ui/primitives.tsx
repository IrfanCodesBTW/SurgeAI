import type { CSSProperties, ReactNode } from "react";

export type Tone = "ok" | "warn" | "risk" | "error" | "info" | "idle";

type CardProps = {
  children: ReactNode;
  className?: string;
  label?: string;
  id?: string;
  style?: CSSProperties;
  tone?: Tone;
};

/** A floating, translucent panel. The blur stays on the card, never the page. */
export function FloatingCard({
  children,
  className = "",
  label,
  id,
  style,
  tone,
}: CardProps) {
  return (
    <section
      id={id}
      className={`floating-card${tone ? ` tone-${tone}` : ""}${className ? ` ${className}` : ""}`}
      style={style}
      aria-label={label}
    >
      {children}
    </section>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="section-label">{children}</p>;
}

export function Pill({
  children,
  tone = "idle",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return <span className={`pill pill-${tone} ${className}`.trim()}>{children}</span>;
}

export function StatusChip({
  label,
  tone = "idle",
  detail,
  icon,
}: {
  label: ReactNode;
  tone?: Tone;
  detail?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <span className={`status-chip status-chip-${tone}`}>
      <span className="status-chip-dot" aria-hidden="true">
        {icon ?? null}
      </span>
      <span className="status-chip-label">{label}</span>
      {detail ? <span className="status-chip-detail">{detail}</span> : null}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  sub,
  tone = "idle",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className={`kpi-tile kpi-${tone}`}>
      <span className="kpi-label">
        <span className="kpi-dot" aria-hidden="true" />
        {label}
      </span>
      <strong className="kpi-value">{value}</strong>
      {sub ? <span className="kpi-sub">{sub}</span> : null}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = "ok",
  label,
}: {
  value: number;
  tone?: Tone;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div
      className={`progress progress-${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
    >
      <span className="progress-fill" style={{ width: `${clamped * 100}%` }} />
    </div>
  );
}

const RING_TONES: Record<Tone, string> = {
  ok: "#22B573",
  warn: "#F5A623",
  risk: "#F5A623",
  error: "#EF4444",
  info: "#3B82F6",
  idle: "#94A3B8",
};

export function RingGauge({
  value,
  label,
  caption,
  tone = "ok",
  size = 72,
}: {
  value: number;
  label: string;
  caption?: string;
  tone?: Tone;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  return (
    <div
      className="ring-gauge"
      role="img"
      aria-label={`${label}: ${Math.round(clamped * 100)} percent${caption ? `. ${caption}` : ""}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 72 72" aria-hidden="true">
        <circle className="ring-track" cx="36" cy="36" r={radius} />
        <circle
          className="ring-value"
          cx="36"
          cy="36"
          r={radius}
          stroke={RING_TONES[tone]}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="ring-label">{Math.round(clamped * 100)}%</span>
    </div>
  );
}

export function MiniBars({
  values,
  labels,
  activeIndex,
  label,
}: {
  values: number[];
  labels: string[];
  activeIndex?: number;
  label: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className="mini-bars" role="img" aria-label={label}>
      {values.map((value, index) => {
        const height = Math.max(4, Math.round((value / max) * 34));
        return (
          <span
            key={`${labels[index] ?? index}-${index}`}
            className={`mini-bar${index === activeIndex ? " is-active" : ""}`}
            style={{ height }}
            title={labels[index]}
          />
        );
      })}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  options: Array<{ id: T; label: string; title?: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      className={`segmented ${className}`.trim()}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={`segmented-option${value === option.id ? " is-active" : ""}`}
          aria-pressed={value === option.id}
          title={option.title}
          onClick={() => {
            onChange(option.id);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
