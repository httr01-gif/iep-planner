// PAIR IEP Builder - 월별 전개, 월별평가, 학기 평가 생성 프록시
// 배포 위치: 저장소 최상위의 api/expand-monthly.js
// 환경변수: ANTHROPIC_API_KEY (필수), IEP_MODEL (선택)
//
// kind
//   plan     : 학기 계획을 월별 목표, 교육내용, 교육방법, 평가계획으로 전개 (JSON 배열)
//   eval     : 월별 관찰 기록을 월별평가 문장으로 다듬기 (JSON 배열)
//   semester : 월별 관찰 기록과 월별평가만 근거로 학기 평가 결과 작성 (JSON 객체)

const MODEL = process.env.IEP_MODEL || 'claude-sonnet-5';
const MAX_PROMPT_LENGTH = 30000;

// 화면(neis-monthly.js)이 만드는 프롬프트의 첫 줄. 다른 용도의 임의 프롬프트 중계를 막기 위한 확인용
const PROMPT_HEADS = {
  plan: '당신은 개별화교육계획 「월별계획」 작성 도우미입니다.',
  eval: '당신은 개별화교육계획 「월별평가」 문장 작성 도우미입니다.',
  semester: '당신은 개별화교육계획 「학기 평가 결과」 작성 도우미입니다.'
};

const BLOCKED = [
  { re: /\d{6}\s*[-–]\s*[1-4]\d{6}/, label: '주민등록번호로 보이는 값' },
  { re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/, label: '휴대전화번호' },
  { re: /\b0(2|3[1-3]|4[1-4]|5[1-5]|6[1-4])[-.\s]?\d{3,4}[-.\s]?\d{4}\b/, label: '전화번호' },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/, label: '이메일 주소' }
];

const SYSTEM_PROMPT = `당신은 대한민국 특수교육 개별화교육계획 작성을 돕는 조력자입니다.
사용자 메시지에 적힌 출력 규칙과 작성 원칙을 정확히 따르고, 요구된 JSON만 출력하십시오.
설명, 머리말, 마크다운 코드펜스를 붙이지 마십시오.
입력에 없는 학생의 수행이나 변화를 지어내지 마십시오.`;

function extractJson(text, kind) {
  const cleaned = text.replace(/```json|```/g, '').trim();
  const open = kind === 'semester' ? '{' : '[';
  const close = kind === 'semester' ? '}' : ']';
  const first = cleaned.indexOf(open);
  const last = cleaned.lastIndexOf(close);
  if (first === -1 || last <= first) throw new Error('no-json');
  const parsed = JSON.parse(cleaned.slice(first, last + 1));
  if (kind === 'semester' ? (Array.isArray(parsed) || typeof parsed !== 'object') : !Array.isArray(parsed)) {
    throw new Error('bad-shape');
  }
  return parsed;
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

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: '서버에 API 키가 설정되지 않았습니다. 관리자에게 문의하세요.' });
  }

  let payload;
  try {
    payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch (_) {
    return res.status(400).json({ error: '요청 형식이 올바르지 않습니다.' });
  }

  const kind = payload?.kind;
  const prompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (!PROMPT_HEADS[kind]) return res.status(400).json({ error: '알 수 없는 생성 종류입니다.' });
  if (!prompt.startsWith(PROMPT_HEADS[kind])) return res.status(400).json({ error: '허용되지 않은 요청입니다.' });
  if (prompt.length > MAX_PROMPT_LENGTH) return res.status(400).json({ error: '입력 내용이 너무 깁니다. 줄인 뒤 다시 시도해 주세요.' });

  for (const { re, label } of BLOCKED) {
    if (re.test(prompt)) {
      return res.status(400).json({ error: `입력값에 ${label}가 포함되어 있습니다. 개인정보는 제거한 뒤 생성해 주세요.` });
    }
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
        max_tokens: 6000,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!upstream.ok) {
      console.error('Anthropic API error:', upstream.status, await upstream.text());
      return res.status(502).json({ error: 'AI 생성 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
    }

    const data = await upstream.json();
    if (data.stop_reason === 'max_tokens') {
      return res.status(502).json({ error: '생성 결과가 너무 길어 중간에 끊겼습니다. 다시 생성해 주세요. (E-TRUNC)' });
    }

    const text = (data.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');

    let result;
    try {
      result = extractJson(text, kind);
    } catch (parseErr) {
      console.error('expand-monthly parse failed:', kind, text.slice(0, 600));
      return res.status(502).json({ error: '생성 결과의 형식이 올바르지 않습니다. 다시 생성해 주세요. (E-PARSE)' });
    }

    return res.status(200).json({ mode: 'ai', model: MODEL, kind, result });
  } catch (err) {
    console.error('expand-monthly failed:', err);
    return res.status(500).json({ error: '생성 중 오류가 발생했습니다.' });
  }
}
