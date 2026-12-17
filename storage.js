/* Kho dữ liệu cục bộ trên trình duyệt cho PAOS Web Lite.
   Lưu hội thoại, ghi chú/buổi học, việc, hạt tri thức (.paos), kỹ năng và cấu hình AI.
   Mọi dữ liệu nằm hoàn toàn trên máy người dùng; bản sao lưu mặc định KHÔNG xuất khóa API. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PaosStorage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = {
    chats: 'paos.web.chats.v1',
    notes: 'paos.web.notes.v1',
    tasks: 'paos.web.tasks.v1',
    seeds: 'paos.web.seeds.v1',
    packs: 'paos.web.packs.v1',
    userSkills: 'paos.web.skills.user.v1',
    disabledSkills: 'paos.web.skills.off.v1',
    ai: 'paos.web.ai.v1',
    terms: 'paos.web.terms.v1',
  };

  function fold(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/\p{Mn}+/gu, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function createStore(storageApi, nao) {
    const ls = storageApi || (typeof localStorage !== 'undefined' ? localStorage : null);
    const N = nao || (typeof PaosNao !== 'undefined' ? PaosNao : null);

    function read(k, def) {
      if (!ls) return def;
      try {
        const raw = ls.getItem(k);
        return raw == null ? def : JSON.parse(raw);
      } catch {
        return def;
      }
    }

    function write(k, val) {
      if (!ls) return;
      ls.setItem(k, JSON.stringify(val));
    }

    // ---- Hội thoại ----
    function listChats() {
      return read(KEYS.chats, []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    function getChat(id) {
      return listChats().find((c) => c.id === id) || null;
    }

    function createChat(title) {
      const chats = read(KEYS.chats, []);
      const c = {
        id: uid('chat'),
        title: String(title || 'Hội thoại mới').trim().slice(0, 80) || 'Hội thoại mới',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [],
      };
      chats.push(c);
      write(KEYS.chats, chats);
      return c;
    }

    function appendMessage(chatId, role, content) {
      const chats = read(KEYS.chats, []);
      const idx = chats.findIndex((c) => c.id === chatId);
      if (idx < 0) throw new Error('Không tìm thấy hội thoại');
      const msg = { id: uid('m'), role, content: String(content || ''), at: Date.now() };
      chats[idx].messages.push(msg);
      chats[idx].updatedAt = Date.now();
      if (chats[idx].title === 'Hội thoại mới' && role === 'user') {
        chats[idx].title = String(content || '').trim().slice(0, 52) || 'Hội thoại mới';
      }
      write(KEYS.chats, chats);
      return msg;
    }

    function deleteChat(chatId) {
      write(KEYS.chats, read(KEYS.chats, []).filter((c) => c.id !== chatId));
    }

    function searchChats(query) {
      const q = fold(query).trim();
      if (!q) return listChats();
      return listChats().filter((c) => {
        if (fold(c.title).includes(q)) return true;
        return (c.messages || []).some((m) => fold(m.content).includes(q));
      });
    }

    // ---- Ghi chú & Buổi học ----
    function listNotes() {
      return read(KEYS.notes, []).sort((a, b) => (b.updatedAt || b.luc || 0) - (a.updatedAt || a.luc || 0));
    }

    function addNote(text, loai, title) {
      const notes = read(KEYS.notes, []);
      const item = {
        id: uid('note'),
        title: String(title || '').trim(),
        text: String(text || '').trim(),
        loai: loai || 'ghi-chu', // 'ghi-chu' | 'hoc-tap'
        luc: Date.now(),
        updatedAt: Date.now(),
      };
      notes.push(item);
      write(KEYS.notes, notes);
      return item;
    }

    function deleteNote(id) {
      write(KEYS.notes, read(KEYS.notes, []).filter((n) => n.id !== id));
    }

    // ---- Việc cần làm ----
    function listTasks() {
      return read(KEYS.tasks, []).sort((a, b) => Number(!!a.done) - Number(!!b.done) || (b.luc || 0) - (a.luc || 0));
    }

    function addTask(title, han) {
      const tasks = read(KEYS.tasks, []);
      const item = {
        id: uid('task'),
        title: String(title || '').trim(),
        han: String(han || '').trim(),
        done: false,
        luc: Date.now(),
      };
      tasks.push(item);
      write(KEYS.tasks, tasks);
      return item;
    }

    function toggleTask(id) {
      const tasks = read(KEYS.tasks, []).map((t) => (t.id === id ? Object.assign({}, t, { done: !t.done }) : t));
      write(KEYS.tasks, tasks);
    }

    function deleteTask(id) {
      write(KEYS.tasks, read(KEYS.tasks, []).filter((t) => t.id !== id));
    }

    // ---- Bộ não (Hạt tri thức & Gói .paos) ----
    function listBrainSeeds() {
      return read(KEYS.seeds, []);
    }

    function listPacks() {
      return read(KEYS.packs, []);
    }

    function addTextToBrain(nguon, nhom, text) {
      const src = String(nguon || 'ghi-chep-ca-nhan').trim();
      const grp = String(nhom || 'ca-nhan').trim();
      let newSeeds = [];
      if (N && typeof N.tachHat === 'function') {
        const simpleId = (s, t) => {
          // Hash đồng bộ nhẹ khi chạy trên trình duyệt không dùng crypto Node
          let h = 2166136261;
          const str = s + '\n' + t;
          for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          return (h >>> 0).toString(16).padStart(8, '0') + str.length.toString(16).padStart(4, '0');
        };
        newSeeds = N.tachHat(src, grp, text, simpleId).map((h) => Object.assign({ pack: 'thu-cong' }, h));
      } else {
        const clean = String(text || '').trim();
        if (clean.length >= 40) {
          newSeeds = [{ id: uid('hat'), pack: 'thu-cong', nguon: src, nhom: grp, text: clean, thuTu: 0 }];
        }
      }
      if (!newSeeds.length) return { added: 0, dropped: 0 };

      const existing = listBrainSeeds();
      const map = new Map();
      for (const h of existing) map.set(h.id, h);
      let added = 0;
      for (const h of newSeeds) {
        if (!map.has(h.id)) added++;
        map.set(h.id, h);
      }
      write(KEYS.seeds, [...map.values()]);
      return { added, dropped: 0 };
    }

    function installPaosPack(goi, coreSkillIds) {
      const id = goi.manifest.id;
      const coreSet = new Set(coreSkillIds || []);
      const seeds = listBrainSeeds()
        .filter((h) => h.pack !== id)
        .concat((goi.hat || []).map((h) => ({ id: h.id, pack: id, nguon: h.nguon, nhom: h.nhom || '', text: h.text })));

      const memGb = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8;
      const cap = N ? N.capMay(memGb * 1024 * 1024 * 1024).nhanh * N.HAT.MOI_NHANH : 8192;
      const kept = seeds.slice(0, cap);
      const dropped = seeds.length - kept.length;
      write(KEYS.seeds, kept);

      const userSkills = read(KEYS.userSkills, []).filter((x) => x.pack !== id);
      let skippedCore = 0;
      for (const raw of goi.kyNang || []) {
        const parsed = N ? N.docKyNang(raw).kyNang : null;
        if (!parsed) continue;
        if (coreSet.has(parsed.id)) { skippedCore++; continue; }
        userSkills.push({ id: parsed.id, pack: id, raw });
      }
      write(KEYS.userSkills, userSkills);

      const packs = listPacks().filter((p) => p.id !== id).concat({
        id,
        ten: goi.manifest.ten,
        tacGia: goi.manifest.tacGia || '',
        phienBan: goi.manifest.phienBan || '',
        soHat: (goi.hat || []).length,
        soKyNang: (goi.kyNang || []).length - skippedCore,
        caiLuc: Date.now(),
      });
      write(KEYS.packs, packs);
      return { soHat: (goi.hat || []).length, soKyNang: (goi.kyNang || []).length - skippedCore, dropped, skippedCore };
    }

    function removePack(packId) {
      write(KEYS.packs, listPacks().filter((p) => p.id !== packId));
      write(KEYS.seeds, listBrainSeeds().filter((h) => h.pack !== packId));
      write(KEYS.userSkills, read(KEYS.userSkills, []).filter((x) => x.pack !== packId));
    }

    function addUserSkillRaw(id, raw) {
      const list = read(KEYS.userSkills, []).filter((x) => x.id !== id);
      list.push({ id, pack: 'le', raw });
      write(KEYS.userSkills, list);
    }

    function listUserSkillsRaw() {
      return read(KEYS.userSkills, []);
    }

    function getDisabledSkills() {
      return new Set(read(KEYS.disabledSkills, []));
    }

    function setSkillEnabled(skillId, enabled) {
      const off = getDisabledSkills();
      if (enabled) off.delete(skillId);
      else off.add(skillId);
      write(KEYS.disabledSkills, [...off]);
    }

    function searchBrain(query, limit) {
      const max = limit || 4;
      const rawQ = String(query || '').trim();
      if (!rawQ) return [];
      const tokens = (s) => new Set(fold(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2));
      const qw = tokens(rawQ);
      if (!qw.size) return [];

      return listBrainSeeds()
        .map((h) => {
          const hw = tokens(h.text + ' ' + (h.nguon || '') + ' ' + (h.nhom || ''));
          let score = 0;
          for (const w of qw) if (hw.has(w)) score++;
          return { h, score };
        })
        .filter((x) => x.score >= 2 || (qw.size <= 2 && x.score >= 1))
        .sort((a, b) => b.score - a.score)
        .slice(0, max)
        .map((x) => x.h);
    }

    // ---- Cấu hình AI (BYOK) & Điều khoản ----
    function getAiConfig() {
      return read(KEYS.ai, {
        provider: 'deepseek',
        apiKey: '',
        model: 'deepseek-chat',
        baseUrl: '',
        marketUrl: 'cho-ky-nang/index.json',
      });
    }

    function saveAiConfig(cfg) {
      const cur = getAiConfig();
      write(KEYS.ai, Object.assign({}, cur, cfg));
    }

    function clearApiKey() {
      const cur = getAiConfig();
      cur.apiKey = '';
      write(KEYS.ai, cur);
    }

    function isTermsAccepted() {
      return !!read(KEYS.terms, false);
    }

    function acceptTerms() {
      write(KEYS.terms, { acceptedAt: Date.now(), version: '1.0' });
    }

    // ---- Sao lưu / Khôi phục (KHÔNG xuất API key) ----
    function exportBackup() {
      const ai = getAiConfig();
      return {
        chuan: 'paos-web-backup/1',
        xuatLuc: Date.now(),
        chats: read(KEYS.chats, []),
        notes: read(KEYS.notes, []),
        tasks: read(KEYS.tasks, []),
        seeds: read(KEYS.seeds, []),
        packs: read(KEYS.packs, []),
        userSkills: read(KEYS.userSkills, []),
        disabledSkills: read(KEYS.disabledSkills, []),
        aiPreferences: {
          provider: ai.provider,
          model: ai.model,
          baseUrl: ai.baseUrl || '',
          marketUrl: ai.marketUrl || 'cho-ky-nang/index.json',
        },
      };
    }

    function importBackup(data) {
      if (!data || data.chuan !== 'paos-web-backup/1') {
        throw new Error('Tệp sao lưu không đúng chuẩn paos-web-backup/1');
      }
      if (Array.isArray(data.chats)) write(KEYS.chats, data.chats);
      if (Array.isArray(data.notes)) write(KEYS.notes, data.notes);
      if (Array.isArray(data.tasks)) write(KEYS.tasks, data.tasks);
      if (Array.isArray(data.seeds)) write(KEYS.seeds, data.seeds);
      if (Array.isArray(data.packs)) write(KEYS.packs, data.packs);
      if (Array.isArray(data.userSkills)) write(KEYS.userSkills, data.userSkills);
      if (Array.isArray(data.disabledSkills)) write(KEYS.disabledSkills, data.disabledSkills);
      if (data.aiPreferences && typeof data.aiPreferences === 'object') {
        const cur = getAiConfig();
        saveAiConfig({
          provider: data.aiPreferences.provider || cur.provider,
          model: data.aiPreferences.model || cur.model,
          baseUrl: data.aiPreferences.baseUrl || '',
          marketUrl: data.aiPreferences.marketUrl || 'cho-ky-nang/index.json',
        });
      }
    }

    return {
      KEYS,
      fold,
      listChats, getChat, createChat, appendMessage, deleteChat, searchChats,
      listNotes, addNote, deleteNote,
      listTasks, addTask, toggleTask, deleteTask,
      listBrainSeeds, listPacks, addTextToBrain, installPaosPack, removePack,
      addUserSkillRaw, listUserSkillsRaw, getDisabledSkills, setSkillEnabled, searchBrain,
      getAiConfig, saveAiConfig, clearApiKey,
      isTermsAccepted, acceptTerms,
      exportBackup, importBackup,
    };
  }

  return { createStore, KEYS, fold };
});
