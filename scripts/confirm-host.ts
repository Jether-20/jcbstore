import { createInterface } from "node:readline/promises";

/** Asks the person running a script to type the database host back before anything is written. */
export async function confirmHost(host: string, action: string) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`This ${action} on ${host}.\nType the host to go on: `);
    if (answer.trim() !== host) throw new Error("The host did not match. Nothing was changed.");
  } finally {
    rl.close();
  }
}
