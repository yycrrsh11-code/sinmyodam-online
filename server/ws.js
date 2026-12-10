import {WebSocketServer} from 'ws';
import {hashToken,cookieToken} from '../auth/session.js';

export function attachWorld(server,db){
  const wss=new WebSocketServer({noServer:true}),peers=new Map();
  server.on('upgrade',async(req,socket,head)=>{
    if(new URL(req.url,'http://localhost').pathname!=='/ws')return socket.destroy();
    const token=cookieToken(req);if(!token){socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return socket.destroy()}
    let session;try{const r=await db.query(`SELECT s.account_id AS "playerId",s.selected_character AS "characterId",c.name,a.email,a.chat_banned_until AS "chatBannedUntil" FROM smd_sessions s JOIN smd_characters c ON c.id=s.selected_character JOIN smd_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.banned_until IS NULL OR a.banned_until<now())`,[hashToken(token)]);session=r.rows[0]}catch{socket.destroy();return}
    if(!session){socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return socket.destroy()}
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,session));
  });
  wss.on('connection',(ws,session)=>{
    const id=String(session.characterId),peer={ws,id,playerId:String(session.playerId),characterId:id,name:session.name,zoneId:'field',x:0,y:0,direction:0,authenticated:false,chatBannedUntil:session.chatBannedUntil,connectedAt:Date.now()};
    if(peers.has(id)){const old=peers.get(id);old.ws.close(4009,'duplicate character');peers.delete(id)}peers.set(id,peer);
    const send=(to,m)=>{if(to.ws.readyState===1)to.ws.send(JSON.stringify(m))};
    const broadcast=(m,zone=peer.zoneId)=>{for(const to of peers.values())if(to!==peer&&to.authenticated&&to.zoneId===zone)send(to,m)};
    const snapshot=()=>({type:'presence',playerId:peer.playerId,characterId:peer.characterId,name:peer.name,zoneId:peer.zoneId,x:peer.x,y:peer.y,direction:peer.direction,connectedAt:peer.connectedAt});
    (async()=>{try{const r=await db.query('SELECT zone_id AS "zoneId",x,y,direction FROM smd_character_presence WHERE character_id=$1',[id]);if(r.rows[0])Object.assign(peer,r.rows[0]);await db.query(`INSERT INTO smd_character_presence(character_id,account_id,zone_id,x,y,direction,online,connected_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,false,now(),now()) ON CONFLICT(character_id) DO UPDATE SET account_id=EXCLUDED.account_id,zone_id=EXCLUDED.zone_id,x=EXCLUDED.x,y=EXCLUDED.y,direction=EXCLUDED.direction,connected_at=now(),updated_at=now()`,[id,peer.playerId,peer.zoneId,peer.x,peer.y,peer.direction])}catch{}})();
    ws.on('message',async raw=>{try{const m=JSON.parse(raw);if(m.type==='auth'){if(m.playerId&&String(m.playerId)!==peer.playerId||m.characterId&&String(m.characterId)!==peer.characterId)return ws.close(1008,'identity mismatch');if(m.zoneId)peer.zoneId=String(m.zoneId).slice(0,64);peer.authenticated=true;await db.query('UPDATE smd_character_presence SET zone_id=$1,online=true,connected_at=now(),updated_at=now() WHERE character_id=$2',[peer.zoneId,id]);send(peer,{type:'ready',playerId:peer.playerId,characterId:peer.characterId,zoneId:peer.zoneId,x:peer.x,y:peer.y,direction:peer.direction});for(const other of peers.values())if(other!==peer&&other.authenticated&&other.zoneId===peer.zoneId)send(peer,{type:'join',...other===peer?{}:otherSnapshot(other)});broadcast({type:'join',...snapshot()});return}if(!peer.authenticated)return;if(m.type==='move'&&Number.isFinite(m.x)&&Number.isFinite(m.y)){const oldZone=peer.zoneId;peer.x=Math.max(-100000,Math.min(100000,m.x));peer.y=Math.max(-100000,Math.min(100000,m.y));peer.direction=Number.isInteger(m.direction)?Math.max(0,Math.min(7,m.direction)):peer.direction;peer.zoneId=String(m.zoneId||peer.zoneId||'field').slice(0,64);await db.query('UPDATE smd_character_presence SET zone_id=$1,x=$2,y=$3,direction=$4,online=true,updated_at=now() WHERE character_id=$5',[peer.zoneId,peer.x,peer.y,peer.direction,id]);if(oldZone!==peer.zoneId)broadcast({type:'leave',playerId:peer.playerId,characterId:peer.characterId},oldZone);broadcast(snapshot());}if(m.type==='chat'&&typeof m.text==='string'){if(peer.chatBannedUntil&&new Date(peer.chatBannedUntil)>new Date()){send(peer,{type:'system',text:'채팅 이용이 제한되어 있습니다.'});return}const text=m.text.trim().slice(0,300);if(text)broadcast({type:'chat',playerId:peer.playerId,characterId:peer.characterId,name:peer.name,zoneId:peer.zoneId,text})}}catch{}}
    );
    ws.on('close',async()=>{if(peers.get(id)===peer)peers.delete(id);try{await db.query('UPDATE smd_character_presence SET online=false,updated_at=now() WHERE character_id=$1',[id])}catch{}if(peer.authenticated)broadcast({type:'leave',playerId:peer.playerId,characterId:peer.characterId,zoneId:peer.zoneId})});
  });
  return {
    snapshot:()=>[...peers.values()].filter(p=>p.authenticated).map(otherSnapshot),
    broadcast:message=>{let count=0;for(const p of peers.values())if(p.authenticated&&p.ws.readyState===1){p.ws.send(JSON.stringify(message));count++}return count},
    message:(characterId,message)=>{const p=peers.get(String(characterId));if(!p?.authenticated||p.ws.readyState!==1)return false;p.ws.send(JSON.stringify(message));return true},
    kick:(characterId,reason)=>{const p=peers.get(String(characterId));if(!p)return false;p.ws.close(4001,String(reason||'관리자 접속 종료').slice(0,100));return true},
    kickAccount:(accountId,reason)=>{let n=0;for(const p of peers.values())if(p.playerId===String(accountId)){p.ws.close(4001,String(reason||'관리자 접속 종료').slice(0,100));n++}return n},
    setChatBan:(accountId,until)=>{for(const p of peers.values())if(p.playerId===String(accountId))p.chatBannedUntil=until||null}
  };
}
function otherSnapshot(p){return {playerId:p.playerId,characterId:p.characterId,name:p.name,zoneId:p.zoneId,x:p.x,y:p.y,direction:p.direction,connectedAt:p.connectedAt}}
