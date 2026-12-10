import {requireAdminSession,hashAdminToken} from './admin-auth.js';

const json=(res,code,data)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))};
const readJson=async req=>{let s='';for await(const c of req){s+=c;if(s.length>64*1024)throw Object.assign(Error('요청 크기 초과'),{code:413})}try{return JSON.parse(s||'{}')}catch{throw Object.assign(Error('JSON 오류'),{code:400})}};
const cookieValue=(req,name)=>new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie||'')?.[1]||null;
const audit=async(db,email,action,type,id,detail={})=>db.query('INSERT INTO smd_admin_audit(actor_email,action,target_type,target_id,detail) VALUES($1,$2,$3,$4,$5)',[email,action,type||null,id==null?null:String(id),detail]);
const log=async(db,kind,actor,detail={},accountId=null)=>db.query('INSERT INTO smd_admin_ops_log(kind,actor_email,account_id,detail) VALUES($1,$2,$3,$4)',[kind,actor||null,accountId,detail]);
const fail=(res,status,message)=>json(res,status,{success:false,message});
const safeDate=x=>{if(!x)return null;const d=new Date(x);return Number.isNaN(d.valueOf())?undefined:d};

export async function adminApi(req,res,u,db,ops={}){
 if(!u.pathname.startsWith('/api/admin/'))return false;
 const token=cookieValue(req,'smd_admin');
 try{
  const actor=await requireAdminSession(db,token);
  if(!actor){fail(res,401,'관리자 인증이 필요합니다.');return true}
  const expected=process.env.PUBLIC_ORIGIN||`http://localhost:${process.env.PORT||8080}`;
  if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.headers.origin!==expected){fail(res,403,'출처 검증 실패');return true}
  const p=u.pathname,method=req.method;
  if(method==='GET'&&p==='/api/admin/me')return json(res,200,{success:true,email:actor.email,role:'owner'});
  if(method==='POST'&&p==='/api/admin/logout'){
   await db.query('UPDATE smd_admin_sessions SET revoked_at=now() WHERE token_hash=$1',[hashAdminToken(token)]);
   res.setHeader('Set-Cookie','smd_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');return json(res,200,{success:true});
  }
  if(method==='GET'&&p==='/api/admin/dashboard'){
   const [a,c,o,signins,errors,actions,maint]=await Promise.all([
    db.query('SELECT count(*)::int count FROM smd_accounts'),db.query('SELECT count(*)::int count FROM smd_characters'),
    db.query('SELECT count(*)::int count FROM smd_character_presence WHERE online=true AND updated_at>now()-interval \'2 minutes\''),
    db.query('SELECT email,ip,user_agent,created_at FROM smd_admin_login_log WHERE success=true ORDER BY created_at DESC LIMIT 5'),
    db.query("SELECT id,kind,detail,created_at FROM smd_admin_ops_log WHERE kind ILIKE '%error%' OR kind ILIKE '%fail%' ORDER BY created_at DESC LIMIT 5"),
    db.query('SELECT id,actor_email,action,target_type,target_id,detail,created_at FROM smd_admin_audit ORDER BY created_at DESC LIMIT 8'),
    db.query("SELECT value FROM smd_admin_settings WHERE key='maintenance'")
   ]);
   return json(res,200,{success:true,server:'online',db:'connected',maintenance:maint.rows[0]?.value===true,accounts:a.rows[0].count,characters:c.rows[0].count,online:o.rows[0].count,todaySignups:(await db.query("SELECT count(*)::int count FROM smd_accounts WHERE created_at>=date_trunc('day',now())")).rows[0].count,todayActive:(await db.query("SELECT count(DISTINCT account_id)::int count FROM smd_sessions WHERE created_at>=date_trunc('day',now())")).rows[0].count,recentLogins:signins.rows,recentErrors:errors.rows,recentAudit:actions.rows,version:ops.version||process.env.RENDER_GIT_COMMIT||'unknown'});
  }
  if(method==='GET'&&p==='/api/admin/users'){
   const q=(u.searchParams.get('q')||'').trim().slice(0,120),like=`%${q}%`;
   const r=await db.query(`SELECT a.id,a.email,a.display_name,a.created_at,a.banned_until,a.chat_banned_until,
    (SELECT max(s.created_at) FROM smd_sessions s WHERE s.account_id=a.id) last_login,
    EXISTS(SELECT 1 FROM smd_character_presence p WHERE p.account_id=a.id AND p.online AND p.updated_at>now()-interval '2 minutes') online,
    (SELECT count(*)::int FROM smd_characters c WHERE c.account_id=a.id) characters
    FROM smd_accounts a WHERE ($1='' OR a.email ILIKE $2 OR a.display_name ILIKE $2) ORDER BY a.created_at DESC LIMIT 200`,[q,like]);
   return json(res,200,{success:true,items:r.rows});
  }
  let m=p.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/);
  if(m&&method==='GET'){
   const id=m[1],u1=await db.query(`SELECT a.id,a.email,a.display_name,a.created_at,a.banned_until,a.chat_banned_until,n.note,
    (SELECT max(s.created_at) FROM smd_sessions s WHERE s.account_id=a.id) last_login,
    EXISTS(SELECT 1 FROM smd_character_presence p WHERE p.account_id=a.id AND p.online AND p.updated_at>now()-interval '2 minutes') online
    FROM smd_accounts a LEFT JOIN smd_admin_user_notes n ON n.account_id=a.id WHERE a.id=$1`,[id]);
   if(!u1.rowCount)return fail(res,404,'이용자를 찾을 수 없습니다.');
   const [chars,login]=await Promise.all([db.query('SELECT id,name,gender,created_at FROM smd_characters WHERE account_id=$1 ORDER BY created_at',[id]),db.query('SELECT ip,user_agent,success,created_at FROM smd_admin_login_log WHERE lower(email)=lower($1) ORDER BY created_at DESC LIMIT 30',[u1.rows[0].email])]);
   return json(res,200,{success:true,item:{...u1.rows[0],characters:chars.rows,loginHistory:login.rows}});
  }
  if(m&&['PATCH','PUT'].includes(method)){
   const id=m[1],x=await readJson(req);let item;
   if(Object.hasOwn(x,'bannedUntil')||x.permanent===true){if(!x.reason?.trim())return fail(res,400,'정지 사유를 입력하세요.');const until=safeDate(x.bannedUntil);if(x.bannedUntil&&until===undefined)return fail(res,400,'정지 시간이 올바르지 않습니다.');const r=x.permanent===true?await db.query("UPDATE smd_accounts SET banned_until='infinity'::timestamptz WHERE id=$1 RETURNING id,banned_until",[id]):await db.query('UPDATE smd_accounts SET banned_until=$1 WHERE id=$2 RETURNING id,banned_until',[until,id]);if(!r.rowCount)return fail(res,404,'이용자를 찾을 수 없습니다.');item=r.rows[0];if(until||x.permanent)ops.world?.kickAccount?.(id,'관리자에 의한 이용 정지');await audit(db,actor.email,x.permanent?'user.permanent-suspension':'user.suspension','user',id,{bannedUntil:x.permanent?'infinity':until,reason:String(x.reason).slice(0,500)});await log(db,x.permanent?'user.permanent-suspension':'user.suspension',actor.email,{bannedUntil:x.permanent?'infinity':until,reason:String(x.reason).slice(0,500)},id)}
   if(Object.hasOwn(x,'chatBannedUntil')){const until=safeDate(x.chatBannedUntil);if(x.chatBannedUntil&&until===undefined)return fail(res,400,'채팅 금지 시간이 올바르지 않습니다.');const r=await db.query('UPDATE smd_accounts SET chat_banned_until=$1 WHERE id=$2 RETURNING id,chat_banned_until',[until,id]);if(!r.rowCount)return fail(res,404,'이용자를 찾을 수 없습니다.');item={...item,...r.rows[0]};ops.world?.setChatBan?.(id,until);await audit(db,actor.email,'user.chat-ban','user',id,{until,reason:String(x.reason||'').slice(0,500)})}
   if(Object.hasOwn(x,'note')){const note=String(x.note).slice(0,4000);await db.query('INSERT INTO smd_admin_user_notes(account_id,note,updated_by,updated_at) VALUES($1,$2,$3,now()) ON CONFLICT(account_id) DO UPDATE SET note=EXCLUDED.note,updated_by=EXCLUDED.updated_by,updated_at=now()',[id,note,actor.email]);item={...item,note};await audit(db,actor.email,'user.note','user',id,{length:note.length})}
   if(!item)return fail(res,400,'수정할 항목이 없습니다.');return json(res,200,{success:true,item});
  }
  if(method==='GET'&&p==='/api/admin/characters'){
   const q=(u.searchParams.get('q')||'').trim().slice(0,120),r=await db.query(`SELECT c.id,c.name,c.gender,c.created_at,a.email,a.display_name,p.zone_id,p.x,p.y,p.online,p.connected_at,
    (SELECT max(s.created_at) FROM smd_sessions s WHERE s.selected_character=c.id) last_login
    FROM smd_characters c JOIN smd_accounts a ON a.id=c.account_id LEFT JOIN smd_character_presence p ON p.character_id=c.id
    WHERE ($1='' OR c.name ILIKE $2 OR a.email ILIKE $2) ORDER BY c.created_at DESC LIMIT 200`,[q,`%${q}%`]);return json(res,200,{success:true,items:r.rows});
  }
  m=p.match(/^\/api\/admin\/characters\/([0-9a-f-]{36})$/);
  if(m&&method==='GET'){
   const id=m[1],r=await db.query(`SELECT c.*,a.email,a.display_name,p.zone_id,p.x,p.y,p.direction,p.online,p.connected_at,p.updated_at presence_updated,d.stats,d.training,d.equipment,d.companion,d.updated_at data_updated FROM smd_characters c JOIN smd_accounts a ON a.id=c.account_id LEFT JOIN smd_character_presence p ON p.character_id=c.id LEFT JOIN smd_admin_character_data d ON d.character_id=c.id WHERE c.id=$1`,[id]);if(!r.rowCount)return fail(res,404,'캐릭터를 찾을 수 없습니다.');const inv=await db.query('SELECT item_key,quantity,updated_at FROM smd_character_inventory WHERE character_id=$1 ORDER BY item_key',[id]);return json(res,200,{success:true,item:{...r.rows[0],inventory:inv.rows}});
  }
  if(m&&['PATCH','PUT'].includes(method)){
   const id=m[1],x=await readJson(req);const before=(await db.query('SELECT id,name,gender FROM smd_characters WHERE id=$1',[id])).rows[0];if(!before)return fail(res,404,'캐릭터를 찾을 수 없습니다.');
   const r=await db.query('UPDATE smd_characters SET name=COALESCE($1,name),gender=COALESCE($2,gender) WHERE id=$3 RETURNING id,name,gender',[x.name||null,x.gender||null,id]);
   const data=['stats','training','equipment','companion'].filter(k=>Object.hasOwn(x,k));if(data.length){const vals=['stats','training','equipment','companion'].map(k=>JSON.stringify(x[k]??{}));await db.query(`INSERT INTO smd_admin_character_data(character_id,stats,training,equipment,companion,updated_by) VALUES($1,$2::jsonb,$3::jsonb,$4::jsonb,$5::jsonb,$6) ON CONFLICT(character_id) DO UPDATE SET stats=EXCLUDED.stats,training=EXCLUDED.training,equipment=EXCLUDED.equipment,companion=EXCLUDED.companion,updated_by=EXCLUDED.updated_by,updated_at=now()`,[id,...vals,actor.email]);}
   await audit(db,actor.email,'character.update','character',id,{before,after:r.rows[0],metaFields:data});await log(db,'character.update',actor.email,{before,after:r.rows[0],metaFields:data});return json(res,200,{success:true,item:r.rows[0]});
  }
  if(method==='GET'&&p==='/api/admin/content'){const r=await db.query('SELECT * FROM smd_admin_content ORDER BY updated_at DESC LIMIT 300');return json(res,200,{success:true,items:r.rows})}
  if(p==='/api/admin/content'&&method==='POST'){
   const x=await readJson(req);if(!['notice','maintenance','patch'].includes(x.kind)||!x.title?.trim()||!x.body?.trim())return fail(res,400,'종류·제목·내용을 입력하세요.');const dt=safeDate(x.publish_at);if(x.publish_at&&dt===undefined)return fail(res,400,'예약 시간이 올바르지 않습니다.');
   const r=await db.query('INSERT INTO smd_admin_content(kind,version,title,body,image_url,published,pinned,publish_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[x.kind,x.version||null,x.title.trim().slice(0,200),x.body.slice(0,20000),x.image_url||null,!!x.published,!!x.pinned,dt]);await audit(db,actor.email,'content.create','content',r.rows[0].id,{kind:x.kind,title:x.title});return json(res,201,{success:true,item:r.rows[0]});
  }
  m=p.match(/^\/api\/admin\/content\/(\d+)$/);
  if(m&&['PATCH','PUT'].includes(method)){
   const x=await readJson(req),id=m[1],r=await db.query('UPDATE smd_admin_content SET kind=COALESCE($1,kind),version=COALESCE($2,version),title=COALESCE($3,title),body=COALESCE($4,body),image_url=COALESCE($5,image_url),published=COALESCE($6,published),pinned=COALESCE($7,pinned),publish_at=$8,updated_at=now() WHERE id=$9 RETURNING *',[x.kind||null,x.version||null,x.title||null,x.body||null,x.image_url||null,typeof x.published==='boolean'?x.published:null,typeof x.pinned==='boolean'?x.pinned:null,safeDate(x.publish_at)||null,id]);if(!r.rowCount)return fail(res,404,'콘텐츠를 찾을 수 없습니다.');await audit(db,actor.email,'content.update','content',id,{fields:Object.keys(x)});return json(res,200,{success:true,item:r.rows[0]});
  }
  if(m&&method==='DELETE'){const id=m[1],r=await db.query('DELETE FROM smd_admin_content WHERE id=$1 RETURNING id',[id]);if(!r.rowCount)return fail(res,404,'콘텐츠를 찾을 수 없습니다.');await audit(db,actor.email,'content.delete','content',id);return json(res,200,{success:true})}
  if(method==='GET'&&p==='/api/admin/online'){
   const r=await db.query(`SELECT p.character_id AS "characterId",c.name,a.email,p.account_id AS "accountId",p.zone_id AS "zoneId",p.x,p.y,p.direction,p.connected_at AS "connectedAt",p.updated_at AS "updatedAt" FROM smd_character_presence p JOIN smd_characters c ON c.id=p.character_id JOIN smd_accounts a ON a.id=p.account_id WHERE p.online AND p.updated_at>now()-interval '2 minutes' ORDER BY p.connected_at DESC`);return json(res,200,{success:true,items:r.rows,websocket:ops.world?.snapshot?.()||[]});
  }
  if(method==='PATCH'&&p==='/api/admin/maintenance'){
   const x=await readJson(req);if(typeof x.enabled!=='boolean')return fail(res,400,'점검 상태를 선택하세요.');if(!x.reason?.trim())return fail(res,400,'운영 사유를 입력하세요.');await db.query("INSERT INTO smd_admin_settings(key,value) VALUES('maintenance',$1::jsonb),('maintenance_message',$2::jsonb),('maintenance_until',$3::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()",[JSON.stringify(x.enabled),JSON.stringify(String(x.message||'').slice(0,1000)),JSON.stringify(safeDate(x.until)||null)]);await audit(db,actor.email,'maintenance.toggle','server',null,{enabled:x.enabled,reason:x.reason});return json(res,200,{success:true});
  }
  if(method==='GET'&&p==='/api/admin/settings'){
   const r=await db.query('SELECT key,value,updated_at FROM smd_admin_settings ORDER BY key');return json(res,200,{success:true,items:r.rows.filter(x=>!/(secret|password|database_url|oauth)/i.test(x.key)),env:{ADMIN_EMAIL:!!process.env.ADMIN_EMAIL,GOOGLE_CLIENT_ID:!!process.env.GOOGLE_CLIENT_ID,DATABASE_URL:!!process.env.DATABASE_URL,PUBLIC_ORIGIN:!!process.env.PUBLIC_ORIGIN},admins:[{email:process.env.ADMIN_EMAIL||actor.email,role:'owner'}],version:ops.version||process.env.RENDER_GIT_COMMIT||'unknown'});
  }
  if(method==='PUT'&&p==='/api/admin/settings'){
   const x=await readJson(req);for(const [key,value] of Object.entries(x)){if(!/^[a-z0-9_.-]{1,80}$/i.test(key)||/(secret|password|database_url|oauth|admin_email)/i.test(key))continue;await db.query('INSERT INTO smd_admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()',[key,JSON.stringify(value)])}await audit(db,actor.email,'settings.update','settings',null,{keys:Object.keys(x)});return json(res,200,{success:true});
  }
  if(method==='GET'&&p==='/api/admin/audit'){
   const q=(u.searchParams.get('q')||'').slice(0,100),kind=(u.searchParams.get('kind')||'').slice(0,60);const r=await db.query(`SELECT id,actor_email,action,target_type,target_id,detail,created_at FROM smd_admin_audit WHERE ($1='' OR actor_email ILIKE $2 OR action ILIKE $2 OR COALESCE(target_id,'') ILIKE $2) AND ($3='' OR action ILIKE $4) ORDER BY created_at DESC LIMIT 300`,[q,`%${q}%`,kind,`%${kind}%`]);return json(res,200,{success:true,items:r.rows});
  }
  if(method==='GET'&&p==='/api/admin/logs'){
   const q=(u.searchParams.get('q')||'').slice(0,100);const [admin,login,presence,opsLog]=await Promise.all([db.query(`SELECT 'admin' kind,actor_email AS actor,detail,created_at FROM smd_admin_audit WHERE ($1='' OR action ILIKE $2 OR actor_email ILIKE $2) ORDER BY created_at DESC LIMIT 100`,[q,`%${q}%`]),db.query(`SELECT 'login' kind,email AS actor,jsonb_build_object('ip',ip,'userAgent',user_agent,'success',success) detail,created_at FROM smd_admin_login_log WHERE ($1='' OR email ILIKE $2) ORDER BY created_at DESC LIMIT 100`,[q,`%${q}%`]),db.query(`SELECT CASE WHEN online THEN 'connect' ELSE 'disconnect' END kind,character_id::text actor,jsonb_build_object('zone',zone_id,'x',x,'y',y) detail,updated_at created_at FROM smd_character_presence WHERE ($1='' OR character_id::text ILIKE $2 OR zone_id ILIKE $2) ORDER BY updated_at DESC LIMIT 100`,[q,`%${q}%`]),db.query(`SELECT kind,actor_email actor,detail,created_at FROM smd_admin_ops_log WHERE ($1='' OR kind ILIKE $2 OR detail::text ILIKE $2) ORDER BY created_at DESC LIMIT 100`,[q,`%${q}%`])]);return json(res,200,{success:true,items:[...admin.rows,...login.rows,...presence.rows,...opsLog.rows].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).slice(0,300)});
  }
  if(method==='GET'&&p==='/api/admin/sessions'){const r=await db.query('SELECT email,ip,user_agent,expires_at FROM smd_admin_sessions WHERE expires_at>now() AND revoked_at IS NULL ORDER BY expires_at DESC');return json(res,200,{success:true,items:r.rows})}
  m=p.match(/^\/api\/admin\/sessions\/([0-9a-f-]{36})\/kick$/);
  if(m&&method==='POST'){const x=await readJson(req);if(!x.confirm||!x.reason?.trim())return fail(res,400,'확인과 사유 입력이 필요합니다.');const id=m[1];ops.world?.kick?.(id,'관리자에 의해 접속 종료');await db.query('UPDATE smd_character_presence SET online=false,updated_at=now() WHERE character_id=$1',[id]);await audit(db,actor.email,'player.kick','character',id,{reason:x.reason});return json(res,200,{success:true})}
  if(method==='POST'&&p==='/api/admin/broadcast'){const x=await readJson(req);const text=String(x.message||'').trim().slice(0,500);if(!text)return fail(res,400,'메시지를 입력하세요.');const count=ops.world?.broadcast?.({type:'system',text})||0;await audit(db,actor.email,'message.broadcast','world',null,{text});return json(res,200,{success:true,delivered:count})}
  if(method==='POST'&&p==='/api/admin/message'){const x=await readJson(req);const text=String(x.message||'').trim().slice(0,500);if(!x.characterId||!text)return fail(res,400,'캐릭터 ID와 메시지를 입력하세요.');const ok=ops.world?.message?.(String(x.characterId),{type:'system',text})||false;if(!ok)return fail(res,404,'접속 중인 캐릭터가 없습니다.');await audit(db,actor.email,'message.private','character',x.characterId,{text});return json(res,200,{success:true})}
  if(method==='POST'&&p==='/api/admin/restart'){const x=await readJson(req);if(x.confirmText!=='재시작' || !x.reason?.trim())return fail(res,400,'재시작 확인 문구와 사유가 필요합니다.');await audit(db,actor.email,'server.restart-request','server',null,{reason:x.reason});await log(db,'server.restart-request',actor.email,{reason:x.reason});return json(res,202,{success:true,message:'요청을 기록했습니다. Render 재시작은 Render 대시보드에서 진행하세요.'})}
  return fail(res,404,'관리자 API를 찾을 수 없습니다.');
 }catch(e){if(e.code==='23505')return fail(res,409,'이미 존재하는 값입니다.');if(e.code===400||e.code===413)return fail(res,e.code,e.message);console.error('admin api',e);return fail(res,500,'관리자 API 오류')}
}
