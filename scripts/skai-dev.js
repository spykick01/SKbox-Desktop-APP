// Starts SKAI against fake model servers so the website can be tried in a browser: node scripts/skai-dev.js
const fs = require('fs'), os = require('os'), path = require('path');
const { fakeOllama, fakeLM } = require('./skai-fakes');
(async () => {
  const OP = 41434, LP = 41235, SP = +process.env.PORT || 41939, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skai-dev-'));
  await fakeOllama(OP); await fakeLM(LP);
  fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ port: SP, providers: [{ id: 'ollama', name: 'Ollama', kind: 'ollama', url: 'http://127.0.0.1:' + OP, key: '' }, { id: 'lmstudio', name: 'LM Studio', kind: 'openai', url: 'http://127.0.0.1:' + LP + '/v1', key: '' }] }));
  const hf = async (u, o) => /huggingface\.co/.test(u) ? { ok: true, json: async () => [{ id: 'bartowski/Llama-3.2-3B-Instruct-GGUF', downloads: 5000, likes: 90, tags: ['gguf', 'llama'] }] } : fetch(u, o);
  const eng = require('../src/lib/skai').create({ dir: tmp, webDir: path.join(__dirname, '..', 'lite', 'packages', 'ai', 'web'), fetch: hf, version: 'dev', drives: async () => [{ path: 'C:\\', label: 'C:', totalBytes: 5e11, freeBytes: 1e10 }, { path: 'D:\\', label: 'D:', totalBytes: 1e12, freeBytes: 7e11 }], setDataDir() {}, restartWith() {}, platform: 'win32', fast: true });
  console.log(JSON.stringify(await eng.start()));
})();
