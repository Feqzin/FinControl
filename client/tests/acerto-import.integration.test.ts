import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { shouldRunDbIntegrationTests } from '../../server/tests/test-db-availability';
import { registerAcertoImportRoutes } from '../../server/acerto-import-routes';
const dbTest=await shouldRunDbIntegrationTests()?test:test.skip;
dbTest('acerto: isolation, stale preview, atomic confirmation, repeat import and bank fields preserved',async()=>{
 const {pool}=await import('../../server/db');
 const ids:string[]=[];
 const app=express();app.use(express.json());registerAcertoImportRoutes(app,pool,(req,res,next)=>{const id=req.header('x-test-user');if(!id)return res.sendStatus(401);req.user={id} as Express.User;next();},(_req,_res,next)=>next());
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');
 const call=async(path:string,body:unknown,user?:string)=>{const r=await fetch(`http://127.0.0.1:${address.port}/api/acerto/${path}`,{method:'POST',headers:{'content-type':'application/json',...(user?{'x-test-user':user}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json().catch(()=>null)};};
 try{
  for(let i=0;i<2;i++){const r=await pool.query("INSERT INTO users(username,password,nome_completo) VALUES($1,'fake','Acerto test') RETURNING id",[`acerto_${Date.now()}_${i}`]);ids.push(r.rows[0].id);}
  const [owner,other]=ids;
  const person=(await pool.query("INSERT INTO pessoas(user_id,nome,tipo) VALUES($1,'Elza teste','me_deve') RETURNING id",[owner])).rows[0].id;
  const card=(await pool.query("INSERT INTO cartoes(user_id,nome,limite,melhor_dia_compra,dia_vencimento) VALUES($1,'Itau Visa',1000,5,23) RETURNING id",[owner])).rows[0].id;
  const purchase=(await pool.query("INSERT INTO compras_cartao(user_id,cartao_id,descricao,valor_total,parcelas,parcela_atual,valor_parcela,data_compra,pessoa_id,status_pessoa) VALUES($1,$2,'Tablet teste',100,1,1,100,'2026-06-01',$3,'pendente') RETURNING id",[owner,card,person])).rows[0].id;
  const part=(await pool.query("INSERT INTO parcelas_compra(user_id,compra_cartao_id,numero,valor,data_vencimento,status_cartao,status_pessoa) VALUES($1,$2,1,100,'2026-07-23','pendente','pendente') RETURNING id",[owner,purchase])).rows[0].id;
  const backup={app:'acerto-de-contas',versao:1,dados:{people:[{id:'mae',name:'Mãe'}],entries:[{id:'e1',person:'mae',desc:'Tablet teste',card:'Itaú',amount:100,month:'2026-06',kind:'avista'}],payments:[{id:'p1',person:'mae',date:'2026-07-01',month:'2026-06',amount:100}]}};
  const body={backup,sourcePersonId:'mae',personId:person,monthOffset:1};
  assert.equal((await call('preview',body)).status,401);
  assert.equal((await call('preview',{...body,userId:owner},other)).status,400); // other has no card
  const first=await call('preview',body,owner);assert.equal(first.status,200);assert.equal(first.body.rows[0].state,'ready');
  assert.equal((await call('confirm',{importId:first.body.importId,sourceIds:['e1']},other)).status,404);
  await pool.query("UPDATE parcelas_compra SET status_pessoa='pago' WHERE id=$1",[part]);
  assert.equal((await call('confirm',{importId:first.body.importId,sourceIds:['e1']},owner)).status,409);
  await pool.query("UPDATE parcelas_compra SET status_pessoa='pendente' WHERE id=$1",[part]);
  const fresh=await call('preview',body,owner);assert.equal(fresh.status,200);
  const confirm={importId:fresh.body.importId,sourceIds:['e1']};
  assert.equal((await call('confirm',{...confirm,sourceIds:['forged']},owner)).status,409);
  const result=await call('confirm',confirm,owner);assert.equal(result.status,200);assert.equal(result.body.applied,1);
  assert.equal((await call('confirm',confirm,owner)).body.alreadyConfirmed,true);
  const row=(await pool.query('SELECT status_pessoa,status_cartao,data_pagamento_cartao,to_char(data_pagamento_pessoa,\'YYYY-MM-DD\') AS paid FROM parcelas_compra WHERE id=$1',[part])).rows[0];
  assert.equal(row.status_pessoa,'pago');assert.equal(row.status_cartao,'pendente');assert.equal(row.data_pagamento_cartao,null);assert.equal(row.paid,'2026-07-01');
  assert.equal((await call('preview',body,owner)).body.rows[0].state,'paid');
  const p=(await pool.query('SELECT status_pessoa FROM compras_cartao WHERE id=$1',[purchase])).rows[0];assert.equal(p.status_pessoa,'pago');
  const ledger=(await pool.query('SELECT count(*)::int AS n FROM pessoa_saldo_movimentacoes WHERE user_id=$1',[owner])).rows[0];assert.equal(ledger.n,0);
 } finally {for(const id of ids)await pool.query('DELETE FROM users WHERE id=$1',[id]);await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
