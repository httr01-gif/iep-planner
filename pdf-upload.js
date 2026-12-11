/*
 * pdf-upload.js
 * PAIR IEP Builder — 참고 자료 PDF 업로드 (지난 학기 IEP, 진단평가 결과지, 학부모 의견서 등)
 *
 * - PDF의 글자는 브라우저 안에서만 추출합니다. PDF 파일 자체는 서버로 보내지 않습니다.
 * - 이름, 생년월일, 전화번호처럼 이름표가 붙은 값은 자동으로 가립니다. 가리지 못한 부분은 교사가 직접 지웁니다.
 * - 추출한 글은 ① 선택한 부분을 입력칸에 옮기거나 ② AI 생성 때 참고 자료로 함께 보냅니다.
 *
 * 로드 순서: curriculum-data.js → app.js → neis-monthly.js → pdf-upload.js
 */
(() => {
  'use strict';

  const PAIR = window.PAIR;
  if (!PAIR) return;

  const $ = (s, root = document) => root.querySelector(s);
  const esc = PAIR.escapeHtml || ((v = '') => String(v));
  const toast = PAIR.showToast || ((m) => alert(m));

  const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  // 한글 CID 글꼴(한글, 워드에서 만든 PDF에 흔함)을 읽으려면 문자 대응표가 필요함
  const PDFJS_CMAPS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/';
  const PDFJS_FONTS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/';
  const MAX_FILES = 5;
  const MAX_FILE_MB = 20;
  const MAX_SEND_CHARS = 8000;

  const DOC_TYPES = ['지난 학기 IEP', '진단평가 결과지', '학부모 의견서', '기타 자료'];
  const TARGETS = [
    ['currentLevel', '현행 수준'],
    ['studentParentNeeds', '학생 및 학부모 요구'],
    ['strengthsInterests', '학생 강점 및 흥미'],
    ['supportNeeds', '지원이 필요한 사항'],
    ['additionalNotes', '추가 참고 사항']
  ];
  const DEFAULT_TARGET = {
    '지난 학기 IEP': 'currentLevel',
    '진단평가 결과지': 'currentLevel',
    '학부모 의견서': 'studentParentNeeds',
    '기타 자료': 'additionalNotes'
  };

  const docs = [];
  let seq = 0;
  let pdfjsPromise = null;

  /* ------------------------------------------------------------ PDF.js */

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = PDFJS_URL;
      script.onload = () => {
        if (!window.pdfjsLib) return reject(new Error('PDF 도구를 불러오지 못했습니다.'));
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      script.onerror = () => { pdfjsPromise = null; reject(new Error('PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.')); };
      document.head.appendChild(script);
    });
    return pdfjsPromise;
  }

  async function extractText(file) {
    const pdfjs = await loadPdfJs();
    const pdf = await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: PDFJS_CMAPS,
      cMapPacked: true,
      standardFontDataUrl: PDFJS_FONTS
    }).promise;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      let lastY = null;
      content.items.forEach((item) => {
        const y = item.transform ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !text.endsWith('\n')) text += '\n';
        text += item.str;
        if (item.hasEOL) text += '\n';
        lastY = y;
      });
      pages.push(text);
    }
    const joined = pages.join('\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text: joined, pages: pdf.numPages };
  }

  /* ------------------------------------------------------------ 가리기 */

  // '특수학교', '고등학교'처럼 학교 이름이 아닌 말은 가리지 않음
  const GENERIC_SCHOOL = /^(특수|일반|초등|고등|중고등|초중고|대|상급|하급|통합|본|전|현|다른|우리|해당|인근|각|모든|타|공립|사립|국립|기숙|대안|직업|전문계|특성화|마이스터|중|고|초등\s*특수|중등\s*특수|공립특수|사립특수|국립특수)$/;

  // 이름표 뒤에 이름 대신 올 수 있는 일반 낱말
  const NOT_NAME = /^(의견|요구|상담|면담|확인|연락처|관계|동의|참여|기대|희망|교사|선생님|학생|학부모|보호자|미기재|없음|란|및|소견|협의|기록)$/;

  const NAME_LABEL = '성[ \\t]*명|이[ \\t]*름|학생[ \\t]*(?:성명|이름|명)|보호자[ \\t]*(?:성명|이름|명)|학부모[ \\t]*(?:성명|이름|명)|부모[ \\t]*명|담임(?:[ \\t]*교사)?|작성자|검사자|평가자|서명';

  const MASKS = [
    // 이름표 뒤 쌍점이 있으면 어디서든, 쌍점이 없으면 줄 첫머리에서만 가림 ('자신의 이름 쓰기' 같은 문장 보호)
    { re: new RegExp(`(${NAME_LABEL})([ \\t]*[:：][ \\t]*)([가-힣]{2,4})(?![가-힣])`, 'g'),
      to: (m, label, gap, name) => (NOT_NAME.test(name) ? m : `${label}${gap}○○○`) },
    { re: new RegExp(`^([ \\t]*(?:${NAME_LABEL}))([ \\t]+)([가-힣]{2,4})(?![가-힣])`, 'gm'),
      to: (m, label, gap, name) => (NOT_NAME.test(name) ? m : `${label}${gap}○○○`) },
    { re: /(학[ \t]*교[ \t]*명?|소[ \t]*속)([ \t]*[:：]?[ \t]*)([가-힣A-Za-z0-9]{1,20}(?:초등학교|중학교|고등학교|학교))/g, to: (m, label, gap) => `${label}${gap}○○학교` },
    { re: /(?<![가-힣])([가-힣]{2,10})학교/g, to: (m, prefix) => (GENERIC_SCHOOL.test(prefix) ? m : '○○학교') },
    { re: /(생[ \t]*년[ \t]*월[ \t]*일|출[ \t]*생[ \t]*일?)([ \t]*[:：]?[ \t]*)(\d{2,4}[ \t]*[.\-/년][ \t]*\d{1,2}[ \t]*[.\-/월][ \t]*\d{1,2}[ \t]*일?)/g, to: (m, label, gap) => `${label}${gap}○○○○.○○.○○` },
    { re: /\d{6}\s*[-–]\s*[1-4]\d{6}/g, to: () => '○○○○○○-○○○○○○○' },
    { re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/g, to: () => '○○○-○○○○-○○○○' },
    { re: /\b0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])[-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, to: () => '○○-○○○-○○○○' },
    { re: /[\w.+-]+@[\w-]+\.[\w.]+/g, to: () => '○○○@○○○' }
  ];

  function maskText(text) {
    let count = 0;
    let out = text;
    MASKS.forEach(({ re, to }) => {
      out = out.replace(re, (...args) => {
        const replaced = to(...args);
        if (replaced !== args[0]) count += 1;
        return replaced;
      });
    });
    return { text: out, count };
  }

  /* -------------------------------------------------------------- UI */

  function mount() {
    const step2 = $('#step2');
    const anchor = $('#step2 .input-sections');
    if (!step2 || !anchor || $('#pdfUploadSection')) return;

    const section = document.createElement('div');
    section.id = 'pdfUploadSection';
    section.className = 'curriculum-section pdf-upload';
    section.innerHTML = `
      <div class="curriculum-heading">
        <div>
          <p class="section-kicker">참고 자료</p>
          <h3>지난 학기 IEP, 진단평가 결과지, 학부모 의견서 PDF를 불러오세요.</h3>
        </div>
        <span class="count-badge" id="pdfCountBadge">0개</span>
      </div>
      <label class="pdf-drop" id="pdfDrop">
        <input id="pdfInput" type="file" accept="application/pdf,.pdf" multiple />
        <b>PDF 선택 또는 끌어다 놓기</b>
        <span>최대 ${MAX_FILES}개. 글자는 이 브라우저 안에서만 추출하며 PDF 파일은 서버로 보내지 않습니다.</span>
      </label>
      <p class="help-text">이름, 생년월일, 전화번호처럼 이름표가 붙은 값은 자동으로 가립니다. 표 안에 이름만 따로 적힌 경우 등은 가려지지 않을 수 있으니, 추출된 글을 확인하고 남은 개인정보를 직접 지우세요.</p>
      <div id="pdfMessage" class="form-message hidden" role="status"></div>
      <div id="pdfDocs" class="pdf-docs"></div>`;
    anchor.insertAdjacentElement('beforebegin', section);

    const input = $('#pdfInput');
    input.addEventListener('change', () => { handleFiles([...input.files]); input.value = ''; });

    const drop = $('#pdfDrop');
    ['dragenter', 'dragover'].forEach((type) => drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((type) => drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => handleFiles([...(e.dataTransfer?.files || [])]));

    $('#pdfDocs').addEventListener('input', onDocInput);
    $('#pdfDocs').addEventListener('change', onDocInput);
    $('#pdfDocs').addEventListener('click', onDocClick);
  }

  function showMessage(text) {
    const box = $('#pdfMessage');
    box.textContent = text;
    box.classList.toggle('hidden', !text);
  }

  async function handleFiles(files) {
    showMessage('');
    const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (!pdfs.length) return showMessage('PDF 파일만 불러올 수 있습니다.');
    const room = MAX_FILES - docs.length;
    if (room <= 0) return showMessage(`참고 자료는 최대 ${MAX_FILES}개까지 불러올 수 있습니다.`);
    if (pdfs.length > room) showMessage(`최대 ${MAX_FILES}개까지라 앞의 ${room}개만 불러옵니다.`);

    for (const file of pdfs.slice(0, room)) {
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        showMessage(`${file.name}: ${MAX_FILE_MB}MB를 넘는 파일은 불러올 수 없습니다.`);
        continue;
      }
      const doc = { id: `doc${seq += 1}`, fileName: file.name, type: guessType(file.name), text: '', pages: 0, masked: 0, send: true, loading: true, error: '' };
      docs.push(doc);
      render();
      try {
        const { text, pages } = await extractText(file);
        if (!text.replace(/\s/g, '')) throw new Error('글자를 찾지 못했습니다. 스캔한 그림 PDF는 글자를 추출할 수 없습니다.');
        const masked = maskText(text);
        Object.assign(doc, { text: masked.text, pages, masked: masked.count, loading: false });
      } catch (error) {
        Object.assign(doc, { loading: false, send: false, error: error.message || '읽지 못했습니다.' });
      }
      render();
    }
  }

  function guessType(name) {
    if (/의견|요구|학부모|보호자/.test(name)) return '학부모 의견서';
    if (/진단|평가|검사|결과/.test(name)) return '진단평가 결과지';
    if (/iep|개별화|IEP/.test(name)) return '지난 학기 IEP';
    return '기타 자료';
  }

  function render() {
    $('#pdfCountBadge').textContent = `${docs.length}개`;
    $('#pdfDocs').innerHTML = docs.map((doc) => {
      if (doc.loading) {
        return `<article class="pdf-doc" data-id="${doc.id}"><header><b>${esc(doc.fileName)}</b><span class="pdf-meta">글자를 추출하는 중</span></header></article>`;
      }
      if (doc.error) {
        return `<article class="pdf-doc error" data-id="${doc.id}"><header><b>${esc(doc.fileName)}</b><button type="button" class="btn small ghost" data-act="remove">삭제</button></header><p class="pdf-error">${esc(doc.error)}</p></article>`;
      }
      const over = doc.text.length > MAX_SEND_CHARS;
      return `
        <article class="pdf-doc" data-id="${doc.id}">
          <header>
            <b>${esc(doc.fileName)}</b>
            <span class="pdf-meta">${doc.pages}쪽, ${doc.text.length.toLocaleString()}자${doc.masked ? `, 자동 가림 ${doc.masked}곳` : ''}</span>
            <button type="button" class="btn small ghost" data-act="remove">삭제</button>
          </header>
          <div class="pdf-row">
            <label>자료 종류
              <select data-field="type">${DOC_TYPES.map((t) => `<option${t === doc.type ? ' selected' : ''}>${t}</option>`).join('')}</select>
            </label>
            <label class="pdf-send"><input type="checkbox" data-field="send"${doc.send ? ' checked' : ''} /> AI 생성 때 참고 자료로 함께 보내기</label>
          </div>
          <textarea data-field="text" rows="8" spellcheck="false">${esc(doc.text)}</textarea>
          ${over ? `<p class="pdf-warn">참고 자료로는 앞부분 ${MAX_SEND_CHARS.toLocaleString()}자까지만 보냅니다. 필요 없는 부분을 지우면 중요한 내용이 빠지지 않습니다.</p>` : ''}
          <div class="pdf-row">
            <label>옮길 칸
              <select data-field="target">${TARGETS.map(([id, label]) => `<option value="${id}"${id === (doc.target || DEFAULT_TARGET[doc.type]) ? ' selected' : ''}>${label}</option>`).join('')}</select>
            </label>
            <button type="button" class="btn small dark" data-act="move">드래그로 선택한 부분 옮기기</button>
          </div>
        </article>`;
    }).join('');
  }

  function findDoc(node) {
    const card = node.closest('.pdf-doc');
    return card ? docs.find((d) => d.id === card.dataset.id) : null;
  }

  function onDocInput(event) {
    const node = event.target;
    const doc = findDoc(node);
    if (!doc || !node.dataset.field) return;
    if (node.dataset.field === 'text') doc.text = node.value;
    if (node.dataset.field === 'send') doc.send = node.checked;
    if (node.dataset.field === 'target') doc.target = node.value;
    if (node.dataset.field === 'type' && event.type === 'change') {
      doc.type = node.value;
      doc.target = DEFAULT_TARGET[doc.type];
      render();
    }
  }

  function onDocClick(event) {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const doc = findDoc(button);
    if (!doc) return;

    if (button.dataset.act === 'remove') {
      docs.splice(docs.indexOf(doc), 1);
      render();
      return;
    }

    if (button.dataset.act === 'move') {
      const card = button.closest('.pdf-doc');
      const area = $('textarea[data-field="text"]', card);
      const picked = area.value.slice(area.selectionStart, area.selectionEnd).trim();
      if (!picked) return toast('추출된 글에서 옮길 부분을 드래그해 선택한 뒤 누르세요.');

      const targetId = $('select[data-field="target"]', card).value;
      const field = document.getElementById(targetId);
      if (!field) return;
      const joined = field.value.trim() ? `${field.value.trim()}\n${picked}` : picked;
      const limit = field.maxLength > 0 ? field.maxLength : Infinity;
      field.value = joined.slice(0, limit);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      const label = TARGETS.find(([id]) => id === targetId)[1];
      toast(joined.length > limit ? `${label} 칸 글자 수 제한으로 일부만 옮겼습니다.` : `${label} 칸에 옮겼습니다. 문장을 다듬어 주세요.`);
    }
  }

  // app.js collectPayload()가 부르는 함수. 파일 이름은 보내지 않습니다.
  PAIR.getReferenceDocs = () => docs
    .filter((doc) => doc.send && !doc.loading && !doc.error && doc.text.trim())
    .map((doc) => ({ type: doc.type, text: doc.text.trim().slice(0, MAX_SEND_CHARS) }));

  mount();
})();
