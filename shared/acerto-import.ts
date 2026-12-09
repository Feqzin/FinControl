import { z } from "zod";

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, "Data inválida");
const money = z.number().finite().min(-1e8).max(1e8).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < .00001, "Use valores em centavos");
const entry = z.object({ id: z.string().min(1).max(150), person: z.string().min(1), month,
  desc: z.string().min(1).max(1000), card: z.string().max(150), amount: money,
  kind: z.enum(["avista", "parcela", "ajuste"]), n: z.number().int().positive().optional(),
  total: z.number().int().positive().nullable().optional(),
}).refine(v => v.kind !== "parcela" || v.n !== undefined, "Parcela sem número");
export const acertoBackupSchema = z.object({ app: z.literal("acerto-de-contas"), versao: z.literal(1), dados: z.object({
  people: z.array(z.object({ id: z.string().min(1), name: z.string().min(1).max(150) })).min(1).max(100),
  entries: z.array(entry).max(5000),
  payments: z.array(z.object({ id: z.string().min(1).max(150), person: z.string().min(1), date: day,
    month: month.nullable().optional(), amount: money.refine(v => v > 0), note: z.string().max(2000).optional() })).max(2000),
}) }).superRefine((v, ctx) => {
  for (const rows of [v.dados.people, v.dados.entries, v.dados.payments]) {
    if (new Set(rows.map(r => r.id)).size !== rows.length) ctx.addIssue({ code: "custom", message: "IDs repetidos no arquivo" });
  }
  const people = new Set(v.dados.people.map(p => p.id));
  if ([...v.dados.entries, ...v.dados.payments].some(r => !people.has(r.person))) ctx.addIssue({code:"custom",message:"Pessoa inválida no arquivo"});
});
export type AcertoBackup = z.infer<typeof acertoBackupSchema>;
export type AcertoTarget = { id: string; kind: "parcela_compra" | "parcela" | "divida"; parentId: string; description: string; card: string | null; cents: number; month: string | null; number: number | null; paid: boolean };
export type AcertoMonth = { month: string; totalCents: number; paidCents: number; adjustmentCents: number; hasAdjustments: boolean; settledDate: string | null; paymentIds: string[] };
export type AcertoRow = { sourceId: string; description: string; month: string; amountCents: number; card: string; number: number | null; state: "ready" | "review" | "paid"; reason: string; targetId: string | null; targetKind: AcertoTarget["kind"] | null; paymentDate: string | null };
export type AcertoPreview = { importId: string; personName: string; months: AcertoMonth[]; rows: AcertoRow[]; paymentCount: number; paymentTotalCents: number; payments: AcertoBackup["dados"]["payments"]; applied?: number; alreadyConfirmed?: boolean };
export const acertoCents = (v: number) => Math.round(v * 100);
export const acertoNormalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function cardKey(s: string) {
  const n = acertoNormalize(s);
  return ["itau", "nubank", "mercado pago", "renner"].find(k => (` ${n} `).includes(` ${k} `)) ?? n;
}
export function shiftMonth(m: string, shift: number) { const [y,n]=m.split("-").map(Number); return new Date(Date.UTC(y,n-1+shift,1)).toISOString().slice(0,7); }

/** Mirror the HTML: earmarked payments first; unassigned payments cover oldest months. No allocation to individual purchases is inferred. */
export function acertoMonths(backup: AcertoBackup, person: string): AcertoMonth[] {
  const entries=backup.dados.entries.filter(e=>e.person===person);
  const months=Array.from(new Set(entries.map(e=>e.month))).sort();
  const payments=backup.dados.payments.filter(p=>p.person===person).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const pool=payments.filter(p=>!p.month||!months.includes(p.month)).map(p=>({...p,left:acertoCents(p.amount)}));
  return months.map(month=>{
    const rows=entries.filter(e=>e.month===month);
    const totalCents=rows.reduce((s,e)=>s+acertoCents(e.amount),0);
    const direct=payments.filter(p=>p.month===month);
    let paidCents=direct.reduce((s,p)=>s+acertoCents(p.amount),0);
    const used=direct.map(p=>({id:p.id,date:p.date}));
    for(const p of pool){const use=Math.min(p.left,Math.max(0,totalCents-paidCents));if(use>0){paidCents+=use;p.left-=use;used.push(p);}}
    return {month,totalCents,paidCents,hasAdjustments:rows.some(e=>e.kind==="ajuste"||e.amount<0),adjustmentCents:rows.filter(e=>e.kind==="ajuste"||e.amount<0).reduce((s,e)=>s+acertoCents(e.amount),0),settledDate:paidCents>=totalCents&&used.length?used.map(p=>p.date).sort().at(-1)!:null,paymentIds:used.map(p=>p.id)};
  });
}
export function matchAcerto(backup: AcertoBackup, person: string, targets: AcertoTarget[], offset: number): AcertoRow[] {
  const months=acertoMonths(backup,person);
  const rows=backup.dados.entries.filter(e=>e.person===person).map(e=>{
    const m=months.find(m=>m.month===e.month)!;
    const base:AcertoRow={sourceId:e.id,description:e.desc,month:e.month,amountCents:acertoCents(e.amount),card:e.card,number:e.n??null,state:"review",reason:"",targetId:null,targetKind:null,paymentDate:m.settledDate};
    if(e.amount<=0||e.kind==="ajuste") return {...base,reason:"Acerto ou desconto: revisão manual"};
    if(!m.settledDate) return {...base,reason:"Mês parcialmente pago ou sem pagamento; o arquivo não identifica a compra abatida"};
    if(m.hasAdjustments) return {...base,reason:"Mês contém acertos/descontos; confira antes de baixar as compras"};
    const candidates=targets.filter(t=>t.cents===base.amountCents&&acertoNormalize(t.description)===acertoNormalize(e.desc)&&t.month===shiftMonth(e.month,offset)&&
      (t.kind==="parcela_compra"?cardKey(t.card??"")===cardKey(e.card):cardKey(e.card)==="pix")&&
      (e.kind==="parcela"?t.number===e.n:t.number===null||t.number===1));
    if(candidates.length!==1) return {...base,reason:candidates.length?"Mais de uma correspondência: revisão manual":"Sem correspondência exata de descrição, cartão, valor, mês e parcela"};
    const t=candidates[0];return {...base,targetId:t.id,targetKind:t.kind,state:t.paid?"paid":"ready",reason:t.paid?"Já consta como quitado no FinControl":"Correspondência exata; mês integralmente pago"} as AcertoRow;
  });
  const counts=new Map<string,number>();for(const r of rows)if(r.targetId)counts.set(r.targetId,(counts.get(r.targetId)??0)+1);
  return rows.map(r=>r.targetId&&(counts.get(r.targetId)??0)>1?{...r,state:"review",targetId:null,targetKind:null,reason:"Mais de um lançamento aponta para o mesmo registro"}:r);
}
