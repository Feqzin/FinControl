import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { invalidateFinancialQueries } from "@/lib/financial-query-invalidation";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acertoBackupSchema, type AcertoBackup, type AcertoPreview } from "@shared/acerto-import";
import type { Pessoa } from "@shared/schema";

const brl=(c:number)=>(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export function AcertoImportCard(){
  const [backup,setBackup]=useState<AcertoBackup|null>(null);
  const [personId,setPersonId]=useState("");const [sourcePersonId,setSourcePersonId]=useState("");
  const [offset,setOffset]=useState<0|1>(1);const [preview,setPreview]=useState<AcertoPreview|null>(null);
  const [selected,setSelected]=useState<string[]>([]);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  const people=useQuery<Pessoa[]>({queryKey:["/api/pessoas"]});
  const history=useQuery<(AcertoPreview & {id:string;date:string})[]>({queryKey:["/api/acerto/history"]});
  const reset=()=>{setPreview(null);setSelected([]);setError("");};
  async function request(path:string,body:unknown){
    const res=await apiRequest("POST",path,body);return await res.json() as AcertoPreview;
  }
  return <section className="rounded-lg border bg-background p-4 space-y-4" aria-labelledby="acerto-title">
    <div><h3 id="acerto-title" className="font-semibold">Importar reembolsos do Acerto de Contas</h3>
      <p className="mt-1 text-sm text-muted-foreground">Concilie pagamentos com as dívidas e compras de uma pessoa na sua conta. O arquivo não substitui seus dados nem marca faturas como pagas ao banco.</p></div>
    <div className="space-y-2"><Label htmlFor="acerto-file">Backup JSON do Acerto de Contas</Label><Input id="acerto-file" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{
      reset();setBackup(null);const file=e.target.files?.[0];if(!file)return;
      try{if(file.size>2000000)throw new Error("O arquivo deve ter até 2 MB");const parsed=acertoBackupSchema.safeParse(JSON.parse(await file.text()));if(!parsed.success)throw new Error("Escolha um backup JSON válido do Acerto de Contas (versão 1), não o HTML");setBackup(parsed.data);setSourcePersonId(parsed.data.dados.people[0].id);}catch(err){setError(err instanceof Error?err.message:"Arquivo inválido");}
    }}/></div>
    {backup&&<div className="grid gap-4 sm:grid-cols-3">
      <div className="space-y-2"><Label htmlFor="acerto-source">Pessoa no arquivo</Label><select id="acerto-source" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={sourcePersonId} disabled={busy} onChange={e=>{reset();setSourcePersonId(e.target.value);}}>{backup.dados.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="acerto-person">Relacionar à pessoa no FinControl</Label><select id="acerto-person" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={personId} disabled={busy} onChange={e=>{reset();setPersonId(e.target.value);}}><option value="">Selecione (ex.: Elza)</option>{people.data?.filter(p=>!p.deletedAt).map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="acerto-month">Mês da fatura no FinControl</Label><select id="acerto-month" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={offset} disabled={busy} onChange={e=>{reset();setOffset(Number(e.target.value) as 0|1);}}><option value={1}>Mês seguinte ao lançamento</option><option value={0}>Mesmo mês do lançamento</option></select></div>
    </div>}
    <p className="text-xs text-muted-foreground">O HTML original considera vencimento no mês seguinte. A identificação exige descrição, cartão, valor, mês e número da parcela compatíveis. Nenhum lançamento novo será criado.</p>
    <Button variant="outline" disabled={!backup||!personId||busy} onClick={async()=>{setBusy(true);reset();try{const p=await request("/api/acerto/preview",{backup,personId,sourcePersonId,monthOffset:offset});setPreview(p);setSelected(p.rows.filter(r=>r.state==="ready").map(r=>r.sourceId));}catch(e){setError(e instanceof Error?e.message:"Falha ao analisar");}finally{setBusy(false);}}}>{busy?"Processando…":"Analisar correspondências"}</Button>
    {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
    {preview&&<div className="space-y-4">
      <div className="rounded-lg bg-muted/40 p-3 text-sm"><strong>{preview.personName}</strong> · {preview.paymentCount} pagamentos · {brl(preview.paymentTotalCents)}<p className="mt-1 text-muted-foreground">Pagamentos preservados no histórico desta importação. Não são lançados novamente como renda ou crédito. Só os itens selecionados abaixo terão o reembolso quitado.</p></div>
      <div className="overflow-auto rounded-lg border"><table className="w-full text-sm"><caption className="p-2 text-left font-medium">Cobertura por mês no arquivo</caption><thead><tr className="border-b text-left"><th className="p-2">Mês</th><th className="p-2">Total líquido</th><th className="p-2">Pago</th><th className="p-2">Acertos/descontos</th></tr></thead><tbody>{preview.months.map(m=><tr key={m.month} className="border-b last:border-0"><td className="p-2 whitespace-nowrap">{m.month.split("-").reverse().join("/")}</td><td className="p-2 whitespace-nowrap">{brl(m.totalCents)}</td><td className="p-2 whitespace-nowrap">{brl(m.paidCents)}</td><td className="p-2 whitespace-nowrap">{brl(m.adjustmentCents)}</td></tr>)}</tbody></table></div>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Ver pagamentos recebidos</summary><ul className="mt-3 space-y-2 text-sm">{preview.payments.map(p=><li key={p.id}>{p.date.split("-").reverse().join("/")} · {brl(Math.round(p.amount*100))} · {p.month??"Abate meses mais antigos"}{p.note?` · ${p.note}`:""}</li>)}</ul></details>
      <div className="max-h-[28rem] overflow-auto rounded-lg border divide-y" aria-label="Correspondências da importação">{preview.rows.map(r=><label key={r.sourceId} className="flex gap-3 p-3 items-start"><input type="checkbox" className="mt-1 accent-primary" disabled={r.state!=="ready"||busy||preview.applied!==undefined} checked={selected.includes(r.sourceId)} onChange={e=>setSelected(v=>e.target.checked?[...v,r.sourceId]:v.filter(id=>id!==r.sourceId))}/><span className="min-w-0 text-sm"><strong>{r.description}</strong> · {brl(r.amountCents)}<span className="block text-muted-foreground">{r.month} · {r.card}{r.number?` · parcela ${r.number}`:""}</span><span className={`block mt-1 ${r.state==="ready"?"text-emerald-600 dark:text-emerald-400":"text-muted-foreground"}`}>{r.reason}</span>{r.paymentDate&&r.state==="ready"&&<span className="block text-xs text-muted-foreground">Quitação do mês concluída em {r.paymentDate.split("-").reverse().join("/")}</span>}</span></label>)}</div>
      {preview.applied===undefined?<Button disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const result=await request("/api/acerto/confirm",{importId:preview.importId,sourceIds:selected});setPreview(result);await Promise.all([invalidateFinancialQueries(queryClient),...[["/api/acerto/history"],["/api/compras-cartao"],["/api/parcelas-compra"],["/api/cartoes/resumo"]].map(queryKey=>queryClient.invalidateQueries({queryKey}))]);}catch(e){setError(e instanceof Error?e.message:"Falha ao importar");}finally{setBusy(false);}}}>{busy?"Aplicando…":selected.length?`Confirmar ${selected.length} ${selected.length===1?"quitação":"quitações"} de reembolso`:"Salvar histórico sem quitações"}</Button>:<p role="status" className="text-sm font-medium">{preview.applied} reembolsos conciliados. Os demais itens continuam disponíveis para revisão manual.</p>}
    </div>}
    {!!history.data?.length&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Importações anteriores desta conta</summary><ul className="mt-3 space-y-3 text-sm">{history.data.map(h=><li key={h.id}><strong>{h.personName}</strong> · {new Date(h.date).toLocaleString("pt-BR")}<p className="text-muted-foreground">{h.paymentCount} pagamentos no arquivo ({brl(h.paymentTotalCents)}) · {h.applied??0} quitações</p><details className="mt-1"><summary className="cursor-pointer">Ver pagamentos do arquivo</summary>{h.payments.map(p=><p key={p.id} className="mt-1 text-muted-foreground">{p.date.split("-").reverse().join("/")} · {brl(Math.round(p.amount*100))} · {p.note??p.month??"Sem mês específico"}</p>)}</details></li>)}</ul><p className="mt-2 text-xs text-muted-foreground">Cada registro é uma fotografia do arquivo importado, não uma nova entrada de dinheiro.</p></details>}
  </section>;
}
