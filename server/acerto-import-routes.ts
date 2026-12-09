import type { Express, RequestHandler } from "express";
import type { Pool, PoolClient } from "pg";
import { createHash } from "node:crypto";
import { z } from "zod";
import { acertoBackupSchema, acertoMonths, matchAcerto, type AcertoPreview, type AcertoTarget } from "../shared/acerto-import.js";
import { buildCompraReembolsoBreakdown } from "../shared/compra-reembolso.js";

const previewBody=z.object({backup:acertoBackupSchema,personId:z.string().min(1).max(150),sourcePersonId:z.string().min(1).max(150),monthOffset:z.union([z.literal(0),z.literal(1)])});
const confirmBody=z.object({importId:z.string().uuid(),sourceIds:z.array(z.string().min(1)).max(5000)});
const digest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const isPaid=(s:unknown)=>["pago","paga","quitado","quitada"].includes(String(s??"").toLowerCase());
class ImportError extends Error {constructor(message:string,public status=400){super(message);}}
type Input=z.infer<typeof previewBody>;
async function buildPreview(client:PoolClient,userId:string,input:Input,importId:string):Promise<AcertoPreview> {
  const person=await client.query('SELECT nome FROM pessoas WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL',[input.personId,userId]);
  if(!person.rows[0])throw new ImportError("Pessoa não encontrada nesta conta",404);
  if(!input.backup.dados.people.some(p=>p.id===input.sourcePersonId))throw new ImportError("Pessoa de origem não encontrada");
  const cardRows=await client.query(`SELECT pc.*, to_char(pc.data_vencimento,'YYYY-MM') AS target_month, c.descricao, c.pessoa_id, c.valor_total, c.parcelas, c.reembolso_modo, c.reembolso_valor_total, c.reembolso_percentual, ca.nome AS card_name
    FROM parcelas_compra pc JOIN compras_cartao c ON c.id=pc.compra_cartao_id AND c.user_id=pc.user_id
    JOIN cartoes ca ON ca.id=c.cartao_id AND ca.user_id=c.user_id
    WHERE pc.user_id=$1 AND c.pessoa_id=$2 AND pc.status_cartao NOT IN ('cancelado','cancelada') AND COALESCE(pc.status_pessoa,'pendente') NOT IN ('cancelado','cancelada','parcial')`,[userId,input.personId]);
  const targets:AcertoTarget[]=cardRows.rows.map(r=>{
    const b=buildCompraReembolsoBreakdown({pessoaId:r.pessoa_id,valorTotal:r.valor_total,parcelas:r.parcelas,reembolsoModo:r.reembolso_modo,reembolsoValorTotal:r.reembolso_valor_total,reembolsoPercentual:r.reembolso_percentual});
    return {id:r.id,kind:"parcela_compra",parentId:r.compra_cartao_id,description:r.descricao,card:r.card_name,cents:b.reembolsoPorParcelaCents[r.numero-1]??0,month:r.target_month??null,number:r.numero,paid:isPaid(r.status_pessoa)};
  });
  const debts=await client.query(`SELECT d.id,d.descricao,d.valor,to_char(d.data_vencimento,'YYYY-MM') AS target_month,d.status FROM dividas d WHERE d.user_id=$1 AND d.pessoa_id=$2 AND d.tipo='receber' AND d.status NOT IN ('cancelado','cancelada') AND d.deleted_at IS NULL AND COALESCE(d.total_parcelas,1)=1 AND NOT EXISTS (SELECT 1 FROM parcelas p WHERE p.divida_id=d.id AND p.user_id=d.user_id)`,[userId,input.personId]);
  for(const r of debts.rows)targets.push({id:r.id,kind:"divida",parentId:r.id,description:r.descricao??"",card:null,cents:Math.round(Number(r.valor)*100),month:r.target_month??null,number:null,paid:isPaid(r.status)});
  const debtParts=await client.query(`SELECT p.*,to_char(p.data_vencimento,'YYYY-MM') AS target_month,d.descricao FROM parcelas p JOIN dividas d ON d.id=p.divida_id AND d.user_id=p.user_id WHERE p.user_id=$1 AND d.pessoa_id=$2 AND d.tipo='receber' AND d.status NOT IN ('cancelado','cancelada') AND d.deleted_at IS NULL AND p.status NOT IN ('cancelado','cancelada')`,[userId,input.personId]);
  for(const r of debtParts.rows)targets.push({id:r.id,kind:"parcela",parentId:r.divida_id,description:r.descricao??"",card:null,cents:Math.round(Number(r.valor)*100),month:r.target_month??null,number:r.numero,paid:isPaid(r.status)});
  // An existing partial ledger allocation must be reviewed; never turn it into a second full receipt.
  const partials=await client.query(`SELECT parcela_compra_id FROM pessoa_saldo_movimentacoes WHERE user_id=$1 AND pessoa_id=$2 AND parcela_compra_id IS NOT NULL AND tipo='debito'`,[userId,input.personId]);
  const partialIds=new Set(partials.rows.map(r=>r.parcela_compra_id));
  const history=await client.query("SELECT confirmed_payload FROM import_logs WHERE user_id=$1 AND source_type='acerto_reembolso' AND status='acerto_confirmed'",[userId]);
  const appliedKeys=new Set<string>();
  for(const log of history.rows){const h=JSON.parse(log.confirmed_payload);if(h.personId===input.personId)for(const key of h.appliedKeys??[])appliedKeys.add(key);}
  const sourceKeys=new Map(input.backup.dados.entries.map(e=>[e.id,digest({personId:input.personId,sourcePersonId:input.sourcePersonId,entry:e})]));
  const rows=matchAcerto(input.backup,input.sourcePersonId,targets,input.monthOffset).map(r=>r.state==="ready"&&r.targetId&&partialIds.has(r.targetId)?{...r,state:"review" as const,targetId:null,targetKind:null,reason:"Já existe abatimento parcial registrado: revisar para evitar duplicidade"}:r);
  for(const row of rows){if(appliedKeys.has(sourceKeys.get(row.sourceId)!)){row.state="paid";row.reason="Já conciliado por uma importação anterior";}}
  const payments=input.backup.dados.payments.filter(p=>p.person===input.sourcePersonId);
  return {importId,personName:person.rows[0].nome,months:acertoMonths(input.backup,input.sourcePersonId),rows,paymentCount:payments.length,paymentTotalCents:payments.reduce((s,p)=>s+Math.round(p.amount*100),0),payments};
}
export function registerAcertoImportRoutes(app:Express,pool:Pool,requireAuth:RequestHandler,rateLimit:RequestHandler){
  app.get("/api/acerto/history",requireAuth,async(req,res)=>{
    try{const result=await pool.query("SELECT id,confirmed_at,confirmed_payload FROM import_logs WHERE user_id=$1 AND source_type='acerto_reembolso' AND status='acerto_confirmed' ORDER BY confirmed_at DESC LIMIT 10",[(req.user as {id:string}).id]);return res.json(result.rows.map(r=>({id:r.id,date:r.confirmed_at,...JSON.parse(r.confirmed_payload)})));}catch{return res.status(500).json({message:"Não foi possível carregar o histórico"});}
  });
  app.post("/api/acerto/preview",rateLimit,requireAuth,async(req,res)=>{
    const parsed=previewBody.safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Arquivo Acerto de Contas inválido ou parâmetros incompletos"});
    const userId=(req.user as { id: string }).id;const client=await pool.connect();
    try{
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      const cards=await client.query('SELECT id FROM cartoes WHERE user_id=$1 ORDER BY id LIMIT 1',[userId]);
      if(!cards.rows[0])throw new ImportError("Cadastre seu cartão antes de conciliar os reembolsos");
      const log=await client.query(`INSERT INTO import_logs (user_id,cartao_id,source_type,source_name,status,request_payload,preview_payload) VALUES ($1,$2,'acerto_reembolso','Acerto de Contas','acerto_preview',$3,'{}') RETURNING id`,[userId,cards.rows[0].id,JSON.stringify(parsed.data)]);
      const result=await buildPreview(client,userId,parsed.data,log.rows[0].id);
      await client.query('UPDATE import_logs SET preview_payload=$1,total_items=$2 WHERE id=$3 AND user_id=$4',[JSON.stringify(result),result.rows.length,result.importId,userId]);
      await client.query("COMMIT");return res.json(result);
    }catch(e){await client.query("ROLLBACK");return res.status(e instanceof ImportError?e.status:500).json({message:e instanceof ImportError?e.message:"Não foi possível analisar a importação"});}finally{client.release();}
  });
  app.post("/api/acerto/confirm",rateLimit,requireAuth,async(req,res)=>{
    const parsed=confirmBody.safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Selecione os itens da prévia"});
    const userId=(req.user as { id: string }).id;const client=await pool.connect();
    try{
      await client.query("BEGIN");
      // Serialize concurrent imports per account, and lock owned rows against manual updates.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`acerto:${userId}`]);
      const logs=await client.query("SELECT * FROM import_logs WHERE id=$1 AND user_id=$2 AND source_type='acerto_reembolso' FOR UPDATE",[parsed.data.importId,userId]);
      const log=logs.rows[0];if(!log)throw new ImportError("Importação não encontrada nesta conta",404);
      if(log.status==='acerto_confirmed'){await client.query('COMMIT');return res.json({...JSON.parse(log.confirmed_payload),alreadyConfirmed:true});}
      if(log.status!=="acerto_preview")throw new ImportError("Esta prévia não está disponível para confirmação",409);
      const input=previewBody.parse(JSON.parse(log.request_payload));
      const duplicate=await client.query("SELECT confirmed_payload FROM import_logs WHERE user_id=$1 AND source_type='acerto_reembolso' AND status='acerto_confirmed' AND request_payload=$2 ORDER BY confirmed_at DESC",[userId,log.request_payload]);
      for(const previous of duplicate.rows){
        const result=JSON.parse(previous.confirmed_payload);
        const keys=new Set<string>(result.appliedKeys??[]);
        if(parsed.data.sourceIds.every(id=>keys.has(digest({personId:input.personId,sourcePersonId:input.sourcePersonId,entry:input.backup.dados.entries.find(e=>e.id===id)})))){
          await client.query("COMMIT");return res.json({...result,alreadyConfirmed:true});
        }
      }
      await client.query('SELECT id FROM compras_cartao WHERE user_id=$1 FOR UPDATE',[userId]);
      await client.query('SELECT id FROM parcelas_compra WHERE user_id=$1 FOR UPDATE',[userId]);
      await client.query('SELECT id FROM dividas WHERE user_id=$1 FOR UPDATE',[userId]);
      await client.query('SELECT id FROM parcelas WHERE user_id=$1 FOR UPDATE',[userId]);
      const fresh=await buildPreview(client,userId,input,log.id);
      const old=JSON.parse(log.preview_payload) as AcertoPreview;
      if(digest(old)!==digest(fresh))throw new ImportError("Os dados mudaram desde a prévia. Analise o arquivo novamente",409);
      const selected=new Set(parsed.data.sourceIds);
      const rows=fresh.rows.filter(r=>selected.has(r.sourceId));
      if(rows.length!==selected.size||rows.some(r=>r.state!=="ready"||!r.targetId||!r.paymentDate))throw new ImportError("A seleção contém itens que exigem revisão",409);
      for(const row of rows){
        if(row.targetKind==='parcela_compra'){
          // Only reimbursement fields: bank payment/limit are deliberately untouched.
          const updated=await client.query(`UPDATE parcelas_compra pc SET status_pessoa='pago',data_pagamento_pessoa=$1 FROM compras_cartao c WHERE pc.id=$2 AND pc.user_id=$3 AND c.id=pc.compra_cartao_id AND c.user_id=$3 AND c.pessoa_id=$4 RETURNING pc.compra_cartao_id`,[row.paymentDate,row.targetId,userId,input.personId]);
          if(updated.rowCount!==1)throw new ImportError("Correspondência alterada",409);
          const parentId=updated.rows[0].compra_cartao_id;
          await client.query(`UPDATE compras_cartao c SET status_pessoa=CASE WHEN NOT EXISTS(SELECT 1 FROM parcelas_compra pc WHERE pc.compra_cartao_id=c.id AND pc.user_id=$2 AND pc.status_cartao NOT IN ('cancelado','cancelada') AND COALESCE(pc.status_pessoa,'pendente') NOT IN ('pago','paga')) THEN 'pago' ELSE 'pendente' END,
            data_pagamento_pessoa=CASE WHEN NOT EXISTS(SELECT 1 FROM parcelas_compra pc WHERE pc.compra_cartao_id=c.id AND pc.user_id=$2 AND pc.status_cartao NOT IN ('cancelado','cancelada') AND COALESCE(pc.status_pessoa,'pendente') NOT IN ('pago','paga')) THEN (SELECT MAX(pc.data_pagamento_pessoa) FROM parcelas_compra pc WHERE pc.compra_cartao_id=c.id AND pc.user_id=$2) ELSE NULL END WHERE c.id=$1 AND c.user_id=$2 AND c.pessoa_id=$3`,[parentId,userId,input.personId]);
        }else{
          const note=`Importação Acerto de Contas ${log.id}; lançamento ${row.sourceId}; reembolso recebido em ${row.paymentDate}.`;
          if(row.targetKind==='divida')await client.query(`UPDATE dividas SET status='pago',data_pagamento=$1,observacao_pagamento=concat_ws(E'\n',NULLIF(observacao_pagamento,''),$2) WHERE id=$3 AND user_id=$4 AND pessoa_id=$5 AND tipo='receber'`,[row.paymentDate,note,row.targetId,userId,input.personId]);
          else{
            const p=await client.query(`UPDATE parcelas p SET status='pago',data_pagamento=$1,observacao_pagamento=concat_ws(E'\n',NULLIF(p.observacao_pagamento,''),$2) FROM dividas d WHERE p.id=$3 AND p.user_id=$4 AND d.id=p.divida_id AND d.user_id=$4 AND d.pessoa_id=$5 AND d.tipo='receber' RETURNING p.divida_id`,[row.paymentDate,note,row.targetId,userId,input.personId]);
            if(p.rowCount!==1)throw new ImportError("Dívida alterada",409);
            await client.query(`UPDATE dividas d SET status='pago',data_pagamento=(SELECT MAX(data_pagamento) FROM parcelas WHERE divida_id=d.id AND user_id=$2) WHERE d.id=$1 AND d.user_id=$2 AND NOT EXISTS(SELECT 1 FROM parcelas p WHERE p.divida_id=d.id AND p.user_id=$2 AND p.status NOT IN ('pago','paga','cancelado','cancelada'))`,[p.rows[0].divida_id,userId]);
          }
        }
      }
      const result={...fresh,applied:rows.length,personId:input.personId,appliedKeys:rows.map(row=>digest({personId:input.personId,sourcePersonId:input.sourcePersonId,entry:input.backup.dados.entries.find(e=>e.id===row.sourceId)}))};
      await client.query("UPDATE import_logs SET status='acerto_confirmed',confirmed_at=NOW(),confirmed_payload=$1,imported_items=$2,skipped_items=$3 WHERE id=$4 AND user_id=$5",[JSON.stringify(result),rows.length,fresh.rows.length-rows.length,log.id,userId]);
      await client.query('COMMIT');return res.json(result);
    }catch(e){await client.query('ROLLBACK');return res.status(e instanceof ImportError?e.status:500).json({message:e instanceof ImportError?e.message:"Não foi possível aplicar a importação. Nenhuma baixa foi gravada"});}finally{client.release();}
  });
}
