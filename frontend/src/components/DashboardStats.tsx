import type { TicketDashboard } from "../lib/types";

export function DashboardStats({ dashboard }: { dashboard: TicketDashboard }): JSX.Element {
  const stats: Array<{ label: string; value: number; color?: string }> = [
    { label: "Open", value: dashboard.openTickets },
    { label: "In progress", value: dashboard.inProgressTickets },
    { label: "At risk", value: dashboard.atRiskTickets, color: "var(--amber)" },
    { label: "Breached", value: dashboard.breachedTickets, color: "var(--red)" },
  ];

  return (
    <div className="stat-grid">
      {stats.map((stat) => (
        <div className="stat-card" key={stat.label}>
          <div className="stat-value" style={stat.color ? { color: stat.color } : undefined}>
            {stat.value}
          </div>
          <div className="stat-label">{stat.label}</div>
        </div>
      ))}
    </div>
  );
}
