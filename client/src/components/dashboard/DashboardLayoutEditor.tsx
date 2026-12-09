import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, GripHorizontal, Maximize2, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DASHBOARD_BLOCKS, DEFAULT_DASHBOARD_LAYOUT, normalizeDashboardLayout, moveDashboardBlock, dashboardBlockBasis, resizeDashboardBlock, type ResizeAxis, type DashboardBlockId, type DashboardLayout } from "@shared/dashboard-layout";

export function useDashboardLayout(enabled = true) {
  const { user } = useAuth();
  const client = useQueryClient();
  const activeAccount = useRef(user?.id);
  activeAccount.current = user?.id;
  const queryKey = ["/api/dashboard/layout", user?.id];
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  const query = useQuery<DashboardLayout>({
    queryKey,
    enabled: enabled && !!user?.id,
    queryFn: async ({ signal }): Promise<DashboardLayout> => {
      const response = await fetch("/api/dashboard/layout", { credentials: "include", signal });
      if (!response.ok) throw new Error("Não foi possível carregar sua organização.");
      const data = await response.json();
      const layout = normalizeDashboardLayout(data.layout);
      if (!layout) throw new Error("Organização inválida.");
      return layout;
    },
  });
  const save = useMutation({
    mutationFn: async ({ layout }: { layout: DashboardLayout; userId: string }) => {
      const response = await fetch("/api/dashboard/layout", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout }) });
      if (!response.ok) throw new Error("Não foi possível salvar. Suas alterações continuam aqui para tentar novamente.");
      return layout;
    },
    onSuccess: (layout, variables) => {
      if (variables.userId !== activeAccount.current) return;
      client.setQueryData(["/api/dashboard/layout", variables.userId], layout);
      setDraft(null);
    },
  });
  useEffect(() => { setDraft(null); }, [user?.id]);
  return {
    layout: draft ?? query.data ?? DEFAULT_DASHBOARD_LAYOUT,
    editing: draft !== null,
    loading: query.isLoading,
    loadError: query.isError,
    retry: () => { void query.refetch(); },
    saving: save.isPending,
    error: save.error?.message,
    start: () => { save.reset(); if (query.data) setDraft(query.data); },
    cancel: () => { if (!save.isPending) { setDraft(null); save.reset(); } },
    finish: () => { if (draft && user?.id) save.mutate({ layout: draft, userId: user.id }); },
    update: (layout: DashboardLayout) => { if (!save.isPending) setDraft(layout); },
  };
}

type Controller = ReturnType<typeof useDashboardLayout>;

export function DashboardLayoutButton({ editor }: { editor: Controller }) {
  if (editor.loadError) return <Button variant="outline" className="rounded-xl" onClick={editor.retry}>Recarregar personalização</Button>;
  return <Button type="button" variant={editor.editing ? "default" : "outline"} className="gap-2 rounded-xl" disabled={editor.loading || editor.saving} aria-pressed={editor.editing} onClick={editor.editing ? editor.finish : editor.start}>
    {editor.editing ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
    {editor.saving ? "Salvando..." : editor.editing ? "Salvar organização" : "Personalizar"}
  </Button>;
}

/** Measure the actual card at natural height so resizing never hides its actions. */
function DashboardBlockSurface({ id, children, editing, compact, onMinimum }: { id: DashboardBlockId; children: ReactNode; editing: boolean; compact: boolean; onMinimum: (id: DashboardBlockId, height: number) => void }) {
  const body = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = body.current;
    const card = node?.querySelector<HTMLElement>(".shadcn-card");
    const section = node?.closest<HTMLElement>("[data-dashboard-block]");
    if (!node || !card || !section) return;
    const measure = () => {
      const overhead = section.getBoundingClientRect().height - node.getBoundingClientRect().height;
      const previousHeight = card.style.height;
      const previousMin = card.style.minHeight;
      card.style.height = "auto";
      card.style.minHeight = "0";
      const natural = card.getBoundingClientRect().height;
      card.style.height = previousHeight;
      card.style.minHeight = previousMin;
      onMinimum(id, Math.ceil(natural + overhead));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(card);
    Array.from(card.children).forEach(child => observer.observe(child));
    measure();
    return () => observer.disconnect();
  }, [children, editing, compact, id, onMinimum]);
  return <div className="dashboard-widget-inner min-h-0 min-w-0 flex-1 rounded-2xl" ref={node => { body.current = node; if (node) node.inert = editing; }}>{children}</div>;
}

