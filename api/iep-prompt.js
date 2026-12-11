// PAIR IEP Builder - 프롬프트 제공
// AI 생성 결과가 원하는 대로 나오지 않을 때, 같은 지침과 입력값으로 만든 프롬프트 전문을 돌려줍니다.
// 교사가 쓰는 다른 AI에 붙여넣어 직접 생성하거나 고쳐 쓸 수 있습니다. API 키를 쓰지 않습니다.

import { SYSTEM_PROMPT, buildUserPrompt } from './generate-iep.js';

const BLOCKED = [
  { re: /\d{6}\s*[-–]\s*[1-4]\d{6}/, label: '주민등록번호로 보이는 값' },
  { re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/, label: '휴대전화번호' },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/, label: '이메일 주소' }
];

export default function handler(req, res) {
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
  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ error: '입력값이 없습니다.' });
  }

  const joined = JSON.stringify(payload);
  for (const { re, label } of BLOCKED) {
    if (re.test(joined)) {
      return res.status(400).json({ error: `입력값에 ${label}가 포함되어 있습니다. 개인정보는 제거한 뒤 다시 시도해 주세요.` });
    }
  }

  return res.status(200).json({ system: SYSTEM_PROMPT, user: buildUserPrompt(payload) });
}
