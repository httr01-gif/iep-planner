/*
 * prompt-helper.js
 * PAIR IEP Builder — 원하는 결과가 생성되지 않을 때 쓰는 프롬프트 도구
 *
 * ① 전체 생성 프롬프트 복사: 서버 지침과 현재 입력값으로 만든 프롬프트 전문을 복사해 다른 AI에서 직접 생성
 * ② 보완 요청 프롬프트 복사: 현재 결과와 고칠 점을 묶어 다른 AI에 수정을 요청
 * ③ 결과 붙여넣기: 다른 AI가 준 JSON을 결과 화면에 반영 (편집, 복사, 인쇄, 월별 전개를 그대로 사용)
 *
 * 로드 순서: curriculum-data.js → app.js → neis-monthly.js → pdf-upload.js → prompt-helper.js
 */
(() => {
  'use strict';

  const PAIR = window.PAIR;
  if (!PAIR) return;

  const $ = (s) => document.querySelector(s);
  const { state, showToast } = PAIR;

  const FIXES = [
    ['vague', '학기 목표가 막연함', '학기 목표를 조건, 행동, 기준이 드러나는 관찰 가능한 문장으로 구체화하십시오.'],
    ['hard', '목표 수준이 너무 높음', '현행 수준에 비해 목표가 너무 어렵습니다. 한 학기 안에 도달할 수 있도록 기준이나 도움 수준을 낮추십시오.'],
    ['easy', '목표 수준이 너무 낮음', '현행 수준에 비해 목표가 너무 쉽습니다. 이미 할 수 있는 수행을 넘어서는 목표로 높이십시오.'],
    ['progress', '교육내용이 진도처럼 나열됨', '교육내용을 교과 진도 나열이 아니라 목표에 이르는 데 필요한 기술과 전략 중심으로 다시 쓰십시오.'],
    ['align', '목표, 내용, 평가가 따로 놂', '학기 목표, 평가 초점, 교육내용, 교육방법이 같은 용어로 서로 맞물리도록 고치십시오. 목표에 없던 활동은 빼십시오.'],
    ['method', '교육방법이 추상적임', '교육방법의 application을 어떤 상황에서 무엇을 어떻게 하는지 드러나게 구체적으로 다시 쓰십시오.'],
    ['strength', '강점과 흥미가 빠짐', '입력된 학생의 강점과 흥미를 교육방법과 교육내용에 구체적으로 연결하십시오.'],
    ['needs', '학생, 학부모 요구가 빠짐', '입력된 학생 및 학부모 요구가 학기 목표와 reflectionOfNeeds에 분명히 드러나게 하십시오.'],
    ['style', '서술 규칙이 지켜지지 않음', '서술 방식 규칙을 다시 확인하십시오. "예:", 설명용 괄호, 항목을 잇는 중간점을 없애고, 교육내용은 "~하기", 평가 초점은 "~할 수 있는가?"로 끝맺으십시오.'],
    ['long', '분량이 너무 김', '모든 항목을 더 간결하게 줄이십시오. 한 항목은 두 문장을 넘지 않게 하십시오.']
  ];

  /* -------------------------------------------------------------- UI */

  function mount() {
    const anchor = $('#apiMessage');
    if (!anchor || $('#promptPanel')) return;

    const panel = document.createElement('section');
    panel.id = 'promptPanel';
    panel.className = 'prompt-panel hidden no-print';
    panel.innerHTML = `
      <div class="prompt-head">
        <div>
          <h3>프롬프트 도구</h3>
          <p>원하는 결과가 나오지 않을 때 프롬프트를 복사해 쓰시는 AI에서 직접 생성하거나 고친 뒤, 받은 결과를 다시 붙여넣을 수 있습니다.</p>
        </div>
        <button id="promptClose" class="btn small ghost" type="button">닫기</button>
      </div>

      <div class="prompt-card">
        <h4>① 전체 생성 프롬프트</h4>
        <p>이 프로그램이 AI에 보내는 지침과 지금 입력한 내용을 그대로 묶은 프롬프트입니다. 지침 일부를 고쳐 쓰고 싶을 때도 활용하세요.</p>
        <button id="promptCopyFull" class="btn small primary" type="button">전체 생성 프롬프트 복사</button>
      </div>

      <div class="prompt-card" id="promptFixCard">
        <h4>② 보완 요청 프롬프트</h4>
        <p>현재 결과에서 고칠 점을 고르면, 결과 전문과 요청을 묶은 프롬프트를 만듭니다. 결과를 생성하거나 붙여넣은 뒤에 쓸 수 있습니다.</p>
        <div class="prompt-fixes">
          ${FIXES.map(([id, label]) => `<label><input type="checkbox" name="promptFix" value="${id}" /> ${label}</label>`).join('')}
        </div>
        <textarea id="promptFixFree" rows="3" maxlength="800" placeholder="직접 요청할 내용을 적으세요. 학기 목표에 가정에서의 실천을 넣어 주세요, 교육방법을 3개로 줄여 주세요 등"></textarea>
        <button id="promptCopyFix" class="btn small primary" type="button">보완 요청 프롬프트 복사</button>
      </div>

      <div class="prompt-card">
        <h4>③ 다른 AI 결과 붙여넣기</h4>
        <p>다른 AI가 준 JSON 결과를 붙여넣으면 결과 화면에 반영됩니다. 편집, 전체 복사, 인쇄, 월별 전개를 그대로 쓸 수 있습니다.</p>
        <textarea id="promptPasteArea" rows="5" placeholder='{ "semesterGoal": ... } 로 시작하는 JSON을 붙여넣으세요.'></textarea>
        <button id="promptPasteApply" class="btn small dark" type="button">결과 화면에 반영</button>
      </div>

      <div id="promptMessage" class="form-message hidden" role="status"></div>`;
    anchor.insertAdjacentElement('afterend', panel);

    // 진입 버튼: 생성 상자와 결과 도구 막대
    const generateBox = $('#generateBox');
    if (generateBox && !$('#promptOpenBtn')) {
      const btn = document.createElement('button');
      btn.id = 'promptOpenBtn';
      btn.type = 'button';
      btn.className = 'btn ghost prompt-open';
      btn.textContent = '프롬프트 도구';
      $('#generateBtn').insertAdjacentElement('afterend', btn);
      btn.addEventListener('click', openPanel);
    }
    const toolbar = $('#resultSection .toolbar-actions');
    if (toolbar && !$('#promptToolbarBtn')) {
      const btn = document.createElement('button');
      btn.id = 'promptToolbarBtn';
      btn.type = 'button';
      btn.className = 'btn small ghost';
      btn.textContent = '프롬프트 도구';
      toolbar.insertBefore(btn, $('#printResultBtn'));
      btn.addEventListener('click', openPanel);
    }

    $('#promptClose').addEventListener('click', () => panel.classList.add('hidden'));
    $('#promptCopyFull').addEventListener('click', copyFull);
    $('#promptCopyFix').addEventListener('click', copyFix);
    $('#promptPasteApply').addEventListener('click', applyPaste);
  }

  function openPanel() {
    const panel = $('#promptPanel');
    panel.classList.remove('hidden');
    $('#promptFixCard').classList.toggle('disabled', !state.result);
    message('');
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function message(text, tone = 'info') {
    const box = $('#promptMessage');
    box.textContent = text;
    box.dataset.tone = tone;
    box.classList.toggle('hidden', !text);
  }

  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
      return true;
    } catch (_) {
      message('복사하지 못했습니다. 브라우저 권한을 확인하세요.', 'error');
      return false;
    }
  }

  /* --------------------------------------------------------- 프롬프트 */

  async function fetchPromptParts() {
    const payload = PAIR.collectPayload();
    delete payload.sessionId;
    const response = await fetch('/api/iep-prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || '프롬프트를 불러오지 못했습니다.');
    return body;
  }

  async function copyFull() {
    const button = $('#promptCopyFull');
    button.disabled = true;
    try {
      const { system, user } = await fetchPromptParts();
      const text = `${system}\n\n────────────────\n아래 학생 정보로 위 지침에 따라 개별화교육계획 초안을 작성하십시오.\n\n${user}`;
      if (await copyText(text, '전체 생성 프롬프트를 복사했습니다. 쓰시는 AI에 붙여넣으세요.')) {
        message('복사한 프롬프트를 다른 AI에 붙여넣고, 받은 JSON을 ③에 붙여넣으면 결과 화면에 반영됩니다.', 'ok');
      }
    } catch (error) {
      message(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function copyFix() {
    if (!state.result) return message('먼저 결과를 생성하거나 ③에 결과를 붙여넣으세요.', 'error');
    const picked = [...document.querySelectorAll('input[name="promptFix"]:checked')].map((input) => FIXES.find(([id]) => id === input.value)[2]);
    const free = $('#promptFixFree').value.trim();
    if (!picked.length && !free) return message('고칠 점을 하나 이상 고르거나 직접 요청을 적으세요.', 'error');

    const button = $('#promptCopyFix');
    button.disabled = true;
    try {
      PAIR.syncEditsToState?.();
      const { system, user } = await fetchPromptParts();
      const requests = [...picked, ...(free ? [free] : [])].map((item, i) => `${i + 1}. ${item}`).join('\n');
      const text = `${system}

────────────────
아래는 학생 정보와, 이 정보로 작성한 개별화교육계획 초안입니다.
[보완 요청]에 따라 초안을 고치십시오. 요청과 관계없는 부분은 그대로 두고, 위 지침과 같은 JSON 형식으로 전체를 다시 출력하십시오.

[보완 요청]
${requests}

[학생 정보]
${user}

[현재 초안]
${JSON.stringify(state.result, null, 2)}`;
      if (await copyText(text, '보완 요청 프롬프트를 복사했습니다. 쓰시는 AI에 붙여넣으세요.')) {
        message('받은 JSON을 ③에 붙여넣으면 결과 화면에 반영됩니다.', 'ok');
      }
    } catch (error) {
      message(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  /* ------------------------------------------------------------ 붙여넣기 */

  function applyPaste() {
    let text = $('#promptPasteArea').value.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first === -1 || last <= first) return message('JSON을 찾지 못했습니다. { 로 시작하는 결과 전체를 붙여넣으세요.', 'error');
    text = text.slice(first, last + 1);

    let result;
    try {
      result = JSON.parse(text);
    } catch (_) {
      return message('JSON 형식이 올바르지 않습니다. 결과가 중간에 끊기지 않았는지 확인하세요.', 'error');
    }
    if (result.result?.semesterGoal) result = result.result; // 이 프로그램의 JSON 저장 파일도 허용
    if (!result.semesterGoal) return message('semesterGoal 항목이 없습니다. 이 프로그램의 출력 형식인지 확인하세요.', 'error');

    PAIR.showExternalResult(result, '붙여넣은 결과 · 교사 검토 필요');
    $('#promptPasteArea').value = '';
    $('#promptFixCard').classList.remove('disabled');
    message('결과 화면에 반영했습니다.', 'ok');
    showToast('붙여넣은 결과를 반영했습니다.');
  }

  mount();
})();
