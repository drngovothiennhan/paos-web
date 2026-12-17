/* Lõi Bộ não PAOS dùng chung cho PC (trình duyệt / vỏ EXE / Node). Cổng của os/brain/*.kt trên Android:
   HatNao (đơn vị Hạt), Calc, CongCu, KyNang, LuatNgoaiTuyen. Hành vi phải giống bản Kotlin; kiểm bằng tools/kiem-nao-js.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('crypto'));
  else root.PaosNao = factory(null);
})(typeof self !== 'undefined' ? self : this, function (nodeCrypto) {
  'use strict';
  const nfc = (s) => String(s).normalize('NFC');
  const fold = (s) => nfc(s).normalize('NFD').replace(/\p{Mn}+/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

  // ---------- Hạt (docs/paos/CHUAN-NAO-PAOS.md) ----------
  const HAT = { MIN: 40, MAX: 800, MOI_NHANH: 1024, NHANH_MOI_TAN: 1024 };
  const chuanHoa = (t) => nfc(t).replace(/\s+/g, ' ').trim();
  function sha256Hex(str) {
    if (nodeCrypto) return nodeCrypto.createHash('sha256').update(str, 'utf8').digest('hex');
    return null; // trình duyệt: dùng hatIdAsync
  }
  const hatId = (nguon, text) => { const h = sha256Hex(nguon + '\n' + text); if (!h) throw new Error('Cần hatIdAsync trong trình duyệt'); return h.slice(0, 12); };
  async function hatIdAsync(nguon, text) {
    if (nodeCrypto) return hatId(nguon, text);
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nguon + '\n' + text));
    return Array.from(new Uint8Array(buf)).slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function tachHat(nguon, nhom, vanBan, idFn) {
    const id = idFn || hatId;
    const out = [];
    for (const d0 of String(vanBan).split(/\n\s*\n/).map(chuanHoa).filter(Boolean)) {
      let rest = d0;
      while (rest.length > HAT.MAX) {
        const cut = rest.slice(0, HAT.MAX);
        let at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
        if (at < HAT.MAX / 2) at = cut.lastIndexOf(' ');
        if (at < HAT.MAX / 2) at = HAT.MAX - 1;
        out.push(rest.slice(0, at + 1).trim());
        rest = rest.slice(at + 1).trim();
      }
      if (rest) out.push(rest);
    }
    return out.filter((t) => t.length >= HAT.MIN).map((t, i) => ({ id: id(nguon, t), nguon, nhom, text: t, thuTu: i }));
  }
  function hienThi(soHat) {
    if (soHat < HAT.MOI_NHANH) return soHat + ' hạt';
    const nhanhTong = Math.floor(soHat / HAT.MOI_NHANH), le = soHat % HAT.MOI_NHANH;
    const tan = Math.floor(nhanhTong / HAT.NHANH_MOI_TAN), nhanh = nhanhTong % HAT.NHANH_MOI_TAN;
    const p = [];
    if (tan > 0) p.push(tan + ' tán');
    if (nhanh > 0) p.push(nhanh + ' nhánh');
    if (le > 0 && tan === 0) p.push(le + ' hạt');
    return p.join(' ');
  }
  const GB = 1024 * 1024 * 1024;
  const capMay = (ramBytes) => (ramBytes < 3 * GB ? { ten: 'YEU', nhanh: 8 } : ramBytes < 6 * GB ? { ten: 'TRUNG_BINH', nhanh: 48 } : { ten: 'MANH', nhanh: 256 });
  function apHanMuc(hat, hanMuc) {
    const m = new Map();
    for (const h of hat) { m.delete(h.id); m.set(h.id, h); }
    const all = [...m.values()];
    return all.length <= hanMuc ? { giu: all, bo: 0 } : { giu: all.slice(0, hanMuc), bo: all.length - hanMuc };
  }

  // ---------- Máy tính an toàn ----------
  class LoiTinh extends Error {}
  function tinh(raw) {
    let s = String(raw).toLowerCase().replace(/×/g, '*').replace(/÷/g, '/').replace(/x/g, '*').replace(/[−–]/g, '-').replace(/ /g, '');
    s = s.replace(/(?<![0-9,.])([0-9]{1,3})((?:\.[0-9]{3})+)(?![0-9])/g, (_, a, b) => a + b.replace(/\./g, '')).replace(/,/g, '.');
    if (!s) throw new LoiTinh('Biểu thức trống');
    if (s.length > 200) throw new LoiTinh('Biểu thức quá dài');
    let i = 0;
    const peek = () => (i < s.length ? s[i] : '\0');
    const atom = () => {
      if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw new LoiTinh('Thiếu dấu đóng ngoặc'); i++; return v; }
      const st = i;
      while (/[0-9.]/.test(peek())) i++;
      if (st === i) throw new LoiTinh('Không hiểu ở vị trí ' + (i + 1));
      const n = Number(s.slice(st, i));
      if (Number.isNaN(n)) throw new LoiTinh('Số không hợp lệ');
      return n;
    };
    const unary = () => {
      if (peek() === '-') { i++; return -unary(); }
      if (peek() === '+') { i++; return unary(); }
      let v = atom();
      while (peek() === '%') { i++; v /= 100; }
      return v;
    };
    const pow = () => {
      const b = unary();
      if (peek() === '^') { i++; const e = pow(); if (Math.abs(e) > 100) throw new LoiTinh('Số mũ quá lớn'); return Math.pow(b, e); }
      return b;
    };
    const term = () => {
      let v = pow();
      while (peek() === '*' || peek() === '/') {
        const op = s[i++]; const t = pow();
        if (op === '/' && t === 0) throw new LoiTinh('Chia cho 0');
        v = op === '*' ? v * t : v / t;
      }
      return v;
    };
    const expr = () => {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = s[i++]; const t = term(); v = op === '+' ? v + t : v - t; }
      return v;
    };
    const v = expr();
    if (i !== s.length) throw new LoiTinh('Không hiểu ở vị trí ' + (i + 1));
    if (!Number.isFinite(v)) throw new LoiTinh('Kết quả không hợp lệ');
    return v;
  }
  function dinhDangSo(v) {
    const r = Math.round(v * 1e6) / 1e6;
    if (r === Math.floor(r) && Math.abs(r) < 1e15) return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return String(r).replace('.', ',');
  }

  // ---------- Công cụ (docs/paos/GOI-KY-NANG.md mục 3) ----------
  const BAT_BUOC = { mo_man_hinh: ['man'], mo_ung_dung: ['ten'], ghi_chu: ['noi_dung'], them_viec: ['tieu_de'], tinh: ['bieu_thuc'], tim_tri_thuc: ['cau_hoi'], gio_ngay: [] };
  const TUY_CHON = { them_viec: ['han'] };
  const CONG_CU_LOI = new Set(Object.keys(BAT_BUOC));
  function timCongCu(traLoi) {
    const lines = String(traLoi).split('\n');
    const idx = lines.findIndex((l) => l.includes('@@CC'));
    if (idx < 0) return { loai: 'khong' };
    const line = lines[idx];
    const raw = line.slice(line.indexOf('@@CC') + 4);
    const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
    if (a < 0 || b <= a) return { loai: 'loi', lyDo: 'Dòng gọi công cụ chưa đủ dấu { }' };
    let j; try { j = JSON.parse(raw.slice(a, b + 1)); } catch { return { loai: 'loi', lyDo: 'Dòng gọi công cụ không đúng định dạng' }; }
    const ten = String(j.cong_cu || '').trim();
    if (!ten) return { loai: 'loi', lyDo: 'Thiếu tên công cụ' };
    const thamSo = {};
    for (const [k, v] of Object.entries(j.tham_so || {})) thamSo[k] = String(v == null ? '' : v).trim();
    return { loai: 'co', goi: { ten, thamSo }, truoc: lines.slice(0, idx).join('\n').trim() };
  }
  function kiemTraCongCu(goi, choPhep) {
    const cp = choPhep || CONG_CU_LOI;
    const bb = BAT_BUOC[goi.ten];
    if (!bb) return 'Không có công cụ "' + goi.ten + '"';
    if (!cp.has(goi.ten)) return 'Công cụ "' + goi.ten + '" đang tắt';
    const thieu = bb.filter((k) => !(goi.thamSo[k] || '').trim());
    if (thieu.length) return 'Thiếu tham số: ' + thieu.join(', ');
    for (const [k, v] of Object.entries(goi.thamSo)) if (v.length > 2000) return 'Tham số ' + k + ' quá dài';
    if (goi.ten === 'them_viec' && goi.thamSo.han && !/^\d{4}-\d{2}-\d{2}$/.test(goi.thamSo.han)) return 'Hạn phải dạng YYYY-MM-DD';
    return null;
  }
  function lamSachCongCu(goi) {
    const ok = new Set([...(BAT_BUOC[goi.ten] || []), ...(TUY_CHON[goi.ten] || [])]);
    return { ten: goi.ten, thamSo: Object.fromEntries(Object.entries(goi.thamSo).filter(([k]) => ok.has(k))) };
  }

  // ---------- Gói kỹ năng ----------
  const NHOM = new Set(['tu-duy', 'tinh-toan', 'hoc-hoi', 'dieu-huong', 'cong-cu']);
  function docKyNang(text) {
    if (Buffer_len(text) > 256 * 1024) return { loi: 'Gói quá lớn (tối đa 256 KB)' };
    let j; try { j = JSON.parse(text); } catch { return { loi: 'Không phải tệp JSON hợp lệ' }; }
    if (!j || j.chuan !== 'paos-kynang/1') return { loi: 'Sai chuẩn (cần "paos-kynang/1")' };
    if (!/^[a-z0-9-]{1,48}$/.test(j.id || '')) return { loi: 'id chỉ gồm a-z, 0-9, gạch nối (tối đa 48)' };
    if (!NHOM.has(j.nhom)) return { loi: 'nhom phải là một trong: ' + [...NHOM].join(', ') };
    if (!String(j.ten || '').trim()) return { loi: 'Thiếu tên' };
    if (String(j.huongDan || '').length > 1200) return { loi: 'huongDan quá 1200 ký tự' };
    const congCu = (j.congCu || []).map((x) => String(x).trim()).filter(Boolean);
    const la = congCu.find((x) => !(x in BAT_BUOC));
    if (la) return { loi: 'Công cụ không có trong danh mục: ' + la };
    const vd = j.vidu || [];
    if (vd.length > 50) return { loi: 'Quá 50 ví dụ' };
    for (let i = 0; i < vd.length; i++) {
      const o = vd[i]; const n = i + 1;
      if (!o || typeof o !== 'object') return { loi: 'Ví dụ ' + n + ' sai dạng' };
      if (!String(o.hoi || '').trim()) return { loi: 'Ví dụ ' + n + ' thiếu "hoi"' };
      const coTra = 'tra' in o, coGoi = o.goi && typeof o.goi === 'object';
      if (coTra === !!coGoi) return { loi: 'Ví dụ ' + n + ' phải có đúng một trong "tra" hoặc "goi"' };
      if (coGoi) {
        if (!(o.goi.cong_cu in BAT_BUOC)) return { loi: 'Ví dụ ' + n + ' gọi công cụ lạ: ' + o.goi.cong_cu };
        if (!congCu.includes(o.goi.cong_cu) && !CONG_CU_LOI.has(o.goi.cong_cu)) return { loi: 'Ví dụ ' + n + ': công cụ ' + o.goi.cong_cu + ' chưa khai trong congCu' };
      }
    }
    return { kyNang: { id: j.id, ten: j.ten, nhom: j.nhom, huongDan: j.huongDan || '', congCu, kichHoat: (j.kichHoat || []).map(String), vidu: vd } };
  }
  function Buffer_len(s) { return typeof Buffer !== 'undefined' ? Buffer.byteLength(s, 'utf8') : new TextEncoder().encode(s).length; }

  // ---------- Luật cứng offline ----------
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function phanTich(raw, homNay) {
    const today = homNay || new Date();
    const goc = nfc(String(raw).trim());
    if (!goc || goc.length > 400) return null;
    const f = fold(goc).toLowerCase();
    const sau = (p) => { if (!f.startsWith(p)) return null; const r = goc.slice(p.length).replace(/^[ :,-]+/, '').trim(); return r || null; };
    for (const p of ['ghi chu', 'ghi nho', 'ghi lai', 'luu ghi chu']) { const r = sau(p); if (r) return { ten: 'ghi_chu', thamSo: { noi_dung: r } }; }
    for (const p of ['them viec', 'viec moi', 'nhac viec', 'tao viec', 'them cong viec']) { const r = sau(p); if (r) return viec(r, today); }
    if (/^(may gio( roi)?|bay gio la may gio|hom nay (la )?(ngay|thu) may|hom nay ngay bao nhieu|ngay may)/.test(f)) return { ten: 'gio_ngay', thamSo: {} };
    const t = sau('tinh') || sau('bao nhieu la') || sau('ket qua');
    if (t) return tinhTu(t);
    const m = f.match(/^([0-9][0-9., ]*)\s*%\s*(cua|of)\s*([0-9][0-9., ]*)$/);
    if (m) return { ten: 'tinh', thamSo: { bieu_thuc: m[3].trim() + '*' + m[1].trim() + '/100' } };
    if (/^[0-9(][0-9+\-*/x×÷^%(). ,]*[0-9)%]$/.test(f) && /[+\-*/x×÷^]/.test(f)) return { ten: 'tinh', thamSo: { bieu_thuc: goc } };
    return null;
  }
  function tinhTu(rest) {
    const f = fold(rest).toLowerCase().trim();
    const m = f.match(/^([0-9][0-9., ]*)\s*%\s*(cua|of)\s*([0-9][0-9., ]*)$/);
    if (m) return { ten: 'tinh', thamSo: { bieu_thuc: m[3].trim() + '*' + m[1].trim() + '/100' } };
    if (!/[0-9]/.test(f)) return null;
    return { ten: 'tinh', thamSo: { bieu_thuc: rest.trim() } };
  }
  function viec(rest, today) {
    let title = rest, han = null;
    const fr = fold(rest).toLowerCase();
    const cat = (m) => { title = (title.slice(0, m.index) + ' ' + title.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/^[ ,-]+|[ ,-]+$/g, ''); };
    let m = fr.match(/\b(ngay mai|mai)\b/);
    if (m) { han = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1); cat(m); }
    if (!han) { m = fr.match(/\bhom nay\b/); if (m) { han = new Date(today.getFullYear(), today.getMonth(), today.getDate()); cat(m); } }
    if (!han) {
      m = fr.match(/\b(?:han |ngay )?([0-3]?\d)\/([01]?\d)(?:\/(\d{4}))?\b/);
      if (m) {
        const d = +m[1], mo = +m[2], y = m[3] ? +m[3] : today.getFullYear();
        const dt = new Date(y, mo - 1, d);
        if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) { han = dt; cat(m); }
      }
    }
    const thamSo = { tieu_de: title || rest };
    if (han) thamSo.han = ymd(han);
    return { ten: 'them_viec', thamSo };
  }

  // ---------- Gói .paos (ZIP, chuẩn paos/1; cổng của os/brain/PaosFile.kt) ----------
  async function inflateRaw(u8) {
    if (nodeCrypto) return new Uint8Array(require('zlib').inflateRawSync(Buffer.from(u8)));
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter(); w.write(u8); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  async function sha256Bytes(u8) {
    if (nodeCrypto) return nodeCrypto.createHash('sha256').update(Buffer.from(u8)).digest('hex');
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function docZip(u8) { // → {tep:{ten:Uint8Array}} hoặc {loi}
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 22 || u8[0] !== 0x50 || u8[1] !== 0x4b) return { loi: 'Không phải tệp .paos (ZIP) hợp lệ' };
    let e = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) return { loi: 'Không phải tệp .paos (ZIP) hợp lệ' };
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const tep = {}, td = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) return { loi: 'ZIP hỏng' };
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const ten = td.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      if (ten.endsWith('/')) continue;
      if (ten.includes('..') || ten.startsWith('/') || ten.includes('\\')) return { loi: 'Tên tệp trong gói không an toàn: ' + ten };
      if (!(ten === 'manifest.json' || ten === 'hat.jsonl' || ten === 'vec.bin' || /^kynang\/[^/]+\.json$/.test(ten))) continue;
      const ls = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      const body = u8.subarray(ls, ls + csize);
      let d; try { d = method === 0 ? body : method === 8 ? await inflateRaw(body) : null; } catch { d = null; }
      if (!d) return { loi: 'Không giải nén được ' + ten };
      if (d.length > 16 * 1024 * 1024) return { loi: 'Tệp ' + ten + ' quá lớn' };
      tep[ten] = d;
    }
    return { tep };
  }
  async function docPaos(u8) {
    if (u8.length > 16 * 1024 * 1024) return { loi: 'Gói quá lớn (tối đa 16 MB)' };
    const z = await docZip(u8); if (z.loi) return z;
    const td = new TextDecoder(), tep = z.tep;
    if (!tep['manifest.json']) return { loi: 'Thiếu manifest.json' };
    let m; try { m = JSON.parse(td.decode(tep['manifest.json'])); } catch { return { loi: 'manifest.json không hợp lệ' }; }
    if (m.chuan !== 'paos/1') return { loi: 'Sai chuẩn (cần "paos/1")' };
    const ten = String(m.ten || '').trim(); if (!ten) return { loi: 'Gói thiếu tên' };
    const id = m.id || ten.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!/^[a-z0-9-]{1,48}$/.test(id)) return { loi: 'id gói chỉ gồm a-z, 0-9, gạch nối (tối đa 48)' };
    for (const k of Object.keys(m.sha256 || {})) {
      if (!tep[k]) return { loi: 'manifest khai tệp không có trong gói: ' + k };
      if ((await sha256Bytes(tep[k])).toLowerCase() !== String(m.sha256[k]).toLowerCase()) return { loi: 'Sai mã băm của ' + k + ' — gói bị hỏng hoặc bị sửa' };
    }
    let hong = 0; const hat = [], seen = new Set();
    if (tep['hat.jsonl']) for (const line of td.decode(tep['hat.jsonl']).split('\n')) {
      if (!line.trim()) continue;
      let o; try { o = JSON.parse(line); } catch { hong++; continue; }
      const t = chuanHoa(o.text || ''); if (t.length < HAT.MIN || t.length > HAT.MAX) { hong++; continue; }
      const nguon = o.nguon || id, hid = (await hatIdAsync(nguon, t)); if (seen.has(hid)) continue; seen.add(hid);
      hat.push({ id: hid, nguon, nhom: o.nhom || '', text: t });
    }
    const kyNang = Object.keys(tep).filter((k) => k.startsWith('kynang/')).map((k) => td.decode(tep[k]));
    if (kyNang.length > 64) return { loi: 'Quá 64 kỹ năng trong một gói' };
    for (const t of kyNang) { const r = docKyNang(t); if (!r.kyNang) return { loi: 'Kỹ năng trong gói không hợp lệ: ' + r.loi }; }
    if (!hat.length && !kyNang.length) return { loi: 'Gói không có tri thức hay kỹ năng nào' };
    return { goi: { manifest: { ten, tacGia: m.tacGia || '', phienBan: m.phienBan || '', id }, hat, kyNang, dongHong: hong } };
  }

  return { docPaos, HAT, chuanHoa, hatId, hatIdAsync, tachHat, hienThi, capMay, apHanMuc, tinh, LoiTinh, dinhDangSo, BAT_BUOC, CONG_CU_LOI, timCongCu, kiemTraCongCu, lamSachCongCu, docKyNang, phanTich };
});
