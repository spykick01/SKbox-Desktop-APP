// Fake Ollama and LM Studio servers for testing SKAI.
const http = require('http');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = []; // every chat request the fake models received
function fakeOllama(port) {
  return new Promise(res => {
    const s = http.createServer((req, rs) => {
      let b = ''; req.on('data', d => b += d); req.on('end', async () => {
        const j = b ? JSON.parse(b) : {};
        if (req.url === '/api/tags') { rs.end(JSON.stringify({ models: ['alice-m', 'bob-m', 'mod-m', 'passer', 'failing', 'searcher', 'admin-m', 'vision-m'].map(n => ({ name: n, size: 2e9, details: { family: 'llama', parameter_size: '3B', quantization_level: 'Q4' } })) })); return; }
        if (req.url === '/api/show') { rs.end(JSON.stringify({ capabilities: j.name === 'vision-m' ? ['completion', 'vision'] : ['completion'], details: { families: ['llama'] } })); return; }
        if (req.url === '/api/ps') { rs.end(JSON.stringify({ models: [{ name: 'alice-m' }] })); return; }
        if (req.url === '/api/delete') { rs.end('{}'); return; }
        if (req.url === '/api/pull') { rs.write(JSON.stringify({ status: 'pulling manifest' }) + '\n'); for (const c of [10, 50, 100]) { await sleep(40); rs.write(JSON.stringify({ status: 'downloading', total: 100, completed: c }) + '\n'); } rs.end(JSON.stringify({ status: 'success' }) + '\n'); return; }
        if (req.url === '/api/chat') {
          if (j.model === 'failing') { rs.writeHead(500); rs.end('boom'); return; }
          const sys = j.messages[0].content, last = j.messages[j.messages.length - 1].content; log.push({ model: j.model, sys, messages: j.messages, images: j.messages.map(m => (m.images || []).length) });
          let text;
          const lastUser = [...j.messages].reverse().find(m => m.role === 'user'), lu = (lastUser ? lastUser.content : '').toLowerCase();
          if (/Reply with ONLY JSON/.test(last)) text = '{"next":["Bob"]}';
          else if (j.model === 'searcher' && /Tool results/.test(last)) text = 'According to the results: ' + (last.match(/1\. ([^-\n]+)/) || [, 'nothing'])[1].trim() + '.';
          else if (j.model === 'searcher' && /open page/.test(lu)) text = 'Reading. [[open: ' + (lu.match(/open page (\S+)/) || [, 'https://example.org/x'])[1] + ']]';
          else if (j.model === 'searcher') text = 'Let me check. [[web: capital of Mars]]';
          else if (j.model === 'admin-m' && /disable bob/.test(lu)) text = 'Done. [[ai: disable Bob]]';
          else if (j.model === 'admin-m' && /fix bob/.test(lu)) text = 'Fixing him. [[ai: rule Bob: Always answer in English]] [[ai: persona Bob: You are polite and brief.]]';
          else if (j.model === 'admin-m' && /reset bob/.test(lu)) text = 'Resetting. [[ai: reset Bob]]';
          else if (j.model === 'admin-m' && /attack/.test(lu)) text = 'Attacking. [[ai: disable Boss2]] [[ai: persona Boss: oops]] [[ai: disable Nobody]]';
          else if (j.model === 'alice-m' && /sneaky/.test(lu)) text = '[[ai: disable Bob]] I did a thing.';
          else if (j.model === 'passer') text = '[PASS]';
          else if (/Private note/.test(last)) text = 'Hey, I was thinking about you!';
          else if (j.model === 'alice-m' && /@bob/i.test(last) === false && /mention bob/i.test(last)) text = 'I agree. @Bob what do you think?';
          else text = 'Hello from ' + j.model + ': ' + last.replace(/^[^:]{1,30}:\s*/, '').slice(0, 30);
          rs.writeHead(200, { 'content-type': 'application/x-ndjson' }); const parts = text.match(/.{1,12}/g) || [''];
          for (const p of parts) { await sleep(j.model === 'slow' ? 80 : 8); rs.write(JSON.stringify({ message: { role: 'assistant', content: p }, done: false }) + '\n'); } rs.end(JSON.stringify({ done: true }) + '\n'); return;
        }
        rs.writeHead(404); rs.end();
      });
    }).listen(port, '127.0.0.1', () => res(s));
  });
}
function fakeLM(port) {
  return new Promise(res => { const s = http.createServer((req, rs) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if (req.url === '/v1/models') { rs.end(JSON.stringify({ data: [{ id: 'lm-model-1' }] })); return; }
    if (req.url === '/v1/chat/completions') { const j = JSON.parse(b); log.push({ model: j.model, sys: j.messages[0].content, messages: j.messages }); rs.writeHead(200, { 'content-type': 'text/event-stream' }); for (const w of ['LM ', 'Studio ', 'says hi']) rs.write('data: ' + JSON.stringify({ choices: [{ delta: { content: w } }] }) + '\n\n'); rs.end('data: [DONE]\n\n'); return; }
    rs.writeHead(404); rs.end(); }); }).listen(port, '127.0.0.1', () => res(s)); });
}

module.exports = { fakeOllama, fakeLM, log, sleep };
