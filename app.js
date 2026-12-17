/* Logic giao diện cho PAOS Web Lite (PWA cộng đồng, 100% client-side). */
(function () {
  'use strict';

  const N = window.PaosNao;
  const P = window.PaosProviders;
  const store = window.PaosStorage.createStore(window.localStorage, N);
  const $ = (id) => document.getElementById(id);

  let coreSkills = [];     // [{ kyNang, loi: true }]
  let allSkills = [];      // [{ kyNang, loi, bat, pack }]
  let activeChatId = null;
  let pendingAttachment = null; // { name, text }
  let deferredInstall = null;

  // ---------- PWA & Trạng thái mạng ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    const btn = $('installBtn');
    if (btn) btn.style.display = 'inline-block';
  });

  if ($('installBtn')) {
    $('installBtn').onclick = async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      $('installBtn').style.display = 'none';
    };
  }

  function updateStatusBadge() {
    const b = $('statusBadge');
    const cfg = store.getAiConfig();
    const preset = P.PRESETS[cfg.provider] || P.PRESETS.custom;
    if (!navigator.onLine) {
      b.textContent = 'Đang offline (lệnh ngắn sẵn sàng)';
      b.className = 'badge warn';
    } else if (!preset.needKey || cfg.apiKey) {
      b.textContent = preset.ten + ' sẵn sàng';
      b.className = 'badge ok';
    } else {
      b.textContent = 'Chế độ offline (chưa gắn API key)';
      b.className = 'badge';
    }
    const info = $('activeAiInfo');
    if (info) {
      info.textContent = (!preset.needKey || cfg.apiKey)
        ? preset.ten + ' · ' + (cfg.model || preset.defaultModel)
        : 'Chưa gắn khóa API — đang chạy lệnh offline (vào Cài đặt AI để dán khóa)';
    }
  }
  window.addEventListener('online', updateStatusBadge);
  window.addEventListener('offline', updateStatusBadge);

  // ---------- Chuyển tab ----------
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + target));
    };
  });

  // ---------- Điều khoản lần đầu ----------
  if (!store.isTermsAccepted()) {
    $('termsModal').classList.remove('hidden');
  }
  $('acceptTermsBtn').onclick = () => {
    store.acceptTerms();
    $('termsModal').classList.add('hidden');
  };

  // ---------- Kỹ năng & Bộ não ----------
  async function loadCoreSkills() {
    const out = [];
    try {
      const ds = await (await fetch('kynang/ds.json')).json();
      for (const f of ds) {
        const txt = await (await fetch('kynang/' + f)).text();
        const r = N.docKyNang(txt);
        if (r.kyNang) out.push({ kyNang: r.kyNang, loi: true, pack: 'loi' });
      }
    } catch { /* offline chưa cache đủ */ }
    coreSkills = out;
    refreshSkills();
  }

  function refreshSkills() {
    const off = store.getDisabledSkills();
    const merged = coreSkills.map((s) => Object.assign({}, s, { bat: !off.has(s.kyNang.id) }));
    for (const item of store.listUserSkillsRaw()) {
      const r = N.docKyNang(item.raw);
      if (r.kyNang && !merged.some((x) => x.kyNang.id === r.kyNang.id)) {
        merged.push({ kyNang: r.kyNang, loi: false, pack: item.pack, bat: !off.has(r.kyNang.id) });
      }
    }
    allSkills = merged;
    renderSkills();
    renderBrainStats();
  }

  function allowedTools() {
    return new Set([
      ...N.CONG_CU_LOI,
      ...allSkills.filter((s) => s.bat).flatMap((s) => s.kyNang.congCu),
    ]);
  }

  function renderSkills() {
    const box = $('skillsList');
    box.textContent = '';
    for (const s of allSkills) {
      const wrap = document.createElement('label');
      wrap.className = 'item-card row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = s.bat;
      cb.onchange = () => {
        store.setSkillEnabled(s.kyNang.id, cb.checked);
        s.bat = cb.checked;
      };
      const meta = document.createElement('div');
      meta.style.flex = '1';
      const strong = document.createElement('strong');
      strong.textContent = s.kyNang.ten + (s.loi ? ' (Lõi)' : '');
      const desc = document.createElement('div');
      desc.className = 'muted small';
      desc.textContent = 'Nhóm: ' + s.kyNang.nhom + (s.kyNang.congCu.length ? ' · Công cụ: ' + s.kyNang.congCu.join(', ') : '');
      meta.append(strong, desc);
      wrap.append(cb, meta);
      box.appendChild(wrap);
    }
  }

  function renderBrainStats() {
    const seeds = store.listBrainSeeds();
    $('brainStat').textContent = N.hienThi(seeds.length);

    const packsBox = $('packsList');
    packsBox.textContent = '';
    const packs = store.listPacks();
    if (!packs.length) {
      const p = document.createElement('div');
      p.className = 'muted small';
      p.textContent = 'Chưa nạp gói .paos nào. Bạn có thể cài ngay từ Chợ kỹ năng ở trên.';
      packsBox.appendChild(p);
      return;
    }
    for (const pk of packs) {
      const div = document.createElement('div');
      div.className = 'item-card between';
      const left = document.createElement('div');
      const t = document.createElement('strong');
      t.textContent = pk.ten + (pk.phienBan ? ' v' + pk.phienBan : '');
      const m = document.createElement('div');
      m.className = 'muted small';
      m.textContent = pk.soHat + ' hạt · ' + pk.soKyNang + ' kỹ năng';
      left.append(t, m);
      const rm = document.createElement('button');
      rm.className = 'btn danger sm';
      rm.textContent = 'Gỡ';
      rm.onclick = () => {
        store.removePack(pk.id);
        refreshSkills();
        loadMarket();
      };
      div.append(left, rm);
      packsBox.appendChild(div);
    }
  }

  async function sha256HexBytes(u8) {
    const hash = await crypto.subtle.digest('SHA-256', u8);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function loadMarket() {
    const box = $('marketList');
    box.textContent = 'Đang tải danh mục Chợ kỹ năng…';
    const marketUrl = (store.getAiConfig().marketUrl || 'cho-ky-nang/index.json').trim();
    try {
      const res = await fetch(marketUrl);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const idx = await res.json();
      const base = marketUrl.slice(0, marketUrl.lastIndexOf('/') + 1);
      const installed = new Set(store.listPacks().map((p) => p.id));
      box.textContent = '';
      for (const item of idx.goi || []) {
        const card = document.createElement('div');
        card.className = 'item-card stack';
        const head = document.createElement('div');
        head.className = 'between';
        const title = document.createElement('strong');
        title.textContent = item.ten;
        const btn = document.createElement('button');
        btn.className = installed.has(item.id) ? 'btn sec sm' : 'btn sm';
        btn.textContent = installed.has(item.id) ? 'Cài lại' : 'Cài 1 chạm';
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = 'Đang kiểm tra…';
          try {
            const resp = await fetch(base + item.tep);
            if (!resp.ok) throw new Error('Không tải được gói');
            const buf = new Uint8Array(await resp.arrayBuffer());
            if (item.sha256) {
              const sha = await sha256HexBytes(buf);
              if (sha.toLowerCase() !== item.sha256.toLowerCase()) {
                throw new Error('Sai mã băm SHA-256, từ chối nạp gói.');
              }
            }
            const parsed = await N.docPaos(buf);
            if (!parsed.goi) throw new Error(parsed.loi);
            const st = store.installPaosPack(parsed.goi, coreSkills.map((s) => s.kyNang.id));
            $('paosMsg').textContent = 'Đã cài "' + item.ten + '": ' + st.soHat + ' hạt, ' + st.soKyNang + ' kỹ năng.';
            refreshSkills();
            loadMarket();
          } catch (err) {
            $('paosMsg').textContent = 'Lỗi cài gói: ' + err.message;
            btn.disabled = false;
            btn.textContent = 'Thử lại';
          }
        };
        head.append(title, btn);

        const desc = document.createElement('div');
        desc.className = 'muted small';
        desc.textContent = item.moTa || '';
        const meta = document.createElement('div');
        meta.className = 'muted small';
        meta.textContent = 'Tác giả: ' + (item.tacGia || 'Cộng đồng') + ' · ' + (item.soKyNang || 0) + ' kỹ năng · ' + (item.giayPhep || 'Mở');
        card.append(head, desc, meta);
        box.appendChild(card);
      }
    } catch (err) {
      box.textContent = 'Chưa tải được Chợ kỹ năng (' + err.message + '). Bạn vẫn có thể nạp tệp .paos trực tiếp từ máy.';
    }
  }

  $('reloadMarketBtn').onclick = loadMarket;
  $('importPaosBtn').onclick = () => $('importPaosFile').click();
  $('importPaosFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = '';
    const buf = new Uint8Array(await f.arrayBuffer());
    if (buf[0] === 0x50 && buf[1] === 0x4b) {
      const r = await N.docPaos(buf);
      if (!r.goi) { $('paosMsg').textContent = 'Không nạp được: ' + r.loi; return; }
      const st = store.installPaosPack(r.goi, coreSkills.map((s) => s.kyNang.id));
      $('paosMsg').textContent = 'Đã nạp "' + r.goi.manifest.ten + '": ' + st.soHat + ' hạt, ' + st.soKyNang + ' kỹ năng.';
      refreshSkills();
      return;
    }
    const text = new TextDecoder().decode(buf);
    const r = N.docKyNang(text);
    if (!r.kyNang) { $('paosMsg').textContent = 'Không nạp được: ' + r.loi; return; }
    if (coreSkills.some((s) => s.kyNang.id === r.kyNang.id)) {
      $('paosMsg').textContent = 'Trùng id với kỹ năng lõi.';
      return;
    }
    store.addUserSkillRaw(r.kyNang.id, text);
    $('paosMsg').textContent = 'Đã nạp kỹ năng: ' + r.kyNang.ten;
    refreshSkills();
  };

  $('addSeedBtn').onclick = () => {
    const src = $('seedSource').value.trim() || 'ghi-chep-ca-nhan';
    const txt = $('seedText').value.trim();
    if (txt.length < 40) {
      $('paosMsg').textContent = 'Đoạn văn bản cần tối thiểu 40 ký tự để tạo Hạt tri thức.';
      return;
    }
    const r = store.addTextToBrain(src, 'ca-nhan', txt);
    $('seedText').value = '';
    $('paosMsg').textContent = 'Đã tách thêm ' + r.added + ' hạt tri thức vào Bộ não.';
    renderBrainStats();
  };

  // ---------- Thi hành công cụ PAOS ----------
  function executeTool(goi) {
    const g = N.lamSachCongCu(goi);
    const p = g.thamSo;
    switch (g.ten) {
      case 'ghi_chu':
        store.addNote(p.noi_dung, 'ghi-chu', 'Ghi chú nhanh');
        renderNotes();
        return 'Đã ghi chú: ' + p.noi_dung.slice(0, 90);
      case 'them_viec':
        store.addTask(p.tieu_de, p.han || '');
        renderTasks();
        return 'Đã thêm việc: ' + p.tieu_de.slice(0, 90) + (p.han ? ' (hạn ' + p.han + ')' : '');
      case 'tinh':
        try { return p.bieu_thuc + ' = ' + N.dinhDangSo(N.tinh(p.bieu_thuc)); }
        catch (e) { return 'Chưa tính được: ' + e.message; }
      case 'gio_ngay':
        return new Date().toLocaleString('vi-VN', { dateStyle: 'full', timeStyle: 'short' });
      case 'tim_tri_thuc': {
        const hits = store.searchBrain(p.cau_hoi, 4);
        if (!hits.length) return 'Chưa thấy nội dung liên quan trong Bộ não cục bộ.';
        return hits.map((h) => '[' + h.nguon + '] ' + h.text).join('\n\n');
      }
      case 'mo_man_hinh':
      case 'mo_ung_dung':
        return 'Lệnh mở ứng dụng trên thiết bị chỉ hỗ trợ ở bản PAOS Android.';
      default:
        return 'Công cụ không có trong danh mục.';
    }
  }

  function buildSystemPrompt(userQuery) {
    const cp = allowedTools();
    const active = allSkills.filter((s) => s.bat).map((s) => s.kyNang);
    const lq = userQuery.toLowerCase();
    const guides = active
      .filter((k) => k.huongDan)
      .map((k) => '[' + k.ten + '] ' + k.huongDan)
      .join('\n')
      .slice(0, 1200);
    const examples = active
      .filter((k) => k.kichHoat.some((x) => x && lq.includes(x.toLowerCase())))
      .flatMap((k) => k.vidu)
      .slice(0, 3)
      .map((v) => 'Hỏi: ' + v.hoi + '\nĐáp: ' + (v.tra != null ? v.tra : '@@CC ' + JSON.stringify({ cong_cu: v.goi.cong_cu, tham_so: v.goi.tham_so })))
      .join('\n');

    const seeds = store.searchBrain(userQuery, 3);
    const rag = seeds.length
      ? '\n\nTri thức liên quan từ Bộ não cục bộ:\n' + seeds.map((h) => '- [' + h.nguon + '] ' + h.text).join('\n')
      : '';

    return (
      'Bạn là PAOS, trợ lý AI cá nhân. Trả lời tiếng Việt rõ ràng, ngắn gọn, trung thực. ' +
      'Không chẩn đoán bệnh, không kê đơn; nội dung y khoa chỉ để tham khảo học tập.\n' +
      'Khi cần gọi công cụ cục bộ, viết ĐÚNG MỘT dòng rồi dừng: @@CC {"cong_cu":"<tên>","tham_so":{...}}. ' +
      'Công cụ cho phép: ' + [...cp].filter((x) => x !== 'mo_man_hinh' && x !== 'mo_ung_dung').join(', ') + '.' +
      (guides ? '\n\nKỹ năng đang bật:\n' + guides : '') +
      (examples ? '\n\nVí dụ:\n' + examples : '') +
      rag
    );
  }

  // ---------- Hội thoại (Chat) ----------
  function ensureActiveChat() {
    const list = store.listChats();
    if (!activeChatId || !list.some((c) => c.id === activeChatId)) {
      if (list.length) activeChatId = list[0].id;
      else activeChatId = store.createChat('Hội thoại mới').id;
    }
    return store.getChat(activeChatId);
  }

  function renderChatList() {
    const q = $('chatSearch').value.trim();
    const list = store.searchChats(q);
    const box = $('chatList');
    box.textContent = '';
    for (const c of list) {
      const row = document.createElement('div');
      row.className = 'chat-item' + (c.id === activeChatId ? ' active' : '');
      const span = document.createElement('span');
      span.textContent = c.title;
      row.onclick = () => {
        activeChatId = c.id;
        renderChatList();
        renderActiveChat();
      };
      row.appendChild(span);
      box.appendChild(row);
    }
  }

  function renderActiveChat() {
    const chat = ensureActiveChat();
    $('activeChatTitle').textContent = chat.title;
    const log = $('chatLog');
    log.textContent = '';
    if (!chat.messages.length) {
      const empty = document.createElement('div');
      empty.className = 'msg assistant';
      empty.textContent = 'Xin chào! Bạn có thể dùng ngay lệnh offline (“tính 15% của 2 400 000”, “ghi chú …”, “thêm việc … ngày mai”, “mấy giờ rồi”) hoặc vào mục Cài đặt AI để dán khóa API (DeepSeek, Gemini, OpenAI, Claude, Ollama) để hỏi đáp tự do.';
      log.appendChild(empty);
      return;
    }
    for (const m of chat.messages) {
      const div = document.createElement('div');
      div.className = 'msg ' + (m.role === 'user' ? 'user' : 'assistant');
      div.textContent = m.content;
      log.appendChild(div);
    }
    log.scrollTop = log.scrollHeight;
  }

  async function sendQuestion(rawText) {
    let q = String(rawText || '').trim();
    if (!q && !pendingAttachment) return;

    const chat = ensureActiveChat();
    let displayText = q;
    let promptText = q;
    if (pendingAttachment) {
      displayText = (q ? q + '\n' : '') + '📎 [' + pendingAttachment.name + ']';
      promptText = (q || 'Hãy tóm tắt tệp đính kèm sau:') + '\n\n--- Nội dung tệp ' + pendingAttachment.name + ' ---\n' + pendingAttachment.text.slice(0, 18000);
      pendingAttachment = null;
      $('attachPreview').style.display = 'none';
      $('attachPreview').textContent = '';
    }

    store.appendMessage(chat.id, 'user', displayText);
    renderChatList();
    renderActiveChat();

    // 1. Kiểm tra lệnh cứng offline trước (chạy tức thì, không tốn token)
    const cp = allowedTools();
    if (!displayText.includes('📎 [')) {
      const rule = N.phanTich(q);
      if (rule && !N.kiemTraCongCu(rule, cp)) {
        store.appendMessage(chat.id, 'assistant', '✓ ' + executeTool(rule));
        renderActiveChat();
        return;
      }
    }

    // 2. Gọi AI BYOK nếu đã cấu hình
    const cfg = store.getAiConfig();
    const preset = P.PRESETS[cfg.provider] || P.PRESETS.custom;
    if (preset.needKey && !cfg.apiKey) {
      store.appendMessage(
        chat.id,
        'assistant',
        'Chưa có khóa API nên PAOS đang chạy chế độ offline (lệnh ngắn: ghi chú, thêm việc, tính toán, xem giờ). Hãy vào tab "Cài đặt AI" để dán khóa DeepSeek / Gemini / OpenAI / Claude hoặc chọn Ollama chạy trên máy.'
      );
      renderActiveChat();
      return;
    }

    const log = $('chatLog');
    const wait = document.createElement('div');
    wait.className = 'msg assistant';
    wait.textContent = '⏳ Đang trả lời…';
    log.appendChild(wait);
    log.scrollTop = log.scrollHeight;

    try {
      const freshChat = store.getChat(chat.id);
      const history = freshChat.messages.slice(-12, -1).map((m) => ({ role: m.role, content: m.content }));
      history.push({ role: 'user', content: promptText });

      const reply = await P.ask({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        model: cfg.model || preset.defaultModel,
        baseUrl: cfg.baseUrl,
        systemPrompt: buildSystemPrompt(q),
        messages: history,
      });

      const toolCall = N.timCongCu(reply);
      let finalReply = reply || '(không có nội dung)';
      if (toolCall.loai === 'co') {
        const g = N.lamSachCongCu(toolCall.goi);
        const err = N.kiemTraCongCu(g, cp);
        const before = toolCall.truoc ? toolCall.truoc.replace(/^[ \t]*@@.*$/gm, '').trim() + '\n' : '';
        finalReply = before + '✓ ' + (err ? 'Chưa thực hiện được: ' + err : executeTool(g));
      } else if (toolCall.loai === 'loi') {
        finalReply = reply.replace(/^[ \t]*@@.*$/gm, '').trim() || 'Mình chưa hiểu rõ thao tác cần làm, bạn nói lại giúp nhé.';
      }

      store.appendMessage(chat.id, 'assistant', finalReply);
    } catch (err) {
      store.appendMessage(chat.id, 'assistant', 'Không gọi được AI (' + preset.ten + '): ' + err.message);
    }
    renderActiveChat();
    renderChatList();
  }

  $('newChatBtn').onclick = () => {
    const c = store.createChat('Hội thoại mới');
    activeChatId = c.id;
    renderChatList();
    renderActiveChat();
  };

  $('clearChatBtn').onclick = () => {
    if (!activeChatId) return;
    store.deleteChat(activeChatId);
    activeChatId = null;
    renderChatList();
    renderActiveChat();
  };

  $('chatSearch').oninput = renderChatList;

  $('chatForm').onsubmit = (e) => {
    e.preventDefault();
    const val = $('chatInput').value;
    $('chatInput').value = '';
    sendQuestion(val);
  };

  $('chatInput').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('chatForm').requestSubmit();
    }
  };

  $('quickChips').querySelectorAll('.chip').forEach((chip) => {
    chip.onclick = () => sendQuestion(chip.dataset.q);
  });

  $('attachBtn').onclick = () => $('attachInput').click();
  $('attachInput').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = '';
    const text = await f.text();
    pendingAttachment = { name: f.name, text };
    $('attachPreview').textContent = '📎 Đã đính kèm: ' + f.name + ' (' + text.length + ' ký tự)';
    $('attachPreview').style.display = 'block';
  };

  // ---------- Ghi chú & Việc ----------
  function renderNotes() {
    const box = $('notesList');
    box.textContent = '';
    const notes = store.listNotes();
    if (!notes.length) {
      box.innerHTML = '<div class="muted small">Chưa có ghi chú nào.</div>';
      return;
    }
    for (const n of notes) {
      const card = document.createElement('div');
      card.className = 'item-card stack';
      const head = document.createElement('div');
      head.className = 'between';
      const title = document.createElement('strong');
      title.textContent = (n.loai === 'hoc-tap' ? '📘 ' : '📝 ') + (n.title || 'Ghi chú');
      const del = document.createElement('button');
      del.className = 'btn danger sm';
      del.textContent = 'Xoá';
      del.onclick = () => { store.deleteNote(n.id); renderNotes(); };
      head.append(title, del);

      const body = document.createElement('div');
      body.style.whiteSpace = 'pre-wrap';
      body.textContent = n.text;

      const time = document.createElement('div');
      time.className = 'muted small';
      time.textContent = new Date(n.luc || Date.now()).toLocaleString('vi-VN');
      card.append(head, body, time);
      box.appendChild(card);
    }
  }

  $('saveNoteBtn').onclick = () => {
    const body = $('noteBody').value.trim();
    if (!body) return;
    store.addNote(body, $('noteType').value, $('noteTitle').value.trim() || 'Ghi chú');
    $('noteTitle').value = '';
    $('noteBody').value = '';
    renderNotes();
  };

  $('summarizeNoteBtn').onclick = () => {
    const title = $('noteTitle').value.trim();
    const body = $('noteBody').value.trim();
    if (!body) return;
    document.querySelector('[data-tab="chat"]').click();
    sendQuestion('Hãy tóm tắt nội dung sau thành 3 ý chính rõ ràng và 2 câu hỏi ôn tập' + (title ? ' (Chủ đề: ' + title + ')' : '') + ':\n\n' + body);
  };

  $('exportNotesBtn').onclick = () => {
    const md = store.listNotes().map((n) => '## ' + (n.title || 'Ghi chú') + '\n\n' + n.text).join('\n\n---\n\n');
    downloadText('paos-ghi-chu.md', md || '# Chưa có ghi chú', 'text/markdown;charset=utf-8');
  };

  function renderTasks() {
    const box = $('tasksList');
    box.textContent = '';
    const tasks = store.listTasks();
    if (!tasks.length) {
      box.innerHTML = '<div class="muted small">Chưa có việc cần làm.</div>';
      return;
    }
    for (const t of tasks) {
      const card = document.createElement('div');
      card.className = 'item-card between';
      const label = document.createElement('label');
      label.className = 'row';
      label.style.flex = '1';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!t.done;
      cb.onchange = () => { store.toggleTask(t.id); renderTasks(); };
      const txt = document.createElement('span');
      txt.className = t.done ? 'task-done' : '';
      txt.textContent = t.title + (t.han ? ' — hạn ' + t.han : '');
      label.append(cb, txt);

      const del = document.createElement('button');
      del.className = 'btn danger sm';
      del.textContent = 'Xoá';
      del.onclick = () => { store.deleteTask(t.id); renderTasks(); };
      card.append(label, del);
      box.appendChild(card);
    }
  }

  $('addTaskBtn').onclick = () => {
    const title = $('taskTitle').value.trim();
    if (!title) return;
    store.addTask(title, $('taskDue').value);
    $('taskTitle').value = '';
    $('taskDue').value = '';
    renderTasks();
  };

  // ---------- Cài đặt AI & Sao lưu ----------
  function initSettings() {
    const sel = $('aiProvider');
    sel.textContent = '';
    for (const preset of Object.values(P.PRESETS)) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.ten;
      sel.appendChild(opt);
    }
    const cfg = store.getAiConfig();
    sel.value = cfg.provider || 'deepseek';
    applyProviderUI(sel.value, cfg);

    sel.onchange = () => {
      const preset = P.PRESETS[sel.value] || P.PRESETS.custom;
      applyProviderUI(sel.value, {
        provider: sel.value,
        model: preset.defaultModel,
        baseUrl: sel.value === 'ollama' || sel.value === 'custom' ? preset.baseUrl : '',
        apiKey: $('aiKey').value,
      });
    };
  }

  function applyProviderUI(providerId, cfg) {
    const preset = P.PRESETS[providerId] || P.PRESETS.custom;
    $('providerNote').textContent = preset.note || '';
    $('aiModel').value = cfg.model || preset.defaultModel || '';
    $('aiBaseUrl').value = cfg.baseUrl || (providerId === 'ollama' || providerId === 'custom' ? preset.baseUrl : '');
    $('aiKey').value = cfg.apiKey || '';
    const dl = $('modelSuggestions');
    dl.textContent = '';
    for (const m of preset.models || []) {
      const o = document.createElement('option');
      o.value = m;
      dl.appendChild(o);
    }
  }

  $('toggleKeyBtn').onclick = () => {
    const inp = $('aiKey');
    const isPass = inp.type === 'password';
    inp.type = isPass ? 'text' : 'password';
    $('toggleKeyBtn').textContent = isPass ? 'Ẩn' : 'Hiện';
  };

  $('saveAiBtn').onclick = () => {
    store.saveAiConfig({
      provider: $('aiProvider').value,
      model: $('aiModel').value.trim(),
      baseUrl: $('aiBaseUrl').value.trim(),
      apiKey: $('aiKey').value.trim(),
    });
    $('aiMsg').textContent = 'Đã lưu cấu hình AI trên trình duyệt này.';
    updateStatusBadge();
  };

  $('clearKeyBtn').onclick = () => {
    store.clearApiKey();
    $('aiKey').value = '';
    $('aiMsg').textContent = 'Đã xoá khóa API khỏi trình duyệt.';
    updateStatusBadge();
  };

  $('testAiBtn').onclick = async () => {
    $('saveAiBtn').click();
    const cfg = store.getAiConfig();
    $('aiMsg').textContent = '⏳ Đang kiểm tra kết nối…';
    try {
      const reply = await P.ask({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        systemPrompt: 'Trả lời cực ngắn bằng tiếng Việt.',
        messages: [{ role: 'user', content: 'Trả lời đúng 2 chữ: Kết nối OK' }],
      });
      $('aiMsg').textContent = '✓ Thành công: ' + reply.slice(0, 120);
    } catch (err) {
      $('aiMsg').textContent = '✕ Lỗi kết nối: ' + err.message;
    }
  };

  function downloadText(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $('exportBackupBtn').onclick = () => {
    const data = store.exportBackup();
    downloadText('paos-web-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 2));
    $('backupMsg').textContent = 'Đã xuất tệp sao lưu (không kèm khóa API).';
  };

  $('importBackupBtn').onclick = () => $('importBackupFile').click();
  $('importBackupFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = '';
    try {
      const data = JSON.parse(await f.text());
      store.importBackup(data);
      $('backupMsg').textContent = 'Đã khôi phục dữ liệu thành công.';
      activeChatId = null;
      refreshSkills();
      renderChatList();
      renderActiveChat();
      renderNotes();
      renderTasks();
      initSettings();
      updateStatusBadge();
    } catch (err) {
      $('backupMsg').textContent = 'Không khôi phục được: ' + err.message;
    }
  };

  // ---------- Khởi chạy ----------
  initSettings();
  updateStatusBadge();
  renderChatList();
  renderActiveChat();
  renderNotes();
  renderTasks();
  loadCoreSkills();
  loadMarket();
})();
