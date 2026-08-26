export class GraphQLRequestError extends Error {
  public readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "GraphQLRequestError";
    this.code = code;
  }
}

interface GraphQLErrorShape {
  message: string;
  extensions?: { code?: string };
}

interface GraphQLResponseShape<T> {
  data?: T;
  errors?: GraphQLErrorShape[];
}

const GRAPHQL_URL = process.env["NEXT_PUBLIC_GRAPHQL_URL"] ?? "http://localhost:4000/graphql";

export async function gqlRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  token?: string | null,
): Promise<T> {
  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });

  const payload = (await response.json()) as GraphQLResponseShape<T>;

  if (payload.errors && payload.errors.length > 0) {
    const first = payload.errors[0];
    if (first) {
      throw new GraphQLRequestError(first.message, first.extensions?.code ?? "UNKNOWN_ERROR");
    }
  }

  if (!payload.data) {
    throw new GraphQLRequestError("No data returned from the server.", "UNKNOWN_ERROR");
  }

  return payload.data;
}
