import { ResizableDashboardShortcut } from "./ResizableDashboardShortcut";
import type { DashboardShortcutSizes, DashboardShortcutSize } from "@shared/dashboard-layout";
import {
  BarChart3, CalendarDays, CreditCard, History,
  PiggyBank, Receipt, Repeat, Pencil, Check, X, Plus, Target, Users, Wallet, Calculator, Calendar, GripVertical, Replace, Equal, SlidersHorizontal,
} from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUIPreferences } from "@/context/ui-preferences";
import { DASHBOARD_SHORTCUT_OPTIONS, MAX_DASHBOARD_SHORTCUTS, moveDashboardShortcut } from "@shared/dashboard-shortcuts";

const icons: Record<string, typeof Users> = {
  "/pessoas": Users, "/dividas": Receipt, "/cartoes": CreditCard, "/renda": Wallet,
  "/patrimonio": PiggyBank, "/servicos": Repeat, "/metas": Target,
  "/calendario": CalendarDays, "/previsao": Calendar, "/historico": History,
  "/simulador": Calculator, "/relatorios": BarChart3,
};

export function DashboardQuickActions({ onNavigate, editing: externalEditing, sizes = {}, onSizeChange, onEqualSizes }: { onNavigate: (url: string) => void; editing?: boolean; sizes?: DashboardShortcutSizes; onSizeChange?: (url: string, size: DashboardShortcutSize) => void; onEqualSizes?: (urls: string[], size: DashboardShortcutSize) => void }) {
  const { prefs, setDashboardQuickActions, isEssentialMode } = useUIPreferences();
  const [localEditing, setEditing] = useState(false);
  const editing = externalEditing ?? localEditing;
  const [drag, setDrag] = useState<{ url: string; x: number; y: number; overUrl: string | null } | null>(null);

  const [toolsHost, setToolsHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setToolsHost(editing && externalEditing !== undefined ? document.getElementById("dashboard-shortcut-tools") : null); }, [editing, externalEditing]);

  const targetAt = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const target = document.elementFromPoint(event.clientX, event.clientY);
    return target?.closest<HTMLElement>("[data-quick-action-url]")?.dataset.quickActionUrl ?? null;
  };

  const onDragStart = (url: string, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!editing) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ url, x: event.clientX, y: event.clientY, overUrl: null });
  };

  const onDragMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    setDrag((current) => current && ({
      ...current, x: event.clientX, y: event.clientY, overUrl: targetAt(event),
    }));
  };

  const onDragEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const destination = targetAt(event);
    if (editing && drag && destination && drag.url !== destination) {
      setDashboardQuickActions(moveDashboardShortcut(prefs.dashboardQuickActions, drag.url, destination));
    }
    setDrag(null);
  };

  const onArrowKey = (url: string, event: KeyboardEvent<HTMLButtonElement>) => {
    const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1
      : event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : 0;
    if (!editing || !delta) return;
    event.preventDefault();
    const index = prefs.dashboardQuickActions.indexOf(url);
    const neighbor = prefs.dashboardQuickActions[index + delta];
    if (neighbor) setDashboardQuickActions(moveDashboardShortcut(prefs.dashboardQuickActions, url, neighbor));
  };

  return (
    <section aria-label="Atalhos do painel" data-testid="essencial-atalhos-uteis" onKeyDown={event => { if (event.key === "Escape" && externalEditing === undefined) { setEditing(false); setDrag(null); } }}>
      {externalEditing !== undefined ? (editing && toolsHost ? createPortal(<Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Opções dos atalhos" title="Opções dos atalhos"><SlidersHorizontal className="h-4 w-4" /></Button></PopoverTrigger><PopoverContent align="end" className="w-72 space-y-3 rounded-xl p-4"><h3 className="text-sm font-semibold">Opções dos atalhos</h3><p className="text-xs text-muted-foreground">Estas opções alteram os botões deste grupo. Arraste pela alça para reordenar e use o canto direito para ajustar cada tamanho. Salve os tamanhos em Salvar organização.</p><div className="flex flex-col gap-2">        {editing && onEqualSizes && <Button type="button" variant="outline" size="sm" onClick={() => { const width = 100 / Math.max(1, prefs.dashboardQuickActions.length); const height = sizes[prefs.dashboardQuickActions[0]]?.height ?? 112; onEqualSizes(prefs.dashboardQuickActions, { width, height }); }}><Equal className="mr-1 h-4 w-4" />Igualar tamanhos</Button>}
        {editing && <Popover>
          <PopoverTrigger asChild><Button type="button" variant="outline" size="sm" className="rounded-xl" disabled={prefs.dashboardQuickActions.length >= MAX_DASHBOARD_SHORTCUTS}><Plus className="mr-1 h-4 w-4" />Adicionar atalho</Button></PopoverTrigger>
          <PopoverContent align="end" className="max-h-[60dvh] w-64 overflow-y-auto rounded-xl p-2">
            <p className="px-2 py-2 text-xs text-muted-foreground">Escolha até {MAX_DASHBOARD_SHORTCUTS} atalhos.</p>
            {DASHBOARD_SHORTCUT_OPTIONS.filter(option => !prefs.dashboardQuickActions.includes(option.url)).map(option => <Button key={option.url} type="button" variant="ghost" className="w-full justify-start" disabled={prefs.dashboardQuickActions.length >= MAX_DASHBOARD_SHORTCUTS} onClick={() => setDashboardQuickActions([...prefs.dashboardQuickActions, option.url])}>{option.title}</Button>)}
          </PopoverContent>
        </Popover>}
</div></PopoverContent></Popover>, toolsHost) : null) : <div className="mb-2 flex justify-end gap-2">{editing && (<Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Opções dos atalhos" title="Opções dos atalhos"><SlidersHorizontal className="h-4 w-4" /></Button></PopoverTrigger><PopoverContent align="end" className="w-72 space-y-3 rounded-xl p-4"><h3 className="text-sm font-semibold">Opções dos atalhos</h3><p className="text-xs text-muted-foreground">Estas opções alteram os botões deste grupo. Arraste pela alça para reordenar e use o canto direito para ajustar cada tamanho. Salve os tamanhos em Salvar organização.</p><div className="flex flex-col gap-2">        {editing && onEqualSizes && <Button type="button" variant="outline" size="sm" onClick={() => { const width = 100 / Math.max(1, prefs.dashboardQuickActions.length); const height = sizes[prefs.dashboardQuickActions[0]]?.height ?? 112; onEqualSizes(prefs.dashboardQuickActions, { width, height }); }}><Equal className="mr-1 h-4 w-4" />Igualar tamanhos</Button>}
        {editing && <Popover>
          <PopoverTrigger asChild><Button type="button" variant="outline" size="sm" className="rounded-xl" disabled={prefs.dashboardQuickActions.length >= MAX_DASHBOARD_SHORTCUTS}><Plus className="mr-1 h-4 w-4" />Adicionar atalho</Button></PopoverTrigger>
          <PopoverContent align="end" className="max-h-[60dvh] w-64 overflow-y-auto rounded-xl p-2">
            <p className="px-2 py-2 text-xs text-muted-foreground">Escolha até {MAX_DASHBOARD_SHORTCUTS} atalhos.</p>
            {DASHBOARD_SHORTCUT_OPTIONS.filter(option => !prefs.dashboardQuickActions.includes(option.url)).map(option => <Button key={option.url} type="button" variant="ghost" className="w-full justify-start" disabled={prefs.dashboardQuickActions.length >= MAX_DASHBOARD_SHORTCUTS} onClick={() => setDashboardQuickActions([...prefs.dashboardQuickActions, option.url])}>{option.title}</Button>)}
          </PopoverContent>
        </Popover>}
</div></PopoverContent></Popover>)}        {externalEditing === undefined && <Button type="button" variant={editing ? "outline" : "ghost"} size={editing ? "sm" : "icon"} className="rounded-xl" data-testid="button-customize-quick-actions" aria-label={editing ? "Concluir edição dos atalhos" : "Editar atalhos"} title={editing ? "Concluir edição" : "Editar atalhos"} aria-pressed={editing} onClick={() => { setEditing(value => !value); setDrag(null); }}>
          {editing ? <><Check className="mr-1 h-4 w-4" />Concluir</> : <Pencil className="h-4 w-4" aria-hidden="true" />}
        </Button>}
</div>}
      <div className="flex flex-wrap items-start gap-4">
        {prefs.dashboardQuickActions.map((url) => {
          const action = DASHBOARD_SHORTCUT_OPTIONS.find((item) => item.url === url);
          if (!action) return null;
          const Icon = icons[url];
          return (
            <ResizableDashboardShortcut key={url} url={url} title={action.title} size={sizes[url] ?? { width: 100 / Math.min(3, Math.max(1, prefs.dashboardQuickActions.length)), height: 112 }} editing={editing} onChange={onSizeChange ? size => onSizeChange(url, size) : undefined}
              className={`group relative rounded-xl border bg-card transition-colors ${isEssentialMode ? "essential-surface" : ""} ${drag?.overUrl === url && drag.url !== url ? "border-primary ring-2 ring-primary/50" : "border-border"} ${drag?.url === url ? "opacity-50" : ""}`}>
              <Button type="button" variant="ghost"
                style={{ height: "100%", minHeight: 0 }}
                className={`dashboard-shortcut-button w-full flex-col gap-2 rounded-xl px-4 py-4 text-center ${isEssentialMode ? "essential-shortcut" : ""}`}
                onClick={() => { if (!editing) onNavigate(url); }} aria-disabled={editing} tabIndex={editing ? -1 : 0} data-testid={`quick-action-${url.slice(1)}`}>
                <span className={isEssentialMode ? "essential-icon" : ""}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <span className="text-sm font-medium">{action.title}</span>
              </Button>
              {editing && <button type="button"
                className="absolute left-0 top-0 flex h-full w-10 cursor-grab touch-none items-center justify-center rounded-l-xl text-muted-foreground active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label={`Arrastar ${action.title} para reordenar. Use as setas do teclado.`}
                onPointerDown={(event) => onDragStart(url, event)}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(event) => onArrowKey(url, event)}>
                <GripVertical className="h-5 w-5" aria-hidden="true" />
              </button>}
              {editing && (
                <div className="absolute right-2 top-2 flex items-center rounded-lg bg-card/95 shadow-sm [@media(hover:hover)]:opacity-0 group-hover:!opacity-100 group-focus-within:!opacity-100 transition-opacity">
                  <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Substituir atalho ${action.title}`} title="Substituir atalho"><Replace className="h-4 w-4" /></Button></PopoverTrigger><PopoverContent align="end" className="max-h-[60dvh] w-64 overflow-y-auto p-2"><p className="p-2 text-xs text-muted-foreground">Substituir {action.title} por:</p>{DASHBOARD_SHORTCUT_OPTIONS.filter(option => !prefs.dashboardQuickActions.includes(option.url)).map(option => <Button key={option.url} variant="ghost" className="w-full justify-start" onClick={() => { onSizeChange?.(option.url, sizes[url] ?? {width: 100 / Math.min(3, prefs.dashboardQuickActions.length), height: 112}); setDashboardQuickActions(prefs.dashboardQuickActions.map(item => item === url ? option.url : item)); }}>{option.title}</Button>)}</PopoverContent></Popover>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Remover atalho ${action.title}`} title={`Remover ${action.title}`} onClick={() => setDashboardQuickActions(prefs.dashboardQuickActions.filter(item => item !== url))}><X className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
              )}
            </ResizableDashboardShortcut>
          );
        })}
      </div>
      <p className="sr-only" aria-live="polite">Ordem atual: {prefs.dashboardQuickActions.map((url) => DASHBOARD_SHORTCUT_OPTIONS.find((item) => item.url === url)?.title).join(", ")}</p>
      {drag && (
        <div className="pointer-events-none fixed z-[100] rounded-lg border border-primary bg-card px-4 py-2 text-sm font-medium shadow-lg"
          style={{ left: drag.x + 12, top: drag.y + 12 }} aria-hidden="true">
          {DASHBOARD_SHORTCUT_OPTIONS.find((item) => item.url === drag.url)?.title}
        </div>
      )}
    </section>
  );
}
