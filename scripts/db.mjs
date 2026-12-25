// Runs a real PostgreSQL for local development. Data is kept in .data/postgres.
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const databaseDir = ".data/postgres";
const pg = new EmbeddedPostgres({
  databaseDir,
  user: "postgres",
  password: "postgres",
  port: 5433,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  // Only this computer can connect.
  postgresFlags: ["-c", "listen_addresses=localhost"],
  onLog: () => {},
  onError: (message) => console.error(String(message)),
});

if (!existsSync(`${databaseDir}/PG_VERSION`)) await pg.initialise();
await pg.start();

const client = pg.getPgClient();
await client.connect();
for (const name of ["pantryrefit", "pantryrefit_test"]) {
  const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (found.rowCount === 0) await pg.createDatabase(name);
}
await client.end();

console.log("PostgreSQL is ready on port 5433. Leave this running; press Ctrl+C to stop.");

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await pg.stop();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
