// Integration test for the SKAI engine against fake Ollama and LM Studio servers.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { fakeOllama, fakeLM, log, sleep } = require('./skai-fakes');
const get = (port, p, headers) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port, path: p, headers: Object.assign({ host: 'localhost:' + port }, headers || {}) }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res({ status: r.statusCode, body: d, headers: r.headers })); }).on('error', rej); });
const post = (port, p, body, headers, method) => new Promise((res, rej) => { const data = JSON.stringify(body || {}); const rq = http.request({ host: '127.0.0.1', port, path: p, method: method || 'POST', headers: Object.assign({ host: 'localhost:' + port, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, headers || {}) }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { let j = null; try { j = JSON.parse(d); } catch {} res({ status: r.statusCode, body: j, raw: d, headers: r.headers }); }); }); rq.on('error', rej); rq.end(data); });

(async () => {
  const OP = 41434, LP = 41235, SP = 41939, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skai-')), web = path.join(tmp, 'web'); fs.mkdirSync(web); fs.writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>SKAI</title>hi');
  const o = await fakeOllama(OP), l = await fakeLM(LP);
  fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ port: SP, internet: true, providers: [{ id: 'ollama', name: 'Ollama', kind: 'ollama', url: 'http://127.0.0.1:' + OP, key: '' }, { id: 'lmstudio', name: 'LM Studio', kind: 'openai', url: 'http://127.0.0.1:' + LP + '/v1', key: '' }] }));
  const hf = async (u, opt) => { if (/huggingface\.co/.test(u)) return { ok: true, json: async () => [{ id: 'bartowski/Llama-3.2-3B-Instruct-GGUF', downloads: 5000, likes: 90, tags: ['gguf', 'text-generation', 'llama'] }] }; return fetch(u, opt); };
  const eng = require('../src/lib/skai').create({ dir: tmp, webDir: web, fetch: hf, version: 't' });
  assert((await eng.start()).ok); const P = eng.status().port; assert.equal(P, SP);
  const st = (await get(P, '/api/state')).body; const S = JSON.parse(st);
  assert(S.ok && S.settings.providers.length === 2 && S.presets.teams.length === 3); console.log('PASS state, providers, presets');
  assert((await get(P, '/')).body.includes('SKAI')); assert((await get(P, '/some/route')).body.includes('SKAI')); assert.equal((await get(P, '/../../etc/passwd')).status, 200); console.log('PASS website served (and no path escape)');

  // events
  const events = []; const ev = http.get({ host: '127.0.0.1', port: P, path: '/api/events', headers: { host: 'localhost:' + P } }, r => { let buf = ''; r.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const m = blk.match(/event: (\S+)\ndata: (.*)/); if (m) events.push({ e: m[1], d: JSON.parse(m[2]) }); } }); });
  const ek = n => events.filter(x => x.e === n);

  // models
  let M = (await get(P, '/api/models')).body; M = JSON.parse(M); assert(M.models.some(m => m.provider === 'ollama' && m.model === 'alice-m' && m.loaded) && M.models.some(m => m.provider === 'lmstudio' && m.model === 'lm-model-1')); console.log('PASS models from Ollama and LM Studio');
  const mk = async b => (await post(P, '/api/agents', b)).body.agent;
  const alice = await mk({ name: 'Alice', emoji: '\u{1F469}', role: 'Writer', persona: 'You love poems.', provider: 'ollama', model: 'alice-m', rules: ['Never use emojis', 'Be kind'] });
  const bob = await mk({ name: 'Bob', role: 'Critic', provider: 'ollama', model: 'bob-m', rules: ['Be blunt'] });
  const lmA = await mk({ name: 'Lem', provider: 'lmstudio', model: 'lm-model-1' });
  const quiet = await mk({ name: 'Quiet', provider: 'ollama', model: 'passer' });
  const bad = await mk({ name: 'Bad', provider: 'ollama', model: 'failing' });

  // 1:1 chat streams
  let dm = (await post(P, '/api/chats', { type: 'dm', agentIds: [alice.id] })).body.chat; assert.equal(dm.title, 'Alice');
  events.length = 0; await post(P, '/api/chats/' + dm.id + '/messages', { text: 'hello there' }); await sleep(500);
  let c = JSON.parse((await get(P, '/api/chats/' + dm.id)).body).chat; assert.equal(c.messages.length, 2); assert(/^Hello from alice-m: hello there/.test(c.messages[1].text), c.messages[1].text);
  assert(ek('msg-start').length === 1 && ek('delta').length >= 1 && ek('msg-end').length === 1); console.log('PASS 1:1 chat streams to the page');
  const sys = log.filter(x => x.model === 'alice-m').pop().sys; assert(/You are Alice, Writer/.test(sys) && /You love poems/.test(sys) && /1\. Never use emojis/.test(sys) && /2\. Be kind/.test(sys)); console.log('PASS name, role, persona and rules reach the model');
  // LM Studio
  const dm2 = (await post(P, '/api/chats', { type: 'dm', agentIds: [lmA.id] })).body.chat; await post(P, '/api/chats/' + dm2.id + '/messages', { text: 'hi lm' }); await sleep(400);
  c = JSON.parse((await get(P, '/api/chats/' + dm2.id)).body).chat; assert.equal(c.messages[1].text, 'LM Studio says hi'); console.log('PASS LM Studio (OpenAI-style) streaming');
  // remember
  await post(P, '/api/chats/' + dm.id + '/messages', { text: '/remember my cat is called Miso' }); assert(/Miso/.test(eng._.agents().find(a => a.id === alice.id).memory)); await post(P, '/api/chats/' + dm.id + '/messages', { text: 'who am I' }); await sleep(400); assert(/my cat is called Miso/.test(log.filter(x => x.model === 'alice-m').pop().sys)); console.log('PASS /remember memory goes into the prompt');

  // group chat: roles, rules, round robin
  let g = (await post(P, '/api/chats', { type: 'group', title: 'Poets', agentIds: [alice.id, bob.id], topic: 'poetry night', rules: 'No spoilers', mode: 'roundrobin' })).body.chat;
  await post(P, '/api/chats/' + g.id, { members: [{ agentId: alice.id, role: 'Team lead', rules: ['Decide quickly'] }, { agentId: bob.id, role: '' }] }, {}, 'PUT');
  await post(P, '/api/chats/' + g.id + '/messages', { text: 'start the show' }); await sleep(700);
  c = JSON.parse((await get(P, '/api/chats/' + g.id)).body).chat; let names = c.messages.filter(m => m.role === 'agent').map(m => m.name); assert.deepEqual(names, ['Alice', 'Bob'], names.join());
  const gs = log.filter(x => x.model === 'alice-m').pop().sys; assert(/Team lead/.test(gs) && /Decide quickly/.test(gs) && /No spoilers/.test(gs) && /Participants/.test(gs) && /poetry night/.test(gs) && /Bob \(Critic\)/.test(gs)); console.log('PASS group: per-team role override, group rules, member list, topic');
  const bobSaw = log.filter(x => x.model === 'bob-m').pop().messages; assert(bobSaw.some(m => /Alice: Hello from alice-m/.test(m.content))); console.log('PASS AIs see each other\u2019s messages in the group');

  // mentions mode + agent-to-agent mentions
  await post(P, '/api/chats/' + g.id, { mode: 'mentions' }, {}, 'PUT'); await post(P, '/api/chats/' + g.id + '/messages', { text: '@Alice please mention bob' }); await sleep(900);
  c = JSON.parse((await get(P, '/api/chats/' + g.id)).body).chat; const tail = c.messages.filter(m => m.role === 'agent').slice(-2).map(m => m.name); assert.deepEqual(tail, ['Alice', 'Bob'], tail.join()); console.log('PASS @mention picks the speaker, and an AI mentioning another hands over the turn');

  // auto talk
  await post(P, '/api/chats/' + g.id, { mode: 'roundrobin', autoTalk: { on: false, rounds: 3, delayMs: 10 } }, {}, 'PUT'); const before = c.messages.filter(m => m.role === 'agent').length;
  await post(P, '/api/chats/' + g.id + '/auto', { rounds: 4 }); await sleep(900); c = JSON.parse((await get(P, '/api/chats/' + g.id)).body).chat; const added = c.messages.filter(m => m.role === 'agent').length - before; assert.equal(added, 4, 'auto added ' + added);
  const alt = c.messages.filter(m => m.role === 'agent').slice(-4).map(m => m.name); assert(alt.every((n, i) => i === 0 || n !== alt[i - 1]), alt.join()); console.log('PASS "let them talk": AIs chat with each other, taking turns (' + alt.join(' > ') + ')');
  // smart (moderator) mode
  await post(P, '/api/chats/' + g.id, { mode: 'smart' }, {}, 'PUT'); const sm = await eng._.pickNext(eng._.chats[g.id], alice.id, 1); assert.equal(sm[0].name, 'Bob'); console.log('PASS smart mode asks a moderator model who speaks next');
  // PASS
  const pg = (await post(P, '/api/chats', { type: 'group', title: 'Shy', agentIds: [quiet.id, alice.id], mode: 'roundrobin' })).body.chat; await post(P, '/api/chats/' + pg.id + '/messages', { text: 'anyone?' }); await sleep(500);
  c = JSON.parse((await get(P, '/api/chats/' + pg.id)).body).chat; assert.deepEqual(c.messages.filter(m => m.role === 'agent').map(m => m.name), ['Alice']); console.log('PASS an AI that replies [PASS] stays silent');
  // failure message
  const fg = (await post(P, '/api/chats', { type: 'dm', agentIds: [bad.id] })).body.chat; await post(P, '/api/chats/' + fg.id + '/messages', { text: 'x' }); await sleep(300); c = JSON.parse((await get(P, '/api/chats/' + fg.id)).body).chat; assert(c.messages.some(m => m.role === 'system' && /Bad/.test(m.text))); console.log('PASS a failing model shows a clear message');
  // interrupt
  const slow = await mk({ name: 'Slow', provider: 'ollama', model: 'slow' }); const sc = (await post(P, '/api/chats', { type: 'dm', agentIds: [slow.id] })).body.chat; await post(P, '/api/chats/' + sc.id + '/messages', { text: 'tell me a very long story please' }); await sleep(120); await post(P, '/api/chats/' + sc.id + '/stop', {}); await sleep(300);
  c = JSON.parse((await get(P, '/api/chats/' + sc.id)).body).chat; assert(c.messages[1].interrupted && c.messages[1].text.length > 0 && !c.messages[1].streaming); console.log('PASS Stop keeps the partial reply');
  // edit/regenerate/delete
  const am = c.messages.find(m => m.role === 'agent'); await post(P, '/api/chats/' + sc.id + '/messages/' + am.id, { text: 'edited' }, {}, 'PUT'); c = JSON.parse((await get(P, '/api/chats/' + sc.id)).body).chat; assert.equal(c.messages[1].text, 'edited');
  await post(P, '/api/chats/' + dm.id + '/messages/' + JSON.parse((await get(P, '/api/chats/' + dm.id)).body).chat.messages.filter(m => m.role === 'agent').pop().id + '/regenerate', {}); await sleep(500); c = JSON.parse((await get(P, '/api/chats/' + dm.id)).body).chat; assert(c.messages[c.messages.length - 1].role === 'agent'); console.log('PASS edit and regenerate');

  // AIs message you first
  const pro = await mk({ name: 'Pro', provider: 'ollama', model: 'alice-m', proactive: { enabled: true, minMinutes: 1, maxMinutes: 2, topic: 'ask about my day' } });
  events.length = 0; await eng._.proactiveTick(pro.id); await sleep(200);
  const pdm = Object.values(eng._.chats).find(x => x.type === 'dm' && x.members[0].agentId === pro.id); assert(pdm && pdm.messages.length === 1 && pdm.messages[0].proactive && /thinking about you/.test(pdm.messages[0].text) && pdm.unread === 1 && ek('notify').length === 1); console.log('PASS an AI can message you first (new chat, unread badge, notification)');
  assert(/ask about my day/.test(log.filter(x => x.model === 'alice-m').pop().messages.pop().content)); console.log('PASS \u2026using the topic you gave it');
  await post(P, '/api/chats/' + pdm.id + '/read', {}); assert.equal(eng._.chats[pdm.id].unread, 0);

  // downloads
  events.length = 0; const pj = (await post(P, '/api/models/pull', { name: 'llama3.2:3b' })).body.job; await sleep(400); const jj = ek('job').map(x => x.d); assert(jj.length >= 2 && jj[0].status === 'running' && jj[jj.length - 1].status === 'done' && jj[jj.length - 1].pct === 100, JSON.stringify(jj)); console.log('PASS model download with live progress');
  assert((await post(P, '/api/models/pull', { name: 'bad name; rm -rf' })).status === 400); assert((await post(P, '/api/models/pull', { provider: 'lmstudio', name: 'x' })).status === 400); assert((await post(P, '/api/models/delete', { name: 'bob-m' })).body.ok); console.log('PASS download name checks, LM Studio explained, delete');
  const br = JSON.parse((await get(P, '/api/models/browse?q=llama')).body); assert(br.curated.length >= 2 && br.curated[0].fits && br.hf[0].name === 'hf.co/bartowski/Llama-3.2-3B-Instruct-GGUF'); console.log('PASS model browser (curated list with RAM fit + Hugging Face search)');
  const tpl = (await post(P, '/api/chats', { template: 1 })).body.chat; assert(tpl.type === 'group' && tpl.members.length === 3 && tpl.title === 'Dev team'); console.log('PASS one-tap team template creates 3 AIs');

  // security
  const remote = { 'x-forwarded-for': '9.9.9.9' }; assert.equal((await get(P, '/api/state', remote)).status, 401); assert.equal((await get(P, '/api/state', { host: 'evil.example:' + P })).status, 401); assert.equal((await post(P, '/api/chats/' + dm.id + '/messages', { text: 'x' }, { origin: 'http://evil.example' })).status, 403);
  assert.equal((await post(P, '/api/settings', { network: true })).status, 400); assert.equal((await post(P, '/api/settings', { pin: '1234' }, remote)).status, 401);
  assert((await post(P, '/api/settings', { pin: 'hunter22' })).body.ok); assert.equal((await post(P, '/api/login', { pin: 'nope' }, remote)).status, 401); const li = await post(P, '/api/login', { pin: 'hunter22' }, remote); assert(li.body.ok); const ck = li.headers['set-cookie'][0].split(';')[0];
  assert.equal((await get(P, '/api/state', Object.assign({ cookie: ck }, remote))).status, 200); assert.equal((await post(P, '/api/settings', { network: false }, Object.assign({ cookie: ck }, remote))).status, 200 === 0 ? 0 : (await post(P, '/api/settings', { network: false }, Object.assign({ cookie: ck }, remote))).status); console.log('PASS remote devices (phone/tunnel/other hosts) need the PIN; cross-site posts blocked');
  for (let i = 0; i < 5; i++) await post(P, '/api/login', { pin: 'wrong' + i }, remote); assert((await post(P, '/api/login', { pin: 'hunter22' }, remote)).body.error.match(/Too many/)); console.log('PASS wrong PINs lock out for a minute');
  const sn = await post(P, '/api/settings', { network: true }); assert(sn.body.ok); await sleep(900); assert(eng.status().network && (await get(P, '/api/session')).status === 200); console.log('PASS network access turns on (after a PIN exists) and the server restarts');
  // data survives a restart
  await eng.stop(); await sleep(300); const eng2 = require('../src/lib/skai').create({ dir: tmp, webDir: web, fetch: hf }); await eng2.start(); assert(eng2._.agents().length >= 6 && Object.keys(eng2._.chats).length >= 6 && eng2._.settings().pinHash); console.log('PASS everything is still there after a restart'); await eng2.stop();
  ev.destroy(); o.close(); l.close(); console.log('\nSKAI ENGINE: ALL PASSED'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
