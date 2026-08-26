"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "../lib/auth";
import { fetchDashboard, fetchTickets, fetchAgents } from "../lib/api";
import type { Priority, SLAState, Ticket, TicketDashboard, TicketStatus, User } from "../lib/types";
import { DashboardStats } from "../components/DashboardStats";
import { PriorityBadge, StatusBadge, SLABadge } from "../components/Badges";
import { CreateTicketModal } from "../components/CreateTicketModal";
import { GraphQLRequestError } from "../lib/graphqlClient";

type SortKey = "newest" | "oldest" | "priority" | "resolutionRemaining";

const PRIORITY_ORDER: Record<Priority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function sortTickets(tickets: Ticket[], sortKey: SortKey): Ticket[] {
  const copy = [...tickets];
  switch (sortKey) {
    case "newest":
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case "oldest":
      return copy.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    case "priority":
      return copy.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
    case "resolutionRemaining":
      return copy.sort(
        (a, b) => a.sla.resolutionRemainingMinutes - b.sla.resolutionRemainingMinutes,
      );
    default:
      return copy;
  }
}

export default function HomePage(): JSX.Element {
  const { token, user, isLoading: authLoading } = useAuth();

  const [dashboard, setDashboard] = useState<TicketDashboard | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [statusFilter, setStatusFilter] = useState<TicketStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "">("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("");
  const [slaFilter, setSlaFilter] = useState<SLAState | "">("");
  const [sortKey, setSortKey] = useState<SortKey>("newest");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardResult, ticketsResult, agentsResult] = await Promise.all([
        fetchDashboard(token),
        fetchTickets(token, {
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(priorityFilter ? { priority: priorityFilter } : {}),
          ...(assigneeFilter ? { assigneeId: assigneeFilter } : {}),
          ...(slaFilter ? { slaState: slaFilter } : {}),
        }),
        fetchAgents(token),
      ]);
      setDashboard(dashboardResult);
      setTickets(ticketsResult.nodes);
      setAgents(agentsResult);
    } catch (err) {
      setError(err instanceof GraphQLRequestError ? err.message : "Failed to load tickets.");
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, priorityFilter, assigneeFilter, slaFilter]);

  useEffect(() => {
    if (!authLoading) {
      void loadData();
    }
  }, [authLoading, loadData]);

  const sortedTickets = useMemo(() => sortTickets(tickets, sortKey), [tickets, sortKey]);

  if (authLoading) {
    return <p>Loading…</p>;
  }

  if (!user) {
    return (
      <div className="empty-state">
        <p>Please log in to view and manage support tickets.</p>
        <Link href="/login" className="btn btn-primary">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div>
      {dashboard && <DashboardStats dashboard={dashboard} />}

      <div className="toolbar">
        <div className="filters">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as TicketStatus | "")}>
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as Priority | "")}>
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="">All assignees</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>

          <select value={slaFilter} onChange={(e) => setSlaFilter(e.target.value as SLAState | "")}>
            <option value="">All SLA states</option>
            <option value="ON_TRACK">On track</option>
            <option value="AT_RISK">At risk</option>
            <option value="BREACHED">Breached</option>
          </select>

          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Priority</option>
            <option value="resolutionRemaining">SLA time remaining</option>
          </select>
        </div>

        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
          + New ticket
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <p>Loading tickets…</p>
      ) : sortedTickets.length === 0 ? (
        <div className="empty-state">No tickets match these filters.</div>
      ) : (
        <table className="ticket-table">
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Assignee</th>
              <th>First response</th>
              <th>Resolution</th>
            </tr>
          </thead>
          <tbody>
            {sortedTickets.map((ticket) => (
              <tr key={ticket.id}>
                <td>
                  <Link href={`/tickets/${ticket.id}`} className="ticket-link">
                    #{ticket.id.slice(-6)} {ticket.title}
                  </Link>
                </td>
                <td>
                  <PriorityBadge priority={ticket.priority} />
                </td>
                <td>
                  <StatusBadge status={ticket.status} />
                </td>
                <td>{ticket.assignee ? ticket.assignee.name : "Unassigned"}</td>
                <td>
                  <SLABadge
                    state={ticket.sla.firstResponseState}
                    remainingMinutes={ticket.sla.firstResponseRemainingMinutes}
                    label="First response SLA"
                  />
                </td>
                <td>
                  <SLABadge
                    state={ticket.sla.resolutionState}
                    remainingMinutes={ticket.sla.resolutionRemainingMinutes}
                    label="Resolution SLA"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {showCreate && (
        <CreateTicketModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            void loadData();
          }}
        />
      )}
    </div>
  );
}
