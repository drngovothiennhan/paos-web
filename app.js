/* Logic giao diện cho PAOS Web Lite (PWA cộng đồng, đồng bộ thiết kế PAOS Web chính). */
(function () {
  'use strict';

  const N = window.PaosNao;
  const P = window.PaosProviders;
  const store = window.PaosStorage.createStore(window.localStorage, N);
  const $ = (id) => document.getElementById(id);

  let coreSkills = [];
  let allSkills = [];
  let activeChatId = null;
  let pendingAttachment = null;
  let deferredInstall = null;
  let toastTimer = null;

  const PROVIDER_COLORS = {
    deepseek: '#2563eb',
    gemini: '#0d9488',
    openai: '#10a37f',
    claude: '#d97706',
    ollama: '#6366f1',
    custom: '#475569',
  };

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // ---------- Theme & Style (Sáng/Tối + Ngọc/Giấy/Obsidian) ----------
  function applyAppearance() {
    const savedTheme = localStorage.getItem('paos.web.theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const savedStyle = localStorage.getItem('paos.web.style') || 'default';
    document.documentElement.dataset.theme = savedTheme;
    if (savedStyle === 'default') delete document.documentElement.dataset.style;
    else document.documentElement.dataset.style = savedStyle;

    const meta = $('metaThemeColor');
    if (meta) meta.content = savedTheme === 'dark' ? '#081211' : '#e9f4f2';

    document.querySelectorAll('[data-style-pick]').forEach((b) => {
      b.classList.toggle('on', b.dataset.stylePick === savedStyle);
    });
  }

  function toggleTheme() {
    const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('paos.web.theme', cur);
    applyAppearance();
  }

  if ($('themeToggle')) $('themeToggle').onclick = toggleTheme;
  if ($('mobThemeBtn')) $('mobThemeBtn').onclick = toggleTheme;
  document.querySelectorAll('[data-style-pick]').forEach((b) => {
    b.onclick = () => {
      localStorage.setItem('paos.web.style', b.dataset.stylePick);
      applyAppearance();
    };
  });
  applyAppearance();

  // ---------- PWA & Service Worker ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if ($('installBtn')) $('installBtn').style.display = 'inline-flex';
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

  // ---------- Điều hướng View ----------
  function go(viewName) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + viewName));
    document.querySelectorAll('[data-nav]').forEach((b) => {
      if (b.classList.contains('bento-card') || b.classList.contains('ib') || b.classList.contains('fab')) return;
      b.classList.toggle('on', b.dataset.nav === viewName);
    });
    if (viewName === 'chat') {
      ensureActiveChat();
      renderActiveChat();
    }
    if (viewName === 'home') renderHome();
  }

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => go(btn.dataset.nav);
  });

  if ($('heroOrbBtn')) $('heroOrbBtn').onclick = () => go('chat');

  // ---------- Điều khoản lần đầu ----------
  if (!store.isTermsAccepted()) {
    $('termsModal').classList.remove('hidden');
  }
  $('acceptTermsBtn').onclick = () => {
    store.acceptTerms();
    $('termsModal').classList.add('hidden');
  };

  // ---------- Markdown an toàn gọn đẹp ----------
  function escHtml(s) {
    return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function renderMarkdown(raw) {
    let text = escHtml(raw);
    // Code blocks
    const blocks = [];
    text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = blocks.length;
      blocks.push('<pre><code>' + code.trimEnd() + '</code></pre>');
      return '@@CODEBLOCK_' + idx + '@@';
    });
    // Inline code
    text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    // Bold & italic
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    // Headings & lists & paragraphs
    const lines = text.split('\n');
    const out = [];
    let inList = false;
    for (const line of lines) {
      if (/^###\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h3>' + line.replace(/^###\s+/, '') + '</h3>');
      } else if (/^##\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h3>' + line.replace(/^##\s+/, '') + '</h3>');
      } else if (/^[-*]\s+/.test(line)) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push('<li>' + line.replace(/^[-*]\s+/, '') + '</li>');
      } else if (/^&gt;\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<blockquote>' + line.replace(/^&gt;\s+/, '') + '</blockquote>');
      } else if (!line.trim()) {
        if (inList) { out.push('</ul>'); inList = false; }
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<p>' + line + '</p>');
      }
    }
    if (inList) out.push('</ul>');
    let html = out.join('');
    blocks.forEach((b, i) => { html = html.replace('@@CODEBLOCK_' + i + '@@', b); });
    return html;
  }

  // ---------- Trạng thái AI & Home Cockpit ----------
  function updateAiStatus() {
    const cfg = store.getAiConfig();
    const preset = P.PRESETS[cfg.provider] || P.PRESETS.custom;
    const ready = !preset.needKey || !!cfg.apiKey;
    const online = navigator.onLine;

    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Chào buổi sáng' : hr < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
    if ($('heroGreeting')) $('heroGreeting').textContent = greet + ', hôm nay làm gì trước?';

    if ($('heroDot')) $('heroDot').className = 'dot' + (!online ? ' warn' : ready ? '' : ' off');
    if ($('heroStatus')) {
      $('heroStatus').textContent = !online
        ? 'Offline · Lệnh ngắn sẵn sàng'
        : ready ? preset.ten + ' · ' + (cfg.model || preset.defaultModel) : 'Offline · Chưa gắn khóa API';
    }
    if ($('mobSub')) $('mobSub').textContent = ready ? preset.ten : 'Chế độ offline';
    if ($('activeAiInfo')) {
      $('activeAiInfo').textContent = ready
        ? preset.ten + ' · ' + (cfg.model || preset.defaultModel)
        : 'Chế độ offline — vào Cài đặt AI để dán khóa BYOK';
    }
    renderProviderStrip();
  }

  function renderProviderStrip() {
    const box = $('providerStrip');
    if (!box) return;
    const cfg = store.getAiConfig();
    box.textContent = '';
    for (const preset of Object.values(P.PRESETS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-pill' + (cfg.provider === preset.id ? ' on' : '');
      const av = document.createElement('span');
      av.className = 'mini-av';
      av.style.background = PROVIDER_COLORS[preset.id] || '#0d9488';
      av.textContent = preset.ten.slice(0, 2).toUpperCase();
      const label = document.createElement('span');
      label.textContent = preset.ten.replace(' (AI trên máy tính)', '').replace(' (OpenAI-compatible)', '');
      btn.append(av, label);
      btn.onclick = () => {
        store.saveAiConfig({
          provider: preset.id,
          model: preset.defaultModel || cfg.model,
          baseUrl: preset.id === 'ollama' || preset.id === 'custom' ? preset.baseUrl : '',
        });
        initSettings();
        updateAiStatus();
        toast('Đã chuyển sang ' + preset.ten);
      };
      box.appendChild(btn);
    }
  }

  function renderHome() {
    updateAiStatus();
    const chats = store.listChats();
    const notes = store.listNotes();
    const tasks = store.listTasks();
    const seeds = store.listBrainSeeds();

    if ($('bentoChats')) $('bentoChats').textContent = chats.length + ' cuộc';
    if ($('bentoNotes')) $('bentoNotes').textContent = notes.length + ' ghi chú';
    if ($('bentoSeeds')) $('bentoSeeds').textContent = N.hienThi(seeds.length);
    if ($('bentoSkills')) $('bentoSkills').textContent = allSkills.filter((s) => s.bat).length + ' kỹ năng';

    if ($('navChatCnt')) $('navChatCnt').textContent = chats.length;
    if ($('navNoteCnt')) $('navNoteCnt').textContent = notes.length;
    if ($('navBrainCnt')) $('navBrainCnt').textContent = seeds.length;

    // Home tasks
    const openTasks = tasks.filter((t) => !t.done);
    if ($('homeTaskCnt')) $('homeTaskCnt').textContent = openTasks.length + ' chưa xong';
    const ht = $('homeTaskList');
    if (ht) {
      ht.textContent = '';
      if (!tasks.length) {
        ht.innerHTML = '<div class="muted small">Chưa có việc nào. Thêm nhanh ở bên dưới.</div>';
      } else {
        for (const t of tasks.slice(0, 5)) {
          const row = document.createElement('div');
          row.className = 'cp-item' + (t.done ? ' done' : '');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = !!t.done;
          cb.onchange = () => { store.toggleTask(t.id); renderTasks(); renderHome(); };
          const span = document.createElement('span');
          span.className = 'txt';
          span.textContent = t.title + (t.han ? ' · ' + t.han : '');
          row.append(cb, span);
          ht.appendChild(row);
        }
      }
    }

    // Home notes
    const hn = $('homeNoteList');
    if (hn) {
      hn.textContent = '';
      if (!notes.length) {
        hn.innerHTML = '<div class="muted small">Chưa có ghi chú nào.</div>';
      } else {
        for (const n of notes.slice(0, 4)) {
          const row = document.createElement('div');
          row.className = 'cp-item';
          const span = document.createElement('span');
          span.className = 'txt';
          span.textContent = (n.title ? n.title + ': ' : '') + n.text.slice(0, 90);
          row.appendChild(span);
          hn.appendChild(row);
        }
      }
    }
  }

  $('heroAskForm').onsubmit = (e) => {
    e.preventDefault();
    const q = $('heroAskInput').value.trim();
    if (!q) return;
    $('heroAskInput').value = '';
    go('chat');
    sendQuestion(q);
  };

  $('homeTaskForm').onsubmit = (e) => {
    e.preventDefault();
    const v = $('homeTaskIn').value.trim();
    if (!v) return;
    $('homeTaskIn').value = '';
    store.addTask(v, '');
    renderTasks();
    renderHome();
    toast('Đã thêm việc mới');
  };

  $('homeNoteForm').onsubmit = (e) => {
    e.preventDefault();
    const v = $('homeNoteIn').value.trim();
    if (!v) return;
    $('homeNoteIn').value = '';
    store.addNote(v, 'ghi-chu', 'Ghi chú nhanh');
    renderNotes();
    renderHome();
    toast('Đã lưu ghi chú');
  };

  window.addEventListener('online', updateAiStatus);
  window.addEventListener('offline', updateAiStatus);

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
    } catch { /* offline */ }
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
    renderHome();
  }

  function allowedTools() {
    return new Set([...N.CONG_CU_LOI, ...allSkills.filter((s) => s.bat).flatMap((s) => s.kyNang.congCu)]);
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
      cb.style.accentColor = 'var(--accent)';
      cb.onchange = () => { store.setSkillEnabled(s.kyNang.id, cb.checked); s.bat = cb.checked; renderHome(); };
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
      packsBox.innerHTML = '<div class="muted small">Chưa nạp gói .paos nào. Bấm cài 1 chạm từ Chợ kỹ năng ở trên.</div>';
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
      rm.onclick = () => { store.removePack(pk.id); refreshSkills(); loadMarket(); toast('Đã gỡ gói ' + pk.ten); };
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
          btn.textContent = 'Đang kiểm SHA-256…';
          try {
            const resp = await fetch(base + item.tep);
            if (!resp.ok) throw new Error('Không tải được gói');
            const buf = new Uint8Array(await resp.arrayBuffer());
            if (item.sha256) {
              const sha = await sha256HexBytes(buf);
              if (sha.toLowerCase() !== item.sha256.toLowerCase()) throw new Error('Sai mã băm SHA-256');
            }
            const parsed = await N.docPaos(buf);
            if (!parsed.goi) throw new Error(parsed.loi);
            const st = store.installPaosPack(parsed.goi, coreSkills.map((s) => s.kyNang.id));
            $('paosMsg').textContent = 'Đã cài "' + item.ten + '": ' + st.soHat + ' hạt, ' + st.soKyNang + ' kỹ năng.';
            toast('Đã cài gói ' + item.ten);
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
        meta.textContent = (item.tacGia || 'Cộng đồng') + ' · ' + (item.soKyNang || 0) + ' kỹ năng · ' + (item.giayPhep || 'Mở');
        card.append(head, desc, meta);
        box.appendChild(card);
      }
    } catch (err) {
      box.textContent = 'Chưa tải được Chợ kỹ năng (' + err.message + ').';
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
      toast('Đã nạp gói .paos');
      refreshSkills();
      return;
    }
    const text = new TextDecoder().decode(buf);
    const r = N.docKyNang(text);
    if (!r.kyNang) { $('paosMsg').textContent = 'Không nạp được: ' + r.loi; return; }
    if (coreSkills.some((s) => s.kyNang.id === r.kyNang.id)) { $('paosMsg').textContent = 'Trùng id với kỹ năng lõi.'; return; }
    store.addUserSkillRaw(r.kyNang.id, text);
    $('paosMsg').textContent = 'Đã nạp kỹ năng: ' + r.kyNang.ten;
    toast('Đã nạp kỹ năng');
    refreshSkills();
  };

  $('addSeedBtn').onclick = () => {
    const src = $('seedSource').value.trim() || 'ghi-chep-ca-nhan';
    const txt = $('seedText').value.trim();
    if (txt.length < 40) { $('paosMsg').textContent = 'Đoạn văn bản cần tối thiểu 40 ký tự.'; return; }
    const r = store.addTextToBrain(src, 'ca-nhan', txt);
    $('seedText').value = '';
    $('paosMsg').textContent = 'Đã tách thêm ' + r.added + ' hạt tri thức.';
    toast('Đã thêm ' + r.added + ' hạt');
    renderBrainStats();
    renderHome();
  };

  // ---------- Thi hành công cụ ----------
  function executeTool(goi) {
    const g = N.lamSachCongCu(goi);
    const p = g.thamSo;
    switch (g.ten) {
      case 'ghi_chu':
        store.addNote(p.noi_dung, 'ghi-chu', 'Ghi chú nhanh');
        renderNotes(); renderHome();
        return 'Đã ghi chú: ' + p.noi_dung.slice(0, 90);
      case 'them_viec':
        store.addTask(p.tieu_de, p.han || '');
        renderTasks(); renderHome();
        return 'Đã thêm việc: ' + p.tieu_de.slice(0, 90) + (p.han ? ' (hạn ' + p.han + ')' : '');
      case 'tinh':
        try { return p.bieu_thuc + ' = **' + N.dinhDangSo(N.tinh(p.bieu_thuc)) + '**'; }
        catch (e) { return 'Chưa tính được: ' + e.message; }
      case 'gio_ngay':
        return new Date().toLocaleString('vi-VN', { dateStyle: 'full', timeStyle: 'short' });
      case 'tim_tri_thuc': {
        const hits = store.searchBrain(p.cau_hoi, 4);
        if (!hits.length) return 'Chưa thấy nội dung liên quan trong Bộ não cục bộ.';
        return hits.map((h) => '**[' + h.nguon + ']** ' + h.text).join('\n\n');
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
    const guides = active.filter((k) => k.huongDan).map((k) => '[' + k.ten + '] ' + k.huongDan).join('\n').slice(0, 1200);
    const examples = active
      .filter((k) => k.kichHoat.some((x) => x && lq.includes(x.toLowerCase())))
      .flatMap((k) => k.vidu).slice(0, 3)
      .map((v) => 'Hỏi: ' + v.hoi + '\nĐáp: ' + (v.tra != null ? v.tra : '@@CC ' + JSON.stringify({ cong_cu: v.goi.cong_cu, tham_so: v.goi.tham_so })))
      .join('\n');
    const seeds = store.searchBrain(userQuery, 3);
    const rag = seeds.length ? '\n\nTri thức liên quan từ Bộ não cục bộ:\n' + seeds.map((h) => '- [' + h.nguon + '] ' + h.text).join('\n') : '';

    return (
      'Bạn là PAOS, trợ lý AI cá nhân. Trả lời tiếng Việt rõ ràng, có cấu trúc Markdown gọn đẹp, trung thực. ' +
      'Không chẩn đoán bệnh, không kê đơn; nội dung y khoa chỉ để tham khảo học tập.\n' +
      'Khi cần gọi công cụ cục bộ, viết ĐÚNG MỘT dòng rồi dừng: @@CC {"cong_cu":"<tên>","tham_so":{...}}. ' +
      'Công cụ cho phép: ' + [...cp].filter((x) => x !== 'mo_man_hinh' && x !== 'mo_ung_dung').join(', ') + '.' +
      (guides ? '\n\nKỹ năng đang bật:\n' + guides : '') +
      (examples ? '\n\nVí dụ:\n' + examples : '') + rag
    );
  }

  // ---------- Hội thoại (Chat) ----------
  function ensureActiveChat() {
    const list = store.listChats();
    if (!activeChatId || !list.some((c) => c.id === activeChatId)) {
      activeChatId = list.length ? list[0].id : store.createChat('Hội thoại mới').id;
    }
    return store.getChat(activeChatId);
  }

  function renderRecentChats() {
    const q = ($('chatSearch') && $('chatSearch').value || '').trim();
    const list = store.searchChats(q);
    const box = $('recentChats');
    if (!box) return;
    box.textContent = '';
    for (const c of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = c.id === activeChatId ? 'on' : '';
      const span = document.createElement('span');
      span.textContent = c.title;
      btn.appendChild(span);
      btn.onclick = () => { activeChatId = c.id; renderRecentChats(); go('chat'); };
      box.appendChild(btn);
    }
  }

  function renderActiveChat() {
    const chat = ensureActiveChat();
    $('activeChatTitle').textContent = chat.title;
    const log = $('chatLog');
    log.textContent = '';
    if (!chat.messages.length) {
      const card = document.createElement('div');
      card.className = 'card msg-a';
      card.innerHTML = '<div class="who"><b><span class="dot"></span> PAOS</b><span>Offline &amp; BYOK</span></div>' +
        '<div class="md"><p>Xin chào! Bạn có thể dùng ngay lệnh ngắn offline (<code>tính 15% của 2 400 000</code>, <code>ghi chú …</code>, <code>thêm việc … ngày mai</code>, <code>mấy giờ rồi</code>) hoặc vào <strong>Cài đặt AI</strong> để dán khóa API (DeepSeek, Gemini, OpenAI, Claude, Ollama) để hỏi đáp tự do.</p></div>';
      log.appendChild(card);
      return;
    }
    for (const m of chat.messages) {
      if (m.role === 'user') {
        const row = document.createElement('div');
        row.className = 'msg-u';
        const b = document.createElement('div');
        b.className = 'b';
        b.textContent = m.content;
        row.appendChild(b);
        log.appendChild(row);
      } else {
        const card = document.createElement('div');
        card.className = 'card msg-a';
        const who = document.createElement('div');
        who.className = 'who';
        const left = document.createElement('b');
        left.innerHTML = '<span class="dot"></span> PAOS';
        const cp = document.createElement('button');
        cp.className = 'btn ghost sm';
        cp.textContent = 'Chép';
        cp.onclick = () => { navigator.clipboard.writeText(m.content).then(() => toast('Đã sao chép')); };
        who.append(left, cp);

        const body = document.createElement('div');
        body.className = 'md';
        body.innerHTML = renderMarkdown(m.content);
        card.append(who, body);
        log.appendChild(card);
      }
    }
    const sc = $('chatScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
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
    renderRecentChats();
    renderActiveChat();

    const cp = allowedTools();
    if (!displayText.includes('📎 [')) {
      const rule = N.phanTich(q);
      if (rule && !N.kiemTraCongCu(rule, cp)) {
        store.appendMessage(chat.id, 'assistant', '✓ ' + executeTool(rule));
        renderActiveChat();
        renderHome();
        return;
      }
    }

    const cfg = store.getAiConfig();
    const preset = P.PRESETS[cfg.provider] || P.PRESETS.custom;
    if (preset.needKey && !cfg.apiKey) {
      store.appendMessage(
        chat.id,
        'assistant',
        'Chưa có khóa API nên PAOS đang chạy chế độ offline (lệnh ngắn: ghi chú, thêm việc, tính toán, xem giờ). Hãy vào **Cài đặt AI** để dán khóa DeepSeek / Gemini / OpenAI / Claude hoặc chọn Ollama.'
      );
      renderActiveChat();
      return;
    }

    const wait = document.createElement('div');
    wait.className = 'card msg-a';
    wait.innerHTML = '<div class="who"><b><span class="dot"></span> ' + escHtml(preset.ten) + '</b><span>Đang suy nghĩ…</span></div>';
    $('chatLog').appendChild(wait);
    $('chatScroll').scrollTop = $('chatScroll').scrollHeight;

    try {
      const fresh = store.getChat(chat.id);
      const history = fresh.messages.slice(-12, -1).map((m) => ({ role: m.role, content: m.content }));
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
        const before = toolCall.truoc ? toolCall.truoc.replace(/^[ \t]*@@.*$/gm, '').trim() + '\n\n' : '';
        finalReply = before + '✓ ' + (err ? 'Chưa thực hiện được: ' + err : executeTool(g));
      } else if (toolCall.loai === 'loi') {
        finalReply = reply.replace(/^[ \t]*@@.*$/gm, '').trim() || 'Mình chưa hiểu rõ thao tác cần làm, bạn nói lại giúp nhé.';
      }
      store.appendMessage(chat.id, 'assistant', finalReply);
    } catch (err) {
      store.appendMessage(chat.id, 'assistant', 'Không gọi được AI (' + preset.ten + '): ' + err.message);
    }
    renderActiveChat();
    renderRecentChats();
    renderHome();
  }

  function startNewChat() {
    const c = store.createChat('Hội thoại mới');
    activeChatId = c.id;
    renderRecentChats();
    go('chat');
  }
  $('sideNewChat').onclick = startNewChat;
  $('newChatTopBtn').onclick = startNewChat;

  $('clearChatBtn').onclick = () => {
    if (!activeChatId) return;
    store.deleteChat(activeChatId);
    activeChatId = null;
    renderRecentChats();
    renderActiveChat();
    renderHome();
    toast('Đã xoá hội thoại');
  };

  if ($('chatSearch')) $('chatSearch').oninput = renderRecentChats;

  $('chatForm').onsubmit = (e) => {
    e.preventDefault();
    const v = $('chatInput').value;
    $('chatInput').value = '';
    $('chatInput').style.height = 'auto';
    sendQuestion(v);
  };

  $('chatInput').oninput = () => {
    const el = $('chatInput');
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 150) + 'px';
  };

  $('chatInput').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('chatForm').requestSubmit();
    }
  };

  $('quickChips').querySelectorAll('.chip').forEach((c) => {
    c.onclick = () => sendQuestion(c.dataset.q);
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
    if (!notes.length) { box.innerHTML = '<div class="muted small">Chưa có ghi chú nào.</div>'; return; }
    for (const n of notes) {
      const card = document.createElement('div');
      card.className = 'item-card stack';
      const head = document.createElement('div');
      head.className = 'between';
      const title = document.createElement('strong');
      title.textContent = (n.loai === 'hoc-tap' ? '[Buổi học] ' : '') + (n.title || 'Ghi chú');
      const del = document.createElement('button');
      del.className = 'btn danger sm';
      del.textContent = 'Xoá';
      del.onclick = () => { store.deleteNote(n.id); renderNotes(); renderHome(); };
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
    renderNotes(); renderHome();
    toast('Đã lưu ghi chú');
  };

  $('summarizeNoteBtn').onclick = () => {
    const title = $('noteTitle').value.trim();
    const body = $('noteBody').value.trim();
    if (!body) return;
    go('chat');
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
    if (!tasks.length) { box.innerHTML = '<div class="muted small">Chưa có việc cần làm.</div>'; return; }
    for (const t of tasks) {
      const card = document.createElement('div');
      card.className = 'cp-item' + (t.done ? ' done' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!t.done;
      cb.onchange = () => { store.toggleTask(t.id); renderTasks(); renderHome(); };
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = t.title + (t.han ? ' — hạn ' + t.han : '');
      const del = document.createElement('button');
      del.className = 'btn danger sm';
      del.textContent = 'Xoá';
      del.onclick = () => { store.deleteTask(t.id); renderTasks(); renderHome(); };
      card.append(cb, txt, del);
      box.appendChild(card);
    }
  }

  $('addTaskBtn').onclick = () => {
    const title = $('taskTitle').value.trim();
    if (!title) return;
    store.addTask(title, $('taskDue').value);
    $('taskTitle').value = '';
    $('taskDue').value = '';
    renderTasks(); renderHome();
    toast('Đã thêm việc');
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
    toast('Đã lưu cấu hình AI');
    updateAiStatus();
  };

  $('clearKeyBtn').onclick = () => {
    store.clearApiKey();
    $('aiKey').value = '';
    $('aiMsg').textContent = 'Đã xoá khóa API khỏi trình duyệt.';
    toast('Đã xoá khóa API');
    updateAiStatus();
  };

  $('testAiBtn').onclick = async () => {
    $('saveAiBtn').click();
    const cfg = store.getAiConfig();
    $('aiMsg').textContent = 'Đang kiểm tra kết nối…';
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
      toast('Kết nối AI thành công');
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
    toast('Đã xuất sao lưu');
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
      toast('Đã khôi phục dữ liệu');
      activeChatId = null;
      refreshSkills();
      renderRecentChats();
      renderActiveChat();
      renderNotes();
      renderTasks();
      initSettings();
      renderHome();
    } catch (err) {
      $('backupMsg').textContent = 'Không khôi phục được: ' + err.message;
    }
  };

  // ---------- Khởi chạy ----------
  initSettings();
  renderRecentChats();
  renderNotes();
  renderTasks();
  renderHome();
  loadCoreSkills();
  loadMarket();
})();
