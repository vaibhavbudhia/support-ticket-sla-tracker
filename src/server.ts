import { createServer } from "node:http";
import { createYoga } from "graphql-yoga";
import { schema } from "./graphql/schema.js";
import { createContext } from "./graphql/context.js";
import { config } from "./config.js";

const yoga = createYoga({
  schema,
  context: createContext,
  graphiql: true,
  cors: {
    origin: "*",
    methods: ["GET", "POST", "OPTIONS"],
  },
});

const server = createServer(yoga);

server.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`GraphQL server ready at http://localhost:${config.port}/graphql`);
});
