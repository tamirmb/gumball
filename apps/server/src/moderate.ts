// Hides people from the public leaderboard. Runs next to the app, inside its container:
// docker compose exec app node --import tsx src/moderate.ts hide <handle>
import { existsSync } from "node:fs";
import { openDatabase } from "./db/database.js";
import { listHandles, setHidden } from "./publicLeaderboard.js";

const USAGE = `Usage: node --import tsx src/moderate.ts <command>

  list              Show everyone on the public leaderboard, and who is hidden
  hide <handle>     Hide someone, even if they leave and join again
  unhide <handle>   Show them again
`;

function run(command: string | undefined, handle: string | undefined): void {
  const path = process.env.DATABASE_PATH;
  // Opening a path that does not exist would create an empty database.
  if (!path || !existsSync(path)) throw new Error("DATABASE_PATH must point to the database");
  const needsHandle = command === "hide" || command === "unhide";
  if ((!needsHandle && command !== "list") || needsHandle === (handle === undefined)) throw new Error(USAGE);

  const database = openDatabase(path);
  try {
    if (!needsHandle) {
      for (const person of listHandles(database)) {
        const state = person.hiddenAt ? `hidden since ${person.hiddenAt.toISOString()}` : "visible";
        console.log(`${person.handle}  ${state}${person.joinedAt ? "" : ", has left"}`);
      }
      return;
    }
    if (!setHidden(database, handle!, command === "hide")) throw new Error(`Nobody has the handle ${handle}`);
    console.log(`${handle} is ${command === "hide" ? "hidden" : "no longer hidden"}`);
  } finally {
    database.$client.close();
  }
}

try {
  run(process.argv[2], process.argv[3]);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
