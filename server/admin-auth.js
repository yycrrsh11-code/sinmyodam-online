import {randomBytes,createHash} from 'node:crypto';
const hash=t=>createHash('sha256').update(t).digest('hex');
export async function verifyAdminCredential({credential,clientId,adminEmail,google}){
 if(typeof credential!=='string'||!clientId||!adminEmail)throw new Error('관리자 OAuth 설정이 없습니다.');
 if(!google){const {OAuth2Client}=await import('google-auth-library');google=new OAuth2Client(clientId)}
 const p=(await google.verifyIdToken({idToken:credential,audience:clientId})).getPayload();
 if(!p||p.iss!=='https://accounts.google.com'||p.aud!==clientId||!p.email_verified||!p.email||p.email.toLowerCase()!==adminEmail.toLowerCase()||!p.exp||p.exp*1000<=Date.now())throw new Error('관리자 계정 검증 실패');
 return p;
}
export async function createAdminSession(db,email,ip,userAgent){
 const token=randomBytes(32).toString('base64url');
 await db.query('INSERT INTO smd_admin_sessions(token_hash,email,expires_at,ip,user_agent) VALUES($1,$2,now()+interval \'8 hours\',$3,$4)',[hash(token),email,ip||null,userAgent||null]);
 return token;
}
export async function requireAdminSession(db,token){
 if(!token)return null;
 const r=await db.query('SELECT email FROM smd_admin_sessions WHERE token_hash=$1 AND expires_at>now() AND revoked_at IS NULL',[hash(token)]);
 return r.rows[0]||null;
}
export const hashAdminToken=hash;
