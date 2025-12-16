import { Scalar } from "@scalar/hono-api-reference";
import { type } from "arktype";
import { Hono } from "hono";
import { describeRoute, resolver, validator } from "hono-openapi";
import { openAPIRouteHandler } from "hono-openapi";
import { env } from "./env";
import { Database } from "bun:sqlite";
import { fromUnixTime, getUnixTime } from "date-fns";

const db = new Database(env.SQLITE_URL);

db.prepare(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password TEXT NOT NULL,
    created_at NUMERIC NOT NULL
  )
`).run()

const app = new Hono();

const querySchemaArk = type({
  name: "string >= 5 & string <= 35",
})

app.get(
  "/arktype",
  describeRoute({
    description: "Say hello to the user",
    responses: {
      200: {
        description: "Successful response",
        content: {
          "text/plain": { schema: resolver(type("string")) },
        },
      },
    },
  }),
  validator("query", querySchemaArk),
  (c) => {
    const query = c.req.valid("query");
    return c.text(`Hello ${query?.name ?? "Hono"}!`, 200);
  },
);

const bodySchemaArk = type({
  name: type("string >= 5 & string <= 35").configure({
    examples: ["John Doe", "Jane Doe"],
  }),
  email: type("string.email").configure({
    examples: ["john.doe@example.com", "jane.doe@example.com"],
  }),
  password: type("string >= 8").configure({
    examples: ["password123", "password456"],
  }),
}).configure({
  description: "public user",
})

app.post(
  "/user",
  describeRoute({
    description: "Create a new user",
    tags: ["users"],
    responses: {
      200: {
        description: "Successful response",
        content: {
          "text/plain": { schema: resolver(bodySchemaArk) },
        },
      },
    },
  }),
  validator("json", bodySchemaArk),
  async (c) => {
    const body = c.req.valid("json");
    const insert = db.prepare(`
      INSERT INTO users (name, email, password, created_at) VALUES (?, ?, ?, ?)
    `)
    insert.run(body.name, body.email, body.password, getUnixTime(new Date()))
    return c.json<typeof bodySchemaArk.infer>(body, 200);
  },
);

const userSchema = bodySchemaArk.and({
  created_at: "string.date.iso",
})

const responseSchemaUser = type({
  users: userSchema.array()
})

app.get('/users', describeRoute({
  description: "Get all users",
  tags: ["users"],
  responses: {
    200: {
      description: "Successful response",
      content: {
        "text/plain": {
          schema: resolver(responseSchemaUser)
        },
      },
    },
  },
}), (c) => {
  const select = db.prepare<typeof userSchema.infer, []>(`
    SELECT * FROM users
  `)
  let users: typeof userSchema.infer[] = []
  select.all().forEach((user) => {
    users.push({
      name: user.name,
      email: user.email,
      password: user.password,
      created_at: fromUnixTime(Number(user.created_at)).toISOString(),
    })
  })
  return c.json<typeof responseSchemaUser.infer>({
    users,
  })
})

const responseSchema = type({
  serverHost: type("string").configure({
    examples: ["localhost:3000", "127.0.0.1:3000"],
  })
})


app.get(
  "/status",
  describeRoute({
    description: "Status server",
    responses: {
      200: {
        description: "Successful response",
        content: {
          "text/plain": {
            schema: resolver(responseSchema)
          },
        },
      },
    },
  }),
  (c) => {
    const url = new URL(c.req.url)
    return c.json<typeof responseSchema.infer>({
      serverHost: url.host,
    })
  },
)


app.get(
  "/openapi",
  openAPIRouteHandler(app, {
    documentation: {
      info: {
        title: "Hono API",
        version: "1.0.0",
        description: "Greeting API",
      },
      servers: [{ url: "http://localhost:3000", description: "Local Server" }],
    },
  }),
);
app.get('/docs', Scalar({ url: '/openapi' }))


const { url } = Bun.serve({
  port: env.PORT,
  fetch: app.fetch,
})

console.log("docs:", url.toString() + "docs")