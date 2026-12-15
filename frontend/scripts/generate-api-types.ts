import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  CONTRACT,
  OUTPUT,
  generateApiTypes,
  type OpenApiDescription,
} from "./apiTypes.ts";

/*
 * npm run api:types writes src/services/masterdataApi.ts from the contract
 * in contracts/. With --check it writes nothing and fails when the file is
 * not what the contract generates, as the test of the generator also does.
 */
const description = JSON.parse(
  await readFile(CONTRACT, "utf8"),
) as OpenApiDescription;
const generated = await generateApiTypes(description);
const output = fileURLToPath(OUTPUT);

if (process.argv.includes("--check")) {
  const current = await readFile(OUTPUT, "utf8").catch(() => "");

  if (current.replaceAll("\r\n", "\n") !== generated) {
    console.error(`${output} is out of date: run npm run api:types.`);
    process.exitCode = 1;
  } else {
    console.log(`${output} matches the contract.`);
  }
} else {
  await writeFile(OUTPUT, generated, "utf8");
  console.log(`Wrote ${output}.`);
}
