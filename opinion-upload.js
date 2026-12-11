/**
 * PAIR IEP Builder - 보호자 의견서 불러오기(협의록 화면)
 * 1) 스캔 PDF나 사진을 브라우저에서 이미지로 바꿈
 * 2) 교사가 이름과 학반 부분을 드래그해 가림(맨 위 띠는 기본으로 가림)
 * 3) 가린 이미지만 /api/read-opinion 으로 보내 손글씨를 읽음
 * 4) 읽은 내용을 협의록 입력 칸에 채움(교사 확인 필요)
 */
(function () {
  'use strict';

  const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const MAX_PAGES = 3;
  const OUT_WIDTH = 1400;
  const DEFAULT_MASK = 0.09; // 맨 위 9%: 이름, 학반 줄

  const $ = (sel, root = document) => root.querySelector(sel);
  let pages = []; // { img: HTMLCanvasElement, masks: [{x,y,w,h}] (0~1 비율), view: HTMLCanvasElement }

  function toast(msg) {
    if (window.PAIR?.showToast) window.PAIR.showToast(msg); else alert(msg);
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PDFJS_URL;
      s.onload = () => {
        if (!window.pdfjsLib) return reject(new Error('PDF 도구를 불러오지 못했습니다.'));
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      s.onerror = () => reject(new Error('PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
      document.head.appendChild(s);
    });
  }

  async function fileToCanvases(file) {
    const out = [];
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i += 1) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: OUT_WIDTH / base.width });
        const c = document.createElement('canvas');
        c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
        await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
        out.push(c);
      }
    } else if (/^image\//.test(file.type)) {
      const url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('이미지를 열지 못했습니다.'));
        im.src = url;
      });
      const scale = Math.min(1, OUT_WIDTH / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      out.push(c);
    } else {
      throw new Error('PDF 또는 사진(JPG, PNG) 파일만 올릴 수 있습니다.');
    }
    return out;
  }

  function draw(p) {
    const ctx = p.view.getContext('2d');
    ctx.drawImage(p.img, 0, 0, p.view.width, p.view.height);
    ctx.fillStyle = '#000';
    p.masks.forEach((m) => ctx.fillRect(m.x * p.view.width, m.y * p.view.height, m.w * p.view.width, m.h * p.view.height));
  }

  function bindMasking(p) {
    let start = null;
    const pos = (e) => {
      const r = p.view.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    };
    p.view.addEventListener('pointerdown', (e) => { start = pos(e); p.view.setPointerCapture(e.pointerId); });
    p.view.addEventListener('pointermove', (e) => {
      if (!start) return;
      const now = pos(e);
      draw(p);
      const ctx = p.view.getContext('2d');
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(Math.min(start.x, now.x) * p.view.width, Math.min(start.y, now.y) * p.view.height,
        Math.abs(now.x - start.x) * p.view.width, Math.abs(now.y - start.y) * p.view.height);
    });
    p.view.addEventListener('pointerup', (e) => {
      if (!start) return;
      const now = pos(e);
      const m = { x: Math.min(start.x, now.x), y: Math.min(start.y, now.y), w: Math.abs(now.x - start.x), h: Math.abs(now.y - start.y) };
      if (m.w > 0.01 && m.h > 0.005) p.masks.push(m);
      start = null;
      draw(p);
    });
  }

  function renderPreview() {
    const box = $('#opPreview');
    box.innerHTML = '';
    pages.forEach((p, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'op-page';
      p.view = document.createElement('canvas');
      p.view.width = p.img.width; p.view.height = p.img.height;
      p.view.setAttribute('aria-label', `의견서 ${i + 1}쪽 미리보기. 드래그해서 가릴 부분을 지정합니다.`);
      wrap.appendChild(p.view);
      box.appendChild(wrap);
      bindMasking(p);
      draw(p);
    });
    $('#opTools').classList.toggle('hidden', !pages.length);
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const canvases = await fileToCanvases(file);
      pages = canvases.map((img) => ({ img, masks: [{ x: 0, y: 0, w: 1, h: DEFAULT_MASK }], view: null }));
      $('#opConfirm').checked = false;
      syncSend();
      renderPreview();
      toast('이름과 학반 부분이 가려졌는지 확인하고, 더 가릴 곳은 드래그하세요.');
    } catch (err) {
      toast(err.message);
    } finally {
      e.target.value = '';
    }
  }

  function syncSend() {
    $('#opSend').disabled = !(pages.length && $('#opConfirm').checked);
  }

  function maskedImages() {
    return pages.map((p) => {
      const c = document.createElement('canvas');
      c.width = p.img.width; c.height = p.img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(p.img, 0, 0);
      ctx.fillStyle = '#000';
      p.masks.forEach((m) => ctx.fillRect(m.x * c.width, m.y * c.height, m.w * c.width, m.h * c.height));
      return c.toDataURL('image/jpeg', 0.8).split(',')[1];
    });
  }

  function putText(id, text) {
    const el = $('#' + id);
    const v = String(text || '').trim();
    if (!el || !v) return;
    el.value = el.value.trim() ? `${el.value.trim()}\n${v}` : v;
  }

  function apply(r) {
    putText('mnParentMemo', r.parentRequests);
    putText('mnLikes', r.strengths);
    putText('mnDifficulties', r.difficulties);
    putText('mnCurrentLevel', r.currentLevel);
    putText('mnNotesMemo', r.suggestions);
    putText('mnHealth', r.healthNotes);

    const t = r.therapy || {};
    if (t.area || t.place || t.time) {
      $('#svTherapy').checked = true;
      const detail = [t.time, t.place].filter(Boolean).join(', ');
      $('#svTherapyText').value = `${t.area || ''}${detail ? `(${detail})` : ''}`;
      if (t.voucher === '○' || t.voucher === '×') $('#svCard').value = t.voucher;
    }
    const a = r.afterschool || {};
    if (a.subject || a.place || a.time) {
      $('#svAfter').checked = true;
      $('#svAfterPlace').value = a.place || '';
      $('#svAfterTime').value = a.time || '';
      $('#svAfterSubject').value = a.subject || '';
    }

    const hint = $('#mnCrisisHint');
    const cands = r.crisisCandidates || [];
    hint.textContent = cands.length ? `의견서에서 확인된 위기행동 후보: ${cands.join(', ')}. 해당하면 직접 체크하세요.` : '';
    hint.classList.toggle('hidden', !cands.length);

    const unclear = (r.unclear || []).filter(Boolean);
    $('#opResult').innerHTML = `<b>불러오기 완료.</b> 보호자가 말한 것, 좋아하는 것, 어려운 것, 현재 학습 수준, 협의 메모, 관련서비스, 건강 메모 칸을 채웠습니다. 손글씨라 잘못 읽은 글자가 있을 수 있으니 원본과 대조해 고쳐 주세요.${unclear.length ? `<br><b>확인 필요:</b> ${unclear.map((u) => String(u).replace(/[<>&]/g, '')).join(', ')}` : ''}`;
    $('#opResult').classList.remove('hidden');
  }

  async function send() {
    const btn = $('#opSend');
    btn.disabled = true;
    btn.textContent = '읽는 중…';
    try {
      const res = await fetch('/api/read-opinion', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ masked: true, images: maskedImages() })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || '의견서를 읽지 못했습니다.');
      apply(body.result || {});
      toast('의견서 내용을 입력 칸에 채웠습니다.');
    } catch (err) {
      toast(err.message);
    } finally {
      btn.textContent = '가린 이미지로 의견서 읽기';
      syncSend();
    }
  }

  function mount() {
    const card = $('#mnOpinionCard');
    if (!card || card.dataset.mounted) return;
    card.dataset.mounted = '1';
    card.innerHTML = `
      <div class="mn-card-head"><h3>보호자 의견서 불러오기 <small class="mn-opt">선택</small></h3><span class="mn-badge ai">가린 이미지만 AI로 보냄</span></div>
      <p class="mn-help">스캔한 보호자 의견서(PDF, JPG, PNG, 최대 ${MAX_PAGES}쪽)를 올리면 손글씨를 읽어 아래 입력 칸을 채웁니다. 파일 원본은 보내지 않습니다.</p>
      <label class="btn small ghost op-file">의견서 파일 선택<input id="opFile" type="file" accept="application/pdf,image/*" hidden></label>
      <div id="opTools" class="hidden">
        <p class="mn-help op-guide">검은 띠로 가린 부분은 보내지 않습니다. 이름, 학반 등 가릴 부분을 마우스로 드래그해 추가로 가리세요.</p>
        <div id="opPreview" class="op-preview"></div>
        <div class="mn-actions">
          <button id="opReset" class="btn small ghost" type="button">가린 부분 초기화</button>
          <label class="mn-switch"><input id="opConfirm" type="checkbox"><span>이름과 학반을 모두 가렸습니다</span></label>
          <button id="opSend" class="btn small accent" type="button" disabled>가린 이미지로 의견서 읽기</button>
        </div>
      </div>
      <div id="opResult" class="op-result hidden"></div>`;
    $('#opFile').addEventListener('change', onFile);
    $('#opConfirm').addEventListener('change', syncSend);
    $('#opSend').addEventListener('click', send);
    $('#opReset').addEventListener('click', () => {
      pages.forEach((p) => { p.masks = [{ x: 0, y: 0, w: 1, h: DEFAULT_MASK }]; draw(p); });
      $('#opConfirm').checked = false; syncSend();
    });
  }

  window.PAIRMinutesOpinion = { mount, apply };
})();
