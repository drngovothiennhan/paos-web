'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  [OK] ' + name);
  } catch (err) {
    failed++;
    console.error('  [FAIL] ' + name + '\n    -> ' + (err && err.stack ? err.stack : err));
  }
}

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => { m.clear(); },
  };
}

(async () => {
  console.log('=== PAOS Web Lite — Bộ kiểm thử tự động ===');

  const N = require(path.join(ROOT, 'nao.js'));

  await test('1. Nạp đủ 5 kỹ năng lõi trong kynang/ds.json', () => {
    const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'kynang', 'ds.json'), 'utf8'));
    assert(Array.isArray(ds) && ds.length >= 5, 'Cần ít nhất 5 kỹ năng lõi');
    for (const f of ds) {
      const txt = fs.readFileSync(path.join(ROOT, 'kynang', f), 'utf8');
      const r = N.docKyNang(txt);
      assert(r.kyNang, 'Lỗi đọc kỹ năng ' + f + ': ' + r.loi);
    }
  });

  await test('2. Chợ kỹ năng cho-ky-nang/index.json khớp SHA-256 và docPaos()', async () => {
    const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'cho-ky-nang', 'index.json'), 'utf8'));
    assert.strictEqual(idx.chuan, 'paos-cho/1');
    assert(Array.isArray(idx.goi) && idx.goi.length >= 4);
    for (const item of idx.goi) {
      const p = path.join(ROOT, 'cho-ky-nang', item.tep);
      const buf = fs.readFileSync(p);
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      assert.strictEqual(sha, item.sha256, 'Sai SHA-256 ở gói ' + item.id);
      const r = await N.docPaos(new Uint8Array(buf));
      assert(r.goi, 'docPaos thất bại cho ' + item.id + ': ' + r.loi);
      assert.strictEqual(r.goi.manifest.id, item.id);
    }
  });

  await test('3. providers.js: đủ preset và buildRequest / parseResponse chuẩn từng hãng', () => {
    const P = require(path.join(ROOT, 'providers.js'));
    for (const id of ['deepseek', 'gemini', 'openai', 'claude', 'ollama', 'custom']) {
      assert(P.PRESETS[id], 'Thiếu preset: ' + id);
    }

    // DeepSeek (OpenAI-compatible)
    const dsReq = P.buildRequest({
      provider: 'deepseek',
      apiKey: 'test-key-ds',
      model: 'deepseek-chat',
      systemPrompt: 'Bạn là PAOS',
      messages: [{ role: 'user', content: 'Xin chào' }],
    });
    assert(dsReq.url.includes('api.deepseek.com'));
    assert.strictEqual(dsReq.headers.Authorization, 'Bearer test-key-ds');
    assert.strictEqual(dsReq.body.messages[0].role, 'system');
    assert.strictEqual(P.parseResponse('deepseek', { choices: [{ message: { content: '<think>abc</think>Chào bạn!' } }] }), 'Chào bạn!');

    // Gemini
    const gmReq = P.buildRequest({
      provider: 'gemini',
      apiKey: 'test-key-gm',
      model: 'gemini-2.5-flash',
      systemPrompt: 'Bạn là PAOS',
      messages: [{ role: 'user', content: '2+2?' }],
    });
    assert(gmReq.url.includes('generativelanguage.googleapis.com'));
    assert(gmReq.url.includes('gemini-2.5-flash:generateContent'));
    assert.strictEqual(gmReq.headers['x-goog-api-key'], 'test-key-gm');
    assert.strictEqual(P.parseResponse('gemini', { candidates: [{ content: { parts: [{ text: 'Bằng 4' }] } }] }), 'Bằng 4');

    // Claude
    const clReq = P.buildRequest({
      provider: 'claude',
      apiKey: 'test-key-cl',
      model: 'claude-sonnet-4-20250514',
      systemPrompt: 'Bạn là PAOS',
      messages: [{ role: 'user', content: 'Hi' }],
    });
    assert(clReq.url.includes('api.anthropic.com'));
    assert.strictEqual(clReq.headers['x-api-key'], 'test-key-cl');
    assert.strictEqual(clReq.headers['anthropic-dangerous-direct-browser-access'], 'true');
    assert.strictEqual(P.parseResponse('claude', { content: [{ type: 'text', text: 'Xin chào' }] }), 'Xin chào');

    // Ollama (không cần apiKey)
    const olReq = P.buildRequest({
      provider: 'ollama',
      baseUrl: 'http://localhost:11434',
      model: 'qwen3:1.7b',
      systemPrompt: 'Bạn là PAOS',
      messages: [{ role: 'user', content: 'Test' }],
    });
    assert.strictEqual(olReq.url, 'http://localhost:11434/api/chat');
    assert.strictEqual(P.parseResponse('ollama', { message: { content: 'OK local' } }), 'OK local');

    // Thiếu API key với cloud phải báo lỗi
    assert.throws(() => P.buildRequest({ provider: 'deepseek', apiKey: '', model: 'deepseek-chat', messages: [] }), /khóa API|API key/i);
  });

  await test('4. storage.js: hội thoại, ghi chú, việc, tìm hạt không dấu, sao lưu không lộ API key', () => {
    const S = require(path.join(ROOT, 'storage.js'));
    const store = S.createStore(makeMemoryStorage(), N);

    // Hội thoại
    const c1 = store.createChat('Ôn bài YHCT');
    store.appendMessage(c1.id, 'user', 'Huyệt Hợp Cốc nằm ở đâu?');
    store.appendMessage(c1.id, 'assistant', 'Ở hổ khẩu tay, giữa xương bàn ngón 1 và 2.');
    assert.strictEqual(store.listChats().length, 1);
    assert.strictEqual(store.searchChats('hop coc').length, 1);

    // Ghi chú & Việc
    store.addNote('Ghi chú buổi học châm cứu', 'hoc-tap');
    store.addTask('Ôn tập 12 đường kinh', '2026-12-20');
    assert.strictEqual(store.listNotes().length, 1);
    assert.strictEqual(store.listTasks().length, 1);

    // Hạt tri thức & tìm kiếm không dấu
    const res = store.addTextToBrain('duoc-lieu', 'y-khoa', 'Bạch truật có vị ngọt đắng, tính ấm, quy kinh Tỳ Vị, tác dụng kiện tỳ ích khí, táo thấp lợi thủy.');
    assert.strictEqual(res.added, 1);
    const hits = store.searchBrain('bach truat kien ty');
    assert(hits.length >= 1, 'Phải tìm thấy hạt khi gõ không dấu');

    // Lưu cấu hình AI có khóa API, rồi xuất sao lưu -> KHÔNG được chứa khóa API
    store.saveAiConfig({ provider: 'deepseek', apiKey: 'secret-demo-key-999', model: 'deepseek-chat' });
    const backup = store.exportBackup();
    const backupStr = JSON.stringify(backup);
    assert(!backupStr.includes('secret-demo-key-999'), 'Bản sao lưu mặc định KHÔNG được chứa API key');

    // Nhập lại sang kho mới
    const store2 = S.createStore(makeMemoryStorage(), N);
    store2.importBackup(backup);
    assert.strictEqual(store2.listNotes().length, 1);
    assert.strictEqual(store2.listTasks().length, 1);
    assert.strictEqual(store2.listChats().length, 1);
    assert.strictEqual(store2.listBrainSeeds().length, 1);
  });

  await test('5. Đủ tệp PWA và manifest.webmanifest hợp lệ', () => {
    for (const f of ['index.html', 'styles.css', 'app.js', 'providers.js', 'storage.js', 'nao.js', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'README.md', 'LICENSE']) {
      assert(fs.existsSync(path.join(ROOT, f)), 'Thiếu tệp: ' + f);
    }
    const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
    assert(mf.name && mf.short_name && mf.start_url);
    assert.strictEqual(mf.display, 'standalone');
    assert(Array.isArray(mf.icons) && mf.icons.length >= 1);

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(html.includes('manifest.webmanifest'), 'index.html thiếu link manifest');
    assert(html.includes('chẩn đoán') || html.includes('y khoa'), 'index.html thiếu cảnh báo y khoa');
  });

  await test('6. Kiểm tra cú pháp JS cho toàn bộ script trình duyệt', () => {
    for (const f of ['nao.js', 'providers.js', 'storage.js', 'app.js', 'sw.js']) {
      const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
      new vm.Script(code, { filename: f });
    }
  });

  await test('7. Quét sạch dữ liệu cá nhân (không lẫn thông tin riêng của chủ dự án)', () => {
    const banned = [
      /drtamphuc/i,
      /ngovothiennhan/i,
      /hiutmc/i,
      /129\.221\.144\.151/,
      /F:\\CLAUDE/i,
      /sk-[a-zA-Z0-9]{20,}/,
      /AIza[0-9A-Za-z_-]{30,}/,
    ];
    const checkFiles = ['index.html', 'styles.css', 'app.js', 'providers.js', 'storage.js', 'nao.js', 'manifest.webmanifest', 'sw.js', 'README.md'];
    for (const f of checkFiles) {
      const content = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const re of banned) {
        assert(!re.test(content), `Phát hiện chuỗi nhạy cảm ${re} trong ${f}`);
      }
    }
  });

  console.log(`\nKết quả: ${passed} đạt, ${failed} lỗi.`);
  if (failed > 0) process.exit(1);
})();
