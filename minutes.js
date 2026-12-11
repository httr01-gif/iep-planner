/**
 * PAIR IEP Builder - 개별화교육지원팀 협의록 작성 화면
 * 입구 ① 시작 화면 '협의록만 작성' : 빈 협의록에서 시작
 * 입구 ② IEP 결과 화면 '협의록 만들기' : IEP 결과와 입력값을 미리 채워서 시작
 * - 기본 정보, 관련서비스, 건강 메모는 브라우저에서만 처리합니다.
 * - AI로 보내는 것은 핵심 요소 메모뿐이며, 보내기 전에 입력한 이름은 '학생', '보호자', '교사'로 바꿉니다.
 */
(function () {
  'use strict';

  const H = () => window.PAIRMinutesHwpx;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const SCHOOL_TERMS = [
    { name: '꿈오름 쿠폰', meaning: '학교에서 쓰는 강화물(칭찬 쿠폰)' },
    { name: '짱짱카드', meaning: '치료지원 바우처 카드' }
  ];
  const LEADER_KEY = 'pair-minutes-leader';
  const MEMBER_ROLES = ['진로전담교사', '통합학급 담임', '교과 담당교사', '보건교사', '관련서비스 담당', '특수교육지원인력', '사회복무요원'];
  const PRIORITY_OPTIONS = ['의사소통', '자립생활', '신체활동', '여가활동', '생활적응', '사회적 기술', '행동지원', '교과(국어)', '교과(수학)'];

  const panel = $('#minutesPanel');
  if (!panel) return;
  const mainContent = $('.main-content');
  let origin = 'hero';
  let lastResult = null;

  function toast(msg) {
    if (window.PAIR?.showToast) window.PAIR.showToast(msg);
    else alert(msg);
  }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ------------------------------------------------------------ 화면 만들기 */

  function checkboxGroup(name, items, cls = '') {
    return items.map((v) => `<label class="mn-check ${cls}"><input type="checkbox" name="${name}" value="${esc(v)}"><span>${esc(v)}</span></label>`).join('');
  }

  function buildForm() {
    const X = H();
    const behaviors = X.CRISIS_BEHAVIORS.flat();
    const priorityOpts = ['<option value="">선택</option>', ...PRIORITY_OPTIONS.map((v) => `<option>${esc(v)}</option>`), '<option value="__custom">직접 입력</option>'].join('');
    const nowYear = new Date().getMonth() < 2 ? new Date().getFullYear() - 1 : new Date().getFullYear();

    $('#minutesForm').innerHTML = `
      <section class="mn-card">
        <div class="mn-card-head"><h3>1. 기본 정보</h3><span class="mn-badge local">브라우저에서만 처리</span></div>
        <div class="mn-grid four">
          <label>학년도<input id="mnYear" type="number" min="2020" max="2100" value="${nowYear}"></label>
          <label>학기<select id="mnSemester"><option>1학기</option><option selected>2학기</option></select></label>
          <label>날짜<input id="mnDate" type="date"></label>
          <label>장소<input id="mnPlace" type="text" placeholder="고 1-1반 교실"></label>
          <label>시작 시각<input id="mnStart" type="time" value="15:30"></label>
          <label>마치는 시각<input id="mnEnd" type="time"></label>
          <label>학급<input id="mnClass" type="text" placeholder="고1-1반"></label>
          <label>학생 이름<input id="mnStudent" type="text" placeholder="이름"></label>
          <label><span>팀장 <span class="mn-req" title="필수 구성원">*</span></span><input id="mnLeader" type="text" placeholder="이름만 입력(이 컴퓨터에 기억됨)"></label>
          <label><span>담임 <span class="mn-req" title="필수 구성원">*</span></span><input id="mnHomeroom" type="text" placeholder="이름"></label>
          <label><span>부담임</span><input id="mnSub" type="text" placeholder="이름"></label>
          <label><span>보호자 <span class="mn-req" title="필수 구성원">*</span></span><input id="mnGuardian" type="text" placeholder="이름"></label>
          <label>학생 과정<input id="mnLevel" type="text" placeholder="고등부 1학년"></label>
        </div>
        <div class="mn-field">
          <span class="mn-label">추가 구성원 <small><span class="mn-req">*</span> 표시는 필수 구성원입니다. 추가 구성원은 학급 상황에 따라 필요한 경우만 입력하고, 4명마다 참석자 줄이 하나씩 늘어납니다</small></span>
          <datalist id="mnRoleList">${MEMBER_ROLES.map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
          <div id="mnExtraList" class="mn-extra-list"></div>
          <button id="mnAddMember" class="btn small ghost" type="button">+ 구성원 추가</button>
        </div>
        <label class="mn-full">안건<input id="mnAgenda" type="text" placeholder="학급, 이름, 학기를 입력하면 자동으로 채워집니다"></label>
      </section>

      <section class="mn-card" id="mnOpinionCard"></section>

      <section class="mn-card">
        <div class="mn-card-head"><h3>2. 핵심 요소</h3><span class="mn-badge ai">AI 문장 생성에 쓰임</span></div>
        <p class="mn-help">회의에서 적은 메모 수준으로 입력하세요. 이름은 쓰지 않아도 되고, 써도 보내기 전에 '학생', '보호자'로 바뀝니다.</p>
        <div class="mn-grid three">
          ${[1, 2, 3].map((n) => `<label>${n}순위<select class="mn-priority" data-n="${n}">${priorityOpts}</select><input class="mn-priority-custom hidden" data-n="${n}" type="text" placeholder="직접 입력"></label>`).join('')}
        </div>
        <div class="mn-field"><span class="mn-label">보호자 관심 영역 <small>순위를 고르면 자동 체크</small></span><div class="mn-checks">${checkboxGroup('mnInterest', X.AREAS)}</div></div>
        <label class="mn-full">보호자가 말한 것<textarea id="mnParentMemo" rows="3" placeholder="화나면 소리 지름, 말로 표현했으면, 질문에 맞게 대답했으면"></textarea></label>
        <label class="mn-full"><span>현재 학습 수준 <small class="mn-opt">IEP로 이어갈 때 '현행 수준'으로 넘어감</small></span><textarea id="mnCurrentLevel" rows="2" placeholder="읽고 쓰기는 가능하나 의미 파악이나 문맥 연결은 어려움"></textarea></label>
        <div class="mn-grid two">
          <label>좋아하는 것, 잘하는 것<textarea id="mnLikes" rows="3" placeholder="피아노, 그림 그리기, 비즈, 트로트"></textarea></label>
          <label>어려운 것<textarea id="mnDifficulties" rows="3" placeholder="하기 싫으면 뛰쳐나감, 물건 던지기"></textarea></label>
        </div>
        <div class="mn-field"><span class="mn-label">개별화교육계획 유형 <small>유형을 체크하면 아래에 영역이 나옵니다</small></span>
          <div class="mn-checks">
            <label class="mn-check"><input type="radio" name="mnPlanType" value="life"><span>생활지원중심</span></label>
            <label class="mn-check"><input type="radio" name="mnPlanType" value="subject"><span>교과중심</span></label>
          </div>
        </div>
        <div class="mn-field mn-sub hidden" id="mnAreaLife"><span class="mn-label">생활지원영역</span><div class="mn-checks">${checkboxGroup('mnArea', X.AREAS)}</div></div>
        <label class="mn-field mn-sub hidden" id="mnAreaSubject">교과<input id="mnSubjects" type="text" placeholder="국어, 수학"></label>
        <label class="mn-full">목표 방향<input id="mnGoalDir" type="text" placeholder="감정과 요구를 말로 표현"></label>
        <label class="mn-full">협의 메모<textarea id="mnNotesMemo" rows="3" placeholder="단어에서 문장 쓰기로, 루틴 변화 적응, 일정 변화 미리 안내"></textarea></label>
      </section>

      <section class="mn-card">
        <div class="mn-card-head"><h3>3. 위기행동</h3>
          <label class="mn-switch"><input id="mnCrisisOn" type="checkbox"><span>해당 학생</span></label>
        </div>
        <p id="mnCrisisHint" class="mn-hint hidden"></p>
        <div id="mnCrisisBox" class="hidden">
          <div class="mn-field"><span class="mn-label">위기행동</span><div class="mn-checks">${checkboxGroup('mnBehavior', behaviors)}</div>
            <label class="mn-inline">기타<input id="mnBehaviorOther" type="text"></label></div>
          <div class="mn-field"><span class="mn-label">예방적 및 후속결과 중재</span><div class="mn-checks">${checkboxGroup('mnPrevent', X.CRISIS_PREVENT)}</div></div>
          <div class="mn-field"><span class="mn-label">위기행동 발생시 대처방안</span><div class="mn-checks">${checkboxGroup('mnResponse', X.CRISIS_RESPONSE)}</div>
            <label class="mn-inline">기타<input id="mnResponseOther" type="text"></label></div>
        </div>
      </section>

      <section class="mn-card">
        <div class="mn-card-head"><h3>4. 특수교육 관련서비스와 방과후</h3><span class="mn-badge local">브라우저에서만 처리</span></div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svTherapy" type="checkbox"><span>치료지원</span></label>
          <div class="mn-svc-body"><input id="svTherapyText" type="text" placeholder="언어(월, 17:00~17:40, ○○언어발달센터)">
            <select id="svCard"><option value="">짱짱카드</option><option value="○">사용 ○</option><option value="×">미사용 ×</option></select></div>
        </div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svCounsel" type="checkbox"><span>상담지원</span></label>
          <div class="mn-svc-body"><input id="svCounselText" type="text" placeholder="내용"><input id="svCounselNote" type="text" placeholder="비고"></div>
        </div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svTransport" type="checkbox"><span>통학지원</span></label>
          <div class="mn-svc-body">
            <div class="mn-checks">${checkboxGroup('svTransportMode', X.TRANSPORT)}</div>
            <input id="svTransportOther" type="text" placeholder="기타 내용(기타 체크 시)">
            <input id="svToSchool" type="text" placeholder="등교: 통학버스(2호차) 주 5회">
            <input id="svFromSchool" type="text" placeholder="하교: 통학버스(2호차) 주 5회">
          </div>
        </div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svAide" type="checkbox"><span>보조인력지원</span></label>
          <div class="mn-svc-body"><input id="svAideText" type="text" placeholder="학습지원, 신변처리지원"></div>
        </div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svMedical" type="checkbox"><span>의료적 지원</span></label>
          <div class="mn-svc-body"><input id="svMedicalText" type="text" placeholder="내용"></div>
        </div>
        <div class="mn-svc">
          <span class="mn-svc-title">기타</span>
          <div class="mn-svc-body"><div class="mn-checks">${checkboxGroup('svEtc', X.ETC_SERVICES.flat())}</div></div>
        </div>
        <div class="mn-svc">
          <label class="mn-switch"><input id="svAfter" type="checkbox"><span>방과후지원</span></label>
          <div class="mn-svc-body"><input id="svAfterPlace" type="text" placeholder="장소"><input id="svAfterTime" type="text" placeholder="주 3회, 화목 17:00~18:00"><input id="svAfterSubject" type="text" placeholder="수강 내용"></div>
        </div>
      </section>

      <section class="mn-card">
        <div class="mn-card-head"><h3>5. 건강 관련 메모</h3><span class="mn-badge local">AI로 보내지 않음</span></div>
        <p class="mn-help">복약, 진료 등 건강 정보는 여기에 직접 문장으로 쓰세요. 협의사항 맨 뒤에 그대로 들어갑니다.</p>
        <textarea id="mnHealth" rows="2" placeholder="-평소 복용하던 약의 양을 줄인 상태이므로, 과도한 웃음이나 평소와 다른 특이 행동이 나타날 경우 가정에 알려주기를 희망함."></textarea>
      </section>

      <div class="mn-actions">
        <button id="mnGenerate" class="btn accent" type="button">AI로 협의록 문장 만들기</button>
        <button id="mnCopyPrompt" class="btn ghost" type="button">프롬프트 복사</button>
        <button id="mnSkipAi" class="btn ghost" type="button">AI 없이 직접 작성</button>
        <button id="mnToIep" class="btn primary" type="button">IEP 작성으로 이어가기 →</button>
      </div>
      <div id="mnPasteBox" class="mn-card hidden">
        <div class="mn-card-head"><h3>다른 AI에서 받은 결과 붙여넣기</h3></div>
        <p class="mn-help">복사한 프롬프트를 사용 중인 AI에 붙여넣고, 받은 JSON 결과를 아래에 붙여넣으세요.</p>
        <textarea id="mnPaste" rows="6" placeholder='{"parentOpinion": [...], ...}'></textarea>
        <div class="mn-actions"><button id="mnApplyPaste" class="btn primary" type="button">결과 반영</button></div>
      </div>
      <div id="mnLoading" class="mn-loading hidden">협의록 문장을 만드는 중입니다…</div>
    `;
  }

  function buildEditor() {
    const fields = [
      ['edParent', '보호자 의견 및 교육적 요구', 5],
      ['edStrengths', '흥미 및 강점', 4],
      ['edWeak', '약점', 4],
      ['edArea', '교육계획 수립 교과목 또는 생활지원영역', 1],
      ['edGoals', '목표', 3],
      ['edContents', '내용', 8],
      ['edMethods', '방법', 6],
      ['edNotes', '협의사항', 4]
    ];
    $('#minutesEditor').innerHTML = `
      <div class="mn-card-head"><h3>6. 협의록 문장 확인과 수정</h3><span class="mn-badge local">수정한 그대로 출력</span></div>
      <p class="mn-help">한 줄이 협의록의 한 줄이 됩니다. 건강 관련 메모는 내려받을 때 협의사항 뒤에 붙습니다.</p>
      <p id="mnLinkedNote" class="mn-hint hidden">목표, 내용, 방법은 IEP 최종본에서 그대로 가져왔습니다. AI가 다시 쓰지 않습니다. 고칠 내용은 IEP 편집 모드에서 고치거나 여기서 직접 고치세요.</p>
      ${fields.map(([id, label, rows]) => `<label class="mn-full">${esc(label)}<textarea id="${id}" rows="${rows}"></textarea></label>`).join('')}
      <div class="mn-actions end">
        <button id="mnDownload" class="btn accent" type="button">HWPX 내려받기</button>
      </div>`;
  }

  /* ------------------------------------------------------------ 값 읽기 */

  const val = (id) => ($('#' + id)?.value || '').trim();
  const on = (id) => !!$('#' + id)?.checked;
  const checked = (name) => $$(`input[name="${name}"]:checked`).map((el) => el.value);

  function priorities() {
    return [1, 2, 3].map((n) => {
      const sel = $(`.mn-priority[data-n="${n}"]`);
      if (sel.value === '__custom') return $(`.mn-priority-custom[data-n="${n}"]`).value.trim();
      return sel.value;
    });
  }

  function planType() { return $('input[name="mnPlanType"]:checked')?.value || ''; }

  function areas() {
    if (planType() === 'subject') return val('mnSubjects').split(/[,，\s]+/).filter(Boolean);
    return checked('mnArea');
  }

  function names() {
    return [
      [val('mnStudent'), '학생'],
      [val('mnGuardian'), '보호자'],
      [val('mnHomeroom'), '담임교사'],
      [val('mnSub'), '부담임교사'],
      [val('mnLeader'), '팀장'],
      ...extraMembers().map((x) => [x.name, x.role || '구성원'])
    ].filter(([n]) => n && n.length >= 2);
  }

  function scrub(text) {
    let out = String(text || '');
    names().forEach(([n, r]) => { out = out.split(n).join(r); });
    return out;
  }

  function aiPayload(mode) {
    return {
      mode,
      studentLevel: val('mnLevel'),
      semester: $('#mnSemester').value,
      priorities: priorities(),
      planType: planType(),
      areas: areas(),
      goalDirection: scrub(val('mnGoalDir')),
      parentMemo: scrub(val('mnParentMemo')),
      likesMemo: scrub(val('mnLikes')),
      difficultiesMemo: scrub(val('mnDifficulties')),
      currentLevelMemo: scrub(val('mnCurrentLevel')),
      crisisBehaviors: on('mnCrisisOn') ? [...checked('mnBehavior'), val('mnBehaviorOther')].filter(Boolean) : [],
      notesMemo: scrub(val('mnNotesMemo')),
      iepSource: lastResult ? scrub(iepSourceText(lastResult)) : '',
      schoolTerms: SCHOOL_TERMS
    };
  }

  function validateForAi() {
    if (!planType()) return '개별화교육계획 유형을 체크해 주세요.';
    if (!areas().length) return planType() === 'subject' ? '교과를 입력해 주세요.' : '생활지원영역을 1개 이상 선택해 주세요.';
    if (!val('mnParentMemo') && !val('mnLikes') && !val('mnDifficulties') && !val('mnGoalDir') && !lastResult) return '핵심 요소 메모를 하나 이상 입력해 주세요.';
    return '';
  }

  /* ------------------------------------------------------------ 추가 구성원 */


  function addMemberRow(role = '', name = '') {
    const row = document.createElement('div');
    row.className = 'mn-extra';
    row.innerHTML = `
      <input class="mn-extra-role" type="text" list="mnRoleList" placeholder="구분(직접 입력)" value="${esc(role)}">
      <input class="mn-extra-name" type="text" placeholder="이름" value="${esc(name)}">
      <button class="btn small ghost mn-extra-del" type="button" aria-label="구성원 삭제">삭제</button>`;
    row.querySelector('.mn-extra-del').addEventListener('click', () => row.remove());
    $('#mnExtraList').appendChild(row);
    row.querySelector('.mn-extra-role').focus();
  }

  function extraMembers() {
    return $$('.mn-extra').map((row) => ({
      role: row.querySelector('.mn-extra-role').value.trim(),
      name: row.querySelector('.mn-extra-name').value.trim()
    })).filter((x) => x.name);
  }

  /* ------------------------------------------------------------ IEP 결과 연결 */

  function iepSourceText(r) {
    const lines = [];
    if (r.semesterGoal?.statement) lines.push(`학기 목표: ${r.semesterGoal.statement}`);
    (r.educationContent || []).forEach((c) => (c.activities || []).forEach((a) => lines.push(`교육 내용: ${a}`)));
    (r.educationMethods || []).forEach((m) => lines.push(`교육 방법: ${m.strategy || ''} - ${m.application || ''}`));
    return lines.join('\n');
  }

  function prefillFromIep() {
    const P = window.PAIR;
    if (!P?.state?.result) return;
    if (P.syncEditsToState) P.syncEditsToState();
    lastResult = P.state.result;
    const s = P.state.inputSnapshot || (P.collectPayload ? P.collectPayload() : {});
    if (s.semester) $('#mnSemester').value = s.semester;
    if (s.schoolLevelLabel) $('#mnLevel').value = `${s.schoolLevelLabel} ${s.grade || ''}`.trim();
    $('#mnParentMemo').value = s.studentParentNeeds || '';
    $('#mnLikes').value = s.strengthsInterests || '';
    $('#mnDifficulties').value = s.supportNeeds || '';
    $('#mnGoalDir').value = s.semesterGoalDraft || '';
    const type = s.planType === 'subject' ? 'subject' : 'life';
    $(`input[name="mnPlanType"][value="${type}"]`).checked = true;
    syncPlanType();
    if (type === 'subject') $('#mnSubjects').value = s.selectionName || '';
    else {
      const names = (s.selectedLifeAreas || []).map((a) => a.name);
      $$('input[name="mnArea"]').forEach((el) => { el.checked = names.some((n) => n.replace(/\s/g, '').includes(el.value.replace(/\s/g, ''))); });
    }
    copyIepPlan(lastResult);
  }

  // IEP 최종본의 목표, 내용, 방법을 AI를 거치지 않고 그대로 옮김(표기 형식만 바꿈)
  function copyIepPlan(r) {
    const tag = areaTag(areas().join(', ') || '영역');
    const activities = (r.educationContent || []).flatMap((c) => c.activities || []);
    const methods = (r.educationMethods || []).map((m) => m.application || m.strategy).filter(Boolean);
    $('#edGoals').value = r.semesterGoal?.statement ? `${tag} ${r.semesterGoal.statement}` : '';
    $('#edContents').value = activities.length ? `${tag}\n${bullet(activities)}` : '';
    $('#edMethods').value = methods.length ? `${tag}\n${bullet(methods)}` : '';
    fillAreaText();
    $('#mnLinkedNote').classList.remove('hidden');
  }

  /* ------------------------------------------------------------ 결과 반영 */

  const bullet = (arr) => (arr || []).filter(Boolean).map((t) => `-${String(t).replace(/^[-•\s]+/, '')}`).join('\n');

  // 영역명은 (의사소통)처럼 괄호로 표기
  const areaTag = (a) => `(${String(a || '').replace(/^[(（\s]+|[)）:：\s]+$/g, '')})`;

  function applyResult(r) {
    $('#edParent').value = bullet(r.parentOpinion);
    $('#edStrengths').value = bullet(r.strengths);
    $('#edWeak').value = bullet(r.weaknesses);
    if (!lastResult) { // IEP에서 넘어온 경우에는 목표, 내용, 방법을 IEP 최종본 그대로 둠
      $('#edGoals').value = (r.goals || []).map((g) => `${areaTag(g.area)} ${g.statement}`).join('\n');
      $('#edContents').value = (r.contents || []).map((c) => `${areaTag(c.area)}\n${bullet(c.items)}`).join('\n');
      $('#edMethods').value = (r.methods || []).map((c) => `${areaTag(c.area)}\n${bullet(c.items)}`).join('\n');
    }
    $('#edNotes').value = bullet(r.notes);
    fillAreaText();
    showEditor();
  }

  function fillAreaText() {
    const list = areas().join(', ');
    const label = { life: '생활지원영역', subject: '교과' }[planType()];
    $('#edArea').value = list && label ? `${label}: ${list}` : '';
  }

  function showEditor() {
    $('#minutesEditor').classList.remove('hidden');
    $('#minutesEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ------------------------------------------------------------ 동작 */

  async function generate() {
    const problem = validateForAi();
    if (problem) return toast(problem);
    const btn = $('#mnGenerate');
    btn.disabled = true;
    $('#mnLoading').classList.remove('hidden');
    try {
      const res = await fetch('/api/generate-minutes', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(aiPayload('ai'))
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || '협의록 문장을 만들지 못했습니다.');
      applyResult(body.result);
      toast('협의록 문장을 만들었습니다. 확인하고 고쳐 주세요.');
    } catch (err) {
      toast(`${err.message} 프롬프트 복사를 이용할 수 있습니다.`);
    } finally {
      btn.disabled = false;
      $('#mnLoading').classList.add('hidden');
    }
  }

  async function copyPrompt() {
    const problem = validateForAi();
    if (problem) return toast(problem);
    try {
      const res = await fetch('/api/generate-minutes', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(aiPayload('prompt'))
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || '프롬프트를 만들지 못했습니다.');
      await navigator.clipboard.writeText(`${body.system}\n\n---\n\n${body.user}`);
      $('#mnPasteBox').classList.remove('hidden');
      toast('프롬프트를 복사했습니다. 사용 중인 AI에 붙여넣으세요.');
    } catch (err) {
      toast(err.message || '복사하지 못했습니다.');
    }
  }

  function applyPaste() {
    let text = val('mnPaste').replace(/```json|```/g, '');
    const a = text.indexOf('{'); const b = text.lastIndexOf('}');
    if (a === -1 || b <= a) return toast('JSON 결과를 찾지 못했습니다.');
    try {
      applyResult(JSON.parse(text.slice(a, b + 1)));
      toast('붙여넣은 결과를 반영했습니다.');
    } catch (_) {
      toast('JSON 형식이 올바르지 않습니다. 결과 전체를 다시 붙여넣어 주세요.');
    }
  }

  function collectMinutes() {
    return {
      year: val('mnYear'),
      semester: $('#mnSemester').value,
      date: val('mnDate'), start: val('mnStart'), end: val('mnEnd'),
      place: val('mnPlace'),
      agenda: val('mnAgenda'),
      attendees: { leader: val('mnLeader'), homeroom: val('mnHomeroom'), sub: val('mnSub'), guardian: val('mnGuardian'), extra: extraMembers() },
      priorities: priorities(),
      interestAreas: checked('mnInterest'),
      parentOpinion: $('#edParent').value,
      strengths: $('#edStrengths').value,
      weaknesses: $('#edWeak').value,
      crisis: {
        on: on('mnCrisisOn'),
        behaviors: checked('mnBehavior'), other: val('mnBehaviorOther'),
        prevent: checked('mnPrevent'),
        response: checked('mnResponse'), responseOther: val('mnResponseOther')
      },
      planType: planType(),
      areaText: $('#edArea').value,
      goals: $('#edGoals').value,
      contents: $('#edContents').value,
      methods: $('#edMethods').value,
      services: {
        therapy: { on: on('svTherapy'), text: val('svTherapyText'), card: $('#svCard').value },
        counsel: { on: on('svCounsel'), text: val('svCounselText'), note: val('svCounselNote') },
        transport: { on: on('svTransport'), modes: checked('svTransportMode'), otherText: val('svTransportOther'), toSchool: val('svToSchool'), fromSchool: val('svFromSchool') },
        aide: { on: on('svAide'), text: val('svAideText') },
        medical: { on: on('svMedical'), text: val('svMedicalText') },
        etc: { items: checked('svEtc') },
        afterschool: { on: on('svAfter'), place: val('svAfterPlace'), time: val('svAfterTime'), subject: val('svAfterSubject') }
      },
      notes: $('#edNotes').value,
      healthNotes: $('#mnHealth').value
    };
  }

  async function download() {
    const btn = $('#mnDownload');
    btn.disabled = true;
    try {
      const m = collectMinutes();
      const base = `${m.year}학년도 ${m.semester} 협의록 ${val('mnClass')} ${val('mnStudent')}`;
      await H().downloadHwpx(m, base);
      toast('HWPX 파일을 내려받았습니다.');
    } catch (err) {
      toast(err.message || 'HWPX 파일을 만들지 못했습니다.');
    } finally {
      btn.disabled = false;
    }
  }

  /* ------------------------------------------------------------ 연동 */

  function syncPlanType() {
    const type = planType();
    $('#mnAreaLife').classList.toggle('hidden', type !== 'life');
    $('#mnAreaSubject').classList.toggle('hidden', type !== 'subject');
  }

  function autoAgenda() {
    const agenda = $('#mnAgenda');
    if (agenda.dataset.touched) return;
    const parts = [val('mnClass'), val('mnStudent'), `${$('#mnSemester').value} 개별화교육계획 수립`].filter(Boolean);
    agenda.value = parts.join(' ');
  }

  function syncInterestFromPriority() {
    priorities().forEach((p) => {
      const box = $$('input[name="mnInterest"]').find((el) => el.value === p);
      if (box) box.checked = true;
    });
  }

  function bind() {
    $$('.mn-priority').forEach((sel) => sel.addEventListener('change', () => {
      $(`.mn-priority-custom[data-n="${sel.dataset.n}"]`).classList.toggle('hidden', sel.value !== '__custom');
      syncInterestFromPriority();
    }));
    $$('input[name="mnPlanType"]').forEach((el) => el.addEventListener('change', syncPlanType));
    $('#mnCrisisOn').addEventListener('change', () => $('#mnCrisisBox').classList.toggle('hidden', !on('mnCrisisOn')));
    ['mnClass', 'mnStudent', 'mnSemester'].forEach((id) => $('#' + id).addEventListener('input', autoAgenda));
    $('#mnSemester').addEventListener('change', autoAgenda);
    $('#mnAgenda').addEventListener('input', () => { $('#mnAgenda').dataset.touched = '1'; });
    $('#mnGenerate').addEventListener('click', generate);
    $('#mnCopyPrompt').addEventListener('click', copyPrompt);
    $('#mnSkipAi').addEventListener('click', () => { fillAreaText(); showEditor(); });
    $('#mnApplyPaste').addEventListener('click', applyPaste);
    $('#mnDownload').addEventListener('click', download);
    $('#mnAddMember').addEventListener('click', () => addMemberRow());
    $('#mnToIep').addEventListener('click', continueToIep);
    try { $('#mnLeader').value = localStorage.getItem(LEADER_KEY) || ''; } catch (_) { /* 저장소를 쓸 수 없는 환경 */ }
    $('#mnLeader').addEventListener('change', () => {
      try { localStorage.setItem(LEADER_KEY, val('mnLeader')); } catch (_) { /* 무시 */ }
    });
    $('#minutesBack').addEventListener('click', close);
  }

  /* ------------------------------------------------------------ 협의록 → IEP */

  function setField(sel, value) {
    const el = $(sel);
    if (!el || value == null) return;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // 협의록에 넣은 핵심 요소를 IEP 플래너 입력 칸으로 넘김. 이름은 넘기지 않음
  function continueToIep() {
    const level = val('mnLevel');
    const school = /초/.test(level) ? 'elementary' : /중/.test(level) ? 'middle' : /고|전공/.test(level) ? 'high' : '';
    close();
    $('#hero-start')?.click();
    if (school) setField('#schoolLevel', school);
    const grade = (level.match(/(\d)\s*학년/) || [])[1];
    if (grade) setField('#gradeSelect', `${grade}학년`);
    setField('#semesterSelect', $('#mnSemester').value);
    const type = planType();
    if (type) {
      const radio = $(`input[name="planType"][value="${type}"]`);
      if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    if (type === 'life') {
      const want = areas().map((a) => a.replace(/\s/g, ''));
      $$('input[name="lifeArea"]').forEach((box) => {
        const name = box.closest('label')?.textContent.replace(/\s/g, '') || '';
        box.checked = want.includes(name);
      });
      $('#lifeAreaList')?.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setField('#currentLevel', scrub(val('mnCurrentLevel')));
    setField('#studentParentNeeds', scrub(val('mnParentMemo')));
    setField('#strengthsInterests', scrub(val('mnLikes')));
    setField('#supportNeeds', scrub(val('mnDifficulties')));
    setField('#semesterGoalDraft', scrub(val('mnGoalDir')));
    setField('#additionalNotes', scrub(val('mnNotesMemo')));
    toast('협의록 내용을 IEP 입력 칸에 넘겼습니다. 1단계 선택을 확인하고 진행하세요.');
  }

  /* ------------------------------------------------------------ 열고 닫기 */

  let built = false;
  function open(from) {
    if (!built) { buildForm(); buildEditor(); bind(); built = true; }
    origin = from;
    lastResult = null;
    window.PAIRMinutesOpinion?.mount();
    $('#mnLinkedNote').classList.add('hidden');
    $('#mnToIep').classList.toggle('hidden', from === 'result');
    if (from === 'result') prefillFromIep();
    $('#minutesBack').textContent = from === 'result' ? '← IEP 결과로 돌아가기' : '← 처음 화면으로';
    mainContent.hidden = true;
    panel.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function close() {
    panel.classList.add('hidden');
    mainContent.hidden = false;
    window.scrollTo({ top: 0 });
  }

  $('#hero-minutes')?.addEventListener('click', () => open('hero'));
  $('#minutesFromResult')?.addEventListener('click', () => open('result'));
  $('.brand')?.addEventListener('click', () => { if (!panel.classList.contains('hidden')) close(); });

  window.PAIRMinutes = { open, close, collectMinutes, applyResult };
})();
