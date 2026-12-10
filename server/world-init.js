import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function initializeWorld(db,root){
  const sql=await readFile(resolve(root,'database/001.sql'),'utf8');
  for(const statement of sql.split(';').map(x=>x.trim()).filter(Boolean)) await db.query(statement);
}
