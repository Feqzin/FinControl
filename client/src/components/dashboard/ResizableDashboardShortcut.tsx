import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Maximize2 } from "lucide-react";
import { resizeDashboardBlock, type DashboardShortcutSize } from "@shared/dashboard-layout";

type Gesture = { pointer: number; x: number; y: number; width: number; height: number; canvas: number; left: boolean };
const limits = { minWidth: 148, minHeight: 88, maxHeight: 800, gap: 12 };

export function ResizableDashboardShortcut({ url, title, size, editing, onChange, className, children }: {
  url: string; title: string; size: DashboardShortcutSize; editing: boolean;
  onChange?: (size: DashboardShortcutSize) => void; className: string; children: ReactNode;
}) {
  const node = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef<number | null>(null);
  const latest = useRef<DashboardShortcutSize | null>(null);
  const latestPixels = useRef<{ width: number; height: number } | null>(null);
  const [preview, setPreview] = useState<DashboardShortcutSize | null>(null);
  const [pixels, setPixels] = useState<{ width: number; height: number } | null>(null);
  const cancel = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null; gesture.current = null; latest.current = null;
    setPreview(null); setPixels(null);
  };
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  useEffect(() => { if (!editing) cancel(); }, [editing]);
  const at = (event: PointerEvent, start: Gesture) => resizeDashboardBlock(start, { x: (event.clientX - start.x) * (start.left ? -1 : 1), y: event.clientY - start.y }, start.canvas, "both", limits);
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !node.current?.parentElement || !onChange) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = node.current.getBoundingClientRect();
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width, height: rect.height, canvas: node.current.parentElement.getBoundingClientRect().width, left: event.currentTarget.dataset.side === "left" };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    if (!gesture.current || gesture.current.pointer !== event.pointerId) return;
    const next = at(event, gesture.current);
    latest.current = { width: next.width, height: next.height };
    latestPixels.current = { width: next.widthPx, height: next.height };
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null; setPreview(latest.current);
      setPixels(latestPixels.current);
    });
  };
  const end = (event: PointerEvent<HTMLButtonElement>) => {
    const current = gesture.current;
    if (current && current.pointer === event.pointerId && (Math.abs(event.clientX - current.x) > 1 || Math.abs(event.clientY - current.y) > 1)) {
      const next = at(event, current); onChange?.({ width: next.width, height: next.height });
    }
    cancel();
  };
  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel(); return; }
    const step = event.shiftKey ? 40 : 10;
    const x = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    const y = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
    if (!(x || y) || !node.current?.parentElement) return;
    event.preventDefault(); event.stopPropagation();
    const next = resizeDashboardBlock(node.current.getBoundingClientRect(), { x: x * (event.currentTarget.dataset.side === "left" ? -1 : 1), y }, node.current.parentElement.getBoundingClientRect().width, "both", limits);
    onChange?.({ width: next.width, height: next.height });
  };
  const active = preview ?? size;
  const style = { "--shortcut-basis": `calc(${active.width}% - ${12 * (1 - active.width / 100)}px)`, height: active.height } as CSSProperties;
  return <div ref={node} data-quick-action-url={url} data-shortcut-compact={active.height < 112 || undefined} style={style} className={`dashboard-shortcut-item ${className} ${preview ? "ring-2 ring-primary" : ""}`}>
    {children}
    {editing && onChange && (["left", "right"] as const).map(side => <button key={side} data-side={side} type="button" className={`absolute bottom-0 ${side === "left" ? "left-0" : "right-0"} z-20 hidden h-7 w-7 touch-none cursor-nwse-resize items-center justify-center rounded-lg bg-card text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex`} style={{ minHeight: 0 }} aria-label={`Redimensionar atalho ${title} pelo lado ${side === "left" ? "esquerdo" : "direito"}. Use as setas para ajustar.`} title={`Ajustar tamanho de ${title}`} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel} onKeyDown={key}><Maximize2 className="h-3 w-3" /></button>)}
    {preview && pixels && <output className="pointer-events-none absolute bottom-1 left-2 z-30 rounded bg-primary px-1.5 py-0.5 text-[10px] tabular-nums text-primary-foreground">{pixels.width} × {pixels.height} px</output>}
  </div>;
}
