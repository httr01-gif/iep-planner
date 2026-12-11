/**
 * PAIR IEP Builder - 개별화교육지원팀 협의록 HWPX 생성
 * 브라우저 안에서만 동작합니다. 서버나 API로 아무것도 보내지 않습니다.
 * 서식: templates/iep-minutes-2.hwpx (2학기 서식, 표 1개 31행 18열)
 * 필요: vendor/jszip.min.js (window.JSZip)
 */
(function () {
  'use strict';

  const TEMPLATE_URL = 'templates/iep-minutes-2.hwpx';
  const HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
  // 서식의 파란 예시 글자 스타일. 생성본에서는 검정으로 바꿈
  const EXAMPLE_COLOR_IDS = ['18', '19', '20', '21', '29', '30', '33'];
  const CHECK = '✓';

  const AREAS = ['의사소통', '자립생활', '신체활동', '여가활동', '생활적응', '사회적 기술', '행동지원'];
  const CRISIS_BEHAVIORS = [
    ['공격행동(자해 또는 타인을 공격하는 행동)', '비속어/욕설 사용', '기물파손'],
    ['울기/소리지르기', '이동 거부', '자리(교실) 이탈']
  ];
  const CRISIS_PREVENT = ['배경사건/선행사건 중재', '대체기술 교수', '기능적 의사소통 기술 지도', '학급차원의 긍정적 행동지원'];
  const CRISIS_RESPONSE = ['수업 공간 내 학생 지원', '학생 분리(심리안정실 이동)', '보호자 연락 후 귀가조치', '위기관리 계획에 따른 신체적 제지'];
  const TRANSPORT = ['통학버스 이용', '통학비 지원', '기타'];
  const ETC_SERVICES = [['보조공학기기지원', '가족지원'], ['학습보조기기지원', '정보접근지원']];

  let templatePromise = null;

  function loadTemplate() {
    if (!templatePromise) {
      templatePromise = fetch(TEMPLATE_URL)
        .then((res) => {
          if (!res.ok) throw new Error('협의록 서식 파일을 불러오지 못했습니다.');
          return res.arrayBuffer();
        })
        .catch((err) => { templatePromise = null; throw err; });
    }
    return templatePromise;
  }

  /* ------------------------------------------------------------ XML 도우미 */

  function hpChildren(el, local) {
    return Array.from(el.childNodes).filter((n) => n.nodeType === 1 && n.namespaceURI === HP && n.localName === local);
  }

  function findCell(doc, row, col) {
    const addrs = doc.getElementsByTagNameNS(HP, 'cellAddr');
    for (const a of addrs) {
      if (a.getAttribute('rowAddr') === String(row) && a.getAttribute('colAddr') === String(col)) return a.parentNode;
    }
    throw new Error(`서식에서 ${row}행 ${col}열 칸을 찾지 못했습니다.`);
  }

  function cellParagraphs(tc) {
    const sub = hpChildren(tc, 'subList')[0];
    return { sub, paras: hpChildren(sub, 'p') };
  }

  function runCharPr(p) {
    const run = hpChildren(p, 'run')[0];
    return run ? run.getAttribute('charPrIDRef') : '0';
  }

  // 문단 하나를 만듦: 원본 문단의 속성(문단 모양)을 이어받고, 글자 모양은 charPr로 지정
  function makeParagraph(doc, proto, text, charPr) {
    const p = doc.createElementNS(HP, 'hp:p');
    for (const attr of Array.from(proto.attributes)) p.setAttribute(attr.name, attr.value);
    const run = doc.createElementNS(HP, 'hp:run');
    run.setAttribute('charPrIDRef', charPr);
    if (text) {
      const t = doc.createElementNS(HP, 'hp:t');
      t.textContent = text;
      run.appendChild(t);
    }
    p.appendChild(run);
    return p;
  }

  /**
   * 칸의 내용을 줄 배열로 바꿈.
   * protoIndex: 문단 모양을 가져올 원본 문단 번호, charPr: 글자 모양(없으면 원본 문단 것)
   */
  function setCellLines(doc, row, col, lines, opts = {}) {
    const tc = findCell(doc, row, col);
    const { sub, paras } = cellParagraphs(tc);
    const proto = paras[Math.min(opts.protoIndex || 0, paras.length - 1)];
    const charPr = opts.charPr || runCharPr(proto);
    let list = (Array.isArray(lines) ? lines : [lines]).map((l) => String(l ?? ''));
    // 문단 모양에 '-' 글머리표가 자동으로 붙는 칸은 입력한 '-'를 떼어 두 번 찍히지 않게 함
    if (opts.autoBullet) list = list.map((l) => l.replace(/^\s*[-•]\s*/, ''));
    const clean = list.length ? list : [''];
    paras.forEach((p) => sub.removeChild(p));
    clean.forEach((line) => sub.appendChild(makeParagraph(doc, proto, line, charPr)));
  }

  // 제목 칸: 머리말 컨트롤이 같은 글자 묶음 안에 있으므로 글자만 바꿈
  function setTitle(doc, text) {
    const tc = findCell(doc, 0, 0);
    const { paras } = cellParagraphs(tc);
    const run = hpChildren(paras[0], 'run')[0];
    const t = hpChildren(run, 't')[0];
    if (t) t.textContent = text;
  }

  function box(on) { return on ? '■' : '□'; }

  /* ------------------------------------------------------------ 날짜 */

  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function formatDateLine(date, start, end) {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
    const pad = (n) => String(n).padStart(2, '0');
    let line = `${y}. ${pad(m)}. ${pad(d)}. (${wd})`;
    if (start) line += ` ${start} ~`;
    if (end) line += ` ${end}`;
    return line;
  }

  function splitLines(text) {
    return String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() !== '');
  }

  /* ------------------------------------------------------------ 채우기 */

  /* ------------------------------------------------------------ 칸 위치 (서식: 31행 22열) */
  // 서식을 바꿀 때는 이 표만 고치면 됩니다. [행, 열]
  const CELL = {
    date: [1, 1], place: [1, 15], agenda: [2, 1],
    attendeeLabel: [3, 0],
    team: { labels: [1, 7, 13, 18], names: [4, 10, 16, 21] }, // 3행 구분/이름, 4행 서명
    p1: [7, 2], p2: [7, 12], p3: [7, 19], interest: [8, 1], parent: [9, 1],
    strengths: [10, 3], weaknesses: [11, 3], crisis: [12, 3], prevent: [14, 9], response: [15, 9],
    typeLife: [16, 3], typeSubject: [16, 9], area: [17, 6], goals: [18, 6], contents: [19, 6], methods: [20, 6],
    therapyCheck: [22, 5], therapyText: [23, 8], therapyCard: [22, 20],
    counsel: { check: [24, 5], text: [24, 8], note: [24, 20] },
    transport: { check: [25, 5], text: [25, 8] },
    aide: { check: [26, 5], text: [26, 8] },
    medical: { check: [27, 5], text: [27, 8] },
    etc: { check: [28, 5], left: [28, 8], right: [28, 14] },
    after: { check: [29, 5], text: [29, 8] },
    notes: [30, 1]
  };
  const ATTENDEE_ROW = 3; // 이름 줄(다음 줄이 서명 줄)
  const ROW_H = 1565;
  const NAME_CHAR = '11'; // 이름 칸 글자 모양: 일시, 장소 칸과 같은 10pt 보통 글씨

  function fillSection(doc, m) {
    const has = (arr, v) => Array.isArray(arr) && arr.includes(v);
    const svc = m.services || {};
    const set = (rc, lines, opts) => setCellLines(doc, rc[0], rc[1], lines, opts);

    setTitle(doc, `${m.year || '20○○'}학년도 ${m.semester || '○학기'} 개별화교육지원팀 협의록`);
    set(CELL.date, formatDateLine(m.date, m.start, m.end));
    set(CELL.place, m.place || '');
    set(CELL.agenda, m.agenda ? ` ${m.agenda}` : '');
    const a = m.attendees || {};
    [a.leader, a.homeroom, a.sub, a.guardian].forEach((name, i) => set([ATTENDEE_ROW, CELL.team.names[i]], name || '', { charPr: NAME_CHAR }));

    // 보호자 의견 및 교육적 요구순위
    const pr = m.priorities || [];
    set(CELL.p1, pr[0] || ''); set(CELL.p2, pr[1] || ''); set(CELL.p3, pr[2] || '');
    set(CELL.interest, AREAS.map((x) => `${box(has(m.interestAreas, x))} ${x}`).join('  '));
    set(CELL.parent, splitLines(m.parentOpinion), { autoBullet: true });

    // 학생 특성
    set(CELL.strengths, splitLines(m.strengths), { autoBullet: true });
    set(CELL.weaknesses, splitLines(m.weaknesses), { autoBullet: true });

    const c = m.crisis || {};
    const on = !!c.on;
    const crisisLines = CRISIS_BEHAVIORS.map((row) => row.map((b) => `${box(on && has(c.behaviors, b))} ${b}`).join('   '));
    crisisLines.push(`${box(on && !!c.other)} 기타(${on && c.other ? ` ${c.other} ` : ' '.repeat(60)})`);
    set(CELL.crisis, crisisLines);
    set(CELL.prevent, CRISIS_PREVENT.map((v) => `${box(on && has(c.prevent, v))} ${v}`));
    set(CELL.response, [
      '1. 정의: 자신 또는 타인을 공격하거나, 기물을 파손하는 경우',
      '2. 목적: 학급 구성원 및 위기행동 학생의 안전 확보',
      '3. 대처 방안',
      ...CRISIS_RESPONSE.map((v) => `${box(on && has(c.response, v))} ${v}`),
      `${box(on && !!c.responseOther)} 기타 (${on && c.responseOther ? ` ${c.responseOther} ` : ' '.repeat(44)})`
    ]);

    // 개별화교육계획 작성에 필요한 세부 사항
    set(CELL.typeLife, `${box(m.planType === 'life')} 생활지원중심`);
    set(CELL.typeSubject, `${box(m.planType === 'subject')} 교과중심`);
    set(CELL.area, splitLines(m.areaText), { charPr: '11' });
    set(CELL.goals, splitLines(m.goals));
    set(CELL.contents, splitLines(m.contents));
    set(CELL.methods, splitLines(m.methods));

    // 특수교육 관련서비스
    const t = svc.therapy || {};
    set(CELL.therapyCheck, t.on ? CHECK : '');
    set(CELL.therapyText, t.on ? splitLines(t.text) : '');
    set(CELL.therapyCard, ['짱짱카드 사용 여부', t.card ? `( ${t.card} )` : '( ○, × )']);

    [['counsel', svc.counsel], ['aide', svc.aide], ['medical', svc.medical]].forEach(([key, s]) => {
      s = s || {};
      set(CELL[key].check, s.on ? CHECK : '');
      set(CELL[key].text, s.on ? splitLines(s.text) : '');
      if (CELL[key].note) set(CELL[key].note, s.on ? splitLines(s.note) : '');
    });

    const tr = svc.transport || {};
    set(CELL.transport.check, tr.on ? CHECK : '');
    const trLines = [TRANSPORT.map((v) => `${box(tr.on && has(tr.modes, v))} ${v}`).join(' ')];
    if (tr.on) {
      if (has(tr.modes, '기타') && tr.otherText) trLines.push(`(${tr.otherText})`);
      if (tr.toSchool) trLines.push(`등교: ${tr.toSchool}`);
      if (tr.fromSchool) trLines.push(`하교: ${tr.fromSchool}`);
    }
    set(CELL.transport.text, trLines, { charPr: '34' });

    const etc = svc.etc || {};
    const etcOn = Array.isArray(etc.items) && etc.items.length > 0;
    set(CELL.etc.check, etcOn ? CHECK : '');
    // 칸이 좁아 한 줄에 이어 쓰면 줄이 넘어가며 정렬이 틀어지므로 항목마다 한 줄씩 씀
    set(CELL.etc.left, ETC_SERVICES[0].map((v) => `${box(has(etc.items, v))} ${v}`), { charPr: '23' });
    set(CELL.etc.right, ETC_SERVICES[1].map((v) => `${box(has(etc.items, v))} ${v}`), { charPr: '23' });

    const as = svc.afterschool || {};
    set(CELL.after.check, as.on ? CHECK : '');
    set(CELL.after.text, as.on ? [
      as.place ? `-장소: ${as.place}` : '',
      as.time ? `-참여 요일 및 시간: ${as.time}` : '',
      as.subject ? `-수강 내용: ${as.subject}` : ''
    ].filter(Boolean) : []);

    // 협의사항: 생성 문장 뒤에 교사가 직접 입력한 건강 메모를 그대로 붙임
    set(CELL.notes, [...splitLines(m.notes), ...splitLines(m.healthNotes)]);

    // 추가 구성원: 이름 줄과 서명 줄 한 쌍을 4명 단위로 복제해 기본 참석자 줄 아래에 넣음 (마지막에 처리)
    addExtraAttendees(doc, (a.extra || []).filter((x) => x && (x.role || x.name)));
  }

  function setAttr(el, name, value) { el.setAttribute(name, String(value)); }

  function addExtraAttendees(doc, extra) {
    if (!extra.length) return;
    const groups = [];
    for (let i = 0; i < extra.length; i += 4) groups.push(extra.slice(i, i + 4));
    const added = groups.length * 2;

    const tbl = doc.getElementsByTagNameNS(HP, 'tbl')[0];
    const rows = hpChildren(tbl, 'tr');
    const nameRow = rows[ATTENDEE_ROW];
    const signRow = rows[ATTENDEE_ROW + 1];
    const after = rows[ATTENDEE_ROW + 2];

    // 아래쪽 줄 번호를 먼저 밀어 둠
    for (const addr of Array.from(doc.getElementsByTagNameNS(HP, 'cellAddr'))) {
      const r = Number(addr.getAttribute('rowAddr'));
      if (r > ATTENDEE_ROW + 1) setAttr(addr, 'rowAddr', r + added);
    }

    groups.forEach((group, gi) => {
      const nr = nameRow.cloneNode(true);
      const sr = signRow.cloneNode(true);
      // '참석자' 제목 칸은 복제 줄에서 뺌
      hpChildren(nr, 'tc').forEach((tc) => {
        const ad = hpChildren(tc, 'cellAddr')[0];
        if (ad.getAttribute('colAddr') === String(CELL.attendeeLabel[1])) nr.removeChild(tc);
      });
      const base = ATTENDEE_ROW + 2 + gi * 2;
      hpChildren(nr, 'tc').forEach((tc) => setAttr(hpChildren(tc, 'cellAddr')[0], 'rowAddr', base));
      hpChildren(sr, 'tc').forEach((tc) => setAttr(hpChildren(tc, 'cellAddr')[0], 'rowAddr', base + 1));
      tbl.insertBefore(nr, after);
      tbl.insertBefore(sr, after);
      CELL.team.labels.forEach((col, i) => {
        const person = group[i] || {};
        const filled = !!(person.role || person.name);
        setCellLines(doc, base, col, person.role || '');
        setCellLines(doc, base, CELL.team.names[i], person.name || '', { charPr: NAME_CHAR });
        setCellLines(doc, base + 1, col, filled ? '서명' : '');
        setCellLines(doc, base + 1, CELL.team.names[i], '');
      });
    });

    // 표 크기와 '참석자' 제목 칸 늘리기
    setAttr(tbl, 'rowCnt', Number(tbl.getAttribute('rowCnt')) + added);
    const sz = hpChildren(tbl, 'sz')[0];
    if (sz) setAttr(sz, 'height', Number(sz.getAttribute('height')) + ROW_H * added);
    const label = findCell(doc, CELL.attendeeLabel[0], CELL.attendeeLabel[1]);
    const span = hpChildren(label, 'cellSpan')[0];
    setAttr(span, 'rowSpan', Number(span.getAttribute('rowSpan')) + added);
    const csz = hpChildren(label, 'cellSz')[0];
    setAttr(csz, 'height', Number(csz.getAttribute('height')) + ROW_H * added);
  }

  function serialize(doc) {
    let xml = new XMLSerializer().serializeToString(doc);
    if (!xml.startsWith('<?xml')) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>' + xml;
    return xml;
  }

  // 예시 글자 스타일을 본문 스타일로 바꿈: 파란색은 검정으로, 기울임은 해제(굵게는 체크 행 모양이라 유지)
  function recolorExamples(headerXml) {
    let out = headerXml;
    EXAMPLE_COLOR_IDS.forEach((id) => {
      const re = new RegExp(`<hh:charPr id="${id}"[\\s\\S]*?</hh:charPr>`);
      out = out.replace(re, (block) => block
        .replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#000000"')
        .replace(/<hh:italic\/>/, ''));
    });
    return out;
  }

  /**
   * minutes 객체로 HWPX Blob을 만듦
   */
  async function buildHwpx(minutes) {
    if (!window.JSZip) throw new Error('압축 도구(JSZip)를 불러오지 못했습니다.');
    const buf = await loadTemplate();
    const src = await window.JSZip.loadAsync(buf);

    const sectionXml = await src.file('Contents/section0.xml').async('string');
    const doc = new DOMParser().parseFromString(sectionXml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('협의록 서식을 읽지 못했습니다.');
    fillSection(doc, minutes);

    // 줄 배치 정보는 지워서 한글이 열 때 다시 계산하게 함
    Array.from(doc.getElementsByTagNameNS(HP, 'linesegarray')).forEach((el) => el.parentNode.removeChild(el));

    const headerXml = recolorExamples(await src.file('Contents/header.xml').async('string'));

    const out = new window.JSZip();
    out.file('mimetype', await src.file('mimetype').async('uint8array'), { compression: 'STORE' });
    const names = Object.keys(src.files).filter((n) => !src.files[n].dir && n !== 'mimetype');
    for (const name of names) {
      if (name === 'Preview/PrvImage.png') continue; // 서식 예시가 담긴 미리보기 그림은 넣지 않음
      if (name === 'Contents/section0.xml') { out.file(name, serialize(doc)); continue; }
      if (name === 'Contents/header.xml') { out.file(name, headerXml); continue; }
      if (name === 'Preview/PrvText.txt') { out.file(name, `${minutes.year || ''}학년도 ${minutes.semester || ''} 개별화교육지원팀 협의록`); continue; }
      out.file(name, await src.file(name).async('uint8array'));
    }
    return out.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip', compression: 'DEFLATE' });
  }

  function safeFileName(text) {
    return String(text || '').replace(/[\\/:*?"<>|#&']/g, '').replace(/\s+/g, ' ').trim();
  }

  async function downloadHwpx(minutes, baseName) {
    const blob = await buildHwpx(minutes);
    const name = safeFileName(baseName) || '개별화교육지원팀 협의록';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}.hwpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  window.PAIRMinutesHwpx = {
    buildHwpx, downloadHwpx, formatDateLine,
    AREAS, CRISIS_BEHAVIORS, CRISIS_PREVENT, CRISIS_RESPONSE, TRANSPORT, ETC_SERVICES
  };
})();
