import {createHash,randomBytes} from 'node:crypto';
export const hashToken=t=>createHash('sha256').update(t).digest('hex');
export const newToken=()=>randomBytes(32).toString('base64url');
export function cookieToken(req){return /(?:^|;\s*)smd_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||null}
export function cookie(token,maxAge=604800,secure=true){return `smd_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure?'; Secure':''}`}
export const validCharacter=(name,gender)=>typeof name==='string'&&/^[가-힣a-zA-Z0-9]{2,12}$/.test(name)&&['male','female'].includes(gender);
