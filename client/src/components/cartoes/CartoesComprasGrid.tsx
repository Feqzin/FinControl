import { PurchaseInstallmentProgress } from "./PurchaseInstallmentProgress";
import { getPurchaseInstallmentProgress } from "@/lib/purchase-installment-progress";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BrandIconDisplay, LIBRARY_ICONS } from "@/lib/brand-icons";
import { getCompraReembolsoVisualStatus, isCompraReembolsoOutstanding } from "@/lib/cartao-reembolso-status";
import type { Cartao, CompraCartao, ParcelaCompra, Pessoa, Servico } from "@shared/schema";
import {
  CalendarClock,
  CircleHelp,
  CreditCard,
  List,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  MoreHorizontal,
  Repeat2,
  Trash2,
  User,
} from "lucide-react";
import { CartaoCard } from "@/components/cartoes/CartaoCard";
import { ProjectedServicesNotice } from "@/components/cartoes/ProjectedServicesNotice";
import type { PurchaseIconMatchResult } from "@/lib/purchase-icon-matching";

type CartoesComprasGridProps = {
  cartoes: Cartao[];
  focusedCartaoId?: string | null;
  invoiceMonthLabel: string;
  invoiceMonthReference?: string;
  pessoas: Pessoa[];
  servicos: Servico[];
  formatCurrency: (value: number) => string;
  getCardTotal: (cartaoId: string) => number;
  getCardProjectedServicesTotal: (cartaoId: string) => number;
  getCardUsedLimit: (cartaoId: string) => number;
  getCardAvailableLimit: (cartaoId: string) => number;
  getFilteredCardCompras: (cartaoId: string) => CompraCartao[];
  getCompraParcelas: (compraId: string) => ParcelaCompra[];
  getCompraInvoicePaymentStatus: (compraId: string, cartaoId: string) => "pendente" | "parcialmente_pago" | "pago" | null;
  getDaysUntilInvoice: (diaVencimento: number) => number;
  getNextInvoiceDate: (diaVencimento: number) => string;
  onEditCartao: (cartao: Cartao) => void;
  onDeleteCartao: (cartaoId: string) => void;
  onAddCompra: (cartaoId: string) => void;
  canOpenInvoicePaymentDialog: (cartaoId: string) => boolean;
  getInvoicePaymentActionLabel: (cartaoId: string) => string;
  onOpenInvoicePaymentDialog: (cartaoId: string) => void;
  onOpenServices: () => void;
  onOpenParcelas: (compra: CompraCartao) => void;
  onEditCompra: (compra: CompraCartao) => void;
  onDeleteCompra: (compra: CompraCartao) => void;
  onMarcarReembolso: (compraId: string) => void;
  resolveCompraIconSuggestion: (compra: CompraCartao) => PurchaseIconMatchResult;
  onSaveCompraIconRule: (descricao: string, iconId: string) => Promise<void> | void;
  resolveCardIconId: (cartao: Cartao) => string | null;
};

const INITIAL_VISIBLE_ITEMS = 6;
const ITEMS_PER_PAGE = INITIAL_VISIBLE_ITEMS;

type PageByCard = Record<string, number>;

