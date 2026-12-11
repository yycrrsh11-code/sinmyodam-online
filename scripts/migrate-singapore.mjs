import pg from 'pg';
import http from 'node:http';
import {createHash} from 'node:crypto';
const {Client}=pg;
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
const table=t=>'public.'+quote(t);
const transient=new Set(['smd_sessions','smd_admin_sessions']);
let phase='starting', ok=false;
const server=http.createServer((req,res)=>{res.writeHead(ok?200:503,{'content-type':'text/plain','cache-control':'no-store'});res.end(ok?'Migration verified':'Migration not ready')});
server.listen(Number(process.env.PORT||10000),'0.0.0.0');
const source=new Client({connectionString:process.env.MIGRATION_SOURCE_URL,connectionTimeoutMillis:15000});
const target=new Client({connectionString:process.env.MIGRATION_TARGET_URL,connectionTimeoutMillis:15000});
const hash=rows=>createHash('sha256').update(rows.map(r=>r.payload).sort().join('\n')).digest('hex');
async function run(){
  try{
    await source.connect();await target.connect();
    phase='connection validation';
    const [a,b]=await Promise.all([source.query('SELECT current_database() db, version() v'),target.query('SELECT current_database() db, version() v')]);
    if(a.rows[0].db!=='neondb'||b.rows[0].db!=='sinmyodam'||!a.rows[0].v.includes('PostgreSQL 18')||!b.rows[0].v.includes('PostgreSQL 18'))throw Error('unexpected database');
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables=(await source.query("SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY 1")).rows.map(r=>r.t);
    if(tables.length!==33||tables.some(t=>!/^smd_[a-z_]+$/.test(t)))throw Error('unexpected schema');
    const existing=(await target.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n;
    if(existing!==0)throw Error('destination not empty');
    await target.query('BEGIN');
    phase='schema';
    const cols=(await source.query("SELECT c.relname t,a.attname name,format_type(a.atttypid,a.atttypmod) type,a.attidentity identity,a.attgenerated generated,a.attnotnull required,pg_get_expr(d.adbin,d.adrelid) def FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname,a.attnum")).rows;
    const metadata=new Map(tables.map(t=>[t,cols.filter(c=>c.t===t)]));
    for(const t of tables){
      const cs=metadata.get(t);
      if(cs.some(c=>c.generated))throw Error('unsupported generated column');
      await target.query('CREATE TABLE '+table(t)+' ('+cs.map(c=>quote(c.name)+' '+c.type+(c.identity?' GENERATED '+(c.identity==='a'?'ALWAYS':'BY DEFAULT')+' AS IDENTITY':c.def!=null?' DEFAULT '+c.def:'')+(c.required?' NOT NULL':'')).join(',')+')');
    }
    phase='data';
    let total=0;
    for(const t of tables){
      if(transient.has(t)){console.log('SKIP transient login sessions',t);continue}
      const cs=metadata.get(t),names=cs.map(c=>quote(c.name)).join(',');
      const scan='SELECT jsonb_build_array('+cs.map(c=>quote(c.name)+'::text').join(',')+')::text AS payload FROM '+table(t);
      const data=(await source.query(scan)).rows;
      const stmt='INSERT INTO '+table(t)+' ('+names+') OVERRIDING SYSTEM VALUE SELECT '+cs.map((c,i)=>'(v->>'+i+')::'+c.type).join(',')+' FROM jsonb_array_elements($1::jsonb) v';
      for(let i=0;i<data.length;i+=100){await target.query(stmt,['['+data.slice(i,i+100).map(r=>r.payload).join(',')+']'])}
      const copied=(await target.query(scan)).rows;
      if(data.length!==copied.length||hash(data)!==hash(copied))throw Error('data digest mismatch');
      total+=copied.length;console.log('VERIFIED',t,copied.length);
    }
    phase='constraints';
    const cons=(await source.query("SELECT c.relname t,con.conname name,pg_get_constraintdef(con.oid) def FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND con.contype<>'n' ORDER BY CASE con.contype WHEN 'f' THEN 1 ELSE 0 END,c.relname,con.conname")).rows;
    for(const c of cons)await target.query('ALTER TABLE '+table(c.t)+' ADD CONSTRAINT '+quote(c.name)+' '+c.def);
    const indexes=(await source.query("SELECT indexdef FROM pg_indexes i WHERE schemaname='public' AND NOT EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_class x ON x.oid=c.conindid WHERE x.relname=i.indexname AND c.contype IN ('p','u','x'))")).rows;
    for(const i of indexes)await target.query(i.indexdef);
    phase='sequences';
    const seq=(await source.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY 1")).rows;
    for(const s of seq){const v=(await source.query('SELECT last_value::text,is_called FROM '+table(s.sequencename))).rows[0];await target.query('SELECT setval($1::regclass,$2::bigint,$3)',[table(s.sequencename),v.last_value,v.is_called])}
    phase='commit';
    await target.query('COMMIT');await source.query('COMMIT');ok=true;
    console.log('MIGRATION_VERIFIED tables='+tables.length+' rows='+total+' constraints='+cons.length+' indexes='+indexes.length+' sequences='+seq.length);
  }catch(e){console.error('MIGRATION_FAILED phase='+phase+' code='+String(e.code||e.name));try{await target.query('ROLLBACK')}catch{}try{await source.query('ROLLBACK')}catch{}}
  finally{await Promise.allSettled([source.end(),target.end()]);}
}
run();
