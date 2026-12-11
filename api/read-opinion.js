// PAIR IEP Builder - 보호자 의견서(손글씨 스캔) 인식
// 브라우저에서 이름과 학반을 가린 이미지만 받습니다. 원본 파일은 받지 않습니다.
// 양식: 특수교육관련서비스(치료지원, 방과후학교) / 학생현행수준(교과학습, 흥미 및 강점, 약점 및 위기행동)
//       / 학생교육활동시 참고사항(교과학습, 생활지도) / 기타 교육활동을 위한 건의사항
// 환경변수: ANTHROPIC_API_KEY (필수), IEP_MODEL (선택)

const MODEL = process.env.IEP_MODEL || 'claude-sonnet-5';
const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 1800000; // base64 기준 약 1.3MB

const CRISIS_LIST = [
  '공격행동(자해 또는 타인을 공격하는 행동)', '비속어/욕설 사용', '기물파손',
  '울기/소리지르기', '이동 거부', '자리(교실) 이탈'
];

export const OPINION_PROMPT = `첨부한 이미지는 특수학교의 '보호자 의견서'를 스캔한 것입니다. 보호자가 손으로 쓴 내용을 읽어 칸별로 옮겨 주십시오.

[읽는 원칙]
1. 보호자가 쓴 내용을 그대로 옮깁니다. 문장을 다듬거나 요약하지 말고, 내용을 덧붙이지 마십시오.
2. 맞춤법이 틀린 글자는 뜻이 분명하면 바르게 고쳐 씁니다. 읽을 수 없는 글자는 [?]로 표시합니다.
3. 양식에 인쇄된 안내 문구(※로 시작하는 문장)는 옮기지 않습니다.
4. 사람 이름, 학교명, 연락처는 옮기지 마십시오. 가려진 부분은 무시합니다.
5. 칸이 비어 있으면 빈 문자열로 둡니다.

[칸별 옮기기]
- therapy: 특수교육관련서비스의 '치료지원' 줄. area(교육영역), place(교육기관), time(요일 및 시간), voucher(비고의 바우처 유무: 있으면 "○", 없으면 "×", 표시가 없으면 "")
- afterschool: '방과후학교' 줄. subject(교육영역), place(교육기관), time(요일 및 시간)
- currentLevel: 학생현행수준의 '교과학습' 칸
- strengths: '흥미 및 강점' 칸
- difficulties: '약점 및 위기행동' 칸
- parentRequests: 학생교육활동시 참고사항의 '교과학습' 칸과 '생활지도' 칸. 두 칸 내용을 줄을 나누어 함께 씁니다.
- suggestions: '기타 교육활동을 위한 건의사항' 칸. 단, 복약, 진료, 질병 등 건강에 관한 문장은 여기에 쓰지 말고 healthNotes로 옮깁니다.
- healthNotes: 의견서 어디에서든 나온 복약, 진료, 질병 등 건강에 관한 문장
- crisisCandidates: difficulties에 아래 목록과 같은 행동이 적혀 있으면 해당 항목 이름을 그대로 넣습니다. 목록: ${CRISIS_LIST.join(', ')}
- unclear: 읽기 어려워 교사가 원본을 확인해야 할 부분을 짧게 적습니다.

여러 줄은 줄바꿈(\\n)으로 나눕니다.

[출력 형식]
아래 JSON만 출력하십시오. 설명이나 코드펜스를 붙이지 마십시오.
{
  "therapy": { "area": "", "place": "", "time": "", "voucher": "" },
  "afterschool": { "subject": "", "place": "", "time": "" },
  "currentLevel": "",
  "strengths": "",
  "difficulties": "",
  "parentRequests": "",
  "suggestions": "",
  "healthNotes": "",
  "crisisCandidates": [],
  "unclear": []
}`;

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

  const images = Array.isArray(payload?.images) ? payload.images.slice(0, MAX_IMAGES) : [];
  if (!images.length) return res.status(400).json({ error: '의견서 이미지가 없습니다.' });
  if (!payload.masked) return res.status(400).json({ error: '이름과 학반을 가린 뒤 보내 주세요.' });
  for (const img of images) {
    if (typeof img !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(img) || img.length > MAX_IMAGE_CHARS) {
      return res.status(400).json({ error: '이미지 형식이나 크기가 올바르지 않습니다.' });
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
        max_tokens: 3000,
        messages: [{
          role: 'user',
          content: [
            ...images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
            { type: 'text', text: OPINION_PROMPT }
          ]
        }]
      })
    });

    if (!upstream.ok) {
      console.error('Anthropic API error:', upstream.status, await upstream.text());
      return res.status(502).json({ error: '의견서 인식 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
    }

    const data = await upstream.json();
    let text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    text = text.replace(/```json|```/g, '').trim();
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first !== -1 && last > first) text = text.slice(first, last + 1);

    let result;
    try {
      result = JSON.parse(text);
    } catch (_) {
      console.error('opinion JSON parse failed. head:', text.slice(0, 300));
      return res.status(502).json({ error: '인식 결과의 형식이 올바르지 않습니다. 다시 시도해 주세요. (E-PARSE)' });
    }
    result.crisisCandidates = (result.crisisCandidates || []).filter((c) => CRISIS_LIST.includes(c));
    return res.status(200).json({ model: MODEL, result });
  } catch (err) {
    console.error('read-opinion failed:', err);
    return res.status(500).json({ error: '의견서 인식 중 오류가 발생했습니다.' });
  }
}
