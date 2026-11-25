// Prints the funded e2e account addresses (generating missing mnemonics
// into notes/e2e/ first). Paste these into gnodev's -add-account flags:
//   npm run e2e:keys

import { addressOf } from "./chain.ts";

for (const id of ["poster", "workerA", "workerB"] as const) {
  console.log(`${id}\t${await addressOf(id)}`);
}
