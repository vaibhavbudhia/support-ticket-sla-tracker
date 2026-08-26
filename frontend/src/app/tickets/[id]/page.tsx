"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../../../lib/auth";
import {
  fetchTicket,
  fetchAgents,
  assignTicket,
  changeTicketStatus,
  resolveTicket,
  addComment,
} from "../../../lib/api";
import type { Ticket, TicketStatus, User } from "../../../lib/types";
import { PriorityBadge, StatusBadge, SLABadge } from "../../../components/Badges";
import { GraphQLRequestError } from "../../../lib/graphqlClient";

const ALLOWED_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED", "OPEN"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: ["OPEN"],
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

export default function TicketDetailPage(): JSX.Element {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [commentText, setCommentText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ticketResult, agentsResult] = await Promise.all([
        fetchTicket(token, params.id),
        fetchAgents(token),
      ]);
      setTicket(ticketResult);
      setAgents(agentsResult);
    } catch (err) {
      setError(err instanceof GraphQLRequestError ? err.message : "Failed to load ticket.");
    } finally {
      setLoading(false);
    }
  }, [token, params.id]);

  useEffect(() => {
    if (!authLoading) {
      void load();
    }
  }, [authLoading, load]);

  async function runAction(action: () => Promise<unknown>): Promise<void> {
    setActionError(null);
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      setActionError(err instanceof GraphQLRequestError ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!commentText.trim()) return;
    await runAction(async () => {
      await addComment(token, params.id, commentText);
      setCommentText("");
    });
  }

  if (authLoading || loading) {
    return <p>Loading…</p>;
  }

  if (!user) {
    return (
      <div className="empty-state">
        <p>Please log in to view this ticket.</p>
        <Link href="/login" className="btn btn-primary">
          Go to login
        </Link>
      </div>
    );
  }

  if (error) {
    return <div className="error-banner">{error}</div>;
  }

  if (!ticket) {
    return <div className="empty-state">Ticket not found.</div>;
  }

  const isAgent = user.role === "AGENT";
  const nextStatuses = ALLOWED_TRANSITIONS[ticket.status];

  return (
    <div>
      <Link href="/" className="back-link">
        ← Back to tickets
      </Link>

      <div className="ticket-header">
        <div>
          <h2 style={{ marginBottom: 4 }}>{ticket.title}</h2>
          <div className="ticket-meta">
            #{ticket.id.slice(-6)} · opened by {ticket.reporter.name} on {formatDate(ticket.createdAt)}
          </div>
        </div>
        <div className="badge-row">
          <PriorityBadge priority={ticket.priority} />
          <StatusBadge status={ticket.status} />
        </div>
      </div>

      {actionError && <div className="error-banner">{actionError}</div>}

      <div className="detail-grid">
        <div className="panel">
          <h4>Description</h4>
          <p style={{ whiteSpace: "pre-wrap" }}>{ticket.description}</p>
        </div>

        <div className="panel">
          <h4>SLA status</h4>
          <div className="sla-row">
            <span>First response</span>
            <SLABadge
              state={ticket.sla.firstResponseState}
              remainingMinutes={ticket.sla.firstResponseRemainingMinutes}
              label={`Due ${formatDate(ticket.sla.firstResponseDueAt)}`}
            />
          </div>
          <div className="sla-sub">
            Due {formatDate(ticket.sla.firstResponseDueAt)}
            {ticket.firstResponseAt ? ` · met at ${formatDate(ticket.firstResponseAt)}` : ""}
          </div>

          <div className="sla-row" style={{ marginTop: 14 }}>
            <span>Resolution</span>
            <SLABadge
              state={ticket.sla.resolutionState}
              remainingMinutes={ticket.sla.resolutionRemainingMinutes}
              label={`Due ${formatDate(ticket.sla.resolutionDueAt)}`}
            />
          </div>
          <div className="sla-sub">
            Due {formatDate(ticket.sla.resolutionDueAt)}
            {ticket.resolvedAt ? ` · resolved at ${formatDate(ticket.resolvedAt)}` : ""}
          </div>
        </div>
      </div>

      {isAgent && (
        <div className="panel">
          <h4>Agent actions</h4>
          <div className="agent-actions">
            <div className="field">
              <label htmlFor="assignee">Assignee</label>
              <select
                id="assignee"
                value={ticket.assignee?.id ?? ""}
                disabled={busy}
                onChange={(e) =>
                  e.target.value &&
                  void runAction(() => assignTicket(token, ticket.id, e.target.value))
                }
              >
                <option value="" disabled>
                  Select an agent…
                </option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Status</label>
              <div className="status-buttons">
                {nextStatuses.length === 0 ? (
                  <span className="ticket-meta">No further transitions.</span>
                ) : (
                  nextStatuses.map((status) => (
                    <button
                      key={status}
                      className="btn"
                      disabled={busy}
                      onClick={() => void runAction(() => changeTicketStatus(token, ticket.id, status))}
                    >
                      Move to {status.replace("_", " ")}
                    </button>
                  ))
                )}
                {ticket.status !== "RESOLVED" && ticket.status !== "CLOSED" && (
                  <button
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void runAction(() => resolveTicket(token, ticket.id))}
                  >
                    Resolve ticket
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <h4>Comments</h4>
        <div className="comment-thread">
          {ticket.comments.length === 0 ? (
            <p className="ticket-meta">No comments yet.</p>
          ) : (
            ticket.comments.map((comment) => (
              <div className="comment" key={comment.id}>
                <div className="comment-meta">
                  <strong>{comment.author.name}</strong>
                  <span className="ticket-meta"> · {comment.author.role} · {formatDate(comment.createdAt)}</span>
                </div>
                <div>{comment.content}</div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAddComment} className="comment-form">
          <textarea
            rows={3}
            placeholder="Add a comment…"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !commentText.trim()}>
            Post comment
          </button>
        </form>
      </div>

      <button className="btn" onClick={() => router.push("/")} style={{ marginTop: 12 }}>
        ← Back to list
      </button>
    </div>
  );
}
