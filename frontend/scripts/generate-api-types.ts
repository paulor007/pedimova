import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  API_SERVICES,
  generateApiTypes,
  type OpenApiDescription,
} from "./apiTypes.ts";

/*
 * npm run api:types writes the types of each service, as in
 * src/services/masterdataApi.ts, from its contract in contracts/. With
 * --check it writes nothing and fails when a file is not what the contract
 * generates, as the test of the generator also does.
 */
for (const service of API_SERVICES) {
  const description = JSON.parse(
    await readFile(service.contract, "utf8"),
  ) as OpenApiDescription;
  const generated = await generateApiTypes(description, service);
  const output = fileURLToPath(service.output);

  if (process.argv.includes("--check")) {
    const current = await readFile(service.output, "utf8").catch(() => "");

    if (current.replaceAll("\r\n", "\n") !== generated) {
      console.error(`${output} is out of date: run npm run api:types.`);
      process.exitCode = 1;
    } else {
      console.log(`${output} matches the contract.`);
    }
  } else {
    await writeFile(service.output, generated, "utf8");
    console.log(`Wrote ${output}.`);
  }
}
