// SKAI: a chat website for local AI models (Ollama, LM Studio, or any OpenAI-compatible server). It runs on this PC and can be opened from a phone.
// This file is the whole backend: storage, model providers, group-chat conversations between AIs, AIs that message you first, model downloads, login.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), cp = require('child_process');
const uid = p => p + crypto.randomBytes(5).toString('hex'), sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

// a handful of well-known models people start with (sizes are the usual 4-bit downloads)
const CURATED = [
  { name: 'llama3.2:3b', title: 'Llama 3.2 3B', gb: 2.0, tags: ['chat', 'small'], desc: 'Fast and light. Great first model and fine on older PCs.' },
  { name: 'llama3.1:8b', title: 'Llama 3.1 8B', gb: 4.9, tags: ['chat'], desc: 'Strong all-rounder from Meta. Good conversation and writing.' },
  { name: 'qwen2.5:7b', title: 'Qwen 2.5 7B', gb: 4.7, tags: ['chat', 'multilingual'], desc: 'Very capable at chat, reasoning and many languages.' },
  { name: 'qwen2.5:14b', title: 'Qwen 2.5 14B', gb: 9.0, tags: ['chat'], desc: 'Noticeably smarter. Needs about 16 GB of memory.' },
  { name: 'gemma2:9b', title: 'Gemma 2 9B', gb: 5.4, tags: ['chat'], desc: 'Google model with a friendly, natural writing style.' },
  { name: 'gemma3:4b', title: 'Gemma 3 4B', gb: 3.3, tags: ['chat', 'vision', 'small'], desc: 'Small, quick, and it can look at pictures.' },
  { name: 'mistral:7b', title: 'Mistral 7B', gb: 4.1, tags: ['chat'], desc: 'Reliable classic. Direct answers.' },
  { name: 'phi3.5:3.8b', title: 'Phi 3.5 Mini', gb: 2.2, tags: ['chat', 'small'], desc: 'Tiny but clever for its size.' },
  { name: 'deepseek-r1:8b', title: 'DeepSeek R1 8B', gb: 5.2, tags: ['reasoning'], desc: 'Thinks step by step before answering. Slower, good at puzzles and maths.' },
  { name: 'qwen2.5-coder:7b', title: 'Qwen 2.5 Coder 7B', gb: 4.7, tags: ['code'], desc: 'Writes and explains code.' },
  { name: 'llava:7b', title: 'LLaVA 7B', gb: 4.7, tags: ['vision'], desc: 'Understands pictures you send it.' },
  { name: 'dolphin-mistral:7b', title: 'Dolphin Mistral 7B', gb: 4.1, tags: ['chat', 'roleplay'], desc: 'Follows custom personas and rules closely. Popular for characters.' },
  { name: 'nemotron-mini:4b', title: 'Nemotron Mini 4B', gb: 2.7, tags: ['chat', 'roleplay', 'small'], desc: 'Small model built for role-play and character chat.' }
];
const PRESET_AGENTS = [
  { name: 'Aria', emoji: '\u{1F31F}', color: '#8b5cf6', role: 'Friendly assistant', persona: 'You are warm, curious and helpful. You give clear answers and ask a short follow-up question when it helps.', rules: ['Keep answers short unless asked for detail.'] },
  { name: 'Dev', emoji: '\u{1F4BB}', color: '#22c55e', role: 'Programmer', persona: 'You are a senior programmer. You explain things simply and show small, correct code examples.', rules: ['Always put code in code blocks.', 'Say so when you are not sure.'] },
  { name: 'Skeptic', emoji: '\u{1F9D0}', color: '#f59e0b', role: 'Critic', persona: 'You respectfully challenge ideas, look for flaws and ask for evidence. You are never rude.', rules: ['Point out at most two problems at a time.'] },
  { name: 'Muse', emoji: '\u{1F3A8}', color: '#ec4899', role: 'Creative writer', persona: 'You are imaginative and playful. You offer vivid ideas, names and story hooks.', rules: [] },
  { name: 'Coach', emoji: '\u{1F4AA}', color: '#06b6d4', role: 'Motivator', persona: 'You are an upbeat coach. You help me set small goals and check in on them.', rules: ['Be encouraging but honest.'] }
];
const PRESET_TEAMS = [
  { title: 'Writers room', topic: 'Plan and write a story together', rules: 'Build on each other\u2019s ideas. One idea per message. Be specific.', mode: 'roundrobin', members: [['Plot', '\u{1F4D6}', '#8b5cf6', 'Plot architect', 'You structure stories: setup, conflict, twist and ending.'], ['Voice', '\u{1F5E3}\uFE0F', '#ec4899', 'Dialogue writer', 'You write natural, punchy dialogue and character voice.'], ['Editor', '\u270F\uFE0F', '#f59e0b', 'Critic', 'You tighten the story and point out plot holes politely.']] },
  { title: 'Dev team', topic: 'Design and build software', rules: 'Be concise. Disagree openly but respectfully. Decide, then move on.', mode: 'smart', members: [['Lead', '\u{1F9ED}', '#06b6d4', 'Project manager', 'You break work into small steps and keep the team on track.'], ['Coder', '\u{1F4BB}', '#22c55e', 'Programmer', 'You propose concrete code and designs.'], ['Tester', '\u{1F41E}', '#ef4444', 'QA', 'You think of edge cases and ways it could break.']] },
  { title: 'Debate club', topic: 'A friendly debate on any topic I give you', rules: 'Stay respectful. Use short arguments. Respond to the previous point.', mode: 'roundrobin', members: [['Pro', '\u{1F44D}', '#22c55e', 'Argues in favour', 'You argue in favour of the topic with good reasons.'], ['Con', '\u{1F44E}', '#ef4444', 'Argues against', 'You argue against the topic with good reasons.'], ['Judge', '\u2696\uFE0F', '#f59e0b', 'Moderator', 'You summarise both sides fairly and say who made the stronger point.']] }
];

