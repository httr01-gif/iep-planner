// PAIR IEP Builder - 개별화교육지원팀 협의록 문장 생성
// 교사가 넣은 핵심 요소(메모)로 협의록의 서술 칸 7곳을 만듭니다.
// 이름, 일시, 참석자, 건강 메모는 이 API로 보내지 않습니다(브라우저에서만 처리).
// mode: 'ai'(기본) = API 호출, 'prompt' = 프롬프트 전문만 돌려줌(API 키 사용 안 함)
// 환경변수: ANTHROPIC_API_KEY (필수), IEP_MODEL (선택)

const MODEL = process.env.IEP_MODEL || 'claude-sonnet-5';

const BLOCKED = [
  { re: /\d{6}\s*[-–]\s*[1-4]\d{6}/, label: '주민등록번호로 보이는 값' },
  { re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/, label: '휴대전화번호' },
  { re: /\b0(2|3[1-3]|4[1-4]|5[1-5]|6[1-4])[-.\s]?\d{3,4}[-.\s]?\d{4}\b/, label: '전화번호' },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/, label: '이메일 주소' }
];

export const MINUTES_SYSTEM_PROMPT = `당신은 대한민국 특수학교의 개별화교육지원팀 협의록 작성을 돕는 조력자입니다.
교사가 회의에서 적은 짧은 메모를 협의록 문장으로 완성합니다. 결과는 교사가 검토하고 고칠 초안입니다.

[작성 원칙]
1. 메모에 없는 학생 정보를 지어내지 마십시오. 메모를 자연스러운 문장으로 풀어 쓰되, 새로운 사실, 진단명, 수치, 기관명을 덧붙이지 마십시오.
2. 학생 이름이나 보호자 이름을 쓰지 마십시오. 필요하면 '학생', '보호자'로 씁니다.
3. 보호자 의견, 강점, 약점, 협의사항은 메모의 내용 범위 안에서만 씁니다. 메모가 비어 있으면 빈 배열로 둡니다.
4. 목표, 내용, 방법은 선택된 영역과 목표 방향, 보호자 의견, 강점, 약점을 서로 맞물리게 씁니다. [IEP 결과]가 주어지면 그 내용을 따르고 협의록 문체로만 바꿉니다.
5. 학생의 강점과 흥미를 방법에 연결하십시오.
6. [학교 용어]가 주어지면 해당 상황에서 그 이름을 그대로 쓰십시오(강화물 이름 등).

[칸별 서술 규칙]
parentOpinion(보호자 의견 및 교육적 요구)
- 3~5개. 지금 어려운 상황과 보호자가 바라는 모습을 함께 담습니다.
- "~를 희망함." 또는 "~가 필요함."으로 끝냅니다.

strengths(흥미 및 강점)
- 3~4개. 좋아하는 활동, 잘하는 것을 씁니다.
- "~을 좋아함.", "~을 즐김.", "~하는 편임." 등으로 끝냅니다.

weaknesses(약점)
- 2~4개. 어려움이 나타나는 상황과 그때의 행동을 함께 씁니다.
- "~경향이 있음.", "~모습을 보임.", "~나타남." 등으로 끝냅니다.

goals(목표)
- 영역마다 1개. statement는 "조건 + 행동"으로 된 한 문장이며 "~할 수 있다."로 끝냅니다.
- 영역명은 area에만 적고 statement와 items 문장 안에는 넣지 마십시오. 영역명 표기는 화면에서 붙입니다.

contents(내용)
- 영역마다 5~7개. 학생이 배울 내용을 "~하기"로 끝냅니다.
- 구별하거나 찾기, 연습하기, 교사의 촉진을 받아 수행하기, 스스로 수행하기, 일상생활에서 활용하기 순서로 배열합니다.
- 교사의 행위는 쓰지 않습니다.

methods(방법)
- 영역마다 4개. 교사가 쓰는 전략을 어떤 상황에서 어떻게 쓰는지 한두 문장으로 씁니다.
- 시각 자료나 도구 활용, 촉진과 그 줄이기, 즉각적인 강화, 가정과 다양한 환경에서의 일반화를 고루 담습니다.
- "~지원함.", "~제공함.", "~도움." 등으로 끝냅니다.

notes(협의사항)
- 2~4개. 협의 메모에 있는 내용만 씁니다. 보호자가 학교에 바라는 점, 학교와 가정이 함께 할 일을 씁니다.
- "~를 희망함.", "~하기로 함." 등으로 끝냅니다.

[서술 방식]
- 모든 항목은 명사형 종결(~함, ~임, ~음)로 씁니다. 단, 목표는 "~할 수 있다."로, 내용은 "~하기"로 끝냅니다.
- "예:"를 쓰지 마십시오. 사례를 들 때는 나열한 뒤 끝에 "등"을 붙이십시오.
- 중간점(·)으로 항목을 잇지 마십시오. 쉼표를 쓰십시오.
- 각 항목은 1~2문장으로 간결하게 씁니다. 항목 앞에 기호(-)를 붙이지 마십시오.

[문체 참고 예시]
보호자 의견: 받아들이기 어려운 상황에서도 울거나 소리를 지르는 대신 자신의 감정이나 요구를 말로 적절하게 표현할 수 있기를 희망함.
강점: 기분이 좋을 때는 하려고 하는 활동을 열심히 하는 편임.
약점: 생각하는 것을 싫어하고 화가 나거나 자기가 원하는 것을 하지 못했을 때 감정이 폭발하는데 행동으로 나타나서 조절하기가 힘듦.
목표: 받아들이기 어려운 상황에서 교사의 언어적 촉진 없이 스스로 자신의 감정과 요구를 말로 표현할 수 있다.
내용: 감정 카드와 상황 카드를 짝 지어보기
방법: 학생이 소리를 지르거나 울 때 차분하고 간결한 안내로 진정을 돕고, 진정 후 말로 자신의 감정을 표현하도록 지원함.

[출력 형식]
아래 JSON만 출력하십시오. 설명, 머리말, 마크다운 코드펜스를 붙이지 마십시오.
{
  "parentOpinion": ["..."],
  "strengths": ["..."],
  "weaknesses": ["..."],
  "goals": [{ "area": "영역명", "statement": "..." }],
  "contents": [{ "area": "영역명", "items": ["...하기"] }],
  "methods": [{ "area": "영역명", "items": ["..."] }],
  "notes": ["..."]
}`;

