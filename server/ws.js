import {WebSocketServer} from 'ws';
import {hashToken,cookieToken} from '../auth/session.js';

export function attachWorld(server, db) {
  const wss = new WebSocketServer({noServer:true});
  const peers = new Map();
  server.on('upgrade', async (req, socket, head) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/ws') return socket.destroy();
    const token = cookieToken(req);
    if (!token) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return socket.destroy(); }
    let session;
    try {
      const r = await db.query('SELECT s.account_id,s.selected_character,c.name FROM smd_sessions s JOIN smd_characters c ON c.id=s.selected_character WHERE s.token_hash=$1 AND s.expires_at>now()',[hashToken(token)]);
      session = r.rows[0];
    } catch { socket.destroy(); return; }
    if (!session) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, session));
  });
  wss.on('connection', (ws, session) => {
    const id = String(session.selected_character);
    const peer = {ws, id, characterId:id, name:session.name, accountId:session.account_id, x:0, y:0, zone:'field', authenticated:false};
    if (peers.has(id)) peers.get(id).ws.close(4009, 'duplicate character');
    peers.set(id, peer);
    const send = (target, message) => { if (target.ws.readyState === 1) target.ws.send(JSON.stringify(message)); };
    const broadcast = message => { for (const target of peers.values()) if (target !== peer && target.zone === peer.zone) send(target, message); };
    ws.on('message', raw => { try {
      const m = JSON.parse(raw);
      if (m.type === 'auth') { if (m.characterId && String(m.characterId) !== id) return ws.close(1008, 'character mismatch'); peer.authenticated = true; send(peer, {type:'ready', characterId:id}); return; }
      if (!peer.authenticated) return;
      if (m.type === 'move' && Number.isFinite(m.x) && Number.isFinite(m.y)) { peer.x=m.x; peer.y=m.y; peer.zone=String(m.zone||'field').slice(0,64); broadcast({type:'presence',id,name:peer.name,x:peer.x,y:peer.y,zone:peer.zone}); }
      if (m.type === 'chat' && typeof m.text === 'string') broadcast({type:'chat',id,name:peer.name,text:m.text.trim().slice(0,300)});
    } catch { /* malformed frames are ignored */ } });
    for (const other of peers.values()) if (other !== peer && other.zone === peer.zone && other.authenticated) send(peer,{type:'presence',id:other.id,name:other.name,x:other.x,y:other.y,zone:other.zone});
    ws.on('close', () => { if (peers.get(id) === peer) peers.delete(id); if (peer.authenticated) broadcast({type:'leave',id}); });
  });
}