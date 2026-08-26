import type { Priority, TicketStatus, SLAState } from "../lib/types";

export function PriorityBadge({ priority }: { priority: Priority }): JSX.Element {
  return <span className={`badge badge-${priority.toLowerCase()}`}>{priority}</span>;
}

export function StatusBadge({ status }: { status: TicketStatus }): JSX.Element {
  return <span className={`badge badge-${status.toLowerCase()}`}>{status.replace("_", " ")}</span>;
}

function formatRemaining(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

export function SLABadge({
  state,
  remainingMinutes,
  label,
}: {
  state: SLAState;
  remainingMinutes: number;
  label: string;
}): JSX.Element {
  const cssState = state.toLowerCase();
  const text =
    state === "BREACHED"
      ? "Breached"
      : state === "AT_RISK"
        ? `At risk — ${formatRemaining(remainingMinutes)}`
        : remainingMinutes > 0
          ? `On track — ${formatRemaining(remainingMinutes)}`
          : "Met";

  return (
    <span className={`badge sla-${cssState}`} title={label}>
      <span className="badge-dot" />
      {text}
    </span>
  );
}
