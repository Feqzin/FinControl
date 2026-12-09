import { Progress } from "@/components/ui/progress";
import type { CompraCartao, ParcelaCompra } from "@shared/schema";
import { getPurchaseInstallmentProgress } from "@/lib/purchase-installment-progress";

export function PurchaseInstallmentProgress({ compra, parcelas, invoiceMonth, formatCurrency }: {
  compra: CompraCartao; parcelas: ParcelaCompra[]; invoiceMonth?: string; formatCurrency: (amount: number) => string;
}) {
  const progress = getPurchaseInstallmentProgress(compra, parcelas, invoiceMonth);
  if (progress.total === 1) return null;
  return <div className="mt-3 space-y-2" data-testid={`purchase-progress-${compra.id}`}>
    <Progress value={progress.percent} className="h-1.5 bg-muted" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Cronograma de ${compra.descricao}`} aria-valuetext={`Parcela ${progress.countLabel} no cronograma`} />
    <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs leading-relaxed text-muted-foreground">
      <span className="font-medium text-foreground/80">{progress.countLabel} parcelas</span>
      <span aria-hidden="true">·</span>
      {progress.futureCount > 0 ? <span>Próximas {progress.futureCount}: <span className="tabular-nums">{formatCurrency(progress.futureAmount)}</span> previstos</span> : <span>Última parcela do cronograma</span>}
      {progress.endLabel && <><span aria-hidden="true">·</span><span>Término previsto: {progress.endLabel}</span></>}
    </p>
  </div>;
}
