export const DASHBOARD_BLOCKS = [
  { id: "saldo", title: "Resumo do saldo", width: "full" },
  { id: "atalhos", title: "Atalhos", width: "full" },
  { id: "proxima", title: "Próxima conta", width: "half" },
  { id: "receber", title: "Dinheiro para receber", width: "half" },
] as const;

export type DashboardBlockId = typeof DASHBOARD_BLOCKS[number]["id"];
export type DashboardBlock = { id: DashboardBlockId; width: "full" | "half"; hidden: boolean };
export type DashboardLayout = DashboardBlock[];
export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = DASHBOARD_BLOCKS.map(({ id, width }) => ({ id, width, hidden: false }));

export function isDashboardLayout(value: unknown): value is DashboardLayout {
  if (!Array.isArray(value) || value.length !== DASHBOARD_BLOCKS.length) return false;
  const ids = new Set<string>();
  return value.every(block => {
    if (!block || typeof block !== "object") return false;
    const valid = DASHBOARD_BLOCKS.some(item => item.id === block.id)
      && !ids.has(block.id) && (block.width === "full" || block.width === "half")
      && typeof block.hidden === "boolean";
    ids.add(block.id);
    return valid;
  });
}

export function moveDashboardBlock(layout: DashboardLayout, from: DashboardBlockId, to: DashboardBlockId): DashboardLayout {
  const source = layout.findIndex(block => block.id === from);
  const target = layout.findIndex(block => block.id === to);
  if (source < 0 || target < 0 || source === target) return layout;
  const next = [...layout];
  const [block] = next.splice(source, 1);
  next.splice(target, 0, block);
  return next;
}
