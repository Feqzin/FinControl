import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DASHBOARD_LAYOUT, isDashboardLayout, isDashboardShortcutSizes, normalizeDashboardLayout, resizeDashboardBlock, moveDashboardBlock } from "../../shared/dashboard-layout";

test("layout aceita ordem, larguras e visibilidade sem perder blocos", () => {
  assert.ok(isDashboardLayout(DEFAULT_DASHBOARD_LAYOUT));
  assert.ok(isDashboardLayout([...DEFAULT_DASHBOARD_LAYOUT].reverse().map(block => ({ ...block, width: 37.125, height: 319, hidden: true }))));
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


test("preferências anteriores mantêm ordem, visibilidade e proporções ao migrar", () => {
  const legacy = [...DEFAULT_DASHBOARD_LAYOUT].reverse().map(block => ({ id: block.id, hidden: block.id === "saldo", width: block.width === 100 ? "full" : "half" }));
  const layout = normalizeDashboardLayout(legacy);
  assert.ok(layout);
  assert.deepEqual(layout.map(block => block.id), legacy.map(block => block.id));
  assert.equal(layout.find(block => block.id === "saldo")?.width, 100);
  assert.equal(layout.find(block => block.id === "saldo")?.hidden, true);
  assert.equal(layout[0].height, null);
  assert.equal(normalizeDashboardLayout([{ id: "unknown", width: "full" }]), null);
});

test("redimensionamento é contínuo nos dois eixos e respeita limites físicos", () => {
  const start = { width: 500, height: 300 };
  const one = resizeDashboardBlock(start, { x: 1, y: 1 }, 1000, "both");
  const two = resizeDashboardBlock(start, { x: 2, y: 2 }, 1000, "both");
  assert.ok(two.width > one.width);
  assert.equal(two.height - one.height, 1);
  assert.equal(one.widthPx, 501);
  assert.equal(one.height, 301);
  assert.equal(resizeDashboardBlock(start, { x: -10000, y: -10000 }, 1000, "both").widthPx, 280);
  assert.equal(resizeDashboardBlock(start, { x: 10000, y: 10000 }, 1000, "both").width, 100);
  assert.equal(resizeDashboardBlock(start, { x: 0, y: -10000 }, 1000, "both").height, 120);
  assert.equal(resizeDashboardBlock(start, { x: 0, y: 10000 }, 1000, "both").height, 2000);
  assert.equal(resizeDashboardBlock(start, { x: 5, y: 99 }, 1000, "x").height, start.height);
  assert.equal(resizeDashboardBlock(start, { x: 99, y: 5 }, 1000, "y").widthPx, start.width);
});

test("largura inválida, altura excessiva e valores não finitos são rejeitados", () => {
  for (const change of [{ width: NaN }, { width: Infinity }, { width: 0 }, { width: 101 }, { height: 119 }, { height: 2001 }, { height: Infinity }]) {
    assert.equal(isDashboardLayout(DEFAULT_DASHBOARD_LAYOUT.map((block, index) => index ? block : { ...block, ...change })), false);
  }
});


test("dimensões individuais dos atalhos aceitam somente destinos e medidas válidos", () => {
  const sizes = { "/pessoas": { width: 41.23, height: 170 }, "/renda": { width: 27.5, height: 95 } };
  assert.ok(isDashboardShortcutSizes(sizes));
  const layout = DEFAULT_DASHBOARD_LAYOUT.map(block => block.id === "atalhos" ? { ...block, shortcutSizes: sizes } : block);
  assert.ok(isDashboardLayout(layout));
  assert.deepEqual(normalizeDashboardLayout(layout), layout);
  for (const value of [{ "/admin": { width: 30, height: 120 } }, { "/pessoas": { width: 30, height: 87 } }, { "/pessoas": { width: 101, height: 120 } }, { "/pessoas": { width: 30, height: 801 } }, []]) assert.equal(isDashboardShortcutSizes(value), false);
  const tiny = resizeDashboardBlock({ width: 400, height: 112 }, { x: -900, y: -900 }, 1200, "both", { minWidth: 148, minHeight: 88, maxHeight: 800, gap: 12 });
  assert.equal(tiny.height, 88);
  assert.equal(tiny.widthPx, 148);
});

test("altura antiga do agrupador não corta atalhos independentes", () => {
  const layout = DEFAULT_DASHBOARD_LAYOUT.map(block => block.id === "atalhos" ? { ...block, height: 120, shortcutSizes: { "/servicos": { width: 50, height: 300 } } } : block);
  const normalized = normalizeDashboardLayout(layout);
  assert.equal(normalized?.find(block => block.id === "atalhos")?.height, null);
  assert.equal(normalized?.find(block => block.id === "atalhos")?.shortcutSizes?.["/servicos"].height, 300);
});
