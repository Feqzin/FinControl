import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, GripHorizontal, Maximize2, Minimize2, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DASHBOARD_BLOCKS, DEFAULT_DASHBOARD_LAYOUT, isDashboardLayout, moveDashboardBlock, type DashboardBlockId, type DashboardLayout } from "@shared/dashboard-layout";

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
      if (!isDashboardLayout(data.layout)) throw new Error("Organização inválida.");
      return data.layout;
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

export function DashboardLayoutGrid({ editor, blocks }: { editor: Controller; blocks: Record<DashboardBlockId, ReactNode> }) {
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: DashboardBlockId; over: DashboardBlockId | null } | null>(null);
  const resize = useRef<{ id: DashboardBlockId; x: number; width: number } | null>(null);
  const changeBlock = (id: DashboardBlockId, change: Partial<DashboardLayout[number]>) => editor.update(editor.layout.map(block => block.id === id ? { ...block, ...change } : block));
  const atPointer = (event: PointerEvent) => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-dashboard-block]")?.dataset.dashboardBlock as DashboardBlockId | undefined;
  const move = (id: DashboardBlockId, delta: number) => {
    const visible = editor.layout.filter(block => !block.hidden);
    const target = visible[visible.findIndex(block => block.id === id) + delta];
    if (target) editor.update(moveDashboardBlock(editor.layout, id, target.id));
  };
  const visible = editor.layout.filter(block => !block.hidden);
  const hidden = editor.layout.filter(block => block.hidden);
  return <div className="space-y-3">
    {editor.editing && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
      <p className="mr-auto text-sm text-muted-foreground">Arraste pela alça para mover. Ajuste a largura pelo canto inferior ou pelos botões.</p>
      <Popover><PopoverTrigger asChild><Button type="button" variant="outline" size="sm" disabled={editor.saving || !hidden.length}><Plus className="h-4 w-4" />Áreas ocultas ({hidden.length})</Button></PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-2">{hidden.map(block => <Button type="button" key={block.id} variant="ghost" className="w-full justify-start" onClick={() => changeBlock(block.id, { hidden: false })}>{DASHBOARD_BLOCKS.find(item => item.id === block.id)?.title}</Button>)}</PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="sm" disabled={editor.saving} onClick={() => editor.update(DEFAULT_DASHBOARD_LAYOUT)}><RotateCcw className="h-4 w-4" />Restaurar padrão</Button>
      <Button type="button" variant="ghost" size="sm" disabled={editor.saving} onClick={editor.cancel}>Cancelar</Button>
    </div>}
    {editor.editing && editor.error && <p role="alert" className="text-sm text-destructive">{editor.error}</p>}
    {!visible.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">As áreas estão ocultas. Use Personalizar para adicioná-las novamente.</p>}
    <div ref={grid} className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Áreas do painel">
      {visible.map((block, index) => {
        const title = DASHBOARD_BLOCKS.find(item => item.id === block.id)!.title;
        return <section key={block.id} data-dashboard-block={block.id} aria-label={title}
          className={`relative flex min-w-0 flex-col ${block.width === "full" ? "md:col-span-2" : ""} ${editor.editing ? "rounded-2xl border border-dashed border-primary/40 p-2" : ""} ${drag?.id === block.id ? "opacity-50" : ""} ${drag && drag.over === block.id && drag.id !== block.id ? "ring-2 ring-primary" : ""}`}>
          {editor.editing && <div className="mb-2 flex items-center gap-1">
            <button type="button" disabled={editor.saving} className="flex min-h-10 min-w-10 cursor-grab touch-none items-center justify-center rounded-lg text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              aria-label={`Arrastar ${title}. Use as setas para mover.`}
              onKeyDown={event => { if (["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); move(block.id, event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1); } }}
              onPointerDown={event => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); setDrag({ id: block.id, over: null }); }}
              onPointerMove={event => { if (drag) setDrag({ ...drag, over: atPointer(event) ?? null }); }}
              onPointerUp={event => { const target = atPointer(event); if (drag && target) editor.update(moveDashboardBlock(editor.layout, drag.id, target)); setDrag(null); }}
              onPointerCancel={() => setDrag(null)}><GripHorizontal className="h-5 w-5" /></button>
            <span className="mr-auto truncate text-xs font-medium">{title}</span>
            <Button type="button" size="icon" variant="ghost" aria-label={`Mover ${title} para antes`} disabled={editor.saving || index === 0} onClick={() => move(block.id, -1)}><ArrowUp className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant="ghost" aria-label={`Mover ${title} para depois`} disabled={editor.saving || index === visible.length - 1} onClick={() => move(block.id, 1)}><ArrowDown className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant="ghost" className="hidden md:inline-flex" disabled={editor.saving} title={block.width === "full" ? "Usar meia largura" : "Usar largura inteira"} aria-label={`${title}: ${block.width === "full" ? "usar meia largura" : "usar largura inteira"}`} onClick={() => changeBlock(block.id, { width: block.width === "full" ? "half" : "full" })}>{block.width === "full" ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>
            <Button type="button" size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={editor.saving} aria-label={`Ocultar ${title}`} onClick={() => changeBlock(block.id, { hidden: true })}><X className="h-4 w-4" /></Button>
          </div>}
          <div className="min-w-0 flex-1 [&>*]:h-full" ref={node => { if (node) node.inert = editor.editing && block.id !== "atalhos"; }}>{blocks[block.id]}</div>
          {editor.editing && <button type="button" disabled={editor.saving} className="absolute bottom-1 right-1 hidden h-7 w-7 touch-none cursor-ew-resize items-center justify-center rounded bg-card text-primary focus-visible:ring-2 focus-visible:ring-ring md:flex" aria-label={`Redimensionar ${title}. Pressione para alternar a largura.`} title="Arraste para ajustar a largura"
            onPointerDown={event => { if (event.button !== 0 || !grid.current) return; event.currentTarget.setPointerCapture(event.pointerId); resize.current = { id: block.id, x: event.clientX, width: event.currentTarget.parentElement!.getBoundingClientRect().width }; }}
            onPointerUp={event => { const current = resize.current; if (current && grid.current && Math.abs(event.clientX - current.x) > 16) changeBlock(current.id, { width: current.width + event.clientX - current.x > grid.current.getBoundingClientRect().width * 0.75 ? "full" : "half" }); resize.current = null; }}
            onPointerCancel={() => { resize.current = null; }}
            onClick={event => { if (event.detail === 0) changeBlock(block.id, { width: block.width === "full" ? "half" : "full" }); }}><Maximize2 className="h-3 w-3" /></button>}
        </section>;
      })}
    </div>
    <p className="sr-only" aria-live="polite">Ordem: {visible.map(block => DASHBOARD_BLOCKS.find(item => item.id === block.id)?.title).join(", ")}</p>
  </div>;
}