function clip(v, n = 2000) {
  return String(v ?? '').trim().slice(0, n);
}

export function buildMinutesPrompt(p) {
  const lines = [];
  if (p.studentLevel) lines.push(`학생 과정: ${clip(p.studentLevel, 50)}`);
  if (p.semester) lines.push(`학기: ${clip(p.semester, 20)}`);
  lines.push(`보호자 교육적 요구 순위: ${(p.priorities || []).filter(Boolean).map((v, i) => `${i + 1}순위 ${clip(v, 30)}`).join(', ') || '(없음)'}`);
  lines.push(`IEP 유형: ${p.planType === 'subject' ? '교과중심' : '생활지원중심'}`);
  lines.push(`목표를 세울 영역(또는 교과): ${(p.areas || []).map((a) => clip(a, 30)).join(', ') || '(없음)'}`);
  if (p.goalDirection) lines.push(`\n[목표 방향]\n${clip(p.goalDirection, 1000)}`);
  lines.push(`\n[보호자가 말한 것]\n${clip(p.parentMemo) || '(없음)'}`);
  lines.push(`\n[좋아하는 것, 잘하는 것]\n${clip(p.likesMemo) || '(없음)'}`);
  lines.push(`\n[어려운 것]\n${clip(p.difficultiesMemo) || '(없음)'}`);
  if (p.currentLevelMemo) lines.push(`\n[현재 학습 수준]\n${clip(p.currentLevelMemo)}`);
  if (Array.isArray(p.crisisBehaviors) && p.crisisBehaviors.length) {
    lines.push(`\n[해당 위기행동]\n${p.crisisBehaviors.map((b) => clip(b, 60)).join(', ')}`);
  }
  lines.push(`\n[협의 메모]\n${clip(p.notesMemo) || '(없음)'}`);
  if (p.iepSource) lines.push(`\n[IEP 결과]\n${clip(p.iepSource, 6000)}`);
  const terms = (p.schoolTerms || []).filter((t) => t && t.name).map((t) => `- ${clip(t.name, 30)}: ${clip(t.meaning, 80)}`);
  if (terms.length) lines.push(`\n[학교 용어]\n${terms.join('\n')}`);
  return lines.join('\n');
}

function checkPayload(payload) {
  if (!payload || typeof payload !== 'object') return '입력값이 없습니다.';
  if (!(payload.areas || []).length) return '목표를 세울 영역(또는 교과)을 입력해 주세요.';
  const joined = JSON.stringify(payload);
  for (const { re, label } of BLOCKED) {
    if (re.test(joined)) return `입력값에 ${label}가 포함되어 있습니다. 개인정보는 제거한 뒤 다시 시도해 주세요.`;
  }
  return '';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST 요청만 허용됩니다.' });
  }

  const referer = req.headers.referer || '';
  const host = req.headers.host || '';
  if (host && referer && !referer.includes(host)) {
    return res.status(403).json({ error: '허용되지 않은 접근입니다.' });
  }

  let payload;
  try {
    payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch (_) {
    return res.status(400).json({ error: '요청 형식이 올바르지 않습니다.' });
  }

  const problem = checkPayload(payload);
  if (problem) return res.status(400).json({ error: problem });

  const userPrompt = buildMinutesPrompt(payload);

  if (payload.mode === 'prompt') {
    return res.status(200).json({ system: MINUTES_SYSTEM_PROMPT, user: userPrompt });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: '서버에 API 키가 설정되지 않았습니다. 프롬프트 복사 기능을 이용해 주세요.' });
  }

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 5000,
        system: MINUTES_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }]
      })
    });

    if (!upstream.ok) {
      console.error('Anthropic API error:', upstream.status, await upstream.text());
      return res.status(502).json({ error: 'AI 생성 서비스에 연결하지 못했습니다. 잠시 후 다시 시도하거나 프롬프트 복사 기능을 이용해 주세요.' });
    }

    const data = await upstream.json();
    if (data.stop_reason === 'max_tokens') {
      return res.status(502).json({ error: '생성 결과가 너무 길어 중간에 끊겼습니다. 메모를 조금 줄이고 다시 생성해 주세요. (E-TRUNC)' });
    }

    let text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    text = text.replace(/```json|```/g, '').trim();
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first !== -1 && last > first) text = text.slice(first, last + 1);

    let result;
    try {
      result = JSON.parse(text);
    } catch (_) {
      console.error('minutes JSON parse failed. head:', text.slice(0, 500));
      return res.status(502).json({ error: '생성 결과의 형식이 올바르지 않습니다. 다시 생성해 주세요. (E-PARSE)' });
    }
    if (!Array.isArray(result.goals)) {
      return res.status(502).json({ error: '생성 결과에 필수 항목이 없습니다. 다시 생성해 주세요. (E-SHAPE)' });
    }

    return res.status(200).json({ mode: 'ai', model: MODEL, result });
  } catch (err) {
    console.error('generate-minutes failed:', err);
    return res.status(500).json({ error: '협의록 생성 중 오류가 발생했습니다.' });
  }
}