type SizePreview = { id: DashboardBlockId; width: number; height: number | null };
type ResizeGesture = { id: DashboardBlockId; pointer: number; x: number; y: number; width: number; height: number; savedHeight: number | null; canvas: number; axis: ResizeAxis; left?: boolean };
type DragGesture = { id: DashboardBlockId; pointer: number; x: number; y: number; over: DashboardBlockId | null; ghost: HTMLElement };

export function DashboardLayoutGrid({ editor, blocks }: { editor: Controller; blocks: Record<DashboardBlockId, ReactNode> }) {
  const grid = useRef<HTMLDivElement>(null);
  const minimumRef = useRef<Partial<Record<DashboardBlockId, number>>>({});
  const [minimums, setMinimums] = useState<Partial<Record<DashboardBlockId, number>>>({});
  const onMinimum = useCallback((id: DashboardBlockId, height: number) => {
    if (minimumRef.current[id] === height) return;
    minimumRef.current[id] = height;
    setMinimums(current => ({ ...current, [id]: height }));
  }, []);
  const measurement = useRef<HTMLOutputElement>(null);
  const resize = useRef<ResizeGesture | null>(null);
  const drag = useRef<DragGesture | null>(null);
  const frame = useRef<number | null>(null);
  const pendingPreview = useRef<SizePreview | null>(null);
  const [preview, setPreview] = useState<SizePreview | null>(null);
  const [dragView, setDragView] = useState<{ id: DashboardBlockId; over: DashboardBlockId | null } | null>(null);
  const changeBlock = (id: DashboardBlockId, change: Partial<DashboardLayout[number]>) => editor.update(editor.layout.map(block => block.id === id ? { ...block, ...change } : block));
  const atPointer = (event: PointerEvent) => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-dashboard-block]")?.dataset.dashboardBlock as DashboardBlockId | undefined;
  const stopGestures = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    resize.current = null;
    pendingPreview.current = null;
    drag.current?.ghost.remove();
    drag.current = null;
  };
  useEffect(() => () => stopGestures(), []);
  useEffect(() => {
    if (!editor.editing) { stopGestures(); setPreview(null); setDragView(null); }
  }, [editor.editing]);
  useLayoutEffect(() => {
    if (!preview || !measurement.current) return;
    const node = grid.current?.querySelector<HTMLElement>(`[data-dashboard-block="${preview.id}"]`);
    if (node) {
      const rect = node.getBoundingClientRect();
      measurement.current.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
    }
  }, [preview]);
  const cancelGesture = () => { stopGestures(); setPreview(null); setDragView(null); };
  const move = (id: DashboardBlockId, delta: number) => {
    const visible = editor.layout.filter(block => !block.hidden);
    const target = visible[visible.findIndex(block => block.id === id) + delta];
    if (target) editor.update(moveDashboardBlock(editor.layout, id, target.id));
  };
  const startDrag = (id: DashboardBlockId, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || editor.saving) return;
    const node = event.currentTarget.closest<HTMLElement>("[data-dashboard-block]");
    if (!node) return;
    stopGestures();
    setPreview(null);
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = node.getBoundingClientRect();
    const ghost = node.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("id");
    ghost.removeAttribute("data-dashboard-block");
    ghost.querySelectorAll("[id]").forEach(item => item.removeAttribute("id"));
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    Object.assign(ghost.style, { position: "fixed", left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, maxHeight: "60vh", minWidth: "0", flexBasis: "auto", pointerEvents: "none", zIndex: "250", opacity: "0.9", overflow: "hidden", background: "hsl(var(--card))", boxShadow: "0 20px 60px rgb(0 0 0 / .2)", transform: "translate3d(0, 0, 0)", willChange: "transform" });
    document.body.appendChild(ghost);
    drag.current = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, over: null, ghost };
    setDragView({ id, over: null });
  };
  const dragMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    current.ghost.style.transform = `translate3d(${event.clientX - current.x}px, ${event.clientY - current.y}px, 0)`;
    const over = atPointer(event) ?? null;
    if (over !== current.over) { current.over = over; setDragView({ id: current.id, over }); }
  };
  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    const target = atPointer(event);
    if (current && current.pointer === event.pointerId && target) editor.update(moveDashboardBlock(editor.layout, current.id, target));
    cancelGesture();
  };
  const sizeAt = (event: PointerEvent, gesture: ResizeGesture): SizePreview => {
    const size = resizeDashboardBlock(gesture, { x: (event.clientX - gesture.x) * (gesture.left ? -1 : 1), y: event.clientY - gesture.y }, gesture.canvas, gesture.axis, { minHeight: Math.max(120, minimumRef.current[gesture.id] ?? 120) });
    return { id: gesture.id, width: size.width, height: gesture.axis === "x" ? gesture.savedHeight : size.height };
  };
  const startResize = (id: DashboardBlockId, axis: ResizeAxis, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !grid.current || editor.saving) return;
    const node = event.currentTarget.closest<HTMLElement>("[data-dashboard-block]");
    const block = editor.layout.find(item => item.id === id);
    if (!node || !block) return;
    stopGestures();
    setDragView(null);
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = node.getBoundingClientRect();
    resize.current = { left: event.currentTarget.dataset.side === "left", id, pointer: event.pointerId, axis, x: event.clientX, y: event.clientY, width: rect.width, height: rect.height, savedHeight: block.height, canvas: grid.current.getBoundingClientRect().width };
    setPreview({ id, width: block.width, height: block.height });
  };
  const resizeMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!resize.current || resize.current.pointer !== event.pointerId) return;
    pendingPreview.current = sizeAt(event, resize.current);
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      setPreview(pendingPreview.current);
    });
  };
  const endResize = (event: PointerEvent<HTMLButtonElement>) => {
    const current = resize.current;
    if (current && current.pointer === event.pointerId && (Math.abs(event.clientX - current.x) > 1 || Math.abs(event.clientY - current.y) > 1)) {
      const size = sizeAt(event, current);
      changeBlock(current.id, { width: size.width, height: size.height });
    }
    cancelGesture();
  };
  const resizeKey = (id: DashboardBlockId, axis: ResizeAxis, event: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 40 : 10;
    const x = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    const y = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
    if (!(x || y) || !grid.current) return;
    event.preventDefault();
    const node = event.currentTarget.closest<HTMLElement>("[data-dashboard-block]");
    const block = editor.layout.find(item => item.id === id);
    if (!node || !block) return;
    const rect = node.getBoundingClientRect();
    const size = resizeDashboardBlock(rect, { x, y }, grid.current.getBoundingClientRect().width, axis, { minHeight: Math.max(120, minimumRef.current[id] ?? 120) });
    changeBlock(id, { width: size.width, height: axis === "x" ? block.height : size.height });
  };
  const visible = editor.layout.filter(block => !block.hidden);
  const hidden = editor.layout.filter(block => block.hidden);
  return <div className="space-y-3" onKeyDown={event => { if (event.key === "Escape" && (resize.current || drag.current)) { event.preventDefault(); cancelGesture(); } }}>
    {editor.editing && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
      <p className="mr-auto text-sm text-muted-foreground">Mova pela alça e ajuste o tamanho pelas bordas. Cada atalho tem seu próprio ajuste no canto.</p>
      <Popover><PopoverTrigger asChild><Button type="button" variant="outline" size="sm" disabled={editor.saving || !hidden.length}><Plus className="h-4 w-4" />Áreas ocultas ({hidden.length})</Button></PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-2">{hidden.map(block => <Button type="button" key={block.id} variant="ghost" className="w-full justify-start" onClick={() => changeBlock(block.id, { hidden: false })}>{DASHBOARD_BLOCKS.find(item => item.id === block.id)?.title}</Button>)}</PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="sm" disabled={editor.saving} onClick={() => editor.update(DEFAULT_DASHBOARD_LAYOUT)}><RotateCcw className="h-4 w-4" />Restaurar padrão</Button>
      <Button type="button" variant="ghost" size="sm" disabled={editor.saving} onClick={editor.cancel}>Cancelar</Button>
    </div>}
    {editor.editing && editor.error && <p role="alert" className="text-sm text-destructive">{editor.error}</p>}
    {!visible.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">As áreas estão ocultas. Use Personalizar para adicioná-las novamente.</p>}
    <div ref={grid} className={`dashboard-layout-canvas ${editor.editing ? "pt-12 !gap-y-16" : ""}`} aria-label="Áreas do painel">
      {visible.map((block) => {
        const definition = DASHBOARD_BLOCKS.find(item => item.id === block.id)!;
        const title = definition.title;
        const rawSize = preview?.id === block.id ? preview : block;
        const size = block.id === "atalhos" ? { ...rawSize, height: null } : rawSize;
        const compact = size.height !== null && size.height < 320;
        const style = { "--dashboard-block-basis": dashboardBlockBasis(size.width), "--dashboard-block-height": size.height === null ? "auto" : `${size.height}px`, minHeight: block.id === "atalhos" ? undefined : minimums[block.id] } as CSSProperties;
        return <section key={block.id} data-dashboard-block={block.id} data-density={compact ? "compact" : "normal"} aria-label={title} style={style}
          className={`dashboard-layout-block relative flex min-w-0 flex-col ${editor.editing ? "rounded-2xl outline outline-1 outline-dashed outline-primary/40 outline-offset-4" : ""} ${dragView?.id === block.id ? "opacity-30" : ""} ${dragView && dragView.over === block.id && dragView.id !== block.id ? "ring-2 ring-primary" : ""} ${preview?.id === block.id ? "ring-2 ring-primary shadow-lg" : ""}`}>
          {editor.editing && <div className="absolute -top-11 left-0 right-0 flex h-10 items-center gap-1 rounded-lg bg-background/95">
            <button type="button" disabled={editor.saving} className="flex min-h-10 min-w-10 cursor-grab touch-none items-center justify-center rounded-lg text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              aria-label={`Arrastar ${title}. Use as setas para mover.`}
              onKeyDown={event => { if (["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); move(block.id, event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1); } }}
              onPointerDown={event => startDrag(block.id, event)} onPointerMove={dragMove} onPointerUp={endDrag} onPointerCancel={cancelGesture} onLostPointerCapture={cancelGesture}><GripHorizontal className="h-5 w-5" /></button>
            <span className="mr-auto truncate text-xs font-medium">{title}</span>
            {block.id === "atalhos" && <div id="dashboard-shortcut-tools" className="flex items-center" />}
            <Button type="button" size="icon" variant="ghost" className="hidden md:inline-flex" disabled={editor.saving} title="Restaurar tamanho automático" aria-label={`${title}: restaurar tamanho automático`} onClick={() => changeBlock(block.id, { width: definition.width, height: null })}><RotateCcw className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={editor.saving} aria-label={`Ocultar ${title}`} onClick={() => changeBlock(block.id, { hidden: true })}><X className="h-4 w-4" /></Button>
          </div>}
          {block.id === "atalhos" ? <div className="min-w-0">{blocks[block.id]}</div> : <DashboardBlockSurface id={block.id} editing={editor.editing} compact={compact} onMinimum={onMinimum}>{blocks[block.id]}</DashboardBlockSurface>}
          {editor.editing && <>
            {(block.id === "atalhos" ? ["left", "x"] as const : ["left", "x", "y", "both"] as const).map(axis => <button key={axis} data-side={axis} type="button" disabled={editor.saving} style={{ minHeight: 0 }}
              className={`absolute z-20 hidden touch-none items-center justify-center rounded bg-card text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex ${axis === "left" ? "-left-1 top-1/2 h-10 w-3 -translate-y-1/2 cursor-ew-resize" : axis === "x" ? "-right-1 top-1/2 h-10 w-3 -translate-y-1/2 cursor-ew-resize" : axis === "y" ? "-bottom-1 left-1/2 h-3 w-10 -translate-x-1/2 cursor-ns-resize" : "bottom-0 right-0 h-8 w-8 cursor-nwse-resize"}`}
              aria-label={`Redimensionar ${axis === "left" ? "largura pelo lado esquerdo" : axis === "x" ? "largura" : axis === "y" ? "altura" : "largura e altura"} de ${title}. Use as setas; Shift acelera.`}
              title={axis === "x" || axis === "left" ? "Arraste para ajustar a largura" : axis === "y" ? "Arraste para ajustar a altura" : "Arraste para ajustar largura e altura"}
              onPointerDown={event => startResize(block.id, axis === "left" ? "x" : axis, event)} onPointerMove={resizeMove} onPointerUp={endResize} onPointerCancel={cancelGesture} onLostPointerCapture={cancelGesture} onKeyDown={event => resizeKey(block.id, axis === "left" ? "x" : axis, event)}>
              {axis === "both" ? <Maximize2 className="h-4 w-4" /> : <span className={axis === "x" || axis === "left" ? "h-6 w-1 rounded bg-primary/60" : "h-1 w-6 rounded bg-primary/60"} />}
            </button>)}
          </>}
          {preview?.id === block.id && <output ref={measurement} className="pointer-events-none absolute bottom-2 left-3 z-30 rounded-md bg-primary px-2 py-1 text-xs font-medium tabular-nums text-primary-foreground shadow" aria-live="off" />}
        </section>;
      })}
    </div>
    <p className="sr-only" aria-live="polite">Ordem: {visible.map(block => DASHBOARD_BLOCKS.find(item => item.id === block.id)?.title).join(", ")}</p>
  </div>;
}
