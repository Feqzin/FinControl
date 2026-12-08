import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DASHBOARD_LAYOUT, isDashboardLayout, moveDashboardBlock } from "../../shared/dashboard-layout";

test("layout aceita ordem, larguras e visibilidade sem perder blocos", () => {
  assert.ok(isDashboardLayout(DEFAULT_DASHBOARD_LAYOUT));
  assert.ok(isDashboardLayout([...DEFAULT_DASHBOARD_LAYOUT].reverse().map(block => ({ ...block, width: "half", hidden: true }))));
  assert.equal(isDashboardLayout([]), false);
  assert.equal(isDashboardLayout([...DEFAULT_DASHBOARD_LAYOUT.slice(1), DEFAULT_DASHBOARD_LAYOUT[1]]), false);
  for (const change of [{ id: "admin" }, { width: "huge" }, { hidden: "false" }]) {
    assert.equal(isDashboardLayout(DEFAULT_DASHBOARD_LAYOUT.map((block, index) => index ? block : { ...block, ...change })), false);
  }
});

test("arrastar preserva preferências e move para os dois sentidos sem alterar original", () => {
  const layout = DEFAULT_DASHBOARD_LAYOUT.map(block => ({ ...block, hidden: block.id === "atalhos" }));
  const moved = moveDashboardBlock(layout, "receber", "saldo");
  assert.deepEqual(moved.map(block => block.id), ["receber", "saldo", "atalhos", "proxima"]);
  assert.equal(moved.find(block => block.id === "atalhos")?.hidden, true);
  assert.deepEqual(moveDashboardBlock(moved, "receber", "proxima"), layout);
  assert.equal(layout[0].id, "saldo");
});
