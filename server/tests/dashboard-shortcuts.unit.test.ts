import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Pool } from "pg";
import { once } from "node:events";
import { registerDashboardShortcutsRoutes } from "../dashboard-shortcuts-routes";

test("atalhos exigem autenticação, validam escolhas e isolam cada conta", async () => {
  const saved = new Map<string, string[]>();
  const pool = {
    async query(sql: string, params: unknown[]) {
      const userId = params[0] as string;
      if (sql.startsWith("SELECT")) {
        return { rows: saved.has(userId) ? [{ shortcuts: saved.get(userId) }] : [] };
      }
      saved.set(userId, JSON.parse(params[1] as string) as string[]);
      return { rows: [] };
    },
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  registerDashboardShortcutsRoutes(app, pool, (req, res, next) => {
    const id = req.header("x-test-user");
    if (!id) return res.sendStatus(401);
    req.user = { id } as Express.User;
    next();
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/api/dashboard/shortcuts`;

    assert.equal((await fetch(url)).status, 401);
    assert.deepEqual(await (await fetch(url, { headers: { "x-test-user": "a" } })).json(), { shortcuts: null });

    const put = (id: string, shortcuts: unknown) => fetch(url, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-test-user": id },
      body: JSON.stringify({ shortcuts }),
    });
    assert.equal((await put("a", ["/pessoas", "/pessoas"])).status, 400);
    assert.equal((await put("a", ["/admin"])).status, 400);
    assert.equal((await put("a", ["/renda", "/servicos"])).status, 200);
    assert.deepEqual(await (await fetch(url, { headers: { "x-test-user": "a" } })).json(), {
      shortcuts: ["/renda", "/servicos"],
    });
    assert.deepEqual(await (await fetch(url, { headers: { "x-test-user": "b" } })).json(), { shortcuts: null });
    assert.equal((await put("a", [])).status, 200);
    assert.deepEqual(await (await fetch(url, { headers: { "x-test-user": "a" } })).json(), { shortcuts: [] });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("organização exige sessão, valida blocos e persiste por conta", async () => {
  const { DEFAULT_DASHBOARD_LAYOUT } = await import("../../shared/dashboard-layout");
  const saved = new Map<string, unknown>();
  const pool = { async query(sql: string, params: unknown[]) {
    const id = params[0] as string;
    if (sql.startsWith("SELECT")) return { rows: saved.has(id) ? [{ layout: saved.get(id) }] : [] };
    saved.set(id, JSON.parse(params[1] as string));
    return { rows: [] };
  } } as unknown as Pool;
  const app = express();
  app.use(express.json());
  registerDashboardShortcutsRoutes(app, pool, (req, res, next) => {
    const id = req.header("x-test-user");
    if (!id) return res.sendStatus(401);
    req.user = { id } as Express.User;
    next();
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/api/dashboard/layout`;
    const get = async (id: string) => (await fetch(url, { headers: { "x-test-user": id } })).json();
    const put = (layout: unknown, id?: string) => fetch(url, { method: "PUT", headers: { "content-type": "application/json", ...(id ? { "x-test-user": id } : {}) }, body: JSON.stringify({ layout, userId: "other" }) });
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await put(DEFAULT_DASHBOARD_LAYOUT)).status, 401);
    assert.equal((await put([], "a")).status, 400);
    const layout = [...DEFAULT_DASHBOARD_LAYOUT].reverse().map(block => ({ ...block, hidden: block.id === "saldo", width: 37.4, height: block.id === "atalhos" ? null : 319 }));
    assert.equal((await put(layout, "a")).status, 200);
    assert.deepEqual(await get("a"), { layout });
    assert.equal((await put(layout.map((block, index) => index ? block : { ...block, height: 9999 }), "a")).status, 400);
    assert.deepEqual(await get("a"), { layout });
    assert.deepEqual(await get("b"), { layout: DEFAULT_DASHBOARD_LAYOUT });
    const custom = layout.map(block => block.id === "atalhos" ? { ...block, shortcutSizes: { "/pessoas": { width: 41.25, height: 170 }, "/renda": { width: 27.5, height: 95 } } } : block);
    assert.equal((await put(custom, "a")).status, 200);
    assert.deepEqual(await get("a"), { layout: custom });
    assert.deepEqual(await get("b"), { layout: DEFAULT_DASHBOARD_LAYOUT });
    assert.equal((await put(custom.map(block => block.id === "atalhos" ? { ...block, shortcutSizes: { "/unknown": { width: 30, height: 120 } } } : block), "a")).status, 400);

    saved.set("legacy", DEFAULT_DASHBOARD_LAYOUT.map(block => ({ id: block.id, hidden: block.hidden, width: block.width === 100 ? "full" : "half" })));
    assert.deepEqual(await get("legacy"), { layout: DEFAULT_DASHBOARD_LAYOUT });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
