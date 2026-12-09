import type { CompraCartao, ParcelaCompra } from "@shared/schema";

const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const monthIndex = (value: string | null | undefined): number | null => {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(value ?? "");
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return null;
  return Number(match[1]) * 12 + Number(match[2]) - 1;
};
const cents = (value: unknown) => { const amount = Number(value); return Number.isFinite(amount) ? Math.round(amount * 100) : 0; };

/** Progress follows the invoice schedule; future amounts are not an outstanding debt balance. */
export function getPurchaseInstallmentProgress(compra: CompraCartao, parcelas: ParcelaCompra[], invoiceMonth?: string) {
  const total = Math.max(1, Math.min(999, Math.trunc(Number(compra.parcelas) || 1)));
  const rows = parcelas.filter(row => row.compraCartaoId === compra.id && Number.isInteger(row.numero) && row.numero >= 1 && row.numero <= total);
  const byNumber = new Map(rows.map(row => [row.numero, row]));
  const active = Array.from(byNumber.values()).filter(row => row.statusCartao?.toLowerCase() !== "cancelado");
  const selectedMonth = monthIndex(invoiceMonth);
  const selected = selectedMonth === null ? [] : active.filter(row => monthIndex(row.dataVencimento) === selectedMonth);
  let current = Math.min(total, Math.max(1, Math.trunc(Number(compra.parcelaAtual) || 1)));
  const anchor = active.find(row => monthIndex(row.dataVencimento) !== null);
  if (selected.length) current = Math.max(...selected.map(row => row.numero));
  else if (selectedMonth !== null) {
    const anchorMonth = anchor ? monthIndex(anchor.dataVencimento) : monthIndex(compra.dataCompra);
    const inferred = anchorMonth === null ? null : selectedMonth - anchorMonth + (anchor?.numero ?? 1);
    if (inferred !== null && inferred >= 1 && inferred <= total) current = inferred;
  }
  const futureNumbers = Array.from({ length: total - current }, (_, index) => current + index + 1)
    .filter(number => byNumber.get(number)?.statusCartao?.toLowerCase() !== "cancelado");
  const futureCents = futureNumbers.reduce((sum, number) => sum + cents(byNumber.get(number)?.valor ?? compra.valorParcela), 0);
  const lastNumber = futureNumbers.at(-1) ?? current;
  const lastMonth = monthIndex(byNumber.get(lastNumber)?.dataVencimento);
  const anchorMonth = anchor ? monthIndex(anchor.dataVencimento) : monthIndex(compra.dataCompra);
  const end = lastMonth ?? (anchorMonth === null ? null : anchorMonth + lastNumber - (anchor?.numero ?? 1));
  const first = selected.length ? Math.min(...selected.map(row => row.numero)) : current;
  const countLabel = first === current ? `${current}/${total}` : `${first}–${current}/${total}`;
  return {
    current, total, countLabel, percent: current / total * 100,
    futureCount: futureNumbers.length, futureAmount: futureCents / 100,
    installmentAmount: selected.length ? selected.reduce((sum, row) => sum + cents(row.valor), 0) / 100 : cents(compra.valorParcela) / 100,
    amountSuffix: total === 1 ? "à vista" : selected.length > 1 ? "nesta fatura" : "/mês",
    endLabel: end === null ? null : `${months[((end % 12) + 12) % 12]}/${String(Math.floor(end / 12)).slice(-2)}`,
  };
}
