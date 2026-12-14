const express = require('express'), http = require('http'), { WebSocketServer } = require('ws');
const app = express();
app.use(express.static(__dirname + '/public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const SENHA = process.env.SENHA || '';           // código de convite (opcional)
const texto = { geral: [], jogos: [], memes: [] }; // histórico em memória (últimas 100)
const voz = { 'Sala 1': new Set(), 'Sala 2': new Set(), 'Sala 3': new Set() };
const byId = new Map();                          // id -> ws
let nextId = 1;

const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const all = m => byId.forEach(ws => send(ws, m));
const estadoVoz = () => Object.fromEntries(Object.entries(voz).map(([r, s]) =>
  [r, [...s].map(id => ({ id, nome: byId.get(id)?.nome }))]));
const sairVoz = ws => {
  if (ws.sala) { voz[ws.sala].delete(ws.id); ws.sala = null; all({ t: 'voz', v: estadoVoz() }); }
};

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'oi') {
      if (SENHA && m.senha !== SENHA) return send(ws, { t: 'erro', msg: 'Código de convite incorreto.' });
      ws.id = nextId++; ws.nome = String(m.nome || 'Anônimo').slice(0, 24); byId.set(ws.id, ws);
      send(ws, { t: 'init', id: ws.id, texto, canais: Object.keys(voz), v: estadoVoz() });
      return all({ t: 'voz', v: estadoVoz() });
    }
    if (!ws.id) return;
    if (m.t === 'msg' && texto[m.ch] && String(m.txt).trim()) {
      const msg = { nome: ws.nome, txt: String(m.txt).slice(0, 2000), ts: Date.now() };
      texto[m.ch].push(msg); if (texto[m.ch].length > 100) texto[m.ch].shift();
      all({ t: 'msg', ch: m.ch, msg });
    } else if (m.t === 'entrar' && voz[m.sala]) {
      sairVoz(ws); ws.sala = m.sala; voz[m.sala].add(ws.id); all({ t: 'voz', v: estadoVoz() });
    } else if (m.t === 'sair') sairVoz(ws);
    else if (m.t === 'sig') {                    // repassa offer/answer/ice só para quem está na mesma sala
      const alvo = byId.get(m.para);
      if (alvo && alvo.sala && alvo.sala === ws.sala) send(alvo, { t: 'sig', de: ws.id, d: m.d });
    }
  });
  ws.on('close', () => { if (ws.id) { sairVoz(ws); byId.delete(ws.id); all({ t: 'voz', v: estadoVoz() }); } });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('\n  HOMOSEXUALIDADE FM no ar. Não feche esta janela.\n');
  const { spawn, exec } = require('child_process'), path = require('path'), fs = require('fs');
  const cf = path.join(path.dirname(process.execPath), 'cloudflared.exe');
  const local = 'http://localhost:' + PORT;
  if (!fs.existsSync(cf)) return console.log('  Rodando em', local);
  console.log('  Criando link público para os amigos...');
  const t = spawn(cf, ['tunnel', '--url', local, '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4'], { windowsHide: true });
  let achou = false;
  t.stderr.on('data', d => {
    const m = !achou && /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d));
    if (!m) return; achou = true;
    console.log('\n  =====================================================');
    console.log('  MANDE ESTE LINK PARA OS AMIGOS (já copiado):\n');
    console.log('  ' + m[0]);
    console.log('\n  =====================================================\n');
    if (process.platform === 'win32') exec('echo ' + m[0] + '| clip');
  });
  process.on('exit', () => t.kill());
});