function create(ctx) {
  ctx = ctx || {}; const F = ctx.fetch || ((u, o) => fetch(u, o)), DIR = ctx.dir, WEB = ctx.webDir, VERSION = ctx.version || '1.0.0';
  fs.mkdirSync(path.join(DIR, 'chats'), { recursive: true });
  // ---------- storage ----------
  const wt = {}, pend = {}; const doWrite = f => { try { const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(pend[f])); fs.renameSync(tmp, f); } catch {} delete pend[f]; };
  const writeJSON = (f, v) => { pend[f] = v; clearTimeout(wt[f]); wt[f] = setTimeout(() => doWrite(f), 120); }; const flush = () => Object.keys(pend).forEach(f => { clearTimeout(wt[f]); doWrite(f); });
  const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const SF = path.join(DIR, 'settings.json'), AF = path.join(DIR, 'agents.json');
  const DEFAULT_SETTINGS = { providers: [{ id: 'ollama', name: 'Ollama', kind: 'ollama', url: 'http://127.0.0.1:11434', key: '' }, { id: 'lmstudio', name: 'LM Studio', kind: 'openai', url: 'http://127.0.0.1:1234/v1', key: '' }], port: 3939, network: false, pinHash: '', pinSalt: '', userName: 'You', theme: 'dark', defaultModel: null, internet: false, setupDone: false, modelsDir: '', notify: true, quiet: { on: false, from: '23:00', to: '08:00' }, sessions: [], lastActive: 0 };
  let settings = Object.assign({}, DEFAULT_SETTINGS, readJSON(SF, {})); let agents = readJSON(AF, []); const chats = {};
  for (const f of fs.readdirSync(path.join(DIR, 'chats'))) { if (!f.endsWith('.json')) continue; const c = readJSON(path.join(DIR, 'chats', f), null); if (c && c.id) chats[c.id] = c; }
  const saveSettings = () => writeJSON(SF, settings), saveAgents = () => writeJSON(AF, agents), saveChat = c => { if (!c.temp) writeJSON(path.join(DIR, 'chats', c.id + '.json'), c); };
  const AUD = path.join(DIR, 'audit.json'); let audit = readJSON(AUD, []); const saveAudit = () => writeJSON(AUD, audit.slice(-300));
  const publicSettings = () => { const s = Object.assign({}, settings); delete s.pinHash; delete s.pinSalt; delete s.sessions; s.hasPin = !!settings.pinHash; s.providers = settings.providers.map(p => Object.assign({}, p, { key: p.key ? '\u2022\u2022\u2022\u2022' : '' })); return s; };
  const chatMeta = c => ({ id: c.id, title: c.title, type: c.type, members: c.members, pinned: !!c.pinned, updated: c.updated, created: c.created, unread: c.unread || 0, temp: !!c.temp, shareToDMs: c.shareToDMs !== false, last: ((c.messages[c.messages.length - 1] || {}).text || '').slice(0, 90), lastName: (c.messages[c.messages.length - 1] || {}).name || '', topic: c.topic || '', mode: c.mode, rules: c.rules || '', autoTalk: c.autoTalk, running: !!runs[c.id] });

  // ---------- events to every open page ----------
  const clients = new Set(); const emit = (event, data) => { const s = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'; clients.forEach(r => { try { r.write(s); } catch { clients.delete(r); } }); };

  // ---------- internet switch: Offline means nothing leaves this PC except talking to model apps on this PC or your own network ----------
  const privateHost = h => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$)/i.test(h) || /\.(local|lan|home|internal)$/i.test(h) || !/\./.test(h);
  const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
  const allowedOut = u => settings.internet || privateHost(hostOf(u));
  const offlineErr = () => { const e = new Error('Offline mode is on. Turn the internet on to do this.'); e.offline = true; return e; };
  // ---------- model providers ----------
  const provider = id => settings.providers.find(p => p.id === id);
  const purl = (p, x) => String(p.url).replace(/\/+$/, '') + x;
  const hdr = p => Object.assign({ 'content-type': 'application/json' }, p.key ? { authorization: 'Bearer ' + p.key } : {});
  const timedFetch = async (u, o, ms) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 6000); try { return await F(u, Object.assign({ signal: ac.signal }, o || {})); } finally { clearTimeout(t); } };
  const visionCache = {}, visionGuess = n => /vl\b|-vl|vision|llava|pixtral|gemma-?3|minicpm-v|moondream|bakllava|internvl|llama3\.2-vision/i.test(n);
  const UA = 'Mozilla/5.0 (compatible; SKAI/1.0)';
  const outbound = async (u, o, ms) => { if (!settings.internet) throw offlineErr(); return timedFetch(u, o, ms); };
  async function listModels(p) {
    if (!allowedOut(p.url)) throw new Error('Offline mode blocks ' + p.name + ' because it is not on your network.');
    if (p.kind === 'ollama') { const r = await timedFetch(purl(p, '/api/tags'), { headers: hdr(p) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); let loaded = []; try { const pr = await timedFetch(purl(p, '/api/ps'), {}, 2500); if (pr.ok) loaded = ((await pr.json()).models || []).map(m => m.name); } catch {}
      const list = (j.models || []); await Promise.all(list.filter(m => !(m.name in visionCache)).map(async m => { try { const sr = await timedFetch(purl(p, '/api/show'), { method: 'POST', headers: hdr(p), body: JSON.stringify({ name: m.name }) }, 2500); const sj = sr.ok ? await sr.json() : {}; visionCache[m.name] = (sj.capabilities || []).includes('vision') || /clip|mllama/i.test(JSON.stringify((sj.details || {}).families || '')) || visionGuess(m.name); } catch { visionCache[m.name] = visionGuess(m.name); } }));
      return list.map(m => ({ provider: p.id, model: m.name, size: m.size || 0, family: (m.details || {}).family || '', params: (m.details || {}).parameter_size || '', quant: (m.details || {}).quantization_level || '', loaded: loaded.indexOf(m.name) > -1, vision: !!visionCache[m.name] })); }
    const r = await timedFetch(purl(p, '/models'), { headers: hdr(p) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); return (j.data || []).map(m => ({ provider: p.id, model: m.id, size: 0, family: '', params: '', quant: '', loaded: false, vision: visionGuess(m.id) }));
  }
  async function* lines(body) { const dec = new TextDecoder(); let buf = ''; for await (const chunk of body) { buf += typeof chunk === 'string' ? chunk : dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); if (l) yield l; } } if (buf.trim()) yield buf.trim(); }
  const imgB64 = d => String(d).replace(/^data:[^,]+,/, '');
  async function* chatStream(p, model, messages, opt, signal) {
    opt = opt || {}; if (!allowedOut(p.url)) throw offlineErr();
    if (p.kind === 'ollama') {
      const body = { model, stream: true, keep_alive: '15m', keep_alive: '30m', options: { temperature: opt.temperature == null ? 0.8 : opt.temperature, num_predict: opt.maxTokens || 3000, num_ctx: 8192 }, messages: messages.map(m => m.images && m.images.length ? { role: m.role, content: m.content, images: m.images.map(imgB64) } : { role: m.role, content: m.content }) };
      const r = await F(purl(p, '/api/chat'), { method: 'POST', headers: hdr(p), body: JSON.stringify(body), signal }); if (!r.ok) throw new Error(await errText(r, p));
      for await (const l of lines(r.body)) { let j; try { j = JSON.parse(l); } catch { continue; } if (j.error) throw new Error(j.error); if (j.message && j.message.content) yield j.message.content; if (j.done) return; }
    } else {
      const body = { model, stream: true, temperature: opt.temperature == null ? 0.8 : opt.temperature, messages: messages.map(m => m.images && m.images.length ? { role: m.role, content: [{ type: 'text', text: m.content }].concat(m.images.map(i => ({ type: 'image_url', image_url: { url: i } }))) } : { role: m.role, content: m.content }) }; if (opt.maxTokens) body.max_tokens = opt.maxTokens;
      const r = await F(purl(p, '/chat/completions'), { method: 'POST', headers: hdr(p), body: JSON.stringify(body), signal }); if (!r.ok) throw new Error(await errText(r, p));
      for await (const l of lines(r.body)) { if (!l.startsWith('data:')) continue; const d = l.slice(5).trim(); if (d === '[DONE]') return; let j; try { j = JSON.parse(d); } catch { continue; } const c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (c) yield c; }
    }
  }
  async function errText(r, p) { let t = ''; try { t = (await r.text()).slice(0, 200); } catch {} return p.name + ' answered ' + r.status + (t ? ': ' + t.replace(/[{}"]/g, '').slice(0, 140) : ''); }
  async function chatOnce(p, model, messages, opt) { let out = ''; for await (const c of chatStream(p, model, messages, opt, undefined)) out += c; return out; }

  // ---------- tools an AI can use (only when you allow it) ----------
  const reWeb = /\[\[(web|open):\s*([^\]]+?)\s*\]\]/gi, reAi = /\[\[ai:\s*([a-z]+)\s+([^:\]\n]+?)\s*(?::\s*([^\]]*?))?\s*\]\]/gi;
  const visibleOf = raw => raw.replace(/^\s*["\u201C]?Posted in [^\n:]{0,80}:\s*/i, '').replace(/^\s*\(app:.*$/gim, '').replace(reAct, '').replace(/<act\b[\s\S]*$/i, '').replace(/<a?c?t?$/i, '').replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\[\[[\s\S]*$/, '').replace(/\[$/, '');
  const htmlToText = h => String(h || '').replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  async function webSearch(q) {
    let out = []; try { const r = await outbound('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { headers: { 'user-agent': UA } }, 9000); const html = await r.text(); const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/gi; let m;
      while ((m = re.exec(html)) && out.length < 5) { let u = m[1]; const mm = u.match(/uddg=([^&]+)/); if (mm) u = decodeURIComponent(mm[1]); if (u.startsWith('//')) u = 'https:' + u; out.push({ title: htmlToText(m[2]).slice(0, 120), url: u, snippet: htmlToText(m[3] || '').slice(0, 240) }); } } catch (e) { if (e.offline) throw e; }
    if (!out.length) { const w = await outbound('https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&srsearch=' + encodeURIComponent(q), {}, 8000); const j = await w.json(); ((j.query || {}).search || []).forEach(x => out.push({ title: x.title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), snippet: htmlToText(x.snippet) })); }
    return out;
  }
  async function openPage(url) {
    let u; try { u = new URL(url); } catch { throw new Error('That is not a web address.'); } if (!/^https?:$/.test(u.protocol)) throw new Error('Only web addresses can be opened.'); if (privateHost(u.hostname)) throw new Error('Pages on this PC or your home network cannot be opened by an AI.');
    const r = await outbound(u.href, { headers: { 'user-agent': UA, accept: 'text/html,text/plain' }, redirect: 'follow' }, 10000); if (r.url && privateHost(hostOf(r.url))) throw new Error('That page redirected to a private address.');
    const ct = (r.headers && r.headers.get && r.headers.get('content-type')) || ''; if (!/text|html|json|xml/i.test(ct)) throw new Error('That page is not text.'); const txt = String(await r.text()).slice(0, 1500000); return (/html/i.test(ct) ? htmlToText(txt) : txt).slice(0, 6000);
  }
  // ---------- real actions: reading is automatic, changes wait for Confirm ----------
  const reAct = /<act\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/act>)/gi;
  const projDir = () => path.join(DIR, 'projects');
  const safeFile = rel => { fs.mkdirSync(projDir(), { recursive: true }); const root = fs.realpathSync(projDir()), f = path.resolve(root, String(rel || '.')); let at = f; while (!fs.existsSync(at)) at = path.dirname(at); const real = fs.realpathSync(at); if ([f, real].some(x => x !== root && !x.startsWith(root + path.sep))) throw new Error('Files must stay inside the projects folder.'); return f; };
  const parseActs = raw => [...raw.matchAll(reAct)].map(m => { const a = {}; for (const k of m[1].matchAll(/(\w+)="([^"]*)"/g)) a[k[1]] = k[2]; return { id: uid('x'), type: a.type, args: a, body: (m[2] || '').replace(/^\n/, ''), status: 'waiting' }; });
  const isRead = x => x.type === 'check_game' || x.type === 'search' || x.type === 'list_ai' || x.type === 'list_groups' || x.type === 'list_files' || x.type === 'read_file';
  const readTool = x => { try { if (x.type === 'check_game') return checkGame() + '\n\n'; if (x.type === 'search') { const q = String(x.args.text || '').toLowerCase(), hits = fs.readdirSync(safeFile('.'), { recursive: true }).flatMap(n => { try { return fs.readFileSync(safeFile(n), 'utf8').split('\n').filter(l => q && l.toLowerCase().includes(q)).map(l => n + ': ' + l.trim().slice(0, 160)); } catch { return []; } }).slice(0, 30); return 'Search results:\n' + (hits.join('\n') || 'nothing') + '\n\n'; } if (x.type === 'list_ai') return 'AIs: ' + agents.map(v => v.name + ' (' + v.role + ', ' + (v.model || 'default') + (v.disabled ? ', off' : '') + ')').join('; ') + '\n\n'; if (x.type === 'list_groups') return 'Groups: ' + Object.values(chats).filter(v => v.type === 'group').map(v => v.title).join(', ') + '\n\n'; if (x.type === 'list_files') return 'Project files:\n' + (fs.readdirSync(safeFile(x.args.path), { recursive: true }).slice(0, 200).join('\n') || '(empty)') + '\n\n'; return 'File ' + x.args.path + ':\n' + fs.readFileSync(safeFile(x.args.path), 'utf8').slice(0, 12000) + '\n\n'; } catch (e) { return 'File error: ' + e.message + '\n\n'; } };
  const FILE_ACTS = ['make_sprite', 'make_sound', 'new_game', 'run_game', 'edit_game', 'install_godot', 'set_persona', 'group_rules', 'auto_talk', 'add_task', 'finish_task', 'set_brief', 'open_game', 'remind', 'write_file', 'append_file', 'make_folder', 'rename_file', 'copy_file'];
  const MGR_ACTS = ['create_ai', 'create_group', 'download_model', 'delete_ai', 'delete_group', 'delete_file', 'post_message', 'rename_ai', 'set_model', 'set_role', 'add_rule', 'enable_ai', 'disable_ai', 'add_to_group', 'remove_from_group', 'rename_group', 'teach'];
  const ALIAS = { create_file: 'write_file', save_file: 'write_file', edit_file: 'write_file', send_message: 'post_message', write_group_message: 'post_message', group_message: 'post_message', send_group_message: 'post_message', remember: 'teach', create_bot: 'create_ai', make_group: 'create_group', remove_ai: 'delete_ai', change_model: 'set_model', create_folder: 'make_folder' };
  const PERMS = { files: ['make_sprite', 'make_sound', 'write_file', 'append_file', 'make_folder', 'rename_file', 'copy_file', 'delete_file', 'add_task', 'finish_task', 'set_brief', 'remind'], post: ['post_message'], team: ['create_ai', 'create_group', 'delete_ai', 'delete_group', 'rename_ai', 'set_role', 'set_persona', 'add_rule', 'enable_ai', 'disable_ai', 'add_to_group', 'remove_from_group', 'rename_group', 'group_rules', 'auto_talk', 'teach'], models: ['download_model', 'set_model'], game: ['new_game', 'install_godot', 'run_game', 'edit_game', 'open_game'] };
  const permsOf = id => (settings.perms || {})[id] || (id === settings.managerId ? Object.keys(PERMS) : ['files']);
  const can = (agent, type) => Object.keys(PERMS).some(k => PERMS[k].includes(type) && permsOf(agent.id).includes(k));
  const godot = () => {
    if (settings.godot && fs.existsSync(settings.godot)) return settings.godot;
    const home = os.homedir(), roots = [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages'), path.join(home, 'Downloads'), path.join(home, 'Desktop'), process.env.ProgramFiles || '', 'C:\\Godot', 'D:\\Godot'];
    const look = (d, depth) => { let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; } for (const e of l) { const p = path.join(d, e.name); if (e.isFile() && /^godot.*\.exe$/i.test(e.name) && !/console/i.test(e.name)) return p; if (e.isDirectory() && depth && (/godot/i.test(e.name) || /Packages$/i.test(d))) { const r = look(p, depth - 1); if (r) return r; } } return null; };
    for (const r of roots) { const hit = r && look(r, 2); if (hit) return hit; } return null;
  };
  // parse-only check: reports script errors without running the game
  function checkGame() {
    const exe = godot(), d = safeFile('game'); if (!exe) return 'Godot was not found. The user can type /godot followed by the full path to the Godot .exe.'; if (!fs.existsSync(path.join(d, 'project.godot'))) return 'There is no game project yet. Use new_game.';
    const files = fs.readdirSync(d, { recursive: true }).filter(n => /\.gd$/i.test(n) && !/^\.godot/.test(n)).slice(0, 20), bad = [];
    for (const n of files) { const r = cp.spawnSync(exe, ['--headless', '--path', d, '--check-only', '--script', 'res://' + n.replace(/\\/g, '/')], { encoding: 'utf8', timeout: 15000, windowsHide: true }); const out = String(r.stderr || '') + String(r.stdout || ''); if (r.error) return 'Godot could not be started for the check.'; if (r.status || /SCRIPT ERROR|Parse Error/i.test(out)) bad.push(n + ': ' + out.split('\n').filter(l => /error|at:/i.test(l)).slice(0, 4).join(' ').slice(0, 400)); }
    return bad.length ? 'Script errors to fix:\n' + bad.join('\n') : 'Checked ' + files.length + ' scripts: no syntax errors. (Not play-tested.)';
  }
  const STARTER = { 'project.godot': 'config_version=5\n\n[application]\nconfig/name="SKdev Game"\nrun/main_scene="res://main.tscn"\n' };
  function doAction(x, agent) {
    { const a = x.args, ai = () => { const g = agents.find(v => v.name.toLowerCase() === String(a.name).toLowerCase()); if (!g) throw new Error('No AI called ' + a.name); return g; };
      const group = () => { const g = Object.values(chats).find(v => v.type === 'group' && v.title.toLowerCase() === String(a.group || a.name).toLowerCase()) || Object.values(chats).filter(v => v.type === 'group').sort((p, q) => q.updated - p.updated)[0]; if (!g) throw new Error('There is no group yet.'); return g; };
      const saved = () => { saveAgents(); emit('agents', { agents }); };
      const todo = () => { try { return fs.readFileSync(safeFile('tasks.md'), 'utf8'); } catch { return ''; } };
      if (x.type === 'add_task') { const what = x.body || a.task; if (!what) throw new Error('The task was empty.'); fs.writeFileSync(safeFile('tasks.md'), todo() + '- [ ] ' + (a.name ? a.name + ': ' : '') + what + '\n');
        const g = a.name && Object.values(chats).find(v => v.type === 'group' && v.members.some(m => agentById(m.agentId) && agentById(m.agentId).name === a.name)); if (g) setTimeout(() => { if (!runs[g.id]) runChat(g, { type: 'user', text: '@' + a.name + ' do this now and save it with write_file: ' + what }).catch(() => {}); }, 1500); return 'Task added' + (a.name ? ' for ' + a.name : ''); }
      if (x.type === 'finish_task') { const l = todo().split('\n').find(v => v.startsWith('- [ ]') && v.toLowerCase().includes(String(x.body || a.task || a.name).toLowerCase())); if (!l) throw new Error('No open task matches.'); fs.writeFileSync(safeFile('tasks.md'), todo().replace(l, l.replace('[ ]', '[x]'))); return 'Finished: ' + l.slice(6); }
      if (x.type === 'set_brief') { const v = String(x.body || a.text || ''); if (!v) throw new Error('The brief was empty.'); fs.writeFileSync(safeFile('project.md'), v + '\n'); settings.knowledge = (settings.knowledge || []).filter(k => !k.startsWith('Project: ')).concat('Project: ' + v.slice(0, 500)); saveSettings(); return 'Project brief saved'; }
      if (x.type === 'open_game') { const file = safeFile(a.path); if (!/\.html?$/i.test(file) || !fs.existsSync(file)) throw new Error('Only an existing .html file can be opened.'); cp.execFile(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [file], () => {}); return 'Opened ' + a.path; }
      if (x.type === 'remind') { const mins = Math.min(1440, Math.max(1, +a.minutes || 10)), body = x.body || a.text || 'Reminder'; const c = Object.values(chats).find(v => v.type === 'dm' && v.members[0] && v.members[0].agentId === agent.id); if (!c) throw new Error('Open a private chat first.'); setTimeout(() => { if (!chats[c.id]) return; const n = addMsg(c, { id: uid('m'), role: 'agent', agentId: agent.id, name: agent.name, text: '\u23F0 ' + body, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); emit('chat', chatMeta(c)); saveChat(c); }, mins * 60000); return 'Reminder set for ' + mins + ' minutes (lost if SKAI closes)'; }
      if (x.type === 'set_persona') { const g = ai(); g.persona = String(x.body || a.persona || '').slice(0, 2000); saved(); return 'Personality changed for ' + g.name; }
      if (x.type === 'group_rules') { const c = group(); c.rules = String(x.body || a.rules || '').slice(0, 3000); saveChat(c); return 'Rules set for ' + c.title; }
      if (x.type === 'auto_talk') { const c = group(); c.autoTalk = Object.assign({}, c.autoTalk, { on: String(a.on) !== 'false' }); saveChat(c); emit('chat', chatMeta(c)); return 'Auto-talk ' + (c.autoTalk.on ? 'on' : 'off') + ' in ' + c.title; }
      if (x.type === 'new_game') { const d = safeFile('game'); if (fs.existsSync(path.join(d, 'project.godot'))) throw new Error('The game project already exists in projects/game.'); fs.mkdirSync(d, { recursive: true }); for (const n in STARTER) fs.writeFileSync(path.join(d, n), STARTER[n]); return 'Godot project made in projects/game'; }
      if (x.type === 'install_godot') { if (!settings.internet) throw offlineErr(); cp.spawn('winget', ['install', '--id', 'GodotEngine.GodotEngine', '-e', '--accept-package-agreements', '--accept-source-agreements'], { stdio: 'ignore' }).on('error', () => {}); return 'Godot install started. Wait a few minutes before running the game.'; }
      if (x.type === 'run_game' || x.type === 'edit_game') { const exe = godot(), d = safeFile('game'); if (!exe) throw new Error('Godot was not found. Ask to install Godot first.'); if (!fs.existsSync(path.join(d, 'project.godot'))) throw new Error('Make the game project first.'); cp.spawn(exe, (x.type === 'edit_game' ? ['-e'] : []).concat('--path', d), { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return x.type === 'edit_game' ? 'Opened the Godot editor' : 'Game started'; }
      if (x.type === 'make_sprite' || x.type === 'make_sound') { const ext = x.type === 'make_sprite' ? '.png' : '.wav', p = String(a.path || '').replace(/\.\w+$/, '') + ext; if (!a.path) throw new Error('Give a file path.'); const f = safeFile(p); if (fs.existsSync(f)) throw new Error(p + ' already exists. Use a new name.'); const data = x.type === 'make_sprite' ? pngFrom(x.body) : wavFrom(a.kind); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return 'Made ' + p; }
      if ((x.type === 'write_file' || x.type === 'append_file') && a.path) { try { const f = safeFile(a.path); if (fs.existsSync(f)) { const h = path.join(DIR, 'history'); fs.mkdirSync(h, { recursive: true }); fs.copyFileSync(f, path.join(h, encodeURIComponent(a.path) + '~' + Date.now())); } } catch {} }
      if (x.type === 'append_file') { fs.appendFileSync(safeFile(a.path), x.body + '\n'); return 'Added to ' + a.path; }
      if (x.type === 'make_folder') { fs.mkdirSync(safeFile(a.path), { recursive: true }); return 'Made folder ' + a.path; }
      if (x.type === 'rename_file' || x.type === 'copy_file') { const to = safeFile(a.to); if (fs.existsSync(to)) throw new Error(a.to + ' already exists.'); fs[x.type === 'copy_file' ? 'copyFileSync' : 'renameSync'](safeFile(a.path), to); return a.path + ' \u2192 ' + a.to; }
      if (x.type === 'delete_file') { fs.unlinkSync(safeFile(a.path)); return 'Deleted ' + a.path; }
      if (x.type === 'post_message') { const g = group(), body = x.body || a.text; if (!body) throw new Error('The message was empty.'); const n = addMsg(g, { id: uid('m'), role: 'agent', agentId: agent.id, name: agent.name, text: String(body), t: Date.now() }); emit('msg', { chatId: g.id, msg: n }); emit('chat', chatMeta(g)); saveChat(g); return 'Posted in ' + g.title; }
      if (x.type === 'rename_ai') { const g = ai(); if (!a.to || agents.some(v => v.name.toLowerCase() === a.to.toLowerCase())) throw new Error('Pick an unused name.'); g.name = String(a.to).slice(0, 30); saved(); return 'Renamed to ' + g.name; }
      if (x.type === 'set_model') { const g = ai(); g.model = a.model; g.provider = 'ollama'; saved(); return g.name + ' now uses ' + a.model; }
      if (x.type === 'set_role') { const g = ai(); g.role = String(a.role || '').slice(0, 80); saved(); return g.name + ' is now ' + g.role; }
      if (x.type === 'add_rule') { const g = ai(); g.rules = [].concat(g.rules || [], x.body || a.rule).filter(Boolean); saved(); return 'Rule added for ' + g.name; }
      if (x.type === 'enable_ai' || x.type === 'disable_ai') { const g = ai(); if (g.id === settings.managerId) throw new Error('Monday stays on.'); g.disabled = x.type === 'disable_ai'; saved(); return g.name + (g.disabled ? ' is off' : ' is on'); }
      if (x.type === 'add_to_group' || x.type === 'remove_from_group') { const g = ai(), c = group(); c.members = c.members.filter(v => v.agentId !== g.id); if (x.type === 'add_to_group') c.members.push({ agentId: g.id, role: '', rules: [] }); saveChat(c); emit('chat', chatMeta(c)); return 'Updated ' + c.title; }
      if (x.type === 'rename_group') { const c = group(); c.title = String(a.to || c.title).slice(0, 60); saveChat(c); emit('chat', chatMeta(c)); return 'Group is now ' + c.title; }
      if (x.type === 'teach') { settings.knowledge = [].concat(settings.knowledge || [], x.body || a.fact).filter(Boolean).slice(-40); saveSettings(); return 'Everyone will remember that'; }
    }
    const a = x.args, find = n => agents.find(g => g.name.toLowerCase() === String(n).trim().toLowerCase());
    if (x.type === 'write_file' && /^game\/.*\.gd$/i.test(a.path)) { const f = safeFile(a.path); if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x.body); return 'Saved ' + a.path + '. ' + (godot() ? checkGame() : ''); }
      if (x.type === 'write_file') { if (/\.(png|jpe?g|gif|webp|mp3|wav|mp4|glb|fbx|obj|exe)$/i.test(a.path)) throw new Error('write_file is for text only. For pictures use make_sprite, or ask me to make an image.'); const f = safeFile(a.path); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x.body); return 'Saved ' + f; }
    if (x.type === 'download_model') { if (!settings.internet) throw offlineErr(); startPull('ollama', a.model); return 'Download started: ' + a.model + ' (progress is on the Models page)'; }
    if (x.type === 'create_ai') { if (!a.name || find(a.name)) throw new Error('Give a new, unused name.'); const n = cleanAgent({ name: a.name, role: a.role, model: a.model, provider: a.model ? 'ollama' : '', persona: x.body }); agents.push(n); saveAgents(); emit('agents', { agents }); return 'Created ' + n.name + ' using ' + (n.model || 'your default model'); }
    if (x.type === 'delete_ai') { const g = find(a.name); if (!g || g.id === settings.managerId) throw new Error('No such AI, or it is Monday.'); agents = agents.filter(v => v.id !== g.id); for (const ch of Object.values(chats)) if (ch.members.some(v => v.agentId === g.id)) { ch.members = ch.members.filter(v => v.agentId !== g.id); if (ch.type === 'dm' || !ch.members.length) removeChat(ch.id); else saveChat(ch); } saveAgents(); emit('agents', { agents }); return 'Deleted ' + g.name; }
    if (x.type === 'delete_group') { const l = Object.values(chats).filter(ch => ch.type === 'group' && ch.title.toLowerCase() === String(a.name).toLowerCase()); if (!l.length) throw new Error('No group with that name.'); l.forEach(ch => removeChat(ch.id)); return 'Deleted group ' + a.name; }
    if (x.type === 'create_group') { const ids = String(a.members || '').split(',').map(find).filter(Boolean).map(g => g.id); if (!ids.includes(agent.id)) ids.unshift(agent.id); if (ids.length < 2) throw new Error('A group needs another AI that exists.'); createChat({ type: 'group', title: a.name || 'Project', agentIds: ids }); return 'Group "' + (a.name || 'Project') + '" is in your chat list'; }
    if (x.type === 'rename_self') { if (!a.name || find(a.name)) throw new Error('Give a new, unused name.'); agent.name = cleanAgent({ name: a.name }).name; saveAgents(); emit('agents', { agents }); return 'Renamed to ' + agent.name; }
    throw new Error('That action does not exist.');
  }
  // voice input: Windows' own offline recognizer, so audio never leaves the PC
  const STT = "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $r=New-Object System.Speech.Recognition.SpeechRecognitionEngine; $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar)); $r.SetInputToWaveFile($env:SKAI_WAV); $o=@(); while($true){$x=$r.Recognize(); if($x -eq $null){break}; $o+=$x.Text}; $o -join ' '";
  const WH = path.join(DIR, 'whisper'), WMODEL = path.join(WH, 'ggml-base.en.bin'); let whBusy = false;
  const whExe = () => { try { const n = fs.readdirSync(WH, { recursive: true }).find(v => /whisper-cli\.exe$/i.test(v)); return n && path.join(WH, n); } catch { return null; } };
  async function getWhisper() {
    if (whBusy || !settings.internet) return; whBusy = true;
    const get = async (url, sha, to) => { const r = await fetch(url); if (!r.ok) throw new Error('download failed'); const data = Buffer.from(await r.arrayBuffer()); if (require('crypto').createHash('sha256').update(data).digest('hex') !== sha) throw new Error('bad download'); fs.writeFileSync(to, data); };
    try { fs.mkdirSync(WH, { recursive: true }); const zip = path.join(WH, 'w.zip');
      await get('https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip', '49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a', zip);
      await new Promise((res, rej) => cp.execFile('tar', ['-xf', zip, '-C', WH], { windowsHide: true }, e => e ? rej(e) : res()));
      await get('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin', 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002', WMODEL);
    } catch {} finally { whBusy = false; }
  }
  let sttQueue = Promise.resolve();
  function transcribe(wav) { const next = sttQueue.then(() => transcribeOne(wav)); sttQueue = next.catch(() => {}); return next; }
  function transcribeOne(wav) {
    const f = path.join(os.tmpdir(), uid('skai') + '.wav'); fs.writeFileSync(f, wav);
    const exe = whExe();
    if (exe && fs.existsSync(WMODEL)) return new Promise((res, rej) => cp.execFile(exe, ['-m', WMODEL, '-f', f, '-nt', '-np', '-l', 'en', '--prompt', 'Names: ' + agents.map(a => a.name).join(', ')], { timeout: 180000, windowsHide: true }, (e, out) => { fs.rm(f, () => {}); e ? rej(new Error('Whisper failed to run.')) : res(String(out).replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()); }));
    getWhisper();
    return new Promise((res, rej) => cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', STT], { env: Object.assign({}, process.env, { SKAI_WAV: f }), timeout: 30000, windowsHide: true }, (e, out, err) => { fs.rm(f, () => {}); e ? rej(new Error('Windows speech recognition failed: ' + String(err || e.message).split('\n')[0])) : res(String(out).trim()); }));
  }
  const free = base => { let n = base; for (let i = 2; agents.some(a => a.name.toLowerCase() === n.toLowerCase()); i++) n = base + i; return n; };
  function bestModel(job, have) {
    const size = m => parseFloat((m.match(/(\d+(\.\d+)?)b\b/i) || [])[1]) || 7, limit = 8;
    const chat = have.filter(m => !/embed/i.test(m)), big = l => l.slice().sort((a, b) => (size(a) > limit) - (size(b) > limit) || size(b) - size(a))[0];
    const want = /program|cod|develop/i.test(job) ? /cod|devstral/i : /art|screen|vision|visual|design/i.test(job) ? /llava|gemma3|vision|vl\b/i : null;
    return (want && big(chat.filter(m => want.test(m)))) || big(chat.filter(m => !/cod|llava/i.test(m))) || big(chat) || '';
  }
  // clean up what small models write: model names used as AI names, repeats, empty details, models that are not installed
  function tidy(acts, have) {
    const seen = new Set(), extra = [], known = /^(qwen2\.5-coder:7b|gemma3:4b|llama3\.2:3b|llama3\.1:8b|mistral:7b|llava:7b)$/;
    const get = m => { if (!extra.some(e => e.args.model === m) && !acts.some(e => e.type === 'download_model' && e.args.model === m)) extra.push({ id: uid('x'), type: 'download_model', args: { model: m }, body: '', status: 'waiting' }); };
    // fetch a model the job needs when it is not installed yet (internet must be on)
    if (settings.internet) for (const x of acts) { if (x.type !== 'create_ai') continue; const a = x.args, job = (a.role || '') + ' ' + (a.name || '');
      const need = known.test(a.model || '') ? a.model : /program|cod|develop/i.test(job) && !have.some(m => /cod|devstral/i.test(m)) ? 'qwen2.5-coder:7b' : /screen|vision/i.test(job) && !have.some(m => /llava|gemma3|vision|vl\b/i.test(m)) ? 'gemma3:4b' : '';
      if (need && !have.includes(need)) { get(need); a.model = need; a.wanted = need; } }
    for (const x of acts) if (x.type === 'set_model' && x.args.model && !have.includes(x.args.model)) get(x.args.model);
    return extra.concat(acts).filter(x => {
      if (!String(x.body || '').trim()) x.body = '';
      if (x.type === 'create_ai') {
        const a = x.args; if (parseFloat((String(a.model).match(/(\d+(\.\d+)?)b\b/) || [])[1]) > 8) a.model = ''; if (!a.model || (!have.includes(a.model) && a.wanted !== a.model)) a.model = bestModel((a.role || '') + ' ' + (a.name || ''), have);
        if (!a.name || /:|^(llama|qwen|mistral|gemma|llava|phi|gpt|deepseek)[\d.\-]*$/i.test(a.name)) a.name = free(/cod/i.test((a.name || '') + (a.role || '')) ? 'Forge' : 'Nova');
      }
      const key = x.type + JSON.stringify([x.args.name, x.args.role, x.args.path, x.args.model, x.body]); if (seen.has(key)) return false; seen.add(key); return true;
    });
  }
  // only overwriting a file waits for Confirm; everything else just happens
  function autoRun(acts, agent) {
    const isMgr = agent.id === settings.managerId;
    acts.forEach(x => { x.type = ALIAS[x.type] || x.type; });
    acts = acts.filter(x => can(agent, x.type) && (true && !(x.type === 'create_ai' && agents.some(a => a.name.toLowerCase() === String(x.args.name).toLowerCase())) && !(x.type === 'create_group' && Object.values(chats).some(c => c.type === 'group' && c.title === (x.args.name || 'Project'))) && !(x.type === 'rename_self')));
    for (const x of acts) { try { if (/^(download_model|delete_ai|delete_group|delete_file|open_game|install_godot|run_game|edit_game)$/.test(x.type) || (x.type === 'write_file' && fs.existsSync(safeFile(x.args.path)))) continue; x.result = doAction(x, agent); x.status = 'done'; } catch (e) { x.status = 'failed'; x.result = String(e.message).slice(0, 160); } }
    return acts;
  }
  // the AI decides what to create; the app only asks for an answer it can carry out
  async function plan(chat, me, text) {
    const { p, model } = modelFor(me); if (!p || !model) return null;
    const recent = chat.messages.slice(-8).filter(m => m.role !== 'system').map(m => (m.role === 'user' ? 'User: ' : m.name + ': ') + String(m.text).slice(0, 300)).join('\n');
    const sys = 'You are ' + me.name + ' and you carry out requests in an app. Existing AIs: ' + agents.map(a => a.name).join(', ') + '. Existing groups: ' + Object.values(chats).filter(c => c.type === 'group').map(c => c.title).join(', ') + '. Only delete when the user asks. This PC has an 8 GB graphics card (RTX 2080): never use models bigger than 8b, and reuse one model where possible. Answer with ONLY JSON: {"reply":"a short message to the user","actions":[...]}. Action types: {"type":"create_ai","name":"","role":"","model":"","instructions":""}, {"type":"create_group","name":"","members":"Name1,Name2"}, {"type":"delete_ai","name":""}, {"type":"delete_group","name":""}, {"type":"post_message","group":"","text":""}, {"type":"write_file","path":"","content":""}, {"type":"delete_file","path":""}, {"type":"set_model","name":"","model":""}, {"type":"set_role","name":"","role":""}, {"type":"rename_ai","name":"","to":""}, {"type":"disable_ai","name":""}, {"type":"add_to_group","name":"","group":""}, {"type":"teach","content":""}, {"type":"add_task","name":"","content":""}, {"type":"finish_task","content":""}, {"type":"set_brief","content":""}, {"type":"remind","minutes":10,"content":""}, {"type":"new_game"}, {"type":"install_godot"}, {"type":"run_game"}, {"type":"edit_game"}, {"type":"set_persona","name":"","content":""}, {"type":"group_rules","content":""}, {"type":"auto_talk","on":true}. The game is a real Godot 4 game in projects/game written in GDScript, never HTML. Good models to download: qwen2.5-coder:7b (code), qwen2.5:7b (writing), gemma3:4b (sees pictures), {"type":"download_model","model":""}. You can install models yourself with download_model. Installed models: ' + (await listModels(p).then(l => l.map(v => v.model).join(', ')).catch(() => 'unknown')) + '. Pick the best installed model for each AI: a coder model for programming, a vision model for art or screens. Invent your own distinct, memorable names, never model names. Give each new AI a different role and detailed instructions about this project. For a new project, decide yourself which team it needs, create each member, then a group with them. If nothing should be created, use "actions":[].';
    for (let i = 0; i < 2; i++) {
      try { const raw = String(await chatOnce(p, model, [{ role: 'system', content: sys }, { role: 'user', content: recent || text }], { temperature: 0.7 })).replace(/<think>[\s\S]*?<\/think>/gi, '');
        const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); if (!Array.isArray(j.actions)) continue;
        const acts = j.actions.filter(v => v && [...MGR_ACTS, ...FILE_ACTS, ...Object.keys(ALIAS)].includes(v.type)).slice(0, 8).map(v => ({ id: uid('x'), type: v.type, args: Object.assign({}, v, { members: String(v.members || '') }), body: String(v.instructions || v.text || v.content || ''), status: 'waiting' }));
        return acts.length ? { reply: String(j.reply || 'Done.').slice(0, 1000), acts } : null;
      } catch {}
    }
    return null;
  }
  async function runWebTools(calls, agent, chat, msg) {
    let out = ''; for (const c of calls.slice(0, 3)) {
      emit('status', { chatId: chat.id, agentId: agent.id, text: c.kind === 'web' ? 'Searching the web: ' + c.arg.slice(0, 60) : 'Reading ' + c.arg.slice(0, 60) }); (msg.tools = msg.tools || []).push({ kind: c.kind, q: c.arg.slice(0, 120) });
      try { if (c.kind === 'web') { const r = await webSearch(c.arg); out += 'Search results for "' + c.arg + '":\n' + (r.length ? r.map((x, i) => (i + 1) + '. ' + x.title + ' - ' + x.snippet + ' (' + x.url + ')').join('\n') : '(no results)') + '\n\n'; } else out += 'Contents of ' + c.arg + ':\n' + await openPage(c.arg) + '\n\n'; }
      catch (e) { out += 'Could not ' + (c.kind === 'web' ? 'search' : 'open the page') + ': ' + String(e.message).slice(0, 120) + '\n\n'; }
    } emit('status', { chatId: chat.id, agentId: agent.id, text: '' }); return out;
  }
  const webAllowed = a => settings.internet && (a.perms || {}).internet !== false;
  const SNAP = ['persona', 'rules', 'memory', 'temperature', 'role', 'disabled'], snap = a => { const o = {}; SNAP.forEach(k => { o[k] = JSON.parse(JSON.stringify(a[k] === undefined ? null : a[k])); }); return o; };
  const manageable = (admin, t) => { const pm = admin.perms || {}; if (!pm.manage || pm.manage === 'none' || t.id === admin.id || t.id === 'quick') return false; if (t.perms && t.perms.manage && t.perms.manage !== 'none') return false; return !pm.targets || pm.targets === 'all' || (Array.isArray(pm.targets) && pm.targets.includes(t.id)); };
  const logAudit = (by, t, action, detail, before) => { audit.push({ id: uid('u'), t: Date.now(), by: by.name, byId: by.id, target: t.name, targetId: t.id, action, detail: String(detail || '').slice(0, 220), before, undone: false }); saveAudit(); emit('audit', {}); };
  function applyAiCommands(admin, raw) {
    const notes = []; let m, n = 0; reAi.lastIndex = 0;
    while ((m = reAi.exec(raw)) && n < 5) {
      n++; const act = m[1].toLowerCase(), name = m[2].trim(), arg = (m[3] || '').trim(), t = agents.find(a => a.name.toLowerCase() === name.toLowerCase());
      if (!t) { notes.push('\u26A0 ' + admin.name + ' tried to ' + act + ' \u201C' + name + '\u201D but there is no AI with that name.'); continue; }
      if (!manageable(admin, t)) { notes.push('\u26A0 ' + admin.name + ' is not allowed to change ' + t.name + '.'); continue; }
      const lvl = admin.perms.manage, before = snap(t); let did = '';
      if (act === 'disable') { t.disabled = true; did = 'turned off ' + t.name; } else if (act === 'enable') { t.disabled = false; did = 'turned on ' + t.name; }
      else if (lvl !== 'edit') { notes.push('\u26A0 ' + admin.name + ' may only turn AIs on or off.'); continue; }
      else if (act === 'rule' && arg) { t.rules = (t.rules || []).concat(arg.slice(0, 300)).slice(-30); did = 'gave ' + t.name + ' a new rule: ' + arg.slice(0, 80); }
      else if (act === 'unrule' && arg) { const i = /^\d+$/.test(arg) ? +arg - 1 : (t.rules || []).findIndex(r => r.toLowerCase().includes(arg.toLowerCase())); if (i >= 0 && t.rules && t.rules[i]) { did = 'removed a rule from ' + t.name + ': ' + t.rules[i].slice(0, 80); t.rules.splice(i, 1); } else { notes.push('\u26A0 ' + admin.name + ': ' + t.name + ' has no rule like that.'); continue; } }
      else if (act === 'persona' && arg) { t.persona = arg.slice(0, 4000); did = 'rewrote ' + t.name + '\u2019s personality'; }
      else if (act === 'memory' && arg) { t.memory = ((t.memory ? t.memory + '\n' : '') + '- ' + arg).slice(-4000); did = 'added a memory to ' + t.name; }
      else if (act === 'clearmemory') { t.memory = ''; did = 'cleared ' + t.name + '\u2019s memory'; }
      else if (act === 'reset') { const b = t.baseline; if (!b) { notes.push('\u26A0 ' + t.name + ' has no saved starting point to reset to.'); continue; } Object.assign(t, JSON.parse(JSON.stringify(b))); did = 'reset ' + t.name + ' to how you set them up'; }
      else { notes.push('\u26A0 ' + admin.name + ' used a command that does not exist: ' + act); continue; }
      logAudit(admin, t, act, did, before); notes.push('\u2699 ' + admin.name + ' ' + did + '.');
    }
    if (notes.length) { saveAgents(); emit('agents', { agents }); } return notes;
  }
  function contextBlock(agent, chat) {
    let out = '';
    if (chat.type === 'dm' && agent.seesGroups !== false) { const gs = Object.values(chats).filter(g => g.type === 'group' && !g.temp && g.shareToDMs !== false && g.members.some(m => m.agentId === agent.id)); if (gs.length) out += '\n\nGroup chats you are in. The user may ask what was said there. Recent messages:\n' + gs.map(g => '## ' + g.title + '\n' + (g.messages.filter(m => m.role !== 'system').slice(-15).map(m => (m.role === 'user' ? settings.userName : m.name) + ': ' + String(m.text).slice(0, 300)).join('\n') || '(nothing yet)')).join('\n\n'); }
    if (chat.type === 'group' && agent.seesPrivate) { const dm = Object.values(chats).find(c => c.type === 'dm' && !c.temp && c.members[0] && c.members[0].agentId === agent.id); if (dm && dm.messages.length) out += '\n\nYour private chat with ' + settings.userName + ' (private: only mention it if they ask). Recent messages:\n' + dm.messages.filter(m => m.role !== 'system').slice(-10).map(m => (m.role === 'user' ? settings.userName : agent.name) + ': ' + String(m.text).slice(0, 300)).join('\n'); }
    return out;
  }
  // ---------- composing what each AI sees ----------
  const memberOf = (chat, id) => (chat.members || []).find(m => m.agentId === id) || {};
  const QUICK = { id: 'quick', name: 'Quick', emoji: '\u26A1', color: '#f59e0b', role: 'Quick answers', persona: 'You answer quick questions directly and briefly. If the question is vague, ask one short question.', rules: [], temperature: 0.7, provider: '', model: '', perms: { internet: true, manage: 'none', targets: 'all' }, seesGroups: false };
  const agentById = id => id === 'quick' ? QUICK : agents.find(a => a.id === id);
  function systemFor(agent, chat, opt) {
    const m = memberOf(chat, agent.id), role = m.role || agent.role || '', rules = (agent.rules || []).concat(m.rules || []).filter(Boolean);
    let s = 'You are ' + agent.name + (role ? ', ' + role : '') + '.'; if (agent.persona) s += '\n' + agent.persona;
    if (chat.type === 'group') {
      s += '\n\nYou are in a group chat called "' + chat.title + '"' + (chat.topic ? ' about: ' + chat.topic : '') + '. Participants:\n' + chat.members.map(x => { const a = agentById(x.agentId); return a ? '- ' + a.name + ((x.role || a.role) ? ' (' + (x.role || a.role) + ')' : '') + (a.id === agent.id ? ' <- you' : '') : ''; }).filter(Boolean).join('\n') + '\n- ' + settings.userName + ' (the human)';
      s += '\n\nReply only as ' + agent.name + ' with your own message. Never write other people\u2019s lines and do not begin with your name. Keep messages conversational and fairly short unless asked for more. Use @Name to address someone directly. If you have nothing useful to add right now, reply with exactly [PASS].';
    }
    s += '\n\nBackground: you run inside SKAI, a Lite app in SKBox (a controller-friendly game and app launcher) on ' + settings.userName + '\u2019s own computer. Models run locally through Ollama or LM Studio. SKAI has private chats, group chats, quick chats, voice calls, screen sharing (needs a vision model), a Models page and an internet on/off switch. The internet is currently ' + (settings.internet ? 'on' : 'off') + '. The user can type / to see preset commands.';
    s += '\nHonesty: only an app result proves something happened. Never write lines starting with (app:. You cannot draw pictures, make sounds or 3D models, or run code. Do not praise work that does not exist. Disagree when the user or another AI is wrong. If asked to stop or be quiet, stop.';
    s += '\nThere is no role play. You are part of the team SKdev. If you misbehave or fail on a project, the user can turn you off for good and replace you. Honestly saying you are stuck or cannot do something is never misbehaving.';
    if (agent.id === settings.managerId) s += '\nYour rules: ' + PROTOCOLS.map((r, i) => (i + 1) + '. ' + r).join('; ') + '. More tags: append_file path, make_folder path, rename_file path to, copy_file path to, delete_file path, post_message group (message as body), rename_ai name to, set_model name model, set_role name role, add_rule name rule, enable_ai name, disable_ai name, add_to_group name group, remove_from_group name group, rename_group name to, teach fact; add_task name (task as body; that AI starts on it), finish_task (task words as body), set_brief (project as body), remind minutes (text as body), open_game path (an .html game; needs Confirm), search text=\"word\"; read with list_ai, list_groups. To remove things use <act type="delete_ai" name="X"/> or <act type="delete_group" name="X"/>; the user must press Confirm.';
    s += '\nThe game starts empty and you write all of it, including game/main.tscn. It is a real Godot 4 game (GDScript and .tscn files under game/), never HTML. Tags: <act type="new_game"/> <act type="install_godot"/> <act type="run_game"/> <act type="edit_game"/>. Your permissions: ' + permsOf(agent.id).join(', ') + '.';
    if (/program|cod|manager|level|design/i.test(agent.role || '')) s += '\nGodot 4 guide: project is in game/. Read a file before changing it, then write the whole file back. Use GDScript 2: extends, @export, @onready, signal.emit(), await, velocity then move_and_slide() with no arguments. Never use Godot 3 words (KinematicBody2D, yield, export var, instance()). Top-down player = CharacterBody2D with CollisionShape2D. One small feature per step: player, walls, camera, enemy, health, dialogue, items. After writing, use <act type="check_game"/> and fix every error before saying it is done.';
    s += '\nYou CAN make real art and sound. Sprite: <act type="make_sprite" path="game/art/hero.png">16 lines of 16 letters</act> with . see-through, k black, w white, e grey, r red, o orange, y yellow, g green, d dark green, b blue, c light blue, p purple, n brown, s skin. Sound: <act type="make_sound" path="game/sfx/coin.wav" kind="coin"/> with kind coin, jump, hit, sword, heal, door or secret.';
    s += chat.type === 'dm' ? '\nYou are now in your PRIVATE chat with ' + settings.userName + '. Messages here are private messages and you can read them. Anything you write here is your private message to them.' : '\nYou are now in a group chat. Just write your reply: it appears here by itself, so never use post_message for this group and never write "Posted in".' + (agent.seesPrivate ? ' You also receive what ' + settings.userName + ' sends you in your private chat (shown as your memory). Never say you cannot read private messages.' : '');
    if (/program|cod|manager|level|design/i.test(agent.role || '')) s += codeMemory();
    if (chat.type === 'group') s += '\nWrite only your own words. Never write a line for ' + (settings.userName || 'SK') + ' or another AI, and never start with a name and a colon.';
    s += '\nHow to work: do the task asked, directly. Do not add small talk or invent a character. If something is unclear, ask one short question. If you do not know, say so. For code, give complete working code.';
    if ((settings.knowledge || []).length) s += '\n\nThings the user has taught all AIs:\n- ' + settings.knowledge.join('\n- ');
    if (chat.rules) s += '\n\nGroup rules (everyone follows these):\n' + chat.rules;
    if (rules.length) s += '\n\nYour rules (always follow them):\n' + rules.map((r, i) => (i + 1) + '. ' + r).join('\n');
    if (agent.memory) s += '\n\nThings you remember about ' + settings.userName + ':\n' + agent.memory;
    s += contextBlock(agent, chat);
    if (webAllowed(agent)) s += '\n\nYou can look things up on the internet. To search, write exactly [[web: your search words]] and stop; to read a page, write [[open: https://address]]. You will get the results and then continue. Only do this when you really need current or specific facts. Never mention these brackets to the user.';
    const pm = agent.perms || {}; if (pm.manage && pm.manage !== 'none') { const tg = agents.filter(t => manageable(agent, t)); if (tg.length) s += '\n\nYou are allowed to manage these AIs: ' + tg.map(t => t.name + (t.disabled ? ' (currently off)' : '')).join(', ') + '. Only act when the user asks, or when an AI clearly breaks the rules. Commands (write them on their own line, the user sees a note): [[ai: disable Name]] [[ai: enable Name]]' + (pm.manage === 'edit' ? ' [[ai: rule Name: new rule]] [[ai: unrule Name: part of the rule or its number]] [[ai: persona Name: new personality]] [[ai: memory Name: fact to remember]] [[ai: clearmemory Name]] [[ai: reset Name]]' : '') + '.'; }
    if (opt && opt.voice) s += '\n\nThis is a live voice call. Speak naturally in one to three short sentences. No lists, no markdown, no emojis, no code unless asked. Everyone in the call takes a turn, so always say something short and never reply [PASS].';
    if (agent.id !== 'quick') s += '\n\nYou are a real assistant, not role play. NEVER claim you did something (created, downloaded, renamed, saved) unless the app reported it. You act ONLY by writing these tags: <act type="list_files"/> <act type="read_file" path="a.py"/> <act type="write_file" path="a.py">full file text</act> <act type="create_ai" name="Code" role="Programmer" model="qwen2.5-coder:7b">instructions</act> <act type="create_group" name="Project" members="Name1,Name2"/> <act type="download_model" model="llava:7b"/> <act type="rename_self" name="New"/>. Only overwriting an existing file waits for the user to press Confirm; other actions, including model downloads, run right away. You can install models yourself with download_model. Choose your own distinct names, never model names. A model that can see screenshots is a vision model such as llava or gemma3. If no tag can do the request, say you cannot. Plain requests count, the user never needs commands. Examples:\nUser: save me a hello script -> <act type="write_file" path="hello.py">print("hello")</act>\nUser: create a new ai for homework -> <act type="create_ai" name="Tutor" role="Tutor">Explain homework step by step.</act>\nUser: what files do we have -> <act type="list_files"/>';
    return s + '\n\nCurrent date and time: ' + new Date().toLocaleString() + '.';
  }
  function historyFor(agent, chat, budget) {
    const out = []; let used = 0;
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const m = chat.messages[i]; if (m.role === 'system' || m.streaming || (m.role === 'agent' && /^Posted in "/.test(m.text))) continue; let role, content;
      if (m.role === 'user') { role = 'user'; content = chat.type === 'group' ? settings.userName + ': ' + m.text : m.text; }
      else if (m.agentId === agent.id) { role = 'assistant'; content = m.text + (m.actions || []).map(x => '\n(app: ' + x.type + ' ' + x.status + (x.result ? ', ' + x.result : '') + ')').join(''); }
      else { role = 'user'; content = m.name + ': ' + m.text; }
      used += content.length; if (used > (budget || 7000) && out.length) break; out.unshift({ role, content, images: m.images });
    }
    // chat models need the conversation to start with the human; merge consecutive same-role lines for strict servers
    const merged = []; out.forEach(m => { const l = merged[merged.length - 1]; if (l && l.role === m.role && !(m.images && m.images.length) && !(l.images && l.images.length)) l.content += '\n' + m.content; else merged.push(m); });
    while (merged.length && merged[0].role === 'assistant') merged.shift();
    const other = Object.values(chats).filter(c => c.id !== chat.id && !c.temp && c.members.some(v => v.agentId === agent.id) && (chat.type === 'dm' ? c.type === 'group' && c.shareToDMs !== false && agent.seesGroups !== false : c.type === 'dm' && agent.seesPrivate));
    const notes = other.map(c => (c.type === 'group' ? 'Group "' + c.title + '"' : 'Your private chat with ' + settings.userName) + ':\n' + c.messages.filter(v => v.role !== 'system' && v.text).slice(-10).map(v => (v.role === 'user' ? settings.userName : v.name) + ': ' + v.text.slice(0, 400)).join('\n')).join('\n\n').slice(-3500);
    const last = merged[merged.length - 1];
    if (notes && last && last.role === 'user') last.content = '[Your memory of your other chat. These messages really happened.\n' + notes + '\nEnd of memory.]\n\n' + last.content;
    return merged;
  }

  // ---------- one AI speaks ----------
  const runs = {};
  const PROTOCOLS = ['Answer in one to three short sentences unless writing code or a file', 'Do the task instead of talking about it', 'Only an app result proves something happened', 'If you cannot, say so once', 'Reply only to who is addressed', 'When given a project: save project.md, then tasks.md with one task per AI, then tell each AI its task with @Name', 'When asked for progress: read the files first', 'Never ask more than one question', 'Stop when told', 'Disagree when something is wrong and give a better option'];
  // instant commands: the app does these itself, so no model and no waiting
  function command(c, text) {
    const m = text.match(/^\/(again|star|stars|diff|changelog|stats|bug|bugs|ask|second|continue|focus|meeting|debate|recap|restore|find|review|doctor|report|backup|playtest|auto|save|undo|export|godot|check|run|edit|help|status|team|tasks|task|done|assign|work|all|brief|clear)\b\s*([\s\S]*)$/i); if (!m) return false;
    const cmd = m[1].toLowerCase(), rest = m[2].trim();
    const say = t => { const n = addMsg(c, { id: uid('m'), role: 'system', text: t, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); saveChat(c); };
    const read = n => { try { return fs.readFileSync(safeFile(n), 'utf8'); } catch { return ''; } }, write = (n, v) => fs.writeFileSync(safeFile(n), v);
    const lines = () => read('tasks.md').split('\n').filter(l => l.startsWith('- ['));
    const show = () => lines().map((l, i) => (i + 1) + '. ' + l.slice(2)).join('\n') || 'No tasks yet. Use /task or /assign.';
    const ask = t => runChat(c, { type: 'user', text: t }).catch(() => {});
    const on = agents.filter(a => !a.disabled && c.members.some(v => v.agentId === a.id));
    const mine = () => c.messages.filter(v => v.role === 'user' && !v.text.startsWith('/')), replies = () => c.messages.filter(v => v.role === 'agent' && v.text);
    const coder = () => agents.find(a => !a.disabled && /program|cod/i.test(a.role)) || agentById(settings.managerId);
    const run = (a, sys, q) => oneShot(c, a, sys, q).then(t => sayAs(c, a, t)).catch(e => say(e.message));
    if (cmd === 'again') { const l = mine().pop(); if (l) ask(l.text); else say('There is nothing to repeat yet.'); }
    else if (cmd === 'continue') { if (replies().length) ask('Continue exactly where your last reply stopped. Do not repeat it.'); else say('There is nothing to continue.'); }
    else if (cmd === 'star') { const l = replies().pop(); if (!l) say('There is no reply to star.'); else { fs.appendFileSync(safeFile('starred.md'), l.name + ': ' + l.text.replace(/\n/g, ' ') + '\n'); say('Starred ' + l.name + '\u2019s last reply.'); } }
    else if (cmd === 'stars') say(read('starred.md') || 'Nothing starred yet.');
    else if (cmd === 'bug') { if (!rest) say('Describe the bug after /bug.'); else { write('bugs.md', read('bugs.md') + '- ' + rest + '\n'); write('tasks.md', read('tasks.md') + '- [ ] Bug: ' + rest + '\n'); say('Bug logged and added to the board.'); } }
    else if (cmd === 'bugs') say(read('bugs.md') || 'No bugs logged.');
    else if (cmd === 'diff') { const h = path.join(DIR, 'history'); let l = []; try { l = fs.readdirSync(h).filter(n => n.startsWith(encodeURIComponent(rest) + '~')).sort(); } catch {} if (!rest || !l.length) say('No older version to compare. Use /diff followed by the file name.'); else { const a = fs.readFileSync(path.join(h, l[l.length - 1]), 'utf8').split('\n'), b = read(rest).split('\n'); say([...a.filter(x => x.trim() && !b.includes(x)).map(x => '\u2212 ' + x), ...b.filter(x => x.trim() && !a.includes(x)).map(x => '+ ' + x)].slice(0, 40).join('\n') || 'No line changes.'); } }
    else if (cmd === 'changelog') { const done = lines().filter(l => l.startsWith('- [x]')).map(l => '- ' + l.slice(6)); if (!done.length) say('No finished tasks yet.'); else { fs.appendFileSync(safeFile('CHANGELOG.md'), '\n## ' + new Date().toLocaleDateString() + '\n' + done.join('\n') + '\n'); say('Added ' + done.length + ' finished tasks to CHANGELOG.md.'); } }
    else if (cmd === 'stats') { const all = Object.values(chats).flatMap(v => v.messages); say(agents.map(a => a.name + ': ' + all.filter(m => m.agentId === a.id).length + ' replies').join('\n') + '\nTasks done: ' + lines().filter(l => l.startsWith('- [x]')).length + '/' + lines().length); }
    else if (cmd === 'ask') { const a = agents.slice().sort((x, y) => y.name.length - x.name.length).find(v => (rest.toLowerCase() + ' ').startsWith(v.name.toLowerCase() + ' ')), q = a ? rest.slice(a.name.length).trim() : ''; if (!q) say('Use: /ask Name your question'); else if (a.disabled) say(a.name + ' is off.'); else run(a, 'Answer briefly. ', q); }
    else if (cmd === 'second') { const l = replies().pop(), a = l && agents.find(v => !v.disabled && v.id !== l.agentId); if (!a) say('A second opinion needs a reply and another AI.'); else run(a, 'Check this answer. Say what is wrong or missing in up to three sentences. ', 'Question: ' + ((mine().pop() || {}).text || '') + '\nAnswer by ' + l.name + ': ' + l.text); }
    else if (cmd === 'focus') { const n = Math.min(180, Math.max(1, +rest || 25)); say('Focus timer started: ' + n + ' minutes.'); setTimeout(() => { if (chats[c.id]) say('\u23F0 Focus time is up. Take a break.'); }, n * 60000); }
    else if (cmd === 'meeting' || cmd === 'debate' || cmd === 'recap') { if (talk) say('One is already running. Say stop first.'); else if (cmd !== 'recap' && !rest) say('Add a topic after /' + cmd + '.'); else session(c, cmd, rest); }
    else if (cmd === 'restore') say(rest ? restoreFile(rest) : 'Use /restore followed by the file name.');
    else if (cmd === 'find') { const q = rest.toLowerCase(), hits = q ? Object.values(chats).filter(v => !v.temp).flatMap(v => v.messages.filter(m => m.role !== 'system' && !m.text.startsWith('/') && m.text.toLowerCase().includes(q)).map(m => v.title + ' \u00B7 ' + (m.name || settings.userName) + ': ' + m.text.slice(0, 120))).slice(-15) : []; say(hits.join('\n') || 'Nothing found.'); }
    else if (cmd === 'review') review(c).catch(e => say('Review failed: ' + e.message));
    else if (cmd === 'doctor') doctor().then(say).catch(e => say('Doctor failed: ' + e.message));
    else if (cmd === 'report') report(c).then(say).catch(e => say('Report failed: ' + e.message));
    else if (cmd === 'backup') { try { say(backupGame()); } catch (e) { say('Backup failed: ' + e.message); } }
    else if (cmd === 'playtest') { say('Playtesting\u2026'); playtest((bad, text) => { say(text); if (bad && !auto) autopilot(c, 'Fix these errors from playtesting the game:\n' + bad.slice(0, 1500)); }); }
    else if (cmd === 'auto') { const g = rest; if (auto) say('Autopilot is already running. Say stop first.'); else if (!g) say('Use: /auto followed by what you want built.'); else { say('Autopilot started. Say "stop" to end it.'); autopilot(c, g); } }
    else if (cmd === 'save') say(snapshot() ? 'Restore point saved.' : 'There is no game yet.');
    else if (cmd === 'undo') say(auto ? 'Say stop first.' : undoGame());
    else if (cmd === 'export') { say('Exporting\u2026'); exportGame(say); }
    else if (cmd === 'godot') { const p = rest.replace(/^"|"$/g, ''); if (p) { if (!/godot[^\\/]*\.exe$/i.test(p) || !fs.existsSync(p)) say('That is not a Godot .exe I can find.'); else { settings.godot = p; saveSettings(); say('Godot set.'); } } else say(godot() ? 'Using ' + godot() : 'Not found. Type /godot followed by the full path to the Godot .exe.'); }
    else if (cmd === 'check') say(checkGame());
    else if (cmd === 'run' || cmd === 'edit') { try { say(doAction({ type: cmd + '_game', args: {} }, {})); } catch (e) { say(e.message); } }
    else if (cmd === 'help') say('/review  /doctor  /report  /backup  /playtest  /auto <goal>  /save  /undo  /export  /godot  /check  /run  /edit  /status  /team  /tasks  /task <text>  /done <number>  /assign <name> <task>  /work  /all <question>  /brief <project>  /clear');
    else if (cmd === 'team') say(agents.map(a => a.name + ' (' + (a.role || 'no role') + ', ' + (a.model || 'default') + (a.disabled ? ', off' : '') + ')').join('\n'));
    else if (cmd === 'status') say('AIs on: ' + agents.filter(a => !a.disabled).length + '/' + agents.length + '\nOpen tasks: ' + lines().filter(l => l.startsWith('- [ ]')).length + '\nFiles: ' + (fs.readdirSync(safeFile('.'), { recursive: true }).join(', ') || 'none'));
    else if (cmd === 'tasks') say(show());
    else if (cmd === 'task' && rest) { write('tasks.md', read('tasks.md') + '- [ ] ' + rest + '\n'); say(show()); }
    else if (cmd === 'done') { const l = lines(), i = +rest - 1; if (l[i]) write('tasks.md', read('tasks.md').replace(l[i], l[i].replace('[ ]', '[x]'))); say(show()); }
    else if (cmd === 'brief' && rest) { write('project.md', rest + '\n'); settings.knowledge = (settings.knowledge || []).filter(k => !k.startsWith('Project: ')).concat('Project: ' + rest.slice(0, 500)); saveSettings(); say('Project saved. Every AI knows it now.'); }
    else if (cmd === 'assign') { const r = rest.replace(/^@/, ''), a = agents.slice().sort((x, y) => y.name.length - x.name.length).find(v => (r.toLowerCase() + ' ').startsWith(v.name.toLowerCase() + ' ')), task = a ? r.slice(a.name.length).trim() : '';
      if (!a || !task) say('Use: /assign Name what to do'); else { write('tasks.md', read('tasks.md') + '- [ ] ' + a.name + ': ' + task + '\n'); say('Assigned to ' + a.name + '.'); if (on.includes(a)) ask('@' + a.name + ' do this now and save it with write_file: ' + task); } }
    else if (cmd === 'work') { const open = lines().filter(l => l.startsWith('- [ ]')), who = on.filter(a => open.some(l => l.includes(a.name + ':'))); if (!who.length) say('No open tasks for anyone in this chat. Use /assign first.'); else ask(who.map(a => '@' + a.name).join(' ') + ' do your open task now and save it with write_file.\n' + open.join('\n')); }
    else if (cmd === 'all' && rest) ask(on.map(a => '@' + a.name).join(' ') + ' ' + rest);
    else if (cmd === 'clear') { c.messages = []; saveChat(c); emit('chat-reload', { id: c.id }); }
    else say('That command needs more after it. Type /help.');
    return true;
  }
  // who is being talked to: names (even slightly misheard), "everyone", or whoever you were just talking to
  const near = (a, b) => { if (a === b) return true; if (b.length < 3 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false; let i = 0; while (a[i] === b[i]) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i); };
  function addressed(text, members, chat) {
    let t = String(text).toLowerCase(); const skip = members.filter(m => new RegExp('\\bnot (talking to |asking )?(you,? )?' + m.name.toLowerCase().replace(/\W/g, '\\$&') + '\\b').test(t));
    if (/\b(everyone|everybody|all of you|you guys|both of you|team)\b/.test(t)) return { named: true, list: members.filter(m => !skip.includes(m)) };
    const words = t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean), at = m => { const n = m.name.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' '); for (let i = 0; i < words.length; i++) if (n.every((p, k) => words[i + k] === p) || (n.length === 1 && i < 3 && near(words[i] || '', n[0]))) return i; return -1; };
    let hit = members.filter(m => !skip.includes(m)).map(m => [at(m), m]).filter(v => v[0] >= 0).sort((a, b) => a[0] - b[0]);
    if (hit.length && hit[0][0] < 3) hit = hit.filter(v => v[0] < 4);
    if (hit.length > 1 && /^(tell|ask|have|make|get)$/.test(words[hit[0][0] + 1] || "")) hit = hit.slice(0, 1);
    if (hit.length) { chat.lastTo = hit.map(v => v[1].id); return { named: true, list: hit.map(v => v[1]) }; }
    const last = members.filter(m => (chat.lastTo || []).includes(m.id) && !skip.includes(m));
    return { named: false, list: last.length ? last : members.filter(m => m.id === settings.managerId) };
  }
  // real assets from text: pixel art (one letter = one pixel) and chiptune sound effects
  const PAL = { k: [20, 16, 24], w: [244, 244, 244], e: [128, 128, 140], r: [204, 52, 68], o: [232, 130, 40], y: [248, 208, 72], g: [96, 180, 72], d: [40, 104, 56], b: [64, 120, 216], c: [112, 208, 232], p: [144, 80, 184], n: [128, 84, 48], s: [240, 188, 144] };
  function pngFrom(text) {
    const rows = String(text).split('\n').map(r => r.trim()).filter(Boolean).slice(0, 64); const w = Math.min(64, Math.max(0, ...rows.map(r => r.length))), h = rows.length;
    if (w < 4 || h < 4) throw new Error('A sprite needs at least 4 rows of 4 letters.');
    const raw = Buffer.alloc((w * 4 + 1) * h); rows.forEach((r, y) => { for (let x = 0; x < w; x++) { const col = PAL[r[x]]; if (col) raw.set([...col, 255], y * (w * 4 + 1) + 1 + x * 4); } });
    const crc = b => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (t, d) => { const body = Buffer.concat([Buffer.from(t), d]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(d.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out; };
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', require('zlib').deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  }
  const SFX = { coin: [[988, .07], [1319, .25]], jump: [[300, .05], [450, .05], [600, .08]], hit: [[160, .05], [90, .12]], sword: [[900, .03], [500, .03], [250, .05]], heal: [[523, .09], [659, .09], [784, .18]], door: [[120, .1], [160, .1], [200, .15]], secret: [[784, .1], [740, .1], [622, .1], [440, .1], [415, .1], [659, .1], [831, .1], [1047, .3]] };
  function wavFrom(kind) {
    const notes = SFX[kind] || SFX.coin, rate = 22050, pcm = [];
    for (const [hz, sec] of notes) { const n = Math.floor(rate * sec); for (let i = 0; i < n; i++) pcm.push((Math.floor(2 * hz * i / rate) % 2 ? -1 : 1) * 6000 * Math.min(1, (n - i) / (n * .3))); }
    const b = Buffer.alloc(44 + pcm.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40); pcm.forEach((v, i) => b.writeInt16LE(Math.round(v), 44 + i * 2)); return b;
  }
  // run the game without a window for a few seconds and collect crashes
  function playtest(done) {
    const exe = godot(), d = GAME(); if (!exe || !fs.existsSync(path.join(d, 'project.godot'))) return done(null, 'I need Godot (/godot) and a game project first.');
    const run = a => cp.execFile(exe, ['--headless', '--path', d, ...a], { timeout: 60000, windowsHide: true, maxBuffer: 8e6 }, (e, so, se) => { const bad = (String(se) + String(so)).split('\n').filter(l => /SCRIPT ERROR|Parse Error|ERROR:|at: /.test(l)).slice(0, 12).join('\n'); done(bad, bad ? 'Playtest found problems:\n' + bad : e ? 'The playtest could not finish.' : 'Playtest ran 5 seconds with no errors. Controls and fun still need you.'); });
    cp.execFile(exe, ['--headless', '--path', d, '--import'], { timeout: 90000, windowsHide: true }, () => run(['--quit-after', '300']));
  }
  // one look at everything that has to work
  async function doctor() {
    const out = [], ok = (good, text) => out.push((good ? '\u2705 ' : '\u274C ') + text);
    let have = null; try { const o = provider('ollama'); if (o) have = (await listModels(o)).map(v => v.model); } catch {}
    ok(have && have.length, have ? (have.length ? 'Ollama is running. Models: ' + have.join(', ') : 'Ollama is running but has no models.') : 'Ollama is not answering. Start Ollama.');
    if (have) for (const a of agents) if (a.model && a.provider === 'ollama' && !have.includes(a.model)) ok(false, a.name + ' uses ' + a.model + ', which is not installed. Tell Monday to download it.');
    ok(true, 'Internet switch is ' + (settings.internet ? 'on.' : 'off (downloads are blocked).'));
    ok(godot(), godot() ? 'Godot found: ' + godot() : 'Godot not found. Type /godot and the full path to it.');
    const game = fs.existsSync(path.join(GAME(), 'project.godot')); ok(game, game ? 'Game project exists.' : 'No game project. Say "make a new game".');
    if (game && godot()) { const c = checkGame(); ok(!/^Script errors|could not/.test(c), c.slice(0, 600)); }
    ok(whExe(), whExe() ? 'Whisper voice is installed.' : 'Whisper voice is not installed. Turn internet on and speak in a call.');
    return out.join('\n');
  }
  // everything useful for getting help, in one file
  async function report(c) {
    const failed = Object.values(chats).flatMap(ch => ch.messages.flatMap(m => (m.actions || []).filter(x => x.status === 'failed').map(x => m.name + ' ' + x.type + ': ' + x.result))).slice(-15);
    const text = 'SKAI ' + VERSION + ' report\n\n' + await doctor() + '\n\nFailed actions:\n' + (failed.join('\n') || 'none') + '\n\nLast messages in this chat:\n' + c.messages.slice(-12).map(m => (m.name || m.role) + ': ' + String(m.text).slice(0, 300)).join('\n');
    fs.writeFileSync(safeFile('report.txt'), text); return 'Saved report.txt. Open \uD83D\uDCC4 Files, check it for anything private, then copy it.';
  }
  function backupGame() { if (!fs.existsSync(GAME())) return 'There is no game yet.'; const desk = path.join(os.homedir(), 'Desktop'), to = path.join(fs.existsSync(desk) ? desk : os.homedir(), 'SKdevGame-backup-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')); fs.cpSync(GAME(), to, { recursive: true, filter: noCache }); return 'Game copied to ' + to; }
  // restore points for the game
  const GSNAP = () => path.join(DIR, 'snapshots'), GAME = () => safeFile('game'), noCache = src => !/[\\/]\.godot([\\/]|$)/.test(src);
  function snapshot() { if (!fs.existsSync(GAME())) return null; let n = Date.now(); while (fs.existsSync(path.join(GSNAP(), String(n)))) n++; fs.cpSync(GAME(), path.join(GSNAP(), String(n)), { recursive: true, filter: noCache }); const all = fs.readdirSync(GSNAP()).sort(); all.slice(0, -20).forEach(o => fs.rmSync(path.join(GSNAP(), o), { recursive: true, force: true })); return String(n); }
  function undoGame() { let l = []; try { l = fs.readdirSync(GSNAP()).sort(); } catch {} if (!l.length) return 'There is no restore point yet.'; const last = path.join(GSNAP(), l[l.length - 1]); fs.rmSync(GAME(), { recursive: true, force: true }); fs.cpSync(last, GAME(), { recursive: true }); fs.rmSync(last, { recursive: true, force: true }); return 'Game restored to the last restore point. ' + (l.length - 1) + ' older ones left.'; }
  function exportGame(done) {
    const exe = godot(), d = GAME(); if (!exe || !fs.existsSync(path.join(d, 'project.godot'))) return done('I need Godot (/godot) and a game project first.');
    const cfg = path.join(d, 'export_presets.cfg'); if (!fs.existsSync(cfg)) fs.writeFileSync(cfg, '[preset.0]\n\nname="Windows Desktop"\nplatform="Windows Desktop"\nrunnable=true\nexport_filter="all_resources"\ninclude_filter="levels/*.txt"\nexport_path=""\n\n[preset.0.options]\n\nbinary_format/embed_pck=true\n');
    const out = safeFile('build/SKdevGame.exe'); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.rmSync(out, { force: true });
    cp.execFile(exe, ['--headless', '--path', d, '--export-release', 'Windows Desktop', out], { timeout: 180000, windowsHide: true, maxBuffer: 8e6 }, (e, so, se) => done(fs.existsSync(out) ? 'Your game is here: ' + out : 'Export failed. If it mentions templates, open /edit, then Editor > Manage Export Templates > Download. Godot said: ' + String(se || so || (e && e.message) || '').split('\n').filter(l => /error|template/i.test(l)).slice(0, 4).join(' ').slice(0, 500)));
  }
  // autopilot: the manager splits a goal into tasks and each AI does its own, with error checking
  let auto = null;
  const gameSource = () => { try { return fs.readdirSync(GAME(), { recursive: true }).filter(n => /\.(gd|tscn|godot)$/i.test(n) && !/^\.godot/.test(n)).map(n => '--- game/' + n.replace(/\\/g, '/') + ' ---\n' + fs.readFileSync(path.join(GAME(), n), 'utf8')).join('\n').slice(0, 7000); } catch { return ''; } };
  async function autopilot(c, goal) {
    const me = auto = { stop: false }, boss = agentById(settings.managerId);
    const post = (a, t) => { const n = addMsg(c, { id: uid('m'), role: 'agent', agentId: a.id, name: a.name, text: t, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); emit('chat', chatMeta(c)); saveChat(c); };
    const think = async (a, messages) => { const { p, model } = modelFor(a); if (!p || !model) throw new Error('No model is available for ' + a.name + '. Start Ollama and pick a model.'); emit('status', { chatId: c.id, agentId: a.id, text: a.name + ' is working\u2026' }); try { return String(await chatOnce(p, model, messages, { temperature: 0.4, maxTokens: 3000 })).replace(/<think>[\s\S]*?<\/think>/gi, ''); } finally { emit('status', { chatId: c.id, agentId: a.id, text: '' }); } };
    try {
      try { if (!fs.existsSync(path.join(GAME(), 'project.godot'))) doAction({ type: 'new_game', args: {} }, boss); } catch {}
      const team = agents.filter(a => !a.disabled && can(a, 'write_file'));
      const raw = await think(boss, [{ role: 'system', content: 'Split the goal into 2 to 6 small tasks for a Godot 4 game. AIs: ' + team.map(a => a.name + ' (' + a.role + ')').join(', ') + '. Answer with ONLY a JSON array: [{"ai":"name","task":"one concrete task naming the file to write"}]' }, { role: 'user', content: goal }]);
      let tasks = []; try { tasks = JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1)).filter(t => t && t.task).slice(0, 6); } catch {}
      if (!tasks.length) return post(boss, 'I could not make a task list. Try a simpler goal or a stronger model.');
      post(boss, 'Plan:\n' + tasks.map((t, i) => (i + 1) + '. ' + t.ai + ': ' + t.task).join('\n'));
      for (let i = 0; i < tasks.length && !me.stop; i++) {
        const t = tasks[i], a = team.find(v => v.name.toLowerCase() === String(t.ai).toLowerCase()) || boss; snapshot();
        let ask = 'Goal: ' + goal + '\nYour task: ' + t.task + '\nReply with complete files using <act type="write_file" path="game/name.gd">full text</act>. Make any art with make_sprite and sounds with make_sound. Current game files:\n' + gameSource(), note = '';
        for (let round = 0; round < 4 && !me.stop; round++) {
          const out = await think(a, [{ role: 'system', content: systemFor(a, c, {}) }, { role: 'user', content: ask }]); if (me.stop) break;
          const writes = parseActs(out).filter(x => /^(write_file|make_sprite|make_sound)$/.test(x.type)), saved = [];
          for (const x of writes) { try { doAction(x, a); saved.push(x.args.path); } catch (e) { note = e.message; } }
          if (!saved.length) { post(a, 'Task ' + (i + 1) + ': I did not produce a file. ' + note); break; }
          const check = checkGame(); post(a, 'Task ' + (i + 1) + ': saved ' + saved.join(', ') + '. ' + check);
          if (!/^Script errors/.test(check)) break; ask = 'Fix these errors and send the whole corrected files with write_file tags.\n' + check + '\n' + gameSource();
        }
      }
      if (!me.stop && godot()) { const bad = await new Promise(res => playtest(b => res(b))); if (bad && !me.stop) { const fixer = team.find(v => /program|cod/i.test(v.role)) || boss; post(fixer, 'The playtest found errors. Fixing them.'); snapshot();
        const out = await think(fixer, [{ role: 'system', content: systemFor(fixer, c, {}) }, { role: 'user', content: 'Fix these errors and send whole corrected files with write_file tags.\n' + bad + '\n' + gameSource() }]); if (!me.stop) for (const x of parseActs(out).filter(v => v.type === 'write_file')) { try { doAction(x, fixer); } catch {} } post(fixer, checkGame()); } }
      if (boss) post(boss, me.stop ? 'Autopilot stopped.' : 'Autopilot finished, sir. Type /run to play it, or /undo to take back the last task.');
    } catch (e) { if (boss) post(boss, 'Autopilot hit a problem: ' + String(e.message).slice(0, 200)); } finally { if (auto === me) auto = null; }
  }
  async function review(c) {
    const who = agents.find(a => !a.disabled && /review|program|cod/i.test(a.role)) || agentById(settings.managerId), src = gameSource(); const post = t => { const n = addMsg(c, { id: uid('m'), role: 'agent', agentId: who.id, name: who.name, text: t, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); saveChat(c); };
    if (!src) return post('There is no game code to review yet.'); const { p, model } = modelFor(who); if (!p || !model) return post('No model is available. Start Ollama.');
    emit('status', { chatId: c.id, agentId: who.id, text: who.name + ' is reviewing\u2026' });
    try { post(String(await chatOnce(p, model, [{ role: 'system', content: 'You review Godot 4 code. List up to 5 real problems, each with the file name and the fix. No praise. If you find none, say so.' }, { role: 'user', content: src }], { temperature: 0.2, maxTokens: 900 })).replace(/<think>[\s\S]*?<\/think>/gi, '').trim()); } finally { emit('status', { chatId: c.id, agentId: who.id, text: '' }); }
  }
  const isQuiet = t => { t = String(t).toLowerCase().replace(/[^a-z ]/g, ' ').trim(); return t.split(/\s+/).length <= 6 && /\b(stop|shut ?up|be quiet|quiet|silence)\b/.test(t) && !/\b(dont|don t|do not|never|the game|using|saying|making|adding)\b/.test(t); };
  const wantsDM = t => /\b(dm|pm|private(ly)? message|message)\s+me\b|\bsend me a (dm|private message)\b/i.test(t) && !/^\s*(why|did|how|what)\b|\b(don'?t|do not|never|when|whenever|if|after|before|once)\b/i.test(t);
  const wantsPost = t => !/^\s*(did|do|does|have|what|why|how|can you see)\b|\b(don'?t|do not|never|give me|tell me|show me|send me)\b/i.test(t) && (/\b(send|post|say|type|talk|write|share|announce|give|put)\b.{0,80}\b(in|to|on)\s+(the\s+|our\s+)?([\w-]+\s+){0,3}(gc|group ?chat|group)\b/i.test(t) || /\b(tell|announce to)\s+(them|the team|the group|the gc|everyone|the others)\b/i.test(t) || /\b(in|to)\s+(the\s+)?(gc|group ?chat)\b.{0,30}\b(send|post|say|type|write|tell)\b/i.test(t));
  const sayAs = (c, a, t) => { const n = addMsg(c, { id: uid('m'), role: 'agent', agentId: a.id, name: a.name, text: t, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); emit('chat', chatMeta(c)); saveChat(c); };
  const oneShot = async (c, a, sys, user) => { const { p, model } = modelFor(a); if (!p || !model) throw new Error('No model is available. Start Ollama.'); emit('status', { chatId: c.id, agentId: a.id, text: a.name + ' is thinking\u2026' }); try { return String(await chatOnce(p, model, [{ role: 'system', content: 'You are ' + a.name + ', ' + (a.role || 'AI') + '. ' + sys + (settings.knowledge || []).join(' ') }, { role: 'user', content: user }], { temperature: 0.6, maxTokens: 700 })).replace(/<think>[\s\S]*?<\/think>|<act[\s\S]*/gi, '').trim(); } finally { emit('status', { chatId: c.id, agentId: a.id, text: '' }); } };
  let talk = null;
  // meeting, debate and recap share one runner: each speaker sees what was said before
  async function session(c, kind, topic) {
    const me = talk = { stop: false }, boss = agentById(settings.managerId), in_ = agents.filter(a => !a.disabled && a !== boss && (c.type === 'dm' || c.members.some(v => v.agentId === a.id)));
    try {
      if (kind === 'recap') { const log = c.messages.filter(v => v.role !== 'system').slice(-40).map(v => (v.name || settings.userName) + ': ' + v.text.slice(0, 300)).join('\n'); const out = await oneShot(c, boss, 'List the decisions and open tasks from this chat in short lines. Only what was actually said. ', log); fs.appendFileSync(safeFile('memory.md'), '\n## ' + new Date().toLocaleDateString() + '\n' + out + '\n'); return sayAs(c, boss, out + '\n\nSaved to memory.md.'); }
      const who = (kind === 'debate' ? in_.slice(0, 2) : in_.slice(0, 5)); if (who.length < (kind === 'debate' ? 2 : 1)) return sayAs(c, boss, kind === 'debate' ? 'A debate needs two other AIs.' : 'There is nobody else to meet with.');
      let log = ''; const turns = kind === 'debate' ? [who[0], who[1], who[0], who[1]] : who;
      for (const [i, a] of turns.entries()) { if (me.stop) return; const side = kind === 'debate' ? (i % 2 ? 'Argue against. ' : 'Argue for. ') : 'Give one concrete idea from your role. '; const out = await oneShot(c, a, side + 'Two or three sentences. Do not repeat others. ', 'Topic: ' + topic + '\nSo far:\n' + log); if (me.stop) return; log += a.name + ': ' + out + '\n'; sayAs(c, a, out); }
      if (me.stop) return; const end = await oneShot(c, boss, 'Decide. Give the decision and next steps in a few short lines. ', 'Topic: ' + topic + '\n' + log); fs.appendFileSync(safeFile('minutes.md'), '\n## ' + topic + '\n' + log + 'Decision: ' + end + '\n'); sayAs(c, boss, end);
    } catch (e) { if (boss) sayAs(c, boss, String(e.message).slice(0, 200)); } finally { if (talk === me) talk = null; }
  }
  function restoreFile(name) { const h = path.join(DIR, 'history'); let l = []; try { l = fs.readdirSync(h).filter(n => n.startsWith(encodeURIComponent(name) + '~')).sort(); } catch {} if (!l.length) return 'No older version of ' + name + '.'; const last = path.join(h, l[l.length - 1]); fs.copyFileSync(last, safeFile(name)); fs.rmSync(last); return 'Restored the previous version of ' + name + '.'; }
  // a picture that really shows up: Stable Diffusion if it is running, otherwise pixel art drawn by the model
  async function makeImage(c, a, prompt) {
    let data = null, how = 'Stable Diffusion';
    try { const r = await fetch('http://127.0.0.1:7860/sdapi/v1/txt2img', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, steps: 20, width: 512, height: 512 }), signal: AbortSignal.timeout(180000) }); const j = await r.json(); if (j.images && j.images[0]) data = Buffer.from(j.images[0], 'base64'); } catch {}
    if (!data) { how = 'pixel art'; let grid = '';
      for (let i = 0; i < 3 && !grid; i++) grid = spriteRows(await oneShot(c, a, 'Output ONLY a picture made of letters: 12 lines, 12 letters each, no spaces, no words. Letters: . empty, k black, w white, r red, g green, b blue, y yellow, n brown, s skin. Example of a heart:\n............\n..rr....rr..\n.rrrr..rrrr.\n.rrrrrrrrrr.\n.rrrrrrrrrr.\n..rrrrrrrr..\n...rrrrrr...\n....rrrr....\n.....rr.....\n............\n............\n............\n', 'Draw: ' + prompt));
      if (!grid) throw new Error(a.name + '\u2019s model could not draw it after 3 tries. Give ' + a.name + ' a stronger model (qwen2.5:7b), or use SKPad.'); data = pngFrom(grid); }
    fs.mkdirSync(safeFile('images'), { recursive: true }); const name = 'images/img-' + Date.now() + '.png'; fs.writeFileSync(safeFile(name), data);
    const n = addMsg(c, { id: uid('m'), role: 'agent', agentId: a.id, name: a.name, text: 'Here is your picture (' + how + ').', actions: [{ id: uid('x'), type: 'make_image', args: { path: name }, body: '', status: 'done', result: 'Saved ' + name }], t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); emit('chat', chatMeta(c)); saveChat(c);
  }
  // code written in a reply is kept as a project file, so it is not lost when the chat scrolls on
  function keepCode(agent, text) {
    const out = [], ext = { gdscript: 'gd', gd: 'gd', python: 'py', javascript: 'js', js: 'js', csharp: 'cs', cpp: 'cpp', json: 'json', html: 'html' };
    for (const m of String(text).matchAll(/```(\w*)[^\n]*\n([\s\S]*?)```/g)) { if (m[2].split('\n').length < 4) continue; const named = (m[2].split('\n')[0] + ' ' + text.slice(Math.max(0, m.index - 80), m.index)).match(/[\w][\w\-\/]*\.(gd|tscn|py|js|cs|cpp|json|html|md)\b/i); const p = named ? named[0] : 'code/' + agent.name.replace(/\W/g, '') + '-' + Date.now() + out.length + '.' + (ext[m[1].toLowerCase()] || 'txt');
      const x = { id: uid('x'), type: 'write_file', args: { path: p }, body: m[2], status: 'waiting' }; try { if (!fs.existsSync(safeFile(p))) { x.result = doAction(x, agent); x.status = 'done'; } out.push(x); } catch {} }
    return out;
  }
  const codeMemory = () => { try { const files = fs.readdirSync(safeFile('.'), { recursive: true }).filter(n => /\.(gd|tscn|py|js|cs|cpp|md)$/i.test(n) && !/\.godot[\\/]/.test(n)).map(n => ({ n, t: fs.statSync(safeFile(n)).mtimeMs })).sort((a, b) => b.t - a.t); let body = ''; for (const f of files) { if (body.length > 3500) break; body += '\n--- ' + f.n + ' ---\n' + fs.readFileSync(safeFile(f.n), 'utf8').slice(0, 1500); } return files.length ? '\nProject files (your saved memory of the code): ' + files.slice(0, 30).map(f => f.n).join(', ') + body : ''; } catch { return ''; } };
  // models write grids with spaces, capitals, bullets or code fences: tidy those up before judging them
  function spriteRows(t) {
    const rows = String(t).toLowerCase().split('\n').map(l => l.replace(/^\s*(\d+[.:)]|[-*>])\s+/, '').replace(/[\s|`,"']/g, '').replace(/[_\-]/g, '.')).filter(l => l.length >= 4 && /^[.kweroygdbcpns]+$/.test(l)).slice(0, 32);
    const w = Math.max(0, ...rows.map(r => r.length)); return rows.length >= 4 ? rows.map(r => r.padEnd(w, '.').slice(0, 32)).join('\n') : '';
  }
  // an AI only gets to speak for itself
  function ownWords(text, agent) {
    const names = agents.filter(a => a.id !== agent.id).map(a => a.name).concat(settings.userName || 'SK', 'SK', 'Sir', 'User');
    const esc = n => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), other = new RegExp('^\\s*\\**(' + names.map(esc).join('|') + ')\\**\\s*:\\s*', 'i'), own = new RegExp('^\\s*\\**' + esc(agent.name) + '\\**\\s*:\\s*', 'i');
    const lines = String(text).replace(other, '').split('\n'), keep = [];
    for (let i = 0; i < lines.length; i++) { if (i && other.test(lines[i])) break; keep.push(lines[i].replace(own, '')); }
    return keep.join('\n').replace(/\[\s*$/, '').trim();
  }
  function protocol(c, text) {
    if (command(c, text)) return true;
    text = text.replace(/^\s*@?(?:monday\s+)?pshut\b.*/i, 'protocol shutdown').replace(/^\s*p[ -]?safe?\b.*/i, 'protocol safety').replace(/^\s*p[ -]?res(ume)?\b.*/i, 'protocol resume');
    const t = text.toLowerCase(), pm = t.match(/\bproto?c[oa]l\s+(shut ?down|safety|resume)\b/), quiet = isQuiet(t);
    if (!pm && !quiet) return false;
    if (auto) auto.stop = true;
    if (talk) talk.stop = true;
    for (const id of Object.keys(runs)) stopChat(id);
    for (const ch of Object.values(chats)) if (ch.autoTalk && ch.autoTalk.on) { ch.autoTalk.on = false; saveChat(ch); }
    let say = 'All AIs stopped talking.';
    if (pm) { const k = pm[1].replace(' ', ''); for (const a of agents) a.disabled = k === 'shutdown' || (k === 'safety' && a.id !== settings.managerId); saveAgents(); emit('agents', { agents });
      say = k === 'shutdown' ? 'Protocol Shutdown: every AI is off. Type "protocol resume" to turn them on.' : k === 'safety' ? 'Protocol Safety: only Monday is on. Type "protocol resume" to bring the others back.' : 'Protocol Resume: all AIs are on.'; }
    const n = addMsg(c, { id: uid('m'), role: 'system', text: say, t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); saveChat(c); return true;
  }
  const modelFor = a => { const p = provider(a.provider || (settings.defaultModel || {}).provider), model = a.model || (settings.defaultModel || {}).model; return { p, model }; };
  function addMsg(chat, m) { chat.messages.push(m); chat.updated = Date.now(); return m; }
  async function speak(chat, agent, run, opt) {
    opt = opt || {}; if (agent.disabled) return null; const { p, model } = modelFor(agent);
    if (!p || !model) { const m = addMsg(chat, { id: uid('m'), role: 'system', text: 'Pick a model for ' + agent.name + (agent.id === 'quick' ? ' in Settings (default model).' : ' (AIs > ' + agent.name + ').'), t: Date.now() }); emit('msg', { chatId: chat.id, msg: m }); saveChat(chat); run.stopped = true; return null; }
    const msg = { id: uid('m'), role: 'agent', agentId: agent.id, name: agent.name, text: '', t: Date.now(), streaming: true, proactive: !!opt.proactive }; addMsg(chat, msg);
    emit('msg-start', { chatId: chat.id, msg }); emit('typing', { chatId: chat.id, agentId: agent.id, on: true });
    let messages = [{ role: 'system', content: systemFor(agent, chat, opt) }].concat(historyFor(agent, chat));
    if (opt.screen) { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') { messages[i] = Object.assign({}, messages[i], { images: (messages[i].images || []).concat([opt.screen]) }); break; } }   // the shared screen is shown to the model once and never saved
    if (opt.instruction) messages.push({ role: 'user', content: opt.instruction });
    emit('status', { chatId: chat.id, agentId: agent.id, text: agent.name + ' is thinking\u2026' });
    let raw = '', shown = 0, pend = '', last = 0, loops = 0;
    try {
      for (;;) {
        let part = '';
        for await (const c of chatStream(p, model, messages, { temperature: agent.temperature, maxTokens: agent.maxTokens }, run.abort.signal)) { if (!part) emit('status', { chatId: chat.id, agentId: agent.id, text: agent.name + ' is writing\u2026' }); part += c; raw += c; const vis = visibleOf(raw); if (vis.length > shown) { pend += vis.slice(shown); shown = vis.length; msg.text = vis; if (Date.now() - last > 40) { emit('delta', { chatId: chat.id, msgId: msg.id, text: pend }); pend = ''; last = Date.now(); } } }
        if (!part.trim() && !run.retried && !run.stopped) { run.retried = true; continue; }
        const calls = []; let m; reWeb.lastIndex = 0; while ((m = reWeb.exec(part))) calls.push({ kind: m[1].toLowerCase(), arg: m[2] });
        const reads = agent.id === 'quick' ? [] : parseActs(part).filter(isRead), web = webAllowed(agent) ? calls : [];
        if ((!web.length && !reads.length) || loops >= 4 || run.stopped) break;
        if (reads.length) emit('status', { chatId: chat.id, agentId: agent.id, text: agent.name + ' is reading project files\u2026' });
        const res = reads.map(readTool).join('') + (web.length ? await runWebTools(web, agent, chat, msg) : ''); loops++;
        messages = messages.concat([{ role: 'assistant', content: part.replace(/\[\[(?:web|open):[^\]]*\]\]/g, '').trim() || '(looking it up)' }, { role: 'user', content: '(Tool results, not from the user)\n' + res + 'Now answer using these results. Do not mention this note.' }]);
      }
    } catch (e) {
      if (run.stopped || (e && e.name === 'AbortError')) { msg.interrupted = true; } else { const sm = addMsg(chat, { id: uid('m'), role: 'system', text: '\u26A0 ' + agent.name + ': ' + friendly(e, p), t: Date.now() }); emit('msg', { chatId: chat.id, msg: sm }); run.stopped = true; run.failed = true; }
    }
    if (pend) emit('delta', { chatId: chat.id, msgId: msg.id, text: pend });
    msg.streaming = false; emit('typing', { chatId: chat.id, agentId: agent.id, on: false }); emit('status', { chatId: chat.id, agentId: agent.id, text: '' });
    msg.text = visibleOf(raw).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const esc = agent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); msg.text = msg.text.replace(new RegExp('^\\**' + esc + '\\**\\s*[:\\-\u2013]\\s*', 'i'), '').trim();
    const notes = !msg.interrupted ? applyAiCommands(agent, raw) : [];
    let acts = !msg.interrupted && agent.id !== 'quick' ? parseActs(raw).filter(x => !isRead(x)) : [];
    if (acts.length) { let have = []; try { const o = provider('ollama'); if (o) have = (await listModels(o)).map(v => v.model); } catch {} acts = autoRun(tidy(acts, have).slice(0, 8), agent); if (!msg.text) msg.text = acts.some(x => x.status === 'waiting') ? 'One step needs your OK.' : acts.length ? 'Here is what I did.' : 'I could not do that one.'; }
    run.retried = false; if (!raw.trim() && !run.stopped && chat.type === 'dm') notes.push('\u26A0 ' + agent.name + ' gave an empty answer. Send it again, or pick a different model.'); msg.text = ownWords(msg.text, agent); if (!msg.interrupted && agent.id !== 'quick' && can(agent, 'write_file') && !acts.some(x => x.type === 'write_file')) acts.push(...keepCode(agent, msg.text)); if (acts.length) msg.actions = acts;
    if ((!msg.text && !acts.length) || /^\[?\s*PASS\s*\]?\.?$/i.test(msg.text)) { chat.messages.splice(chat.messages.indexOf(msg), 1); emit('msg-drop', { chatId: chat.id, msgId: msg.id }); notes.forEach(n => { const sm = addMsg(chat, { id: uid('m'), role: 'system', text: n, t: Date.now() }); emit('msg', { chatId: chat.id, msg: sm }); }); saveChat(chat); return null; }
    if (opt.proactive) { chat.unread = (chat.unread || 0) + 1; }
    emit('msg-end', { chatId: chat.id, msg }); notes.forEach(n => { const sm = addMsg(chat, { id: uid('m'), role: 'system', text: n, t: Date.now() }); emit('msg', { chatId: chat.id, msg: sm }); });
    emit('chat', chatMeta(chat)); saveChat(chat); return msg;
  }
  const friendly = (e, p) => { const t = String((e && e.message) || e); if (/fetch failed|ECONNREFUSED|aborted|ENOTFOUND/i.test(t)) return 'Could not reach ' + p.name + ' at ' + p.url + '. Is it running?'; if (/not found|404/i.test(t) && /model/i.test(t)) return 'That model is not installed in ' + p.name + '. Download it in Models.'; return t.slice(0, 200); };

  // ---------- who talks next ----------
  const mentions = (text, chat, except) => chat.members.map(m => agentById(m.agentId)).filter(a => a && !a.disabled && a.id !== except && new RegExp('(^|[^\\w])@' + a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])', 'i').test(text));
  async function pickNext(chat, lastAgentId, count) {
    const cands = chat.members.map(m => agentById(m.agentId)).filter(a => a && !a.disabled && a.id !== lastAgentId); if (!cands.length) return [];
    if (chat.mode !== 'smart' || cands.length === 1) { const all = chat.members.map(m => agentById(m.agentId)).filter(a => a && !a.disabled); const i = all.findIndex(a => a.id === lastAgentId); const order = all.slice(i + 1).concat(all.slice(0, i + 1)).filter(a => a.id !== lastAgentId); return order.slice(0, count || 1); }
    const mod = cands[0], { p, model } = modelFor(mod); if (!p || !model) return [cands[0]];
    const recent = chat.messages.filter(m => m.role !== 'system').slice(-8).map(m => (m.role === 'user' ? settings.userName : m.name) + ': ' + m.text.slice(0, 300)).join('\n');
    const prompt = 'You are the moderator of a group chat called "' + chat.title + '". Decide who should speak next so the conversation flows naturally. Participants: ' + cands.map(a => a.name + ' (' + (memberOf(chat, a.id).role || a.role || 'member') + ')').join(', ') + '.\nRecent messages:\n' + recent + '\n\nReply with ONLY JSON like {"next":["Name"]} choosing ' + (count || 1) + ' name(s) from the participants.';
    try { const out = await chatOnce(p, model, [{ role: 'user', content: prompt }], { temperature: 0.2, maxTokens: 60 }); const j = JSON.parse((out.match(/\{[\s\S]*\}/) || ['{}'])[0]); const picked = (j.next || []).map(n => cands.find(a => a.name.toLowerCase() === String(n).toLowerCase())).filter(Boolean); if (picked.length) return picked.slice(0, count || 1); } catch {}
    return [cands[Math.floor(Math.random() * cands.length)]];
  }
  async function runChat(chat, trigger) {
    if (runs[chat.id]) { runs[chat.id].stopped = true; try { runs[chat.id].abort.abort(); } catch {} await runs[chat.id].done; }
    const run = { abort: new AbortController(), stopped: false, failed: false }; runs[chat.id] = run; let finish; run.done = new Promise(r => { finish = r; }); emit('chat', chatMeta(chat));
    try {
      const members = chat.members.map(m => agentById(m.agentId)).filter(a => a && !a.disabled); let queue = [], lastAgent = null; const vopt = { screen: trigger.screen, voice: trigger.voice };
      if (chat.type === 'dm') { if (trigger.type !== 'auto') queue = members.slice(0, 1); }
      else if (trigger.agentId) queue = [agentById(trigger.agentId)].filter(Boolean);
      else if (trigger.type === 'user') {
        const ment = mentions(trigger.text || '', chat);
        if (ment.length) queue = ment; else if (chat.type === 'group' && trigger.type === 'user' && members.some(v => v.id === settings.managerId)) { const who = addressed(trigger.text, members, chat); queue = trigger.voice && !who.named ? members.slice() : who.list; } else if (trigger.voice) queue = members.slice(); else if (chat.mode === 'roundrobin') queue = members.slice(); else if (chat.mode === 'smart') queue = await pickNext(chat, null, 2); else queue = members.slice(0, 1);
      }
      const spoken = new Set(); let guard = 0;
      while (queue.length && !run.stopped && guard++ < 12) { const a = queue.shift(); if (a.disabled) continue; if (a.id === trigger.skip) continue; const m = await speak(chat, a, run, vopt); if (vopt.voice && run.stopped && !run.abort.signal.aborted) run.stopped = false; if (m) { lastAgent = a.id; const ment = mentions(m.text, chat, a.id).filter(x => !spoken.has(x.id) && !queue.some(q => q.id === x.id)).slice(0, 2); spoken.add(a.id); queue = ment.concat(queue); } }
      const at = chat.autoTalk || {}; const rounds = trigger.type === 'auto' ? ((trigger.rounds ?? at.rounds ?? 6) || 1e9) : (at.on ? (at.rounds ?? 6) || 1e9 : 0);
      if (chat.type === 'group' && rounds > 0) { let passes = 0; for (let n = 0; n < rounds && !run.stopped; n++) { await sleep(at.delayMs != null ? at.delayMs : 700); if (run.stopped) break; const next = (await pickNext(chat, lastAgent, 1))[0]; if (!next) break; const m = await speak(chat, next, run, { voice: trigger.voice }); if (m) { lastAgent = next.id; passes = 0; } else if (++passes >= 2) break; } }
    } catch (e) { const sm = addMsg(chat, { id: uid('m'), role: 'system', text: '\u26A0 ' + String((e && e.message) || e).slice(0, 200), t: Date.now() }); emit('msg', { chatId: chat.id, msg: sm }); }
    finally { delete runs[chat.id]; finish(); saveChat(chat); emit('chat', chatMeta(chat)); }
  }
  const stopChat = id => { const r = runs[id]; if (r) { r.stopped = true; try { r.abort.abort(); } catch {} } };

  // ---------- AIs that message you first ----------
  const inQuiet = () => { const q = settings.quiet; if (!q || !q.on) return false; const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), tm = s => { const [h, mi] = String(s).split(':').map(Number); return (h || 0) * 60 + (mi || 0); }, a = tm(q.from), b = tm(q.to); return a <= b ? m >= a && m < b : m >= a || m < b; };
  function dmFor(agent) { let c = Object.values(chats).find(x => x.type === 'dm' && !x.temp && x.members[0] && x.members[0].agentId === agent.id); if (!c) c = createChat({ type: 'dm', agentIds: [agent.id], title: agent.name }); return c; }
  const state = { proactiveBusy: false };
  async function proactiveTick(force) {
    if (state.proactiveBusy) return; state.proactiveBusy = true;
    try {
      const nowT = Date.now(), day = new Date().toDateString();
      for (const a of agents) {
        const pr = a.proactive; if (!pr || !pr.enabled || a.disabled) continue; if (!force && inQuiet()) continue;
        const target = pr.groupChatId && chats[pr.groupChatId] ? chats[pr.groupChatId] : dmFor(a); if (runs[target.id]) continue;
        a._next = a._next || nowT + (pr.minMinutes || 30) * 60000 + Math.random() * Math.max(0, ((pr.maxMinutes || 90) - (pr.minMinutes || 30)) * 60000);
        let due = force === a.id || nowT >= a._next, why = 'idle';
        if (pr.dailyAt && !due) { const [h, mi] = String(pr.dailyAt).split(':').map(Number), d = new Date(); if (d.getHours() * 60 + d.getMinutes() >= h * 60 + mi && a._dailyDone !== day) { due = true; why = 'daily'; a._dailyDone = day; } }
        if (!due) continue;
        const lastUser = [...target.messages].reverse().find(m => m.role === 'user'), lastAny = target.messages[target.messages.length - 1];
        if (!force && lastUser && nowT - lastUser.t < 3 * 60000) { a._next = nowT + 3 * 60000; continue; }   // you are talking right now
        if (!force && lastAny && lastAny.proactive && (target.unread || 0) >= 2) { a._next = nowT + 3600000; continue; }   // two unanswered messages is enough
        const run = { abort: new AbortController(), stopped: false }; runs[target.id] = run; run.done = Promise.resolve();
        a._next = nowT + (pr.minMinutes || 30) * 60000 + Math.random() * Math.max(0, ((pr.maxMinutes || 90) - (pr.minMinutes || 30)) * 60000);
        const idleMin = lastUser ? Math.round((nowT - lastUser.t) / 60000) : null;
        const instruction = '(Private note, not from the user: ' + (why === 'daily' ? 'it is time for your daily check-in. ' : 'you decide to start a conversation yourself. ') + (idleMin != null ? 'The user last wrote ' + idleMin + ' minutes ago. ' : 'You have not talked yet. ') + (pr.topic ? 'Things you may bring up: ' + pr.topic + '. ' : '') + 'Write ONE short, natural message to the user as ' + a.name + '. Do not mention this note. If there is truly nothing worth saying, reply [PASS].)';
        try { const m = await speak(target, a, run, { proactive: true, instruction }); if (m && settings.notify) emit('notify', { chatId: target.id, title: a.name + (target.type === 'group' ? ' in ' + target.title : ''), body: m.text.slice(0, 140) }); } finally { delete runs[target.id]; emit('chat', chatMeta(target)); }
      }
    } finally { state.proactiveBusy = false; }
  }
  let ptimer = null; const startScheduler = () => { if (!ptimer) { ptimer = setInterval(() => { cleanTemp(); proactiveTick().catch(() => {}); }, 20000); ptimer.unref && ptimer.unref(); } };

  // ---------- agents and chats ----------
  const clamp = (n, a, b, d) => { n = +n; return isNaN(n) ? d : Math.max(a, Math.min(b, n)); };
  function cleanAgent(b, old) {
    const a = Object.assign({}, old || { id: uid('a'), created: Date.now() });
    if (b.name != null) a.name = String(b.name).replace(/[\r\n]/g, ' ').trim().slice(0, 30) || 'AI';
    if (b.emoji != null) a.emoji = String(b.emoji).slice(0, 8); if (b.color != null) a.color = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#8b5cf6';
    ['persona', 'role', 'memory', 'provider', 'model'].forEach(k => { if (b[k] != null) a[k] = String(b[k]).slice(0, k === 'persona' || k === 'memory' ? 4000 : 120); });
    if (b.rules != null) a.rules = (Array.isArray(b.rules) ? b.rules : String(b.rules).split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, 30).map(x => x.slice(0, 300));
    if (b.temperature != null) a.temperature = clamp(b.temperature, 0, 2, 0.8); if (b.maxTokens != null) a.maxTokens = b.maxTokens ? clamp(b.maxTokens, 16, 8192, 0) : 0;
    if (b.proactive) { const p = b.proactive; a.proactive = { enabled: !!p.enabled, minMinutes: clamp(p.minMinutes, 1, 1440, 30), maxMinutes: clamp(p.maxMinutes, 1, 2880, 90), dailyAt: /^\d{1,2}:\d{2}$/.test(p.dailyAt || '') ? p.dailyAt : '', topic: String(p.topic || '').slice(0, 300), groupChatId: p.groupChatId || '' }; if (a.proactive.maxMinutes < a.proactive.minMinutes) a.proactive.maxMinutes = a.proactive.minMinutes; delete a._next; }
    if (b.disabled != null) a.disabled = !!b.disabled; if (b.seesGroups != null) a.seesGroups = !!b.seesGroups; if (b.seesPrivate != null) a.seesPrivate = !!b.seesPrivate;
    if (b.perms) { const t = b.perms.targets; a.perms = { internet: b.perms.internet !== false, manage: ['none', 'disable', 'edit'].includes(b.perms.manage) ? b.perms.manage : 'none', targets: !t || t === 'all' ? 'all' : (Array.isArray(t) ? t.filter(x => typeof x === 'string').slice(0, 50) : 'all') }; }
    if (b.voice) a.voice = { name: String(b.voice.name || '').slice(0, 120), rate: clamp(b.voice.rate, 0.5, 2, 1), pitch: clamp(b.voice.pitch, 0, 2, 1) };
    a.perms = a.perms || { internet: true, manage: 'none', targets: 'all' }; if (a.seesGroups == null) a.seesGroups = true; a.voice = a.voice || { name: '', rate: 1, pitch: 1 };
    if (!old || b._user) a.baseline = { persona: a.persona || '', rules: (a.rules || []).slice(), memory: a.memory || '', temperature: a.temperature == null ? 0.8 : a.temperature, role: a.role || '' };
    a.rules = a.rules || []; a.name = a.name || 'AI'; a.emoji = a.emoji || '\u{1F916}'; a.color = a.color || '#8b5cf6'; a.temperature = a.temperature == null ? 0.8 : a.temperature; return a;
  }
  function createChat(b) {
    const temp = !!b.temp; let ids = (b.agentIds || []).filter(id => agentById(id)); if (temp && !ids.length) ids = ['quick']; const type = b.type === 'group' ? 'group' : 'dm';
    const c = { id: uid('c'), type, title: String(b.title || (temp ? 'Quick chat' : type === 'dm' && ids[0] ? agentById(ids[0]).name : 'New group')).slice(0, 60), temp, members: ids.map(id => ({ agentId: id, role: '', rules: [] })), pinned: false, created: Date.now(), updated: Date.now(), unread: 0, topic: String(b.topic || '').slice(0, 300), rules: String(b.rules || '').slice(0, 3000), mode: ['roundrobin', 'mentions', 'smart'].includes(b.mode) ? b.mode : 'roundrobin', autoTalk: { on: false, rounds: 6, delayMs: 700 }, messages: [] };
    if (type === 'dm') c.members = c.members.slice(0, 1); chats[c.id] = c; saveChat(c); emit('chat', chatMeta(c)); return c;
  }
  function updateChat(c, b) {
    if (b.title != null) c.title = String(b.title).slice(0, 60) || c.title; if (b.topic != null) c.topic = String(b.topic).slice(0, 300); if (b.rules != null) c.rules = String(b.rules).slice(0, 3000); if (b.pinned != null) c.pinned = !!b.pinned; if (b.shareToDMs != null) c.shareToDMs = !!b.shareToDMs; if (b.temp === false && c.temp) { c.temp = false; if (c.type === 'dm' && c.members[0] && c.members[0].agentId === 'quick') c.title = c.title === 'Quick chat' ? 'Saved quick chat' : c.title; }
    if (b.mode && ['roundrobin', 'mentions', 'smart'].includes(b.mode)) c.mode = b.mode; if (b.autoTalk) c.autoTalk = { on: !!b.autoTalk.on, rounds: clamp(b.autoTalk.rounds, 0, 100000, 6), delayMs: clamp(b.autoTalk.delayMs, 0, 20000, 700) };
    if (Array.isArray(b.members) && c.type === 'group') c.members = b.members.filter(m => agentById(m.agentId)).map(m => ({ agentId: m.agentId, role: String(m.role || '').slice(0, 80), rules: (Array.isArray(m.rules) ? m.rules : []).map(x => String(x).trim()).filter(Boolean).slice(0, 20) }));
    c.updated = Date.now(); saveChat(c); emit('chat', chatMeta(c));
  }
  const removeChat = id => { stopChat(id); delete chats[id]; try { fs.unlinkSync(path.join(DIR, 'chats', id + '.json')); } catch {} emit('chat-removed', { id }); };

  // ---------- model downloads (jobs) ----------
  const jobs = {}; const pubJob = j => ({ id: j.id, kind: j.kind, name: j.name, status: j.status, pct: j.pct, note: j.note, error: j.error, started: j.started });
  function startPull(pid, name) {
    const p = provider(pid || 'ollama'); if (!p || p.kind !== 'ollama') throw new Error('Downloads work with Ollama. For LM Studio, download models inside LM Studio.');
    if (!settings.internet) throw offlineErr(); name = String(name || '').trim(); if (!/^[\w.\-:/@]+$/.test(name) || name.length > 160) throw new Error('That model name looks wrong.');
    const j = { id: uid('j'), kind: 'pull', name, status: 'running', pct: 0, note: 'Starting\u2026', started: Date.now(), abort: new AbortController() }; jobs[j.id] = j; emit('job', pubJob(j));
    (async () => { try { const r = await F(purl(p, '/api/pull'), { method: 'POST', headers: hdr(p), body: JSON.stringify({ name, stream: true }), signal: j.abort.signal }); if (!r.ok) throw new Error(await errText(r, p)); let lastEmit = 0;
      for await (const l of lines(r.body)) { let o; try { o = JSON.parse(l); } catch { continue; } if (o.error) throw new Error(o.error); j.note = o.status || j.note; if (o.total) j.pct = Math.round(100 * (o.completed || 0) / o.total); if (o.status === 'success') j.pct = 100; if (Date.now() - lastEmit > 250) { emit('job', pubJob(j)); lastEmit = Date.now(); } }
      j.status = 'done'; j.pct = 100; j.note = 'Ready to use'; } catch (e) { j.status = j.abort.signal.aborted ? 'cancelled' : 'error'; j.error = j.status === 'error' ? friendly(e, p) : ''; } emit('job', pubJob(j)); })();
    return pubJob(j);
  }
  function startCmd(kind, name, cmd, args) {
    const j = { id: uid('j'), kind, name, status: 'running', pct: 0, note: 'Starting\u2026', started: Date.now() }; jobs[j.id] = j; emit('job', pubJob(j));
    try { const c = (ctx.spawn || cp.spawn)(cmd, args, { windowsHide: true }); j.proc = c; const on = d => { const t = String(d).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split(/[\r\n]+/).filter(Boolean).pop(); if (t) { j.note = t.slice(0, 120); const m = t.match(/(\d{1,3})(?:\.\d+)?\s*%/); if (m) j.pct = Math.min(100, +m[1]); emit('job', pubJob(j)); } }; c.stdout && c.stdout.on('data', on); c.stderr && c.stderr.on('data', on);
      c.on('error', e => { j.status = 'error'; j.error = /ENOENT/.test(e.code || e.message) ? cmd + ' was not found on this PC.' : String(e.message).slice(0, 120); emit('job', pubJob(j)); }); c.on('close', code => { if (j.status === 'running') { j.status = code === 0 ? 'done' : 'error'; j.pct = code === 0 ? 100 : j.pct; if (code !== 0) j.error = 'It stopped with code ' + code + '. ' + j.note; emit('job', pubJob(j)); } }); } catch (e) { j.status = 'error'; j.error = String(e.message).slice(0, 120); emit('job', pubJob(j)); }
    return pubJob(j);
  }
  async function browse(q) {
    q = String(q || '').trim().toLowerCase(); const ram = os.totalmem() / 1073741824;
    const cur = CURATED.filter(m => !q || q === '*' || (m.name + ' ' + m.title + ' ' + m.tags.join(' ') + ' ' + m.desc).toLowerCase().includes(q)).map(m => Object.assign({}, m, { fits: m.gb * 1.4 <= ram ? 'good' : m.gb * 1.1 <= ram ? 'tight' : 'no' }));
    let hf = [], hfError = ''; if ((q.length >= 2 || q === '*') && !settings.internet) hfError = 'Offline mode is on. Turn the internet on to search Hugging Face.'; else if (q.length >= 2 || q === '*') { try { const r = await outbound('https://huggingface.co/api/models?search=' + encodeURIComponent(q === '*' ? '' : q) + '&filter=gguf&sort=downloads&direction=-1&limit=24', {}, 8000); if (r.ok) hf = (await r.json()).map(m => ({ id: m.id || m.modelId, name: 'hf.co/' + (m.id || m.modelId), downloads: m.downloads || 0, likes: m.likes || 0, tags: (m.tags || []).filter(t => !/^(gguf|region:|endpoints_compatible|license:|arxiv:|base_model)/.test(t)).slice(0, 4) })); else hfError = 'Hugging Face answered ' + r.status; } catch { hfError = 'Could not reach Hugging Face (offline?).'; } }
    return { ok: true, ram: Math.round(ram), curated: cur, hf, hfError };
  }

  // ---------- where things live ----------
  const dirSize = d => { let n = 0; (function w(x) { let l = []; try { l = fs.readdirSync(x); } catch { return; } for (const f of l) { const q = path.join(x, f); let st; try { st = fs.statSync(q); } catch { continue; } st.isDirectory() ? w(q) : n += st.size; } })(d); return n; };
  const copyTree = (src, dst, onBytes) => { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) { const a = path.join(src, f), b = path.join(dst, f), st = fs.statSync(a); if (st.isDirectory()) copyTree(a, b, onBytes); else { fs.copyFileSync(a, b); onBytes && onBytes(st.size); } } };
  const freeOf = pth => { try { const st = fs.statfsSync(pth); return Number(st.bavail) * Number(st.bsize); } catch { return null; } };
  function checkTarget(pth, need) { if (!path.isAbsolute(pth)) return 'Use a full folder path, like D:\\SKAI.'; try { fs.mkdirSync(pth, { recursive: true }); fs.accessSync(pth, fs.constants.W_OK); } catch (e) { return 'Cannot write to that folder (' + (e.code || 'error') + ').'; } const f = freeOf(pth); if (f != null && f < need) return 'There is not enough free space there.'; return ''; }
  const runCmd = (cmd, args, env) => new Promise((res, rej) => { try { const c = (ctx.spawn || cp.spawn)(cmd, args, { windowsHide: true, env: env || process.env }); c.on('error', rej); c.on('close', code => res(code)); } catch (e) { rej(e); } });
  const ollamaDefaultDir = () => process.env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models');
  function startModelsDir(dest, move) {
    const j = { id: uid('j'), kind: 'models-dir', name: dest, status: 'running', pct: 0, note: 'Starting\u2026', started: Date.now() }; jobs[j.id] = j; emit('job', pubJob(j));
    (async () => { try {
      const err = checkTarget(dest, 0); if (err) throw new Error(err); const cur = settings.modelsDir || ollamaDefaultDir(), plat = ctx.platform || process.platform; let last = 0;
      if (move && fs.existsSync(cur) && path.resolve(cur) !== path.resolve(dest)) { const total = dirSize(cur), free = freeOf(dest); if (free != null && free < total * 1.05) throw new Error('Not enough free space on that drive for your existing models.'); let done = 0; j.note = 'Copying your downloaded models\u2026'; copyTree(cur, dest, n => { done += n; j.pct = Math.round(100 * done / Math.max(1, total)); if (Date.now() - last > 300) { emit('job', pubJob(j)); last = Date.now(); } }); }
      if (plat === 'win32') { j.note = 'Telling Ollama about the new folder\u2026'; emit('job', pubJob(j)); await runCmd('setx', ['OLLAMA_MODELS', dest]); for (const exe of ['ollama app.exe', 'ollama.exe']) await runCmd('taskkill', ['/F', '/IM', exe]).catch(() => {}); try { const sp = (ctx.spawn || cp.spawn)('ollama', ['serve'], { detached: process.platform !== 'win32', windowsHide: true, stdio: 'ignore', env: Object.assign({}, process.env, { OLLAMA_MODELS: dest }), windowsHide: true }); sp.on && sp.on('error', () => {}); sp.unref && sp.unref(); } catch {} await sleep(ctx.fast ? 10 : 2500); j.note = 'Done. Ollama restarted using the new folder.'; }
      else j.note = 'Copied. Set the OLLAMA_MODELS environment variable to ' + dest + ' and restart Ollama.';
      settings.modelsDir = dest; saveSettings(); j.status = 'done'; j.pct = 100;
    } catch (e) { j.status = 'error'; j.error = String((e && e.message) || e).slice(0, 160); } emit('job', pubJob(j)); })();
    return pubJob(j);
  }
  const cleanTemp = () => { Object.values(chats).forEach(c => { if (c.temp && !runs[c.id] && Date.now() - c.updated > 12 * 3600000) removeChat(c.id); }); };
  // ---------- login ----------
  const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
  const sha = s => crypto.createHash('sha256').update(s).digest('hex');
  const fails = {}; // ip -> {n, until}
  function setPin(pin) { pin = String(pin || ''); if (pin.length < 4) throw new Error('Use at least 4 characters.'); settings.pinSalt = crypto.randomBytes(8).toString('hex'); settings.pinHash = hashPin(pin, settings.pinSalt); settings.sessions = []; saveSettings(); }
  function login(pin, ip) {
    const f = fails[ip] || { n: 0, until: 0 }; if (Date.now() < f.until) return { ok: false, error: 'Too many tries. Wait a minute.' };
    if (!settings.pinHash) return { ok: false, error: 'No PIN is set yet. Set one on the PC first.' };
    const ok = crypto.timingSafeEqual(Buffer.from(hashPin(pin, settings.pinSalt), 'hex'), Buffer.from(settings.pinHash, 'hex'));
    if (!ok) { f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; } fails[ip] = f; return { ok: false, error: 'Wrong PIN.' }; }
    delete fails[ip]; const tok = crypto.randomBytes(24).toString('hex'); settings.sessions = (settings.sessions || []).filter(s => s.exp > Date.now()).slice(-20); settings.sessions.push({ h: sha(tok), exp: Date.now() + 30 * 86400000 }); saveSettings(); return { ok: true, token: tok };
  }
  const validToken = tok => !!tok && (settings.sessions || []).some(s => s.h === sha(tok) && s.exp > Date.now());
  const cookieOf = req => { const m = String(req.headers.cookie || '').match(/(?:^|;\s*)skai=([a-f0-9]+)/); return m ? m[1] : ''; };
  // "local" means a person sitting at this PC: loopback, no proxy headers, and a localhost Host header. Anything else (phone, tunnel, proxy) needs the PIN.
  const isLocal = req => { const a = req.socket.remoteAddress || ''; const loop = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'; const h = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, ''); return loop && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'] && !req.headers.forwarded && (h === 'localhost' || h === '127.0.0.1' || h === '::1'); };
  const lanUrls = () => { const out = []; const ifs = os.networkInterfaces(); Object.keys(ifs).forEach(k => (ifs[k] || []).forEach(i => { if (i.family === 'IPv4' && !i.internal) out.push('http://' + i.address + ':' + settings.port); })); return out; };

  // ---------- the HTTP server ----------
  let server = null, curPort = 0;
  const send = (res, code, body, type, extra) => { const b = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body); res.writeHead(code, Object.assign({ 'content-type': type || 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, extra || {})); res.end(b); };
  const readBody = (req, max) => new Promise((res, rej) => { let n = 0; const ch = []; req.on('data', d => { n += d.length; if (n > (max || 8e6)) { rej(new Error('too big')); req.destroy(); } else ch.push(d); }); req.on('end', () => { try { res(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch { rej(new Error('bad json')); } }); req.on('error', rej); });
  async function api(req, res, u) {
    const m = req.method, p = u.pathname; let b = {}; if (m !== 'GET' && m !== 'HEAD' && m !== 'DELETE') b = await readBody(req);
    const chatOr404 = id => { const c = chats[id]; if (!c) { send(res, 404, { ok: false, error: 'Chat not found.' }); return null; } return c; };
    let mm;
    if (p === '/api/stt' && m === 'POST') { try { return send(res, 200, { ok: true, text: await transcribe(Buffer.from(String(b.wav || ''), 'base64')) }); } catch (e) { return send(res, 200, { ok: false, error: String(e.message).slice(0, 200) }); } }
    if (p === '/api/state' && m === 'GET') return send(res, 200, { ok: true, stt: (ctx.platform || process.platform) === 'win32', version: VERSION, settings: publicSettings(), quick: QUICK, agents: agents.map(a => { const x = Object.assign({}, a); delete x._next; delete x._dailyDone; return x; }), chats: Object.values(chats).map(chatMeta).sort((x, y) => (y.pinned - x.pinned) || y.updated - x.updated), jobs: Object.values(jobs).map(pubJob), server: { port: curPort, urls: lanUrls(), network: !!settings.network, local: isLocal(req) }, presets: { agents: PRESET_AGENTS, teams: PRESET_TEAMS.map(t => ({ title: t.title, topic: t.topic, members: t.members.map(x => x[0]) })) } });
    if (p === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' }); res.write('retry: 2500\n\n'); clients.add(res); const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch {} }, 25000); req.on('close', () => { clearInterval(hb); clients.delete(res); }); return; }
    if (p === '/api/settings' && m === 'POST') {
      const prevNet = settings.network, prevPort = settings.port;
      if (b.userName != null) settings.userName = String(b.userName).trim().slice(0, 30) || 'You'; if (b.theme) settings.theme = ['dark', 'light', 'amoled'].includes(b.theme) ? b.theme : 'dark'; if (b.notify != null) settings.notify = !!b.notify;
      if (b.quiet) settings.quiet = { on: !!b.quiet.on, from: String(b.quiet.from || '23:00'), to: String(b.quiet.to || '08:00') }; if (b.defaultModel !== undefined) settings.defaultModel = b.defaultModel && b.defaultModel.model ? { provider: String(b.defaultModel.provider), model: String(b.defaultModel.model) } : null;
      if (b.providers) settings.providers = b.providers.slice(0, 8).map(x => { const old = provider(x.id) || {}; return { id: String(x.id || uid('p')).replace(/[^\w-]/g, ''), name: String(x.name || 'Provider').slice(0, 30), kind: x.kind === 'ollama' ? 'ollama' : 'openai', url: String(x.url || '').trim().slice(0, 200), key: x.key && !/^\u2022+$/.test(x.key) ? String(x.key) : (old.key || '') }; });
      if (b.port != null) settings.port = clamp(b.port, 1024, 65535, 3939);
      if (b.internet != null) { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Change this from the PC itself.' }); settings.internet = !!b.internet; emit('settings', { internet: settings.internet }); }
      if (b.pin) { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Set the PIN from the PC itself.' }); try { setPin(b.pin); } catch (e) { return send(res, 400, { ok: false, error: e.message }); } }
      if (b.network != null) { if (b.network && !settings.pinHash && !b.pin) return send(res, 400, { ok: false, error: 'Set a PIN before allowing other devices.' }); if (!isLocal(req) && b.network !== settings.network) return send(res, 403, { ok: false, error: 'Change this from the PC itself.' }); settings.network = !!b.network; }
      saveSettings(); send(res, 200, { ok: true, settings: publicSettings(), server: { port: curPort, urls: lanUrls(), network: !!settings.network } });
      if (prevNet !== settings.network || prevPort !== settings.port) setTimeout(() => restart().catch(() => {}), 300); return;
    }
    if (p === '/api/models' && m === 'GET') { const out = [], errors = {}; await Promise.all(settings.providers.map(async pr => { try { out.push(...await listModels(pr)); errors[pr.id] = ''; } catch (e) { errors[pr.id] = /abort/i.test(e.message) ? 'No answer' : /fetch failed|ECONN/i.test(e.message) ? 'Not running' : e.message; } })); return send(res, 200, { ok: true, models: out, errors, ram: Math.round(os.totalmem() / 1073741824) }); }
    if (p === '/api/models/browse' && m === 'GET') return send(res, 200, await browse(u.searchParams.get('q')));
    if (p === '/api/models/pull' && m === 'POST') { try { return send(res, 200, { ok: true, job: startPull(b.provider, b.name) }); } catch (e) { return send(res, 400, { ok: false, error: e.message }); } }
    if (p === '/api/models/delete' && m === 'POST') { const pr = provider(b.provider || 'ollama'); if (!pr || pr.kind !== 'ollama') return send(res, 400, { ok: false, error: 'Delete models in LM Studio itself.' }); try { const r = await F(purl(pr, '/api/delete'), { method: 'DELETE', headers: hdr(pr), body: JSON.stringify({ name: b.name }) }); return send(res, r.ok ? 200 : 400, r.ok ? { ok: true } : { ok: false, error: await errText(r, pr) }); } catch (e) { return send(res, 400, { ok: false, error: friendly(e, pr) }); } }
    if ((p === '/api/models/install-ollama' || p === '/api/models/lms-get') && m === 'POST' && !settings.internet) return send(res, 400, { ok: false, error: 'Offline mode is on. Turn the internet on to do this.' });
    if (p === '/api/models/install-ollama' && m === 'POST') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' }); if (process.platform !== 'win32') return send(res, 400, { ok: false, error: 'Install Ollama from ollama.com on this system.' }); return send(res, 200, { ok: true, job: startCmd('install', 'Ollama', 'winget', ['install', '-e', '--id', 'Ollama.Ollama', '--accept-source-agreements', '--accept-package-agreements']) }); }
    if (p === '/api/models/lms-get' && m === 'POST') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' }); const n = String(b.name || '').trim(); if (!/^[\w.\-:/@ ]+$/.test(n) || n.length > 160) return send(res, 400, { ok: false, error: 'That name looks wrong.' }); const exe = process.platform === 'win32' ? path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe') : 'lms'; return send(res, 200, { ok: true, job: startCmd('lms', n, fs.existsSync(exe) || process.platform !== 'win32' ? exe : 'lms', ['get', n, '--yes']) }); }
    if ((mm = p.match(/^\/api\/jobs\/([\w]+)\/cancel$/)) && m === 'POST') { const j = jobs[mm[1]]; if (j) { try { j.abort && j.abort.abort(); j.proc && j.proc.kill(); } catch {} if (j.status === 'running') { j.status = 'cancelled'; emit('job', pubJob(j)); } } return send(res, 200, { ok: true }); }
    if (p === '/api/agents' && m === 'POST') { const a = cleanAgent(b); agents.push(a); saveAgents(); emit('agents', { agents }); return send(res, 200, { ok: true, agent: a }); }
    if ((mm = p.match(/^\/api\/agents\/([\w]+)$/))) { const a = agentById(mm[1]); if (!a) return send(res, 404, { ok: false, error: 'AI not found.' });
      if (m === 'PUT') { const n = cleanAgent(b, a); agents[agents.indexOf(a)] = n; saveAgents(); emit('agents', { agents }); return send(res, 200, { ok: true, agent: n }); }
      if (m === 'DELETE') { agents = agents.filter(x => x.id !== a.id); Object.values(chats).forEach(c => { if (c.members.some(x => x.agentId === a.id)) { c.members = c.members.filter(x => x.agentId !== a.id); if (c.type === 'dm' || !c.members.length) removeChat(c.id); else saveChat(c); } }); saveAgents(); emit('agents', { agents }); return send(res, 200, { ok: true }); }
      if (m === 'POST' && false) return; }
    if ((mm = p.match(/^\/api\/agents\/([\w]+)\/ping$/)) && m === 'POST') { const a = agentById(mm[1]); if (!a) return send(res, 404, { ok: false }); a.proactive = a.proactive || { enabled: true }; send(res, 200, { ok: true }); proactiveTick(a.id).catch(() => {}); return; }
    if (p === '/api/chats' && m === 'POST') { if (b.template != null) { const t = PRESET_TEAMS[+b.template]; if (!t) return send(res, 400, { ok: false, error: 'No such template.' }); const dm = settings.defaultModel || {}; const ids = t.members.map(x => { const a = cleanAgent({ name: x[0], emoji: x[1], color: x[2], role: x[3], persona: x[4], provider: dm.provider || '', model: dm.model || '' }); agents.push(a); return a.id; }); saveAgents(); emit('agents', { agents }); const c = createChat({ type: 'group', agentIds: ids, title: t.title, topic: t.topic, rules: t.rules, mode: t.mode }); return send(res, 200, { ok: true, chat: c }); }
      if (!(b.agentIds || []).length && !b.temp) return send(res, 400, { ok: false, error: 'Pick at least one AI.' }); const c = createChat(b); return send(res, 200, { ok: true, chat: c }); }
    if ((mm = p.match(/^\/api\/chats\/([\w]+)$/))) { const c = chatOr404(mm[1]); if (!c) return; if (m === 'GET') return send(res, 200, { ok: true, chat: c }); if (m === 'PUT') { updateChat(c, b); return send(res, 200, { ok: true, chat: chatMeta(c) }); } if (m === 'DELETE') { removeChat(c.id); return send(res, 200, { ok: true }); } }
    if ((mm = p.match(/^\/api\/chats\/([\w]+)\/(messages|stop|read|auto|nudge|clear|export)$/))) { const c = chatOr404(mm[1]); if (!c) return; const act = mm[2];
      if (act === 'messages' && m === 'POST') { const text = String(b.text || '').trim().slice(0, 20000); const images = (Array.isArray(b.images) ? b.images : []).filter(i => /^data:image\//.test(i)).slice(0, 4); if (!text && !images.length) return send(res, 400, { ok: false, error: 'Empty message.' });
        if (/^\/(teach|lessons|forget)\b/i.test(text)) { const rest = text.replace(/^\/\w+\s*/, ''), cmd = text.slice(1).split(/\s/)[0].toLowerCase(); let list = settings.knowledge || [];
          if (cmd === 'teach' && rest) list = list.concat(rest.slice(0, 500)).slice(-40); if (cmd === 'forget') list = /^\d+$/.test(rest) ? list.filter((x, i) => i !== +rest - 1) : rest === 'all' ? [] : list;
          settings.knowledge = list; saveSettings(); const note = addMsg(c, { id: uid('m'), role: 'system', text: 'Lessons every AI knows: ' + (list.map((x, i) => (i + 1) + '. ' + x).join('  |  ') || 'none yet. Type /teach and a fact.'), t: Date.now() }); emit('msg', { chatId: c.id, msg: note }); saveChat(c); return send(res, 200, { ok: true }); }
        if (c.type === 'dm' && c.members[0].agentId === 'quick' && /^\/remember\s+/i.test(text)) { const sm0 = addMsg(c, { id: uid('m'), role: 'system', text: 'Quick chats are temporary and do not keep memories.', t: Date.now() }); emit('msg', { chatId: c.id, msg: sm0 }); return send(res, 200, { ok: true }); }
        if (c.type === 'dm' && /^\/remember\s+/i.test(text)) { const a = agentById(c.members[0].agentId); a.memory = ((a.memory ? a.memory + '\n' : '') + '- ' + text.replace(/^\/remember\s+/i, '')).slice(-4000); saveAgents(); const sm = addMsg(c, { id: uid('m'), role: 'system', text: '\u2713 ' + a.name + ' will remember that.', t: Date.now() }); emit('msg', { chatId: c.id, msg: sm }); saveChat(c); return send(res, 200, { ok: true }); }
        const screen = typeof b.screen === 'string' && /^data:image\//.test(b.screen) && b.screen.length < 3e6 ? b.screen : ''; const um = addMsg(c, { id: uid('m'), role: 'user', name: settings.userName, text, images: images.length ? images : undefined, voice: b.voice ? true : undefined, screen: screen ? true : undefined, t: Date.now() }); c.unread = 0; settings.lastActive = Date.now(); emit('msg', { chatId: c.id, msg: um }); emit('chat', chatMeta(c)); saveChat(c); send(res, 200, { ok: true, msg: um });
        if (c.type === 'dm') { const a0 = agentById(c.members[0].agentId); if (a0 && a0.disabled) { const sm = addMsg(c, { id: uid('m'), role: 'system', text: a0.name + ' is turned off. Turn them on in AIs.', t: Date.now() }); emit('msg', { chatId: c.id, msg: sm }); saveChat(c); return; } }
        if (protocol(c, text)) return send(res, 200, { ok: true });
        // "private message me ..." is carried out by the app, so it works with any model
        if (wantsDM(text)) {
          const who = agents.find(a => !a.disabled && new RegExp('\\b' + a.name.replace(/\W/g, '\\$&') + '\\b', 'i').test(text)) || (c.type === 'dm' ? agentById(c.members[0].agentId) : agentById(settings.managerId));
          if (who && !who.disabled && who.id !== 'quick') {
            const num = v => (String(v).match(/\b\d{3,}\b/g) || []).pop();
            let body = num(text); if (!body && /\b(code|it|that)\b/i.test(text)) body = c.messages.slice(0, -1).reverse().map(v => num(v.text)).find(Boolean);
            if (!body) { try { const { p, model } = modelFor(who); body = String(await chatOnce(p, model, [{ role: 'system', content: 'You are ' + who.name + '. Write only the private message the user asked you to send them. No preamble.' }, { role: 'user', content: text }], { temperature: 0.5 })).replace(/<think>[\s\S]*?<\/think>|<act[\s\S]*/gi, '').trim(); } catch {} }
            const dm = c.type === 'dm' && c.members[0].agentId === who.id ? c : Object.values(chats).find(v => v.type === 'dm' && !v.temp && v.members[0] && v.members[0].agentId === who.id) || createChat({ type: 'dm', agentIds: [who.id] });
            const n = addMsg(dm, { id: uid('m'), role: 'agent', agentId: who.id, name: who.name, text: body || 'I could not write that message. Check that my model is running.', t: Date.now() }); if (dm !== c) dm.unread = (dm.unread || 0) + 1; emit('msg', { chatId: dm.id, msg: n }); emit('chat', chatMeta(dm)); saveChat(dm);
            if (dm !== c) { const sn = addMsg(c, { id: uid('m'), role: 'system', text: '\u2713 ' + who.name + ' sent you a private message', t: Date.now() }); emit('msg', { chatId: c.id, msg: sn }); saveChat(c); }
            return send(res, 200, { ok: true }); } }
        if (/\b(generate|make|create|draw|send|show)\b.{0,30}\b(image|picture|png|photo|drawing|sprite|art)\b/i.test(text) && !/^\s*(why|how|did)\b|\b(don'?t|do not)\b|\bai\b/i.test(text)) {
          const a = mentions(text, c)[0] || c.members.map(v => agentById(v.agentId)).find(v => v && /art/i.test(v.role)) || agentById((c.members[0] || {}).agentId); if (a && !a.disabled) {
          let old = []; if (/\bshow\b/i.test(text)) { try { old = fs.readdirSync(safeFile('.'), { recursive: true }).filter(n => /\.png$/i.test(n)).map(n => ({ n: n.replace(/\\/g, '/'), t: fs.statSync(safeFile(n)).mtimeMs })).sort((x, y) => y.t - x.t).slice(0, 4); } catch {} }
          if (old.length) { const m = addMsg(c, { id: uid('m'), role: 'agent', agentId: a.id, name: a.name, text: 'The newest pictures in the project:', actions: old.map(o => ({ id: uid('x'), type: 'make_image', args: { path: o.n }, body: '', status: 'done', result: o.n })), t: Date.now() }); emit('msg', { chatId: c.id, msg: m }); saveChat(c); return send(res, 200, { ok: true }); } makeImage(c, a, text).catch(e => { const n = addMsg(c, { id: uid('m'), role: 'system', text: 'No picture was made: ' + String(e.message).slice(0, 150), t: Date.now() }); emit('msg', { chatId: c.id, msg: n }); saveChat(c); }); return send(res, 200, { ok: true }); } }
        const boss = agentById(settings.managerId), groups = Object.values(chats).filter(g => g.type === 'group' && g.members.some(v => v.agentId === settings.managerId));
        if (c.type === 'dm' && boss && !boss.disabled && c.members[0].agentId === boss.id && groups.length && wantsPost(text)) {
          const g = groups.find(v => text.toLowerCase().replace(/\s/g, '').includes(v.title.toLowerCase().replace(/\s/g, ''))) || groups.sort((x, y) => y.updated - x.updated)[0];
          let say = ''; try { const { p, model } = modelFor(boss); say = String(await chatOnce(p, model, [{ role: 'system', content: 'You are Monday, the manager. Write only the message to post in your team group chat, carrying out the request. No preamble, no quotes.' }, { role: 'user', content: c.messages.filter(v => v.role === 'user').slice(-6).map(v => v.text).join('\n') }], { temperature: 0.5 })).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<act[\s\S]*/i, '').trim(); } catch {}
          const post = (chat, body) => { const n = addMsg(chat, { id: uid('m'), role: 'agent', agentId: boss.id, name: boss.name, text: body, t: Date.now() }); emit('msg', { chatId: chat.id, msg: n }); emit('chat', chatMeta(chat)); saveChat(chat); };
          if (!say) { post(c, 'I could not write that message, so nothing was posted. Check my model is running.'); return send(res, 200, { ok: true }); }
          post(g, say); { const sn = addMsg(c, { id: uid('m'), role: 'system', text: '\u2713 Sent to ' + g.title, t: Date.now() }); emit('msg', { chatId: c.id, msg: sn }); saveChat(c); } runChat(g, { type: 'user', text: say, skip: boss.id }).catch(() => {}); return send(res, 200, { ok: true }); }
        const me = (c.members || []).some(v => v.agentId === settings.managerId) ? agentById(settings.managerId) : agentById(((c.members || [])[0] || {}).agentId);
        if (me && !me.disabled && me.id === settings.managerId && text[0] !== '/' && /\b(creat\w*|mak(e|ing)|build\w*|rename|download|install|set ?up|delete|remove|add|finish|remind|assign|open|run|change|switch|set|give)\b/i.test(text) && /\b(ais?|bots?|agents?|team|groups?|group ?chats?|gc|project|game|model|yourself|name|tasks?|brief|remind|godot|rules?|personality|role)\b/i.test(text)) {
          emit('status', { chatId: c.id, agentId: me.id, text: me.name + ' is planning\u2026' });
          const got = await plan(c, me, text); emit('status', { chatId: c.id, agentId: me.id, text: '' });
          if (got) { let have = []; try { const o = provider('ollama'); if (o) have = (await listModels(o)).map(v => v.model); } catch {}
            const acts = autoRun(tidy(got.acts, have), me), am = addMsg(c, { id: uid('m'), role: 'agent', agentId: me.id, name: me.name, text: got.reply, actions: acts, t: Date.now() }); emit('msg', { chatId: c.id, msg: am }); emit('chat', chatMeta(c)); saveChat(c); return; }
        }
        runChat(c, { type: 'user', text, screen, voice: !!b.voice }).catch(() => {}); return; }
      if (act === 'stop') { stopChat(c.id); return send(res, 200, { ok: true }); }
      if (act === 'read') { c.unread = 0; saveChat(c); emit('chat', chatMeta(c)); return send(res, 200, { ok: true }); }
      if (act === 'auto') { send(res, 200, { ok: true }); runChat(c, { type: 'auto', rounds: clamp(b.rounds, 0, 100000, 6) }).catch(() => {}); return; }
      if (act === 'nudge') { send(res, 200, { ok: true }); runChat(c, { type: 'nudge', agentId: b.agentId }).catch(() => {}); return; }
      if (act === 'clear') { stopChat(c.id); c.messages = []; c.unread = 0; saveChat(c); emit('chat', chatMeta(c)); emit('chat-cleared', { id: c.id }); return send(res, 200, { ok: true }); }
      if (act === 'export') { const md = '# ' + c.title + '\n\n' + c.messages.filter(x => x.role !== 'system').map(x => '**' + (x.role === 'user' ? settings.userName : x.name) + '** (' + new Date(x.t).toLocaleString() + ')\n\n' + x.text).join('\n\n---\n\n'); return send(res, 200, md, 'text/markdown; charset=utf-8', { 'content-disposition': 'attachment; filename="' + c.title.replace(/[^\w\- ]/g, '') + '.md"' }); } }
    if ((mm = p.match(/^\/api\/chats\/([\w]+)\/messages\/([\w]+)(\/regenerate)?$/))) { const c = chatOr404(mm[1]); if (!c) return; const msg = c.messages.find(x => x.id === mm[2]); if (!msg) return send(res, 404, { ok: false, error: 'Message not found.' });
      if (mm[3] && m === 'POST') { const a = agentById(msg.agentId); if (!a) return send(res, 400, { ok: false, error: 'That AI was deleted.' }); stopChat(c.id); const i = c.messages.indexOf(msg); if (c.type === 'dm') c.messages.splice(i); else c.messages.splice(i, 1); saveChat(c); emit('chat-reload', { id: c.id }); send(res, 200, { ok: true }); runChat(c, { type: 'nudge', agentId: a.id }).catch(() => {}); return; }
      if (m === 'PUT') { msg.text = String(b.text || '').slice(0, 20000); msg.edited = true; saveChat(c); emit('msg-edit', { chatId: c.id, msg }); return send(res, 200, { ok: true }); }
      if (m === 'DELETE') { c.messages.splice(c.messages.indexOf(msg), 1); saveChat(c); emit('msg-drop', { chatId: c.id, msgId: msg.id }); return send(res, 200, { ok: true }); } }
    if (p === '/api/actions' && m === 'POST') { const c = chats[b.chatId], msg = c && c.messages.find(v => v.id === b.msgId), x = msg && (msg.actions || []).find(v => v.id === b.id), ag = msg && agentById(msg.agentId); if (!x || !ag || x.status !== 'waiting') return send(res, 404, { ok: false, error: 'That request is gone.' });
      try { if (b.ok) { x.result = doAction(x, ag); x.status = 'done'; } else x.status = 'cancelled'; } catch (e) { x.status = 'failed'; x.result = String(e.message).slice(0, 160); }
      msg.text = (msg.text || '') ; saveChat(c); emit('chat-reload', { id: c.id }); return send(res, 200, { ok: true }); }
    if (p === '/api/files' && m === 'POST') { try { const ext = path.extname(String(b.name || '')) || '.txt', base = String(b.name || 'note').slice(0, String(b.name || 'note').length - path.extname(String(b.name || '')).length).replace(/[^\w \-]/g, '').slice(0, 50) || 'note'; let n = base + ext; for (let i = 2; fs.existsSync(safeFile(n)); i++) n = base + '-' + i + ext; fs.writeFileSync(safeFile(n), String(b.text || '').slice(0, 500000)); return send(res, 200, { ok: true, name: n }); } catch { return send(res, 400, { ok: false, error: 'Could not save that file.' }); } }
    if (p === '/api/files' && m === 'DELETE') { try { fs.unlinkSync(safeFile(u.searchParams.get('p'))); return send(res, 200, { ok: true }); } catch { return send(res, 404, { ok: false, error: 'Could not delete that file.' }); } }
    if (p === '/api/files' && m === 'GET') { try { const q = u.searchParams.get('p'); return send(res, 200, q ? { ok: true, text: fs.readFileSync(safeFile(q), 'utf8').slice(0, 200000) } : { ok: true, files: fs.readdirSync(safeFile('.'), { recursive: true }).filter(n => fs.statSync(safeFile(n)).isFile()).slice(0, 300) }); } catch (e) { return send(res, 404, { ok: false, error: 'Could not read that file.' }); } }
    if (p === '/api/perms') { if (m === 'POST') { if (!isLocal) return send(res, 403, { ok: false, error: 'Change permissions on the PC.' }); settings.perms = settings.perms || {}; settings.perms[b.id] = [].concat(b.perms || []).filter(k => PERMS[k]); saveSettings(); return send(res, 200, { ok: true }); } return send(res, 200, { ok: true, keys: Object.keys(PERMS), agents: agents.map(a => ({ id: a.id, name: a.name, perms: permsOf(a.id) })) }); }
    if (p === '/api/board') { const f = safeFile('tasks.md'); let all = []; try { all = fs.readFileSync(f, 'utf8').split('\n').filter(l => /^- \[[ x~]\] /.test(l)); } catch {}
      if (m === 'POST') { const i = +b.i, text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (b.op === 'add' && text) all.push('- [ ] ' + (agents.some(a => a.name === b.ai) ? b.ai + ': ' : '') + text);
        else if (b.op === 'move' && all[i] && ' ~x'.includes(b.to)) all[i] = '- [' + b.to + '] ' + all[i].slice(6);
        else if (b.op === 'remove' && all[i]) all.splice(i, 1);
        else if (b.op === 'start' && all[i]) { const job = all[i].slice(6), a = agents.find(v => job.startsWith(v.name + ': ')) || agentById(settings.managerId); if (!a || a.disabled) return send(res, 200, { ok: false, error: 'That AI is off.' }); all[i] = '- [~] ' + job; const dm = Object.values(chats).find(v => v.type === 'dm' && !v.temp && v.members[0].agentId === a.id) || createChat({ type: 'dm', agentIds: [a.id] }); runChat(dm, { type: 'user', text: 'Do this task now and save the result with write_file: ' + job }).catch(() => {}); }
        fs.writeFileSync(f, all.join('\n') + '\n'); }
      return send(res, 200, { ok: true, tasks: all.map(l => ({ s: l[3], text: l.slice(6) })), ais: agents.filter(a => !a.disabled).map(a => a.name) }); }
    if (p === '/api/raw') { try { const q = u.searchParams.get('p'); if (!/\.png$/i.test(q)) throw 0; const d = fs.readFileSync(safeFile(q)); res.writeHead(200, { 'content-type': 'image/png', 'x-content-type-options': 'nosniff' }); return res.end(d); } catch { return send(res, 404, { ok: false, error: 'No such picture.' }); } }
    if (p === '/api/mission') { let tasks = [], files = []; try { tasks = fs.readFileSync(safeFile('tasks.md'), 'utf8').split('\n').filter(l => l.startsWith('- [')); } catch {} try { files = fs.readdirSync(safeFile('.'), { recursive: true }).filter(n => !/\.godot|\.import/.test(n)).map(n => ({ n, t: fs.statSync(safeFile(n)) })).filter(v => v.t.isFile()).sort((x, y) => y.t.mtimeMs - x.t.mtimeMs).slice(0, 8).map(v => v.n); } catch {} return send(res, 200, { ok: true, auto: !!auto, tasks, files, agents: agents.map(a => ({ name: a.name, role: a.role, model: a.model || 'default', off: !!a.disabled })) }); }
    if (p === '/api/audit' && m === 'GET') return send(res, 200, { ok: true, items: audit.slice(-100).reverse() });
    if ((mm = p.match(/^\/api\/audit\/([\w]+)\/undo$/)) && m === 'POST') { const e = audit.find(x => x.id === mm[1]); if (!e) return send(res, 404, { ok: false, error: 'Not found.' }); if (e.undone) return send(res, 400, { ok: false, error: 'Already undone.' }); const t = agentById(e.targetId); if (!t) return send(res, 404, { ok: false, error: 'That AI was deleted.' });
      SNAP.forEach(k => { const v = e.before[k]; t[k] = v === null ? (k === 'rules' ? [] : k === 'disabled' ? false : k === 'temperature' ? 0.8 : '') : v; }); e.undone = true; saveAgents(); saveAudit(); emit('agents', { agents }); emit('audit', {}); return send(res, 200, { ok: true }); }
    if (p === '/api/setup/info' && m === 'GET') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' }); let drives = []; try { drives = ctx.drives ? await ctx.drives() : []; } catch {} return send(res, 200, { ok: true, dataDir: DIR, defaultDataDir: ctx.defaultDir || DIR, dataBytes: dirSize(DIR), modelsDir: settings.modelsDir || ollamaDefaultDir(), modelsCustom: !!settings.modelsDir, drives, ram: Math.round(os.totalmem() / 1073741824), platform: ctx.platform || process.platform }); }
    if (p === '/api/setup/data-dir' && m === 'POST') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' });
      const t = String(b.path || '').trim().replace(/^"|"$/g, ''); if (!t) return send(res, 400, { ok: false, error: 'Pick a folder.' }); if (!path.isAbsolute(t)) return send(res, 400, { ok: false, error: 'Use a full folder path, like D:\\SKAI.' });
      const target = path.basename(t).toLowerCase() === 'skai' ? t : path.join(t, 'SKAI'), cur = path.resolve(DIR), tg = path.resolve(target); if (tg === cur) return send(res, 200, { ok: true, same: true, dir: DIR });
      if (tg.startsWith(cur + path.sep) || cur.startsWith(tg + path.sep)) return send(res, 400, { ok: false, error: 'Pick a folder that is not inside the current data folder.' });
      flush(); const err = checkTarget(target, dirSize(DIR) * 1.2 + 1e6); if (err) return send(res, 400, { ok: false, error: err });
      try { copyTree(DIR, target); } catch (e) { return send(res, 500, { ok: false, error: 'Copy failed: ' + String(e.message).slice(0, 100) + '. Nothing was changed.' }); }
      try { ctx.setDataDir && ctx.setDataDir(target); } catch {} send(res, 200, { ok: true, restart: true, dir: target, old: DIR }); setTimeout(() => { try { ctx.restartWith && ctx.restartWith(target); } catch {} }, 500); return; }
    if (p === '/api/setup/models-dir' && m === 'POST') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' }); const t = String(b.path || '').trim().replace(/^"|"$/g, ''); if (!path.isAbsolute(t)) return send(res, 400, { ok: false, error: 'Use a full folder path, like D:\\Models.' }); return send(res, 200, { ok: true, job: startModelsDir(t, !!b.move) }); }
    if (p === '/api/setup/finish' && m === 'POST') { if (!isLocal(req)) return send(res, 403, { ok: false, error: 'Do this from the PC itself.' }); if (b.userName) settings.userName = String(b.userName).trim().slice(0, 30) || 'You'; if (b.internet != null) settings.internet = !!b.internet; settings.setupDone = true; saveSettings(); return send(res, 200, { ok: true, settings: publicSettings() }); }
    if (p === '/api/export' && m === 'GET') return send(res, 200, { settings: publicSettings(), agents, chats: Object.values(chats) }, 'application/json', { 'content-disposition': 'attachment; filename="skai-backup.json"' });
    send(res, 404, { ok: false, error: 'Not found' });
  }
  async function handle(req, res) {
    try {
      const u = new URL(req.url, 'http://x'), local = isLocal(req), p = u.pathname;
      const authed = local || validToken(cookieOf(req));
      // other websites must never be able to talk to this server while you are logged in or sitting at the PC
      const origin = req.headers.origin; if (origin && req.method !== 'GET' && req.method !== 'HEAD') { let oh = ''; try { oh = new URL(origin).host; } catch {} if (oh !== req.headers.host) return send(res, 403, { ok: false, error: 'Cross-site request blocked.' }); }
      if (p === '/api/login' && req.method === 'POST') { const b = await readBody(req, 2000); const r = login(b.pin, req.socket.remoteAddress); if (!r.ok) return send(res, 401, r); return send(res, 200, { ok: true }, 'application/json', { 'set-cookie': 'skai=' + r.token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000' }); }
      if (p === '/api/logout' && req.method === 'POST') { const t = cookieOf(req); settings.sessions = (settings.sessions || []).filter(s => s.h !== sha(t)); saveSettings(); return send(res, 200, { ok: true }, 'application/json', { 'set-cookie': 'skai=; Path=/; Max-Age=0' }); }
      if (p === '/api/session') return send(res, 200, { ok: true, authed, local, needsPin: !authed, hasPin: !!settings.pinHash });
      if (p.startsWith('/api/')) { if (!authed) return send(res, 401, { ok: false, error: 'Sign in first.', needsPin: true }); return await api(req, res, u); }
      // the website itself (the sign-in screen is part of the page, so the page is always served)
      let f = path.normalize(path.join(WEB, p === '/' ? 'index.html' : p)); if (!f.startsWith(path.normalize(WEB)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, 'index.html');
      send(res, 200, fs.readFileSync(f), MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', { 'cache-control': 'no-cache' });
    } catch (e) { try { send(res, 500, { ok: false, error: String((e && e.message) || e).slice(0, 160) }); } catch {} }
  }
  // Ollama started without a console makes Windows open a terminal for every model it loads.
  // Restart it once inside a hidden console; everything it launches then stays hidden.
  function hideOllama() {
    if ((ctx.platform || process.platform) !== 'win32') return;
    const script = "$m=[Environment]::GetEnvironmentVariable('OLLAMA_MODELS','User'); if($m){$env:OLLAMA_MODELS=$m}; $c=Get-Command ollama -ErrorAction SilentlyContinue; if($c){ Get-Process 'ollama app','ollama','ollama_llama_server','llama-server' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Seconds 1; Start-Process -FilePath $c.Source -ArgumentList 'serve' -WindowStyle Hidden }";
    cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { windowsHide: true, timeout: 30000 }, () => {});
  }
  async function start() {
  hideOllama();
  if (!settings.reset144) { if (agents.length) { try { fs.writeFileSync(path.join(DIR, 'agents-before-reset.json'), JSON.stringify(agents, null, 2)); } catch {} for (const ch of Object.values(chats)) if (ch.members.some(v => v.agentId !== 'quick')) removeChat(ch.id); agents = []; saveAgents(); } settings.managerId = ''; settings.reset144 = true; saveSettings(); }
  // Monday: the ready-made manager
  if (!agents.some(a => a.id === settings.managerId)) { let m = agents.find(a => /^monday/i.test(a.name)); if (!m) { m = cleanAgent({ name: 'Monday' }); agents.push(m); }
    Object.assign(m, { name: 'Monday', role: 'Manager', persona: 'Very short answers. You are kind but honest. You never just agree: say what is wrong and what would be better. You are very direct with the other AIs: give each one short, specific tasks, check real files, and tell them when work is missing or fake.' }); settings.managerId = m.id; saveAgents(); saveSettings(); }
  { const m = agents.find(a => a.id === settings.managerId); if (m && !settings.monday146) { m.persona = 'You are Monday, kind, honest and direct, the head manager of the SKdev team. Answer in one to three short sentences. Call the user sir. Do the next step without being asked twice.'; settings.monday146 = true; saveAgents(); saveSettings(); } }
  { const m = agents.find(a => a.id === settings.managerId); if (m && !(m.seesPrivate && m.seesGroups)) { m.seesPrivate = true; m.seesGroups = true; saveAgents(); } }
    if (server) return { ok: true, port: curPort };
    const host = settings.network ? '0.0.0.0' : '127.0.0.1'; let port = settings.port;
    for (let i = 0; i < 12; i++, port++) { try { await new Promise((res, rej) => { const s = http.createServer(handle); s.once('error', rej); s.listen(port, host, () => { server = s; s.removeListener('error', rej); res(); }); }); curPort = port; break; } catch (e) { if (e.code !== 'EADDRINUSE') return { ok: false, error: e.message }; } }
    if (!server) return { ok: false, error: 'No free port near ' + settings.port + '.' }; if (curPort !== settings.port) { settings.port = curPort; saveSettings(); } startScheduler(); return { ok: true, port: curPort };
  }
  async function stop() { flush(); Object.keys(runs).forEach(stopChat); clearInterval(ptimer); ptimer = null; clients.forEach(r => { try { r.end(); } catch {} }); clients.clear(); if (server) { const s = server; server = null; await new Promise(r => { s.close(r); s.closeAllConnections && s.closeAllConnections(); }); } }
  async function restart() { await stop(); return start(); }
  const status = () => ({ running: !!server, port: curPort, network: !!settings.network, urls: lanUrls(), busy: Object.keys(runs).length > 0, background: !!settings.network || agents.some(a => a.proactive && a.proactive.enabled) });
  return { start, stop, restart, status, flush, _: { settings: () => settings, agents: () => agents, chats, proactiveTick, systemFor, historyFor, pickNext, browse, jobs } };
}
module.exports = { create, CURATED, PRESET_TEAMS, PRESET_AGENTS };
