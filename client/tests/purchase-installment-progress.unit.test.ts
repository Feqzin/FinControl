import test from "node:test";
import assert from "node:assert/strict";
import type { CompraCartao, ParcelaCompra } from "../../shared/schema";
import { getPurchaseInstallmentProgress } from "../src/lib/purchase-installment-progress";

const compra = { id: "a", parcelas: 12, parcelaAtual: 3, valorParcela: "87.89", dataCompra: "2026-10-01" } as CompraCartao;
const rows = Array.from({ length: 12 }, (_, i) => ({ compraCartaoId: "a", numero: i + 1, valor: i === 11 ? "87.90" : "87.89", dataVencimento: `${2026 + Math.floor((9 + i) / 12)}-${String((9 + i) % 12 + 1).padStart(2, "0")}-17`, statusCartao: "pendente" } as ParcelaCompra));

test("cronograma segue o mês da fatura e soma próximas parcelas em centavos", () => {
  const result = getPurchaseInstallmentProgress(compra, rows, "2026-12");
  assert.equal(result.countLabel, "3/12");
  assert.equal(result.percent, 25);
  assert.equal(result.futureCount, 9);
  assert.equal(result.futureAmount, 791.02);
  assert.equal(result.endLabel, "Set/27");
  assert.equal(getPurchaseInstallmentProgress(compra, rows, "2027-03").current, 6);
});

test("última parcela é uma posição no cronograma, independentemente do pagamento", () => {
  const result = getPurchaseInstallmentProgress(compra, rows, "2027-09");
  assert.equal(result.percent, 100);
  assert.equal(result.futureCount, 0);
  assert.equal(result.futureAmount, 0);
  assert.equal(result.installmentAmount, 87.90);
  const paid = rows.map(row => ({ ...row, statusCartao: "pago" }));
  assert.deepEqual(getPurchaseInstallmentProgress(compra, paid, "2026-12"), getPurchaseInstallmentProgress(compra, rows, "2026-12"));
});

test("registros parciais usam previsão e não somam cancelamentos nem outras compras", () => {
  const partial = [rows[2], { ...rows[3], statusCartao: "cancelado" }, { ...rows[4], compraCartaoId: "other", valor: "9999" }];
  const result = getPurchaseInstallmentProgress(compra, partial, "2026-12");
  assert.equal(result.futureCount, 8);
  assert.equal(result.futureAmount, 703.12);
  assert.equal(result.endLabel, "Set/27");
});

test("legado sem parcelas infere o mês; datas desconhecidas não inventam término", () => {
  assert.equal(getPurchaseInstallmentProgress(compra, [], "2027-02").current, 5);
  assert.equal(getPurchaseInstallmentProgress({ ...compra, dataCompra: "" }, []).endLabel, null);
  assert.equal(getPurchaseInstallmentProgress({ ...compra, parcelas: 1, parcelaAtual: 999 }, []).percent, 100);
});

test("várias parcelas na mesma fatura exibem faixa e valor efetivamente listado", () => {
  const sameMonth = rows.map(row => row.numero === 4 ? { ...row, dataVencimento: rows[2].dataVencimento } : row);
  const result = getPurchaseInstallmentProgress(compra, sameMonth, "2026-12");
  assert.equal(result.countLabel, "3–4/12");
  assert.equal(result.installmentAmount, 175.78);
  assert.equal(result.amountSuffix, "nesta fatura");
});


test("créditos em compras preservam sinal e não viram zero", () => {
  const result = getPurchaseInstallmentProgress({ ...compra, parcelas: 2, parcelaAtual: 1, valorParcela: "-20.50" }, []);
  assert.equal(result.installmentAmount, -20.5);
  assert.equal(result.futureAmount, -20.5);
});


test("compra de uma parcela é identificada como à vista", () => {
  const result = getPurchaseInstallmentProgress({ ...compra, parcelas: 1, parcelaAtual: 1 }, []);
  assert.equal(result.amountSuffix, "à vista");
  assert.equal(result.futureCount, 0);
});
