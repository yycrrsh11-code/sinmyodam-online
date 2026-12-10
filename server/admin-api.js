import {requireAdminSession,hashAdminToken} from './admin-auth.js';

const json = (res, code, data) => {
  res.writeHead(code, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(data));
};
const readJson = async req => {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 64 * 1024) { const e = new Error('요청 크기 초과'); e.code = 413; throw e; } }
  try { return JSON.parse(text || '{}'); } catch { const e = new Error('JSON 오류'); e.code = 400; throw e; }
};
const cookieValue = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie || '')?.[1] || null;
async function audit(db, email, action, targetType, targetId, detail = {}) {
  await db.query('INSERT INTO smd_admin_audit(actor_email,action,target_type,target_id,detail) VALUES($1,$2,$3,$4,$5)', [email, action, targetType || null, targetId || null, detail]);
}

export async function adminApi(req, res, u, db) {
  if (!u.pathname.startsWith('/api/admin/')) return false;
  const token = cookieValue(req, 'smd_admin');
  const actor = await requireAdminSession(db, token);
  if (!actor) { json(res, 401, {success:false, message:'관리자 인증이 필요합니다.'}); return true; }
  if (['POST','PUT','PATCH','DELETE'].includes(req.method) && req.headers.origin && req.headers.origin !== (process.env.PUBLIC_ORIGIN || req.headers.origin)) { json(res, 403, {success:false, message:'출처 검증 실패'}); return true; }
  try {
    const p = u.pathname;
    if (req.method === 'GET' && p === '/api/admin/me') return json(res, 200, {success:true, email:actor.email});
    if (req.method === 'POST' && p === '/api/admin/logout') {
      await db.query('UPDATE smd_admin_sessions SET revoked_at=now() WHERE token_hash=$1', [hashAdminToken(token)]);
      res.setHeader('Set-Cookie', 'smd_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
      return json(res, 200, {success:true});
    }
    if (req.method === 'GET' && p === '/api/admin/dashboard') {
      const [a,c,o,e] = await Promise.all([
        db.query('SELECT count(*)::int AS count FROM smd_accounts'), db.query('SELECT count(*)::int AS count FROM smd_characters'),
        db.query('SELECT count(*)::int AS count FROM smd_sessions WHERE expires_at>now()'), db.query('SELECT id,action,target_type,target_id,detail,created_at FROM smd_admin_audit ORDER BY created_at DESC LIMIT 10')
      ]);
      return json(res, 200, {success:true, accounts:a.rows[0].count, characters:c.rows[0].count, online:o.rows[0].count, db:'connected', recentAudit:e.rows});
    }
    if (req.method === 'GET' && p === '/api/admin/users') {
      const q = (u.searchParams.get('q') || '').trim();
      const r = await db.query('SELECT a.id,a.email,a.display_name,a.created_at,a.banned_until,EXISTS(SELECT 1 FROM smd_sessions s WHERE s.account_id=a.id AND s.expires_at>now()) AS online,(SELECT count(*)::int FROM smd_characters c WHERE c.account_id=a.id) AS characters FROM smd_accounts a WHERE ($1=\'\' OR a.email ILIKE $2 OR a.display_name ILIKE $2) ORDER BY a.created_at DESC LIMIT 200',[q,'%'+q+'%']);
      return json(res, 200, {success:true,items:r.rows});
    }
    if (req.method === 'GET' && p === '/api/admin/characters') {
      const q = (u.searchParams.get('q') || '').trim();
      const r = await db.query('SELECT c.id,c.name,c.gender,c.created_at,a.email,a.display_name,EXISTS(SELECT 1 FROM smd_sessions s WHERE s.selected_character=c.id AND s.expires_at>now()) AS online FROM smd_characters c JOIN smd_accounts a ON a.id=c.account_id WHERE ($1=\'\' OR c.name ILIKE $2 OR a.email ILIKE $2) ORDER BY c.created_at DESC LIMIT 200',[q,'%'+q+'%']);
      return json(res, 200, {success:true,items:r.rows});
    }
    const userMatch = p.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/);
    if (userMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const x = await readJson(req); const id = userMatch[1];
      const until = x.bannedUntil ? new Date(x.bannedUntil) : null;
      if (until && Number.isNaN(until.getTime())) return json(res, 400, {success:false,message:'정지 시간이 올바르지 않습니다.'});
      const r = await db.query('UPDATE smd_accounts SET banned_until=$1 WHERE id=$2 RETURNING id,email,banned_until',[until,id]);
      if (!r.rowCount) return json(res, 404, {success:false,message:'이용자를 찾을 수 없습니다.'});
      await audit(db, actor.email, 'user.suspension', 'user', id, {bannedUntil:until}); return json(res, 200, {success:true,item:r.rows[0]});
    }
    const characterMatch = p.match(/^\/api\/admin\/characters\/([0-9a-f-]{36})$/);
    if (characterMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const x = await readJson(req); const id = characterMatch[1];
      const r = await db.query('UPDATE smd_characters SET name=COALESCE($1,name),gender=COALESCE($2,gender) WHERE id=$3 RETURNING id,name,gender',[x.name||null,x.gender||null,id]);
      if (!r.rowCount) return json(res, 404, {success:false,message:'캐릭터를 찾을 수 없습니다.'});
      await audit(db, actor.email, 'character.update', 'character', id, {fields:Object.keys(x)}); return json(res, 200, {success:true,item:r.rows[0]});
    }
    if (req.method === 'GET' && p === '/api/admin/content') {
      const r = await db.query('SELECT * FROM smd_admin_content ORDER BY updated_at DESC LIMIT 200'); return json(res, 200, {success:true,items:r.rows});
    }
    if (p === '/api/admin/content' && req.method === 'POST') {
      const x = await readJson(req);
      if (!['notice','maintenance','patch'].includes(x.kind) || !x.title || !x.body) return json(res, 400, {success:false,message:'종류·제목·내용을 입력하세요.'});
      const r = await db.query('INSERT INTO smd_admin_content(kind,version,title,body,image_url,published,pinned,publish_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[x.kind,x.version||null,x.title,x.body,x.image_url||null,!!x.published,!!x.pinned,x.publish_at||null]);
      await audit(db, actor.email, 'content.create', 'content', String(r.rows[0].id), {kind:x.kind,title:x.title}); return json(res, 201, {success:true,item:r.rows[0]});
    }
    const match = p.match(/^\/api\/admin\/content\/(\d+)$/);
    if (match && (req.method === 'PUT' || req.method === 'PATCH')) {
      const x = await readJson(req); const id = match[1];
      const r = await db.query('UPDATE smd_admin_content SET kind=COALESCE($1,kind),version=COALESCE($2,version),title=COALESCE($3,title),body=COALESCE($4,body),image_url=$5,published=COALESCE($6,published),pinned=COALESCE($7,pinned),publish_at=$8,updated_at=now() WHERE id=$9 RETURNING *',[x.kind||null,x.version||null,x.title||null,x.body||null,x.image_url||null,typeof x.published==='boolean'?x.published:null,typeof x.pinned==='boolean'?x.pinned:null,x.publish_at||null,id]);
      if (!r.rowCount) return json(res, 404, {success:false,message:'콘텐츠를 찾을 수 없습니다.'}); await audit(db, actor.email, 'content.update', 'content', id, {fields:Object.keys(x)}); return json(res, 200, {success:true,item:r.rows[0]});
    }
    if (match && req.method === 'DELETE') {
      const id = match[1]; const r = await db.query('DELETE FROM smd_admin_content WHERE id=$1 RETURNING id',[id]);
      if (!r.rowCount) return json(res, 404, {success:false,message:'콘텐츠를 찾을 수 없습니다.'}); await audit(db, actor.email, 'content.delete', 'content', id); return json(res, 200, {success:true});
    }
    if (req.method === 'GET' && p === '/api/admin/audit') { const r = await db.query('SELECT id,actor_email,action,target_type,target_id,detail,created_at FROM smd_admin_audit ORDER BY created_at DESC LIMIT 300'); return json(res, 200, {success:true,items:r.rows}); }
    if (req.method === 'GET' && p === '/api/admin/sessions') { const r = await db.query('SELECT email,ip,user_agent,expires_at FROM smd_admin_sessions WHERE expires_at>now() AND revoked_at IS NULL ORDER BY expires_at DESC'); return json(res, 200, {success:true,items:r.rows}); }
    return json(res, 404, {success:false,message:'관리자 API를 찾을 수 없습니다.'});
  } catch (e) {
    if (e.code === '23505') return json(res, 409, {success:false,message:'이미 존재하는 값입니다.'});
    if (e.code === 400 || e.code === 413) return json(res, e.code, {success:false,message:e.message});
    console.error('admin api', e); return json(res, 500, {success:false,message:'관리자 API 오류'});
  }
}
