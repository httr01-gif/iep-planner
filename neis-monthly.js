/*
 * neis-monthly.js
 * PAIR IEP Builder — 학기 계획의 월별 전개, 월별평가, 학기 평가 결과
 *
 * 전제: app.js 안에서 window.PAIR = { state, showToast, escapeHtml } 를 노출해야 합니다.
 * 로드 순서: curriculum-data.js → app.js → neis-monthly.js
 * (파일 이름은 이전 버전과의 호환을 위해 그대로 둡니다. 나이스 내보내기 기능은 삭제했습니다.)
 */
(() => {
  'use strict';

  const PAIR = window.PAIR;
  if (!PAIR) {
    console.warn('[월별 전개] PAIR 브리지를 찾지 못했습니다. app.js를 확인하세요.');
    return;
  }

  const { state, showToast } = PAIR;
  const esc = PAIR.escapeHtml || ((v = '') => String(v));
  const $ = (s) => document.querySelector(s);

  const SEMESTER_MONTHS = {
    '1학기': ['3', '4', '5', '6', '7', '8'],
    '2학기': ['9', '10', '11', '12', '1', '2']
  };

  const PLAN_FIELDS = [
    ['goal', '월별 목표'],
    ['content', '교육내용'],
    ['method', '교육방법'],
    ['evaluation', '평가계획']
  ];

  const monthly = { plan: [], evals: [], semesterEval: '', tab: 'plan', pasteTarget: 'monthly', ready: false };
  state.monthly = monthly;

  /* ---------------------------------------------------------------- 유틸 */

  function currentMonths() {
    const semester = state.inputSnapshot?.semester || $('#semesterSelect')?.value || '1학기';
    return SEMESTER_MONTHS[semester] || SEMESTER_MONTHS['1학기'];
  }

  function seedIfEmpty() {
    const months = currentMonths();
    if (!monthly.plan.length) {
      monthly.plan = months.map((month) => ({ month, goal: '', content: '', method: '', evaluation: '' }));
    }
    if (!monthly.evals.length) {
      monthly.evals = months.map((month) => ({ month, observation: '', eval_text: '' }));
    }
  }

  function semesterSourceText() {
    const r = state.result;
    if (!r) return '';
    const goal = r.semesterGoal || {};
    const evalPlan = r.evaluationPlan || {};
    const lines = [];

    lines.push('[학기 목표]');
    lines.push(goal.statement || '');
    if (goal.reflectionOfNeeds) lines.push(`요구 반영: ${goal.reflectionOfNeeds}`);
    if (Array.isArray(goal.phasedObjectives) && goal.phasedObjectives.length) {
      lines.push('단계 목표:');
      goal.phasedObjectives.forEach((item, i) => lines.push(`  ${i + 1}) ${item}`));
    }

    lines.push('', '[교육내용]');
    (r.educationContent || []).forEach((item) => {
      lines.push(`- ${item.sequence || ''} / ${item.focus || ''}`);
      (item.activities || []).forEach((a) => lines.push(`    - ${a}`));
      if (item.curriculumConnection) lines.push(`    연계: ${item.curriculumConnection}`);
    });

    lines.push('', '[교육방법]');
    (r.educationMethods || []).forEach((item) => {
      lines.push(`- ${item.strategy || ''}: ${item.application || ''}`);
      if (item.supports) lines.push(`    지원: ${item.supports}`);
      if (item.caution) lines.push(`    유의: ${item.caution}`);
    });

    lines.push('', '[평가계획]');
    (evalPlan.focuses || []).forEach((f) => lines.push(`- 초점: ${f}`));
    (evalPlan.indicators || []).forEach((i) => {
      lines.push(`- 지표: ${i.behavior || ''} / 조건 ${i.condition || ''} / 기준 ${i.criterion || ''} / 방법 ${i.method || ''} / 시기 ${i.timing || ''}`);
    });
    if ((evalPlan.recordingTools || []).length) lines.push(`- 기록 도구: ${evalPlan.recordingTools.join(', ')}`);
    if (evalPlan.generalizationPlan) lines.push(`- 유지 및 일반화: ${evalPlan.generalizationPlan}`);

    const meta = state.inputSnapshot || {};
    lines.unshift(`[기본 설정] ${meta.schoolLevelLabel || ''} ${meta.grade || ''} ${meta.semester || ''} ${meta.planTypeLabel || ''} ${meta.curriculumTypeLabel || ''} ${meta.standardBandLabel || ''} ${meta.selectionName || ''}`, '');
    return lines.join('\n').trim();
  }

  /* ---------------------------------------------------------- 프롬프트 */
  // 첫 줄은 api/expand-monthly.js 의 PROMPT_HEADS 와 같아야 합니다.

  const STYLE_RULES = `[서술 방식]
- "예:"를 쓰지 말 것. 사례를 들 때는 나열한 뒤 끝에 "등"을 붙일 것.
- 설명을 덧붙이는 괄호와 여러 항목을 잇는 중간점을 쓰지 말 것.
- 학생 이름, 학번, 학교명 등 식별정보는 넣지 말 것.`;

  function buildPlanPrompt() {
    const months = currentMonths();
    return `당신은 개별화교육계획 「월별계획」 작성 도우미입니다.
아래 학기 단위 개별화교육계획을 ${months[0]}월부터 ${months[months.length - 1]}월까지 ${months.length}개월분 월별계획으로 전개하세요.

[출력 규칙]
1. 최상위 JSON 배열만 출력. [ 로 시작하고 ] 로 끝날 것.
2. 설명, 마크다운, 코드블록 표시 없이 순수 JSON만 출력.
3. 배열의 각 항목은 한 달이며, month, goal, content, method, evaluation 다섯 필드만 사용.

[필드]
- month: 문자열. 순서는 ${months.join(' → ')}
- goal: 월별 목표. 한 문장, "~한다"로 끝냄.
- content: 교육내용. 학생이 배울 내용 중심, 항목마다 "~하기"로 끝냄. 교사의 지도 전략은 쓰지 않음.
- method: 교육방법. 교육내용을 지도하기 위해 교사가 어떤 전략을 어떤 상황에서 어떻게 쓰는지 서술. "~한다" 또는 "~하게 한다"로 끝냄.
- evaluation: 평가계획. 실제 수업 중 확인할 수 있는 내용을 "~할 수 있는가?" 물음으로 씀.

[전개 원칙]
- 학기 목표를 교과 진도처럼 쪼개지 말 것. 같은 목표를 향해 촉진 수준을 줄여 가고 수행 장면을 넓혀 가는 흐름으로 전개할 것.
- 초기 월은 적응과 기초 형성, 중간 월은 반복과 정확도, 말기 월은 자발성, 일반화, 유지에 무게를 둘 것.
- 학기 계획의 단계 목표, 교육내용, 평가 초점과 같은 용어를 써서 서로 맞물리게 할 것. 학기 계획에 없던 활동을 새로 끌어들이지 말 것.
- 방학이 낀 달은 가정 연계나 유지 중심으로 짧게 쓸 것.
- 각 칸은 2문장 이내로 간결하게 쓸 것.

${STYLE_RULES}

[학기 개별화교육계획]
${semesterSourceText()}`;
  }

  function buildEvalPrompt() {
    const rows = monthly.evals
      .filter((e) => e.observation.trim())
      .map((e) => `${e.month}월 관찰 기록: ${e.observation.trim()}`);
    const plans = monthly.plan
      .filter((p) => p.goal.trim())
      .map((p) => `${p.month}월 목표: ${p.goal.trim()}`);
    return `당신은 개별화교육계획 「월별평가」 문장 작성 도우미입니다.
아래 교사의 월별 관찰 기록을 월별평가 문장으로 다듬으세요.

[출력 규칙]
1. 최상위 JSON 배열만 출력. [ 로 시작하고 ] 로 끝날 것.
2. 설명, 마크다운, 코드블록 표시 없이 순수 JSON만 출력.
3. 각 항목 필드는 month(문자열)와 eval_text 두 개만 사용.
4. 관찰 기록이 있는 달만 출력할 것.

[작성 원칙]
- 관찰 기록에 없는 수행이나 변화를 새로 만들어 내지 말 것.
- 월별 목표에 비추어 학생이 실제로 한 행동과 도움 수준을 중심으로 서술할 것.
- 단정적 진단 표현을 피하고 관찰된 사실로 기술할 것.
- 한 달당 2문장에서 3문장, 종결은 "~함", "~을 보임" 형태로 통일할 것.

${STYLE_RULES}

[학기 목표 참고]
${state.result?.semesterGoal?.statement || ''}

[월별 목표 참고]
${plans.join('\n') || '(월별 목표 없음)'}

[교사 관찰 기록]
${rows.join('\n') || '(관찰 기록이 비어 있습니다. 각 월 관찰 기록을 먼저 입력하세요.)'}`;
  }

  function semesterEvidence() {
    return monthly.evals
      .filter((e) => e.observation.trim() || e.eval_text.trim())
      .map((e) => {
        const parts = [`${e.month}월`];
        if (e.observation.trim()) parts.push(`  관찰 기록: ${e.observation.trim()}`);
        if (e.eval_text.trim()) parts.push(`  월별평가: ${e.eval_text.trim()}`);
        return parts.join('\n');
      });
  }

  function buildSemesterPrompt() {
    const goal = state.result?.semesterGoal || {};
    const focuses = state.result?.evaluationPlan?.focuses || [];
    return `당신은 개별화교육계획 「학기 평가 결과」 작성 도우미입니다.
아래 월별 관찰 기록과 월별평가만을 근거로 이번 학기 평가 결과를 작성하세요.

[출력 규칙]
1. JSON 객체 하나만 출력. { 로 시작하고 } 로 끝날 것.
2. 설명, 마크다운, 코드블록 표시 없이 순수 JSON만 출력.
3. 필드는 semester_eval 하나만 사용.

[작성 원칙]
- 근거는 아래 [월별 기록]뿐임. 기록에 없는 수행, 변화, 성취를 새로 만들어 내지 말 것.
- 학기 목표와 평가 초점은 무엇을 기준으로 볼지 정하는 데만 쓰고, 그 내용을 성취한 것처럼 옮기지 말 것.
- 학기 초와 학기 말의 수행을 비교해 변화 과정과 도움 수준의 변화를 드러낼 것.
- 목표에 비추어 성취한 부분과 아직 지원이 필요한 부분을 함께 쓰고, 다음 학기에 이어갈 방향을 한 문장으로 덧붙일 것.
- 기록이 없는 달은 언급하지 말 것.
- 4문장에서 6문장, 종결은 "~함", "~을 보임" 형태로 통일할 것.

${STYLE_RULES}

[학기 목표 참고]
${goal.statement || ''}

[평가 초점 참고]
${focuses.map((f) => `- ${f}`).join('\n') || '(없음)'}

[월별 기록]
${semesterEvidence().join('\n') || '(월별 기록이 비어 있습니다.)'}`;
  }

  function promptFor(kind) {
    if (kind === 'plan') return buildPlanPrompt();
    if (kind === 'eval') return buildEvalPrompt();
    return buildSemesterPrompt();
  }

  /* -------------------------------------------------------------- 파싱 */

  function cleanRaw(raw) {
    return String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  }

  function parseArray(raw) {
    const text = cleanRaw(raw);
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start === -1 || end === -1) throw new Error('JSON 배열을 찾지 못했습니다. 최상위 배열 형태인지 확인하세요.');
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (!Array.isArray(parsed)) throw new Error('최상위가 배열이 아닙니다.');
    return parsed;
  }

  function parseSemester(raw) {
    const text = cleanRaw(raw);
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const parsed = JSON.parse(text.slice(start, end + 1));
      const value = parsed.semester_eval || parsed.semesterEval || '';
      if (value) return String(value);
    }
    // JSON이 아니라 문장만 붙여넣은 경우 그대로 사용
    if (text && !text.startsWith('{') && !text.startsWith('[')) return text;
    throw new Error('semester_eval 항목을 찾지 못했습니다.');
  }

  function applyPlanArray(items) {
    seedIfEmpty();
    let applied = 0;
    items.forEach((item) => {
      const months = Array.isArray(item.months) ? item.months.map(String) : [String(item.month ?? '').replace('월', '')];
      months.forEach((m) => {
        const row = monthly.plan.find((p) => p.month === m);
        if (!row) return;
        row.goal = item.goal || '';
        row.content = Array.isArray(item.content) ? item.content.join('\n') : (item.content || '');
        row.method = item.method || '';
        row.evaluation = Array.isArray(item.evaluation) ? item.evaluation.join('\n') : (item.evaluation || '');
        applied += 1;
      });
    });
    if (!applied) throw new Error('이 학기의 월과 일치하는 항목이 없습니다. 학기 설정을 확인하세요.');
    return applied;
  }

  function applyEvalArray(items) {
    seedIfEmpty();
    let applied = 0;
    items.forEach((item) => {
      const row = monthly.evals.find((e) => e.month === String(item.month ?? '').replace('월', ''));
      if (!row) return;
      row.eval_text = item.eval_text || item.evalText || '';
      applied += 1;
    });
    if (!applied) throw new Error('이 학기의 월과 일치하는 항목이 없습니다.');
    return applied;
  }

  function applyResult(kind, raw) {
    if (kind === 'semester') {
      monthly.semesterEval = typeof raw === 'string' ? parseSemester(raw) : String(raw.semester_eval || raw.semesterEval || '');
      if (!monthly.semesterEval) throw new Error('학기 평가 결과가 비어 있습니다.');
      return '학기 평가 결과를';
    }
    const items = Array.isArray(raw) ? raw : parseArray(raw);
    const applied = kind === 'plan' ? applyPlanArray(items) : applyEvalArray(items);
    return `${applied}개월분을`;
  }

  async function copyText(text, doneMessage) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(doneMessage);
    } catch (_) {
      showToast('복사하지 못했습니다. 브라우저 권한을 확인하세요.');
    }
  }

  /* -------------------------------------------------------------- 렌더 */

  function planCards() {
    return monthly.plan.map((row, i) => `
      <article class="month-card">
        <header><b>${esc(row.month)}월</b></header>
        ${PLAN_FIELDS.map(([field, label]) => `<label>${label}<textarea data-kind="plan" data-index="${i}" data-field="${field}" rows="2">${esc(row[field])}</textarea></label>`).join('')}
      </article>`).join('');
  }

  function evalCards() {
    return monthly.evals.map((row, i) => `
      <article class="month-card">
        <header><b>${esc(row.month)}월</b></header>
        <label>관찰 기록<textarea data-kind="eval" data-index="${i}" data-field="observation" rows="3" placeholder="이 달에 실제로 관찰한 수행, 도움 수준, 변화를 입력하세요.">${esc(row.observation)}</textarea></label>
        <label>월별평가<textarea data-kind="eval" data-index="${i}" data-field="eval_text" rows="3" placeholder="관찰 기록을 입력한 뒤 문장으로 다듬거나 직접 작성하세요.">${esc(row.eval_text)}</textarea></label>
      </article>`).join('');
  }

  function render() {
    const isPlan = monthly.tab === 'plan';
    $('#neisTabPlan').classList.toggle('active', isPlan);
    $('#neisTabEval').classList.toggle('active', !isPlan);
    $('#neisGenerateBtn').textContent = isPlan ? 'AI로 월별 전개' : '관찰 기록을 월별평가로 다듬기';
    $('#neisCards').innerHTML = isPlan ? planCards() : evalCards();
    $('#semesterEvalWrap').classList.toggle('hidden', isPlan);
    $('#semesterEvalText').value = monthly.semesterEval;
    renderPrint();
  }

  // 인쇄와 전체 복사에 들어가는 월별 표 (화면에서는 숨김)
  function renderPrint() {
    const box = $('#monthlyPrint');
    if (!box) return;
    const planRows = monthly.plan.filter((p) => PLAN_FIELDS.some(([f]) => p[f].trim()));
    const evalRows = monthly.evals.filter((e) => e.observation.trim() || e.eval_text.trim());
    const cell = (v) => esc(v).replace(/\n/g, '<br>');
    let html = '';

    if (planRows.length) {
      html += `<section class="result-block"><h3>6. 월별 계획</h3><div class="result-body"><table class="result-table">
        <thead><tr><th>월</th>${PLAN_FIELDS.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>
        <tbody>${planRows.map((p) => `<tr><td>${esc(p.month)}월</td>${PLAN_FIELDS.map(([f]) => `<td>${cell(p[f])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></section>`;
    }
    if (evalRows.length) {
      html += `<section class="result-block"><h3>7. 월별 평가</h3><div class="result-body"><table class="result-table">
        <thead><tr><th>월</th><th>관찰 기록</th><th>월별평가</th></tr></thead>
        <tbody>${evalRows.map((e) => `<tr><td>${esc(e.month)}월</td><td>${cell(e.observation)}</td><td>${cell(e.eval_text)}</td></tr>`).join('')}</tbody>
      </table></div></section>`;
    }
    if (monthly.semesterEval.trim()) {
      html += `<section class="result-block"><h3>8. 학기 평가 결과</h3><div class="result-body"><p>${cell(monthly.semesterEval)}</p></div></section>`;
    }
    box.innerHTML = html;
  }

  // 결과 화면 「전체 복사」에 덧붙일 글
  function monthlyAsText() {
    const out = [];
    const planRows = monthly.plan.filter((p) => PLAN_FIELDS.some(([f]) => p[f].trim()));
    const evalRows = monthly.evals.filter((e) => e.observation.trim() || e.eval_text.trim());
    if (planRows.length) {
      out.push('6. 월별 계획');
      planRows.forEach((p) => {
        out.push(`[${p.month}월]`);
        PLAN_FIELDS.forEach(([f, label]) => { if (p[f].trim()) out.push(`${label}: ${p[f].trim()}`); });
      });
      out.push('');
    }
    if (evalRows.length) {
      out.push('7. 월별 평가');
      evalRows.forEach((e) => {
        out.push(`[${e.month}월]`);
        if (e.observation.trim()) out.push(`관찰 기록: ${e.observation.trim()}`);
        if (e.eval_text.trim()) out.push(`월별평가: ${e.eval_text.trim()}`);
      });
      out.push('');
    }
    if (monthly.semesterEval.trim()) out.push('8. 학기 평가 결과', monthly.semesterEval.trim());
    return out.join('\n').trim();
  }
  PAIR.monthlyAsText = monthlyAsText;

  function message(text, tone = 'info') {
    const box = $('#neisMessage');
    box.textContent = text;
    box.dataset.tone = tone;
    box.classList.toggle('hidden', !text);
  }

  /* ------------------------------------------------------------ UI 구성 */

  function mount() {
    const toolbar = document.querySelector('#resultSection .toolbar-actions');
    if (toolbar && !$('#monthlyBtn')) {
      const button = document.createElement('button');
      button.id = 'monthlyBtn';
      button.type = 'button';
      button.className = 'btn small ghost';
      button.textContent = '월별 전개와 평가';
      toolbar.insertBefore(button, toolbar.firstChild);
      button.addEventListener('click', openPanel);
    }

    if ($('#neisPanel')) return;
    const panel = document.createElement('section');
    panel.id = 'neisPanel';
    panel.className = 'neis-panel hidden';
    panel.innerHTML = `
      <div class="neis-head">
        <div>
          <h3>월별 전개와 평가</h3>
          <p>학기 계획을 월별 목표, 교육내용, 교육방법, 평가계획으로 전개하고, 관찰 기록을 바탕으로 월별평가와 학기 평가 결과를 작성합니다.</p>
        </div>
        <div class="neis-tabs" role="tablist">
          <button id="neisTabPlan" class="neis-tab active" type="button" role="tab">월별 계획</button>
          <button id="neisTabEval" class="neis-tab" type="button" role="tab">월별 및 학기 평가</button>
        </div>
      </div>

      <div class="neis-actions">
        <button id="neisGenerateBtn" class="btn primary small" type="button">AI로 월별 전개</button>
        <button id="neisPromptBtn" class="btn ghost small" type="button">프롬프트 복사</button>
        <button id="neisPasteToggle" class="btn ghost small" type="button">AI 응답 붙여넣기</button>
      </div>

      <div id="neisPasteWrap" class="neis-paste hidden">
        <textarea id="neisPasteArea" rows="5" placeholder="다른 AI가 준 JSON을 그대로 붙여넣으세요."></textarea>
        <button id="neisPasteApply" class="btn small dark" type="button">붙여넣은 내용 적용</button>
      </div>

      <div id="neisMessage" class="neis-message hidden" role="status"></div>

      <div id="neisCards" class="month-cards"></div>

      <div id="semesterEvalWrap" class="semester-eval hidden">
        <div class="semester-eval-head">
          <div>
            <h4>학기 평가 결과</h4>
            <p>위 월별 관찰 기록과 월별평가만을 근거로 작성합니다. 기록이 없는 달은 반영되지 않습니다.</p>
          </div>
          <div class="neis-actions">
            <button id="semesterGenerateBtn" class="btn primary small" type="button">학기 평가 결과 생성</button>
            <button id="semesterPromptBtn" class="btn ghost small" type="button">프롬프트 복사</button>
            <button id="semesterPasteBtn" class="btn ghost small" type="button">AI 응답 붙여넣기</button>
          </div>
        </div>
        <textarea id="semesterEvalText" rows="6" placeholder="학기 평가 결과가 여기에 표시됩니다. 직접 고쳐 쓸 수 있습니다."></textarea>
      </div>

      <p class="neis-note">월별평가와 학기 평가 결과는 실제 관찰 기록을 입력한 뒤 작성하세요. 수행이 일어나기 전에 평가 문장을 미리 만들어 두지 않습니다.</p>`;

    $('#resultContent').insertAdjacentElement('afterend', panel);

    const printBox = document.createElement('div');
    printBox.id = 'monthlyPrint';
    printBox.className = 'monthly-print';
    panel.insertAdjacentElement('afterend', printBox);

    bind();
  }

  function openPanel() {
    if (!state.result) return showToast('먼저 개별화교육계획을 생성하세요.');
    seedIfEmpty();
    monthly.ready = true;
    $('#neisPanel').classList.remove('hidden');
    render();
    $('#neisPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openPaste(target) {
    monthly.pasteTarget = target;
    const wrap = $('#neisPasteWrap');
    const sameTarget = wrap.dataset.target === target;
    wrap.dataset.target = target;
    $('#neisPasteArea').placeholder = target === 'semester'
      ? '다른 AI가 준 학기 평가 결과 JSON 또는 문장을 붙여넣으세요.'
      : '다른 AI가 준 JSON 배열을 그대로 붙여넣으세요.';
    if (sameTarget) wrap.classList.toggle('hidden');
    else wrap.classList.remove('hidden');
  }

  function bind() {
    $('#neisTabPlan').addEventListener('click', () => { monthly.tab = 'plan'; message(''); render(); });
    $('#neisTabEval').addEventListener('click', () => { monthly.tab = 'eval'; message(''); render(); });

    $('#neisCards').addEventListener('input', (event) => {
      const node = event.target;
      if (node.tagName !== 'TEXTAREA') return;
      const bucket = node.dataset.kind === 'plan' ? monthly.plan : monthly.evals;
      bucket[Number(node.dataset.index)][node.dataset.field] = node.value;
      renderPrint();
    });

    $('#semesterEvalText').addEventListener('input', (event) => {
      monthly.semesterEval = event.target.value;
      renderPrint();
    });

    $('#neisPromptBtn').addEventListener('click', () => {
      copyText(promptFor(monthly.tab), '프롬프트를 복사했습니다. 쓰시는 AI에 붙여넣으세요.');
    });
    $('#semesterPromptBtn').addEventListener('click', () => {
      if (!semesterEvidence().length) return message('월별 관찰 기록이나 월별평가를 먼저 입력하세요.', 'error');
      copyText(buildSemesterPrompt(), '학기 평가 프롬프트를 복사했습니다. 쓰시는 AI에 붙여넣으세요.');
    });

    $('#neisPasteToggle').addEventListener('click', () => openPaste(monthly.tab));
    $('#semesterPasteBtn').addEventListener('click', () => openPaste('semester'));

    $('#neisPasteApply').addEventListener('click', () => {
      try {
        const target = monthly.pasteTarget === 'semester' ? 'semester' : monthly.tab;
        const done = applyResult(target, $('#neisPasteArea').value);
        render();
        message(`${done} 적용했습니다. 내용을 확인하세요.`, 'ok');
        $('#neisPasteArea').value = '';
        $('#neisPasteWrap').classList.add('hidden');
      } catch (error) {
        message(error.message, 'error');
      }
    });

    $('#neisGenerateBtn').addEventListener('click', () => generate(monthly.tab, $('#neisGenerateBtn')));
    $('#semesterGenerateBtn').addEventListener('click', () => generate('semester', $('#semesterGenerateBtn')));
  }

  async function generate(kind, button) {
    if (kind === 'eval' && !monthly.evals.some((e) => e.observation.trim())) {
      return message('각 월의 관찰 기록을 먼저 입력하세요. 관찰 없이 평가 문장을 만들지 않습니다.', 'error');
    }
    if (kind === 'semester' && !semesterEvidence().length) {
      return message('월별 관찰 기록이나 월별평가를 먼저 입력하세요. 기록 없이 학기 평가를 만들지 않습니다.', 'error');
    }

    const label = button.textContent;
    button.disabled = true;
    button.textContent = '생성하는 중';
    message('');

    try {
      const response = await fetch('/api/expand-monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, prompt: promptFor(kind) })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || '생성에 실패했습니다.');

      const done = applyResult(kind, body.result);
      render();
      message(`${done} 생성했습니다. 교사 검토 뒤 사용하세요.`, 'ok');
    } catch (error) {
      openPaste(kind === 'semester' ? 'semester' : monthly.tab);
      $('#neisPasteWrap').classList.remove('hidden');
      message(`자동 생성을 쓸 수 없습니다(${error.message}). 「프롬프트 복사」로 쓰시는 AI에 붙여넣고, 받은 결과를 아래에 붙여넣으세요.`, 'error');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  mount();
})();