export function CartoesComprasGrid({
  cartoes,
  focusedCartaoId,
  invoiceMonthLabel,
  invoiceMonthReference,
  pessoas,
  servicos,
  formatCurrency,
  getCardTotal,
  getCardProjectedServicesTotal,
  getCardUsedLimit,
  getCardAvailableLimit,
  getFilteredCardCompras,
  getCompraParcelas,
  getCompraInvoicePaymentStatus,
  getDaysUntilInvoice,
  getNextInvoiceDate,
  onEditCartao,
  onDeleteCartao,
  onAddCompra,
  canOpenInvoicePaymentDialog,
  getInvoicePaymentActionLabel,
  onOpenInvoicePaymentDialog,
  onOpenServices,
  onOpenParcelas,
  onEditCompra,
  onDeleteCompra,
  onMarcarReembolso,
  resolveCompraIconSuggestion,
  onSaveCompraIconRule,
  resolveCardIconId,
}: CartoesComprasGridProps) {
  const comprometidoTooltip =
    "Comprometido considera parcelas abertas atuais, vencidas e futuras.";
  const [pageByCard, setPageByCard] = useState<PageByCard>({});
  const [ignoredSuggestionsByCompraId, setIgnoredSuggestionsByCompraId] = useState<Record<string, boolean>>({});
  const [customIconByCompraId, setCustomIconByCompraId] = useState<Record<string, string>>({});
  const cartoesVisiveis = useMemo(() => {
    if (!focusedCartaoId) return cartoes;
    const focused = cartoes.find((cartao) => cartao.id === focusedCartaoId);
    return focused ? [focused] : cartoes;
  }, [cartoes, focusedCartaoId]);

  useEffect(() => {
    setPageByCard((prev) => {
      const next: PageByCard = {};
      let changed = false;
      for (const cartao of cartoesVisiveis) {
        const total = getFilteredCardCompras(cartao.id).length;
        const totalPages = Math.max(1, Math.ceil(total / ITEMS_PER_PAGE));
        const nextValue = Math.min(prev[cartao.id] ?? 1, totalPages);
        next[cartao.id] = nextValue;
        if ((prev[cartao.id] ?? 1) !== nextValue) {
          changed = true;
        }
      }
      if (Object.keys(prev).length !== Object.keys(next).length) {
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [cartoesVisiveis, getFilteredCardCompras]);

  return (
    <div className={cartoesVisiveis.length === 1 ? "mx-auto w-full max-w-4xl space-y-3" : "space-y-3"}>
      <div className="rounded-lg border border-border/50 bg-muted/20 px-4 py-3">
        <p className="text-sm font-semibold">Compras da fatura de {invoiceMonthLabel}</p>
        <p className="mt-1 text-xs text-muted-foreground">Mostrando apenas compras e parcelas desta fatura.</p>
      </div>

      <div className={cartoesVisiveis.length === 1 ? "grid grid-cols-1 gap-3" : "grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3"}>
      {cartoesVisiveis.map((cartao) => {
        const limite = Number(cartao.limite);
        const faturaAtual = getCardTotal(cartao.id);
        const servicosPrevistos = getCardProjectedServicesTotal(cartao.id);
        const limiteComprometido = getCardUsedLimit(cartao.id);
        const limiteDisponivel = getCardAvailableLimit(cartao.id);
        const percentUsed = limite > 0 ? (limiteComprometido / limite) * 100 : 0;
        const cardCompras = getFilteredCardCompras(cartao.id);
        const daysUntil = getDaysUntilInvoice(Number(cartao.diaVencimento));
        const nextDate = getNextInvoiceDate(Number(cartao.diaVencimento));
        const isUrgent = daysUntil <= 5;
        const currentPage = pageByCard[cartao.id] ?? 1;
        const totalPages = Math.max(1, Math.ceil(cardCompras.length / ITEMS_PER_PAGE));
        const safePage = Math.min(currentPage, totalPages);
        const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
        const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, cardCompras.length);
        const visibleCompras = cardCompras.slice(startIndex, endIndex);
        const hasPagination = cardCompras.length > ITEMS_PER_PAGE;
        const maxVisiblePages = 5;
        const pageWindowStart = Math.max(1, safePage - Math.floor(maxVisiblePages / 2));
        const pageWindowEnd = Math.min(totalPages, pageWindowStart + maxVisiblePages - 1);
        const pageNumbers = Array.from(
          { length: Math.max(0, pageWindowEnd - pageWindowStart + 1) },
          (_, idx) => pageWindowStart + idx,
        );

        return (
          <CartaoCard
            key={cartao.id}
            testId={`card-cartao-${cartao.id}`}
            header={(
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <BrandIconDisplay name={cartao.nome} iconeId={resolveCardIconId(cartao)} size="md" />
                  <div className="min-w-0">
                    <CardTitle className="text-base">{cartao.nome}</CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Melhor compra: dia {cartao.melhorDiaCompra} · Venc: dia {cartao.diaVencimento}
                    </p>
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onEditCartao(cartao)}
                    data-testid={`button-edit-cartao-${cartao.id}`}
                    aria-label="Editar cartão"
                    title="Editar cartão"
                  >
                    <Pencil className="h-4 w-4 text-muted-foreground" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeleteCartao(cartao.id)}
                    data-testid={`button-delete-cartao-${cartao.id}`}
                    aria-label="Excluir cartão"
                    title="Excluir cartão"
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            )}
            contentClassName="space-y-3 p-4"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="fintech-stat-card p-3">
                <p className="mb-0.5 text-[11px] text-muted-foreground">Fatura atual</p>
                <p className="text-base font-bold">{formatCurrency(faturaAtual)}</p>
              </div>
              <div className="fintech-stat-card bg-emerald-500/5 p-3">
                <p className="mb-0.5 text-[11px] text-muted-foreground">Disponível estimado</p>
                <p className="text-base font-bold text-emerald-600">{formatCurrency(limiteDisponivel)}</p>
              </div>
            </div>

            <ProjectedServicesNotice
              amount={servicosPrevistos}
              formatCurrency={formatCurrency}
              onOpenServices={onOpenServices}
              testId={`projected-services-invoice-${cartao.id}`}
            />

            <div className="space-y-2 rounded-xl border border-border/50 bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2 text-xs"><p className="font-medium">Uso do limite</p><p className="tabular-nums text-muted-foreground">{limite > 0 ? `${Math.round(percentUsed)}% utilizado` : "Limite não cadastrado"}</p></div>
              <div className="grid grid-cols-1 gap-2 text-[11px] text-muted-foreground sm:grid-cols-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <span>Comprometido</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground"
                          style={{ minHeight: 0 }}
                          aria-label="Explicação do valor comprometido"
                        >
                          <CircleHelp className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-56 text-xs">
                        {comprometidoTooltip}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                    {formatCurrency(limiteComprometido)}
                  </p>
                </div>
                <div className="min-w-0">
                  <span className="leading-snug">Limite total cadastrado</span>
                  <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                    {formatCurrency(limite)}
                  </p>
                </div>
              </div>
              <Progress
                value={Math.max(0, Math.min(percentUsed, 100))}
                className={`h-2 bg-slate-200/70 dark:bg-slate-800/70 ${percentUsed >= 90 ? "[&>div]:bg-red-600 dark:[&>div]:bg-red-400" : percentUsed >= 75 ? "[&>div]:bg-amber-600 dark:[&>div]:bg-amber-400" : "[&>div]:bg-slate-500 dark:[&>div]:bg-slate-400"}`}
                data-testid={`card-limit-progress-${cartao.id}`}
                aria-label={`Uso do limite de ${cartao.nome}`}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(percentUsed, 100))}
                aria-valuetext={`${formatCurrency(limiteComprometido)} comprometidos de ${formatCurrency(limite)}`}
              />
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 ${isUrgent ? "border border-red-500/10 bg-red-500/5" : "bg-muted/30"}`}>
              <div className="flex items-center gap-2">
                <CalendarClock className={`h-3.5 w-3.5 flex-shrink-0 ${isUrgent ? "text-red-500" : "text-muted-foreground"}`} />
                <p className="text-xs text-muted-foreground">Próxima fatura</p>
              </div>
              <p className={`text-xs font-semibold ${isUrgent ? "text-red-600" : ""}`}>
                {nextDate} · {daysUntil} dia(s)
              </p>
            </div>

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">Compras parceladas ({cardCompras.length})</span>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => onOpenInvoicePaymentDialog(cartao.id)}
                  disabled={!canOpenInvoicePaymentDialog(cartao.id)}
                  data-testid={`button-pay-invoice-${cartao.id}`}
                >
                  {getInvoicePaymentActionLabel(cartao.id)}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => onAddCompra(cartao.id)}
                  data-testid={`button-add-compra-${cartao.id}`}
                >
                  <Plus className="mr-1 h-3 w-3" /> Adicionar
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">A barra acompanha o cronograma da compra na fatura selecionada.</p>

            {cardCompras.length > 0 ? (
              <>
                {hasPagination && <p className="text-xs text-muted-foreground">Mostrando {startIndex + 1}–{endIndex} de {cardCompras.length} compras</p>}
                <div className="divide-y divide-border/70">
                  {visibleCompras.map((compra) => {
                    const invoicePaymentStatus = getCompraInvoicePaymentStatus(compra.id, cartao.id);
                    const compraParcelas = getCompraParcelas(compra.id);
                    const progress = getPurchaseInstallmentProgress(compra, compraParcelas, invoiceMonthReference);
                    const reembolsoStatus = getCompraReembolsoVisualStatus(compra, compraParcelas);
                    const aguardandoReembolso = reembolsoStatus === "aguardando_reembolso";
                    const reembolsoVencido = reembolsoStatus === "reembolso_vencido";
                    const reembolsado = reembolsoStatus === "reembolsado";
                    const servicosVinculados = servicos.filter((servico) => servico.compraCartaoId === compra.id);
                    const iconSuggestion = resolveCompraIconSuggestion(compra);
                    const hasIgnoredSuggestion = Boolean(ignoredSuggestionsByCompraId[compra.id]);
                    const shouldShowSuggestion = iconSuggestion.matched
                      && !iconSuggestion.shouldAutoApply
                      && iconSuggestion.shouldSuggest
                      && !hasIgnoredSuggestion;
                    const customIconEditorOpen = Object.prototype.hasOwnProperty.call(customIconByCompraId, compra.id);
                    const selectedCustomIcon = customIconByCompraId[compra.id] ?? iconSuggestion.iconId ?? "kabum";

                    return (
                    <div key={compra.id} className="py-4 text-sm first:pt-2 last:pb-1" data-testid={`compra-${compra.id}`}>
                        <div className="flex items-start gap-3">
                          {compra.iconeId || iconSuggestion.shouldAutoApply ? <BrandIconDisplay name={compra.descricao} iconeId={compra.iconeId ?? iconSuggestion.iconId ?? undefined} size="sm" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{Number(compra.parcelas) > 1 ? <Repeat2 className="h-5 w-5" aria-hidden="true" /> : <ShoppingBag className="h-5 w-5" aria-hidden="true" />}</span>}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium break-words">{compra.descricao}</p>
                              {compra.pessoaId ? (
                                <span className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-xs text-blue-600 dark:text-blue-400">
                                  <User className="h-2.5 w-2.5" />
                                  {pessoas.find((pessoa) => pessoa.id === compra.pessoaId)?.nome ?? "Pessoa"}
                                </span>
                              ) : null}
                              {invoicePaymentStatus === "pago" ? (
                                <span className="inline-flex flex-shrink-0 items-center rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs text-emerald-600">
                                  Pago na fatura
                                </span>
                              ) : null}
                              {invoicePaymentStatus === "parcialmente_pago" ? (
                                <span className="inline-flex flex-shrink-0 items-center rounded bg-amber-500/10 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                                  Parcialmente pago
                                </span>
                              ) : null}
                              {aguardandoReembolso ? (
                                <span className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-xs text-amber-600">
                                  <RefreshCw className="h-2.5 w-2.5" /> Ag. reembolso
                                </span>
                              ) : null}
                              {reembolsoVencido ? (
                                <span className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-red-500/10 px-1.5 py-0.5 text-xs text-red-600">
                                  <RefreshCw className="h-2.5 w-2.5" /> Reembolso vencido
                                </span>
                              ) : null}
                              {reembolsado ? (
                                <span className="inline-flex flex-shrink-0 items-center rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs text-emerald-600">
                                  Reembolsado
                                </span>
                              ) : null}
                              {servicosVinculados.length > 0 ? (
                                <span className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-xs text-blue-700 dark:text-blue-300">
                                  <CreditCard className="h-2.5 w-2.5" />
                                  Serviço vinculado ({servicosVinculados.length})
                                </span>
                              ) : null}
                            </div>
                            {shouldShowSuggestion ? (
                              <div className="mt-1.5 space-y-1.5 rounded-md border border-dashed border-blue-200 bg-blue-50/60 p-2 text-[11px] text-blue-900 dark:border-blue-800 dark:bg-blue-950/20 dark:text-blue-200">
                                <p className="font-medium">
                                  Ícone sugerido: {iconSuggestion.label ?? "Personalizado"}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() => {
                                      if (!iconSuggestion.iconId) return;
                                      void onSaveCompraIconRule(compra.descricao, iconSuggestion.iconId);
                                    }}
                                  >
                                    Usar este ícone
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() => {
                                      setIgnoredSuggestionsByCompraId((prev) => ({ ...prev, [compra.id]: true }));
                                    }}
                                  >
                                    Ignorar
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() => {
                                      setCustomIconByCompraId((prev) => ({
                                        ...prev,
                                        [compra.id]: selectedCustomIcon,
                                      }));
                                    }}
                                  >
                                    Escolher outro
                                  </Button>
                                </div>
                                {customIconEditorOpen ? (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                    <select
                                      value={selectedCustomIcon}
                                      onChange={(event) => {
                                        const next = event.target.value;
                                        setCustomIconByCompraId((prev) => ({ ...prev, [compra.id]: next }));
                                      }}
                                      className="h-7 min-w-[170px] rounded border bg-background px-2 text-[11px]"
                                      aria-label="Escolher ícone da compra"
                                    >
                                      {LIBRARY_ICONS.map((icon) => (
                                        <option key={icon.key} value={icon.key}>
                                          {icon.label}
                                        </option>
                                      ))}
                                    </select>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() => {
                                        if (!selectedCustomIcon) return;
                                        void onSaveCompraIconRule(compra.descricao, selectedCustomIcon);
                                        setCustomIconByCompraId((prev) => {
                                          const next = { ...prev };
                                          delete next[compra.id];
                                          return next;
                                        });
                                      }}
                                    >
                                      Salvar ícone
                                    </Button>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <p className="whitespace-nowrap text-sm font-semibold tabular-nums">{formatCurrency(progress.installmentAmount)}<span className="ml-1 text-[11px] font-normal text-muted-foreground">{progress.amountSuffix}</span></p>
                            <div className="flex items-center gap-1">
                              {isCompraReembolsoOutstanding(reembolsoStatus) && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Marcar compra como reembolsada" title="Marcar como reembolsado" onClick={() => onMarcarReembolso(compra.id)} data-testid={`button-reembolso-${compra.id}`}><RefreshCw className={`h-4 w-4 ${reembolsoVencido ? "text-red-600" : "text-amber-600"}`} /></Button>}
                              <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={`Ações de ${compra.descricao}`} data-testid={`button-compra-actions-${compra.id}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem onSelect={() => onOpenParcelas(compra)} data-testid={`button-view-parcelas-${compra.id}`}><List className="mr-2 h-4 w-4" />Ver parcelas</DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => onEditCompra(compra)} data-testid={`button-edit-compra-${compra.id}`}><Pencil className="mr-2 h-4 w-4" />Editar compra</DropdownMenuItem>
                                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onDeleteCompra(compra)} data-testid={`button-delete-compra-${compra.id}`}><Trash2 className="mr-2 h-4 w-4" />Excluir compra</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        </div>
                        <PurchaseInstallmentProgress compra={compra} parcelas={compraParcelas} invoiceMonth={invoiceMonthReference} formatCurrency={formatCurrency} />
                      </div>
                    );
                  })}
                </div>
                {hasPagination ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      disabled={safePage <= 1}
                      onClick={() => {
                        setPageByCard((prev) => ({
                          ...prev,
                          [cartao.id]: Math.max(1, (prev[cartao.id] ?? 1) - 1),
                        }));
                      }}
                      data-testid={`button-paginacao-anterior-compras-${cartao.id}`}
                    >
                      Anterior
                    </Button>
                    {pageNumbers.map((page) => (
                      <Button
                        key={page}
                        variant={page === safePage ? "default" : "ghost"}
                        size="sm"
                        className="h-8 min-w-8 px-2 text-xs"
                        onClick={() => {
                          setPageByCard((prev) => ({
                            ...prev,
                            [cartao.id]: page,
                          }));
                        }}
                        data-testid={`button-paginacao-compras-${cartao.id}-${page}`}
                      >
                        {page}
                      </Button>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      disabled={safePage >= totalPages}
                      onClick={() => {
                        setPageByCard((prev) => ({
                          ...prev,
                          [cartao.id]: Math.min(totalPages, (prev[cartao.id] ?? 1) + 1),
                        }));
                      }}
                      data-testid={`button-paginacao-proxima-compras-${cartao.id}`}
                    >
                      Próxima
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="py-3 text-center text-sm text-muted-foreground">Nenhuma compra nesta fatura.</p>
            )}
          </CartaoCard>
        );
      })}
      </div>
    </div>
  );
}
