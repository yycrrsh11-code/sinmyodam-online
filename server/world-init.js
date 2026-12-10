import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function initializeWorld(db,root){
  const files=(await readdir(resolve(root,'database'))).filter(x=>/^\d+.*\.sql$/.test(x)).sort();
  for(const file of files){const sql=await readFile(resolve(root,'database',file),'utf8');for(const statement of sql.split(';').map(x=>x.trim()).filter(Boolean)) await db.query(statement)}
}
