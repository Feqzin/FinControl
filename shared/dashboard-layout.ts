import { DASHBOARD_SHORTCUT_OPTIONS } from "./dashboard-shortcuts.js";

export const DASHBOARD_BLOCKS = [
  { id: "saldo", title: "Resumo do saldo", width: 100 },
  { id: "atalhos", title: "Atalhos", width: 100 },
  { id: "proxima", title: "Próxima conta", width: 50 },
  { id: "receber", title: "Dinheiro para receber", width: 50 },
] as const;

export type DashboardBlockId = typeof DASHBOARD_BLOCKS[number]["id"];
export type DashboardShortcutSize = { width: number; height: number };
export type DashboardShortcutSizes = Record<string, DashboardShortcutSize>;
export type DashboardBlock = { id: DashboardBlockId; width: number; height: number | null; hidden: boolean; shortcutSizes?: DashboardShortcutSizes };
export type DashboardLayout = DashboardBlock[];
export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = DASHBOARD_BLOCKS.map(({ id, width }) => ({ id, width, height: null, hidden: false }));

export function isDashboardLayout(value: unknown): value is DashboardLayout {
  if (!Array.isArray(value) || value.length !== DASHBOARD_BLOCKS.length) return false;
  const ids = new Set<string>();
  return value.every(block => {
    if (!block || typeof block !== "object") return false;
    const valid = DASHBOARD_BLOCKS.some(item => item.id === block.id)
      && !ids.has(block.id) && Number.isFinite(block.width) && block.width >= 10 && block.width <= 100
      && (block.height === null || (Number.isFinite(block.height) && block.height >= 120 && block.height <= 2000))
      && (block.shortcutSizes === undefined || (block.id === "atalhos" && isDashboardShortcutSizes(block.shortcutSizes)))
      && typeof block.hidden === "boolean";
    ids.add(block.id);
    return valid;
  });
}

export function isDashboardShortcutSizes(value: unknown): value is DashboardShortcutSizes {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).length <= DASHBOARD_SHORTCUT_OPTIONS.length && Object.entries(value).every(([url, size]) =>
    DASHBOARD_SHORTCUT_OPTIONS.some(option => option.url === url) && size && typeof size === "object"
    && Number.isFinite(size.width) && size.width >= 10 && size.width <= 100
    && Number.isFinite(size.height) && size.height >= 88 && size.height <= 800);
}

/** Preserve previous half/full layouts when upgrading to continuous dimensions. */
export function normalizeDashboardLayout(value: unknown): DashboardLayout | null {
  if (isDashboardLayout(value)) return value.map(block => block.id === "atalhos" && block.height !== null ? { ...block, height: null } : block);
  if (!Array.isArray(value)) return null;
  const migrated = value.map(block => block && typeof block === "object" ? {
    ...block,
    width: block.width === "full" ? 100 : block.width === "half" ? 50 : block.width,
    height: block.height === undefined ? null : block.height,
  } : block);
  return isDashboardLayout(migrated) ? migrated.map(block => block.id === "atalhos" ? { ...block, height: null } : block) : null;
}

export const DASHBOARD_LAYOUT_GAP = 16;
export type ResizeAxis = "x" | "y" | "both";
export function resizeDashboardBlock(start: { width: number; height: number }, delta: { x: number; y: number }, containerWidth: number, axis: ResizeAxis, limits: { minWidth?: number; minHeight?: number; maxHeight?: number; gap?: number } = {}) {
  const canvas = Math.max(1, containerWidth);
  const widthPx = Math.min(canvas, Math.max(Math.min(limits.minWidth ?? 280, canvas), start.width + (axis === "y" ? 0 : delta.x)));
  const height = Math.round(Math.min(limits.maxHeight ?? 2000, Math.max(limits.minHeight ?? 120, start.height + (axis === "x" ? 0 : delta.y))));
  const gap = limits.gap ?? DASHBOARD_LAYOUT_GAP;
  const width = Math.min(100, Math.max(10, (widthPx + gap) / (canvas + gap) * 100));
  return { width: Math.round(width * 10000) / 10000, height, widthPx: Math.round(widthPx) };
}

export function dashboardBlockBasis(width: number): string {
  return `calc(${width}% - ${DASHBOARD_LAYOUT_GAP * (1 - width / 100)}px)`;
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

