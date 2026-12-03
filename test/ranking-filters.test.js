import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

// Exercise the browser's real filtering functions with synthetic study data.
const source = await fs.readFile(new URL("../public/app.js", import.meta.url), "utf8");
const functions = ["rawVariableValues", "filteredRecords", "questionKind", "interactiveDatasetVariables", "shareOfTotal"]
  .map((name) => {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `Missing browser function: ${name}`);
    return source.slice(start, source.indexOf("\n}\n", start) + 2);
  }).join("\n");

function browser() {
  const state = {
    dataset: { records: [
      { id: 1, r1: "A", r2: "B", country: "DE" },
      { id: 2, r1: "A", r2: "C", country: "DE" },
      { id: 3, r1: "B", r2: "A", country: "DE" },
      { id: 4, r1: " A ", r2: "B", country: "US" },
    ] },
    variables: [
      { id: "ranking", kind: "ranking", question: { type: "ranking", columns: [{ key: "r1" }, { key: "r2" }] } },
      { id: "country", kind: "categorical", columnKey: "country" },
    ],
    interactiveFilters: [],
  };
  const context = vm.createContext({ state });
  vm.runInContext(functions, context);
  return { state, context, ids: (filters) => Array.from(context.filteredRecords(filters), (record) => record.id) };
}

const ranking = (...conditions) => ({ variableId: "ranking", mode: "ranking", conditions });

test("ranking filters combine rank conditions and preserve other active filters", () => {
  const { state, ids } = browser();
  const first = ranking({ rankKey: "r1", option: "A" });
  const pair = ranking({ rankKey: "r1", option: "A" }, { rankKey: "r2", option: "B" });
  assert.deepEqual(ids([first]), [1, 2, 4]);
  assert.deepEqual(ids([pair]), [1, 4]);
  state.interactiveFilters = [pair, { variableId: "country", value: "DE" }];
  assert.deepEqual(ids(), [1]);
  assert.deepEqual(ids([ranking({ rankKey: "r1", option: "missing" })]), []);
  assert.deepEqual(ids([]), [1, 2, 3, 4]);
});

test("ranking questions appear in the interactive dashboard and percentages handle empty studies", () => {
  const { context } = browser();
  assert.equal(context.questionKind({ type: "ranking", columns: [{}, {}] }), "ranking");
  assert.ok(context.interactiveDatasetVariables().some(({ id }) => id === "ranking"));
  assert.equal(context.shareOfTotal(1, 4), "25 %");
  assert.equal(context.shareOfTotal(0, 0), "0 %");
  assert.equal(context.shareOfTotal(1, 1000), "0,1 %");
});
