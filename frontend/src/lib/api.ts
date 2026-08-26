import { gqlRequest } from "./graphqlClient";
import type {
  Priority,
  Ticket,
  TicketConnection,
  TicketDashboard,
  TicketStatus,
  User,
  Holiday,
  SLAState,
  Comment,
} from "./types";

const TICKET_FIELDS = `
  id
  title
  description
  priority
  status
  createdAt
  firstResponseAt
  resolvedAt
  reporter { id name email role }
  assignee { id name email role }
  sla {
    firstResponseDueAt
    resolutionDueAt
    firstResponseState
    resolutionState
    firstResponseRemainingMinutes
    resolutionRemainingMinutes
  }
`;

const TICKET_WITH_COMMENTS_FIELDS = `
  ${TICKET_FIELDS}
  comments {
    id
    content
    createdAt
    author { id name email role }
  }
`;

export async function fetchTickets(
  token: string | null,
  filters: {
    status?: TicketStatus;
    priority?: Priority;
    assigneeId?: string;
    slaState?: SLAState;
  },
  cursor?: string,
): Promise<TicketConnection> {
  const query = `
    query Tickets($status: TicketStatus, $priority: Priority, $assigneeId: ID, $slaState: SLAState, $cursor: String) {
      tickets(status: $status, priority: $priority, assigneeId: $assigneeId, slaState: $slaState, take: 50, cursor: $cursor) {
        nodes { ${TICKET_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  `;
  const data = await gqlRequest<{ tickets: TicketConnection }>(
    query,
    { ...filters, cursor },
    token,
  );
  return data.tickets;
}

export async function fetchTicket(token: string | null, id: string): Promise<Ticket | null> {
  const query = `
    query Ticket($id: ID!) {
      ticket(id: $id) { ${TICKET_WITH_COMMENTS_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ ticket: Ticket | null }>(query, { id }, token);
  return data.ticket;
}

export async function fetchDashboard(token: string | null): Promise<TicketDashboard> {
  const query = `
    query Dashboard {
      dashboard { openTickets inProgressTickets atRiskTickets breachedTickets }
    }
  `;
  const data = await gqlRequest<{ dashboard: TicketDashboard }>(query, {}, token);
  return data.dashboard;
}

export async function fetchAgents(token: string | null): Promise<User[]> {
  const query = `
    query Agents($role: UserRole) {
      users(role: $role) { id name email role }
    }
  `;
  const data = await gqlRequest<{ users: User[] }>(query, { role: "AGENT" }, token);
  return data.users;
}

export async function fetchHolidays(token: string | null): Promise<Holiday[]> {
  const query = `query Holidays { holidays { id date name } }`;
  const data = await gqlRequest<{ holidays: Holiday[] }>(query, {}, token);
  return data.holidays;
}

export async function createTicket(
  token: string | null,
  input: { title: string; description: string; priority: Priority },
): Promise<Ticket> {
  const mutation = `
    mutation CreateTicket($title: String!, $description: String!, $priority: Priority!) {
      createTicket(title: $title, description: $description, priority: $priority) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ createTicket: Ticket }>(mutation, input, token);
  return data.createTicket;
}

export async function assignTicket(
  token: string | null,
  ticketId: string,
  assigneeId: string,
): Promise<Ticket> {
  const mutation = `
    mutation AssignTicket($ticketId: ID!, $assigneeId: ID!) {
      assignTicket(ticketId: $ticketId, assigneeId: $assigneeId) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ assignTicket: Ticket }>(mutation, { ticketId, assigneeId }, token);
  return data.assignTicket;
}

export async function changeTicketStatus(
  token: string | null,
  ticketId: string,
  status: TicketStatus,
): Promise<Ticket> {
  const mutation = `
    mutation ChangeStatus($ticketId: ID!, $status: TicketStatus!) {
      changeTicketStatus(ticketId: $ticketId, status: $status) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ changeTicketStatus: Ticket }>(mutation, { ticketId, status }, token);
  return data.changeTicketStatus;
}

export async function resolveTicket(token: string | null, ticketId: string): Promise<Ticket> {
  const mutation = `
    mutation ResolveTicket($ticketId: ID!) {
      resolveTicket(ticketId: $ticketId) { ${TICKET_FIELDS} }
    }
  `;
  const data = await gqlRequest<{ resolveTicket: Ticket }>(mutation, { ticketId }, token);
  return data.resolveTicket;
}

export async function addComment(
  token: string | null,
  ticketId: string,
  content: string,
): Promise<Comment> {
  const mutation = `
    mutation AddComment($ticketId: ID!, $content: String!) {
      addComment(ticketId: $ticketId, content: $content) {
        id
        content
        createdAt
        author { id name email role }
      }
    }
  `;
  const data = await gqlRequest<{ addComment: Comment }>(mutation, { ticketId, content }, token);
  return data.addComment;
}

export async function login(email: string, password: string): Promise<{ token: string; user: User }> {
  const mutation = `
    mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) { token user { id name email role } }
    }
  `;
  const data = await gqlRequest<{ login: { token: string; user: User } }>(mutation, {
    email,
    password,
  });
  return data.login;
}

export async function register(input: {
  name: string;
  email: string;
  password: string;
  role: "REPORTER" | "AGENT";
}): Promise<{ token: string; user: User }> {
  const mutation = `
    mutation Register($name: String!, $email: String!, $password: String!, $role: UserRole!) {
      register(name: $name, email: $email, password: $password, role: $role) {
        token
        user { id name email role }
      }
    }
  `;
  const data = await gqlRequest<{ register: { token: string; user: User } }>(mutation, input);
  return data.register;
}
