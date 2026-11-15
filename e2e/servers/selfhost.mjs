import {createFixtureServer} from '../support/server.mjs';
import {testPort} from '../support/environment.mjs';
import { copyFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build as core } from "../../runtime/build-core.mjs";
import { build as component } from "../../runtime/build.mjs";
import {resourceLoanOracle} from "../../runtime/testing/resource-loan-oracle.mjs";
import {resourceLoanCases,resourceOutputCases} from "../../runtime/selfhost-front/resource-loans.mjs";
import {resourceExceptionalLoanCases} from "../../runtime/selfhost-front/resource-exceptions.mjs";
const root = resolve(process.env.WALZ_SELFHOST_TEST_ROOT ?? "target/selfhost-browser");
for (const [name, build] of [
  ["core", core],
  ["component", component],
])
  await build(
    "tests/component-fixtures/selfhost.walz",
    join(root, name, "selfhost"),
  );
for (const [name, build] of [["core", core], ["component", component]])
  await build("tests/component-fixtures/selfhost-resource-loans.walz", join(root,name,"loans"));
for (const [name, build] of [["core", core], ["component", component]])
  await build("tests/component-fixtures/selfhost-resource-source.walz", join(root,name,"resource-source"));
for (const [name, build] of [["core", core], ["component", component]])
  await build("tests/component-fixtures/selfhost-resource-compiler.walz", join(root,name,"resource-compiler"));
await copyFile(new URL("../../runtime/selfhost-front/resource-codegen.mjs", import.meta.url), join(root,"resource-codegen.mjs"));
await copyFile(new URL("../../runtime/testing/resource-core-host.mjs", import.meta.url), join(root,"resource-core-host.mjs"));
await copyFile(
  new URL("../../runtime/selfhost-gc/corpus.mjs", import.meta.url),
  join(root, "gc-corpus.mjs"),
);
await copyFile(
  new URL("../../examples/selfhost/gc.walz", import.meta.url),
  join(root, "gc-example.walz"),
);
await copyFile(
  new URL("../../runtime/selfhost-front/corpus.mjs", import.meta.url),
  join(root, "front-corpus.mjs"),
);
await copyFile(
  new URL("../../runtime/selfhost-front/macros.mjs", import.meta.url),
  join(root, "macros.mjs"),
);
await copyFile(
  new URL("../../runtime/selfhost-front/connections.mjs", import.meta.url),
  join(root, "connections.mjs"),
);
await copyFile(new URL("../../runtime/selfhost-front/parity.mjs", import.meta.url), join(root, "parity.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/budgets.mjs", import.meta.url), join(root, "budgets.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/bytes.mjs", import.meta.url), join(root, "bytes.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/scaling.mjs", import.meta.url), join(root, "scaling.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/serialization.mjs", import.meta.url), join(root, "serialization.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/tuning.mjs", import.meta.url), join(root, "tuning.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/abi.mjs", import.meta.url), join(root, "abi.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/control.mjs", import.meta.url), join(root, "control.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/ownership.mjs", import.meta.url), join(root, "ownership.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/ownership-loops.mjs", import.meta.url), join(root, "ownership-loops.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/imports.mjs", import.meta.url), join(root, "imports.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/exceptions.mjs", import.meta.url), join(root, "exceptions.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/ownership-control.mjs", import.meta.url), join(root, "ownership-control.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/ownership-precision.mjs", import.meta.url), join(root, "ownership-precision.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/resource-loans.mjs", import.meta.url), join(root,"resource-loans.mjs"));
await writeFile(join(root,"resource-loans-answers.json"),JSON.stringify(await resourceLoanOracle(resourceLoanCases.map(x=>x[1]))));
await writeFile(join(root,"resource-outputs-answers.json"),JSON.stringify(await resourceLoanOracle(resourceOutputCases.map(([,events,outputs])=>({version:2,events,outputs})))));
await copyFile(new URL("../../runtime/selfhost-front/resource-source.mjs", import.meta.url), join(root,"resource-source.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/resource-exceptions.mjs", import.meta.url), join(root,"resource-exceptions.mjs"));
await copyFile(new URL("../../runtime/selfhost-front/resource-hosts.mjs", import.meta.url), join(root,"resource-hosts.mjs"));
await writeFile(join(root,"resource-exceptions-answers.json"),JSON.stringify(await resourceLoanOracle(resourceExceptionalLoanCases.map(([,events])=>events))));
createFixtureServer({root, title:'Selfhost checks', htmlPaths:['/', '/core/', '/component/']})
  .listen(testPort('WALZ_SELFHOST_TEST_PORT', 41741), '127.0.0.1');
