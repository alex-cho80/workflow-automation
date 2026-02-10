// ============================================================
// 정보보안 뉴스 필터링 + 근거기반 요약 프롬프트 (v5.2-grounded)
// 작성일: 2026-02-09
// 목표: EXAONE 7.8B 환각 최소화 (제목-only 제거, 원문 스니펫 강제, 구조화 출력)
// ============================================================

const rssArticles = $input.all() || [];

if (rssArticles.length === 0) {
  throw new Error('RSS 데이터가 없습니다. RSS 노드 연결을 확인하세요.');
}

// 응답 스키마 강제 사용 여부 (모델/게이트웨이가 미지원이면 false로 변경)
const USE_JSON_SCHEMA = true;

// 기사별 전달 텍스트 최대 길이 (너무 길면 소형 모델 환각/혼선 증가)
const MAX_CHARS_PER_ARTICLE = 1800;

// ============================================================
// 1. 키워드 가중치 정의 (한글/영어 통합)
// ============================================================
const keywordWeights = [
  ["랜섬웨어", 8], ["랜섬", 8], ["ransom", 8], ["ransomware", 8],
  ["제로데이", 8], ["0-day", 8], ["zero-day", 8], ["zeroday", 8],

  ["유출", 7], ["개인정보", 7], ["leak", 7], ["data breach", 7],
  ["피싱", 6], ["phish", 6], ["phishing", 6],
  ["공급망", 6], ["supply", 6], ["supply chain", 6],
  ["apt", 6], ["apt공격", 6], ["해킹", 6], ["hacking", 6],

  ["침해", 5], ["사이버 공격", 5], ["cyber attack", 5],
  ["악성코드", 5], ["malware", 5], ["바이러스", 5],
  ["취약점", 4], ["cve", 4], ["vulnerability", 4],
  ["계정", 4], ["자격증명", 4], ["credential", 4],
  ["ddos", 4], ["디도스", 4],

  ["사이버", 3], ["보안사고", 3], ["security", 3],
  ["패치", 3], ["업데이트", 3], ["patch", 3],
  ["클라우드", 2], ["cloud", 2],
  ["microsoft", 2], ["google", 2], ["apple", 2]
];

// ============================================================
// 2. 제외 키워드 (금융/투자/비보안 일반 뉴스 차단)
// ============================================================
const excludeKeywords = [
  '가격', '시세', '전망', '상승', '하락', '투자',
  '매수', '매도', '거래량', '시가총액', '주식', '증권',
  'etf', '비트코인', '코인', '순유출', '비중 감축',
  '달러 유출', '알트코인', '이더리움', '리플',
  '배당', '수익률', '포트폴리오', '자산운용', '토큰', 'nft 가격',
  '날씨', '기온', '강수', '태풍', '폭염', '한파',
  '축구', '야구', '농구', '배구', '골프', '올림픽', '월드컵', '스포츠',
  '연예', '가수', '배우', '드라마', '영화', '음악', '예능', '방송',
  '인수합병', 'm&a', '지분 인수', '투자 유치', '상장', 'ipo', '기업공개',
  '매출', '영업이익', '순이익', '실적', '분기 실적',
  '채용', '구인', '입사', '퇴사', '이직', '인사발령', '승진',
  '부동산', '아파트', '재개발', '분양', '자동차'
];

// ============================================================
// 3. 텍스트 정규화/추출 유틸
// ============================================================
function stripHtml(input) {
  return String(input || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(input) {
  return stripHtml(input)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(text, maxLen) {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen) + ' ...[TRUNCATED]';
}

function getArticleSourceText(article) {
  const title = normalizeText(article.json.title || '');
  const desc = normalizeText(article.json.description || article.json.summary || '');
  const content = normalizeText(article.json.content || article.json['content:encoded'] || article.json.contentSnippet || '');

  // 중복 제거: content가 desc를 포함하면 content 우선
  let merged = '';
  if (content && desc && content.includes(desc)) {
    merged = content;
  } else {
    merged = [desc, content].filter(Boolean).join(' ');
  }

  return {
    title,
    sourceText: clip(merged, MAX_CHARS_PER_ARTICLE)
  };
}

// ============================================================
// 4. 마케팅/제품 콘텐츠 감지
// ============================================================
function isMarketingContent(article) {
  const title = normalizeText(article.json.title || '').toLowerCase();

  const marketingPatterns = [
    /솔루션\s*(출시|공개|선보|론칭)/,
    /제품\s*(출시|공개|선보|론칭)/,
    /신제품/,
    /스토리지.*출시/,
    /백업.*솔루션.*출시/,
    /(론칭|런칭|launching)/,
    /새로운\s*제품/,
    /출시.*예정/,

    /참가.*전시/,
    /개최.*컨퍼런스/,
    /전시회.*참가/,
    /공급\s*개시/,
    /라인업.*확대/,

    /\d+위\s*(선정|차지|달성|기록|올라)/,
    /(1|2|3|첫|톱|일)위.*선정/,
    /선정.*\d+위/,
    /랭킹.*\d+위/,
    /순위.*\d+위/,
    /(수상|선정|인정).*왕좌/,
    /\d+년\s*연속/,
    /top\s*\d+/i,
    /부문\s*\d+위/,
    /매체\s*선정/,
    /어워드.*수상/,
    /수상.*영예/,
    /대상.*수상/,
    /왕좌.*지켰다/,
    /최우수.*선정/,
    /연간.*랭킹/,
    /글로벌.*순위/
  ];

  const securityExceptions = [
    '취약점', '패치', '보안 업데이트', '공격', '해킹',
    '랜섬웨어', '악성코드', '유출', '침해', '피해',
    '사고', '공격 대상', '위협'
  ];

  if (securityExceptions.some(exc => title.includes(exc))) {
    return false;
  }

  return marketingPatterns.some(pattern => pattern.test(title));
}

// ============================================================
// 5. 키워드 점수 계산
// ============================================================
function calculateKeywordScore(article) {
  const { title, sourceText } = getArticleSourceText(article);
  const fullText = `${title} ${sourceText}`.toLowerCase();

  for (const keyword of excludeKeywords) {
    if (fullText.includes(keyword.toLowerCase())) {
      return { score: 0, keywords: ['제외: ' + keyword] };
    }
  }

  if (isMarketingContent(article)) {
    return { score: 0, keywords: ['제외: 제품홍보'] };
  }

  let score = 0;
  const matchedKeywords = [];
  const countedKeywords = new Set();

  for (const [keyword, weight] of keywordWeights) {
    const k = keyword.toLowerCase();
    if (countedKeywords.has(k)) continue;

    if (title.toLowerCase().includes(k)) {
      score += weight * 2;
      matchedKeywords.push(`${keyword}(제목×2)`);
      countedKeywords.add(k);
    } else if (fullText.includes(k)) {
      score += weight;
      matchedKeywords.push(keyword);
      countedKeywords.add(k);
    }
  }

  return { score, keywords: matchedKeywords };
}

// ============================================================
// 6. 전체 기사 점수 계산
// ============================================================
const articlesWithScore = rssArticles.map(art => {
  const result = calculateKeywordScore(art);
  const { title, sourceText } = getArticleSourceText(art);

  return {
    article: art,
    score: result.score,
    keywords: result.keywords,
    title,
    sourceText,
    pubDate: new Date(art.json.pubDate || art.json.isoDate || art.json.published || 0)
  };
});

const filteredArticles = articlesWithScore.filter(item => item.score > 0 && item.sourceText.length > 0);

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(`📊 RSS 수집: ${rssArticles.length}개`);
console.log(`✅ 필터링 후: ${filteredArticles.length}개`);
console.log(`❌ 제외됨: ${rssArticles.length - filteredArticles.length}개`);
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

const excluded = articlesWithScore.filter(item => item.score === 0 || !item.sourceText);
if (excluded.length > 0) {
  console.log('\n🚫 제외된 기사 예시 (최대 3개):');
  excluded.slice(0, 3).forEach(item => {
    console.log(`   • ${item.article.json.title || '(제목없음)'}`);
    console.log(`     사유: ${item.sourceText ? item.keywords.join(', ') : '본문 없음'}`);
  });
}

if (filteredArticles.length === 0) {
  console.log('\n⚠️ 정보보안 관련 기사가 없습니다.');
  return [];
}

// ============================================================
// 7. 정렬 (점수 내림차순 → 날짜 최신순)
// ============================================================
const sortedArticles = filteredArticles.sort((a, b) => {
  if (b.score !== a.score) return b.score - a.score;
  return b.pubDate - a.pubDate;
});

// ============================================================
// 8. 중복 제거 및 TOP 5 선정 (링크 + 제목 기준)
// ============================================================
const uniqueTop5 = [];
const seenLinks = new Set();
const seenTitles = new Set();

for (const item of sortedArticles) {
  const link = item.article.json.link || item.article.json.guid || item.article.json.url || '';
  const titleKey = (item.title || '').toLowerCase();

  const isDupByLink = !!link && seenLinks.has(link);
  const isDupByTitle = !!titleKey && seenTitles.has(titleKey);

  if (!isDupByLink && !isDupByTitle) {
    uniqueTop5.push(item);
    if (link) seenLinks.add(link);
    if (titleKey) seenTitles.add(titleKey);
  }

  if (uniqueTop5.length >= 5) break;
}

const topArticles = uniqueTop5.map(item => item.article);
const articleUrls = topArticles.map(art =>
  art.json.link || art.json.guid || art.json.url || 'https://www.boannews.com'
);

console.log('\n🏆 선택된 TOP 5 기사:');
uniqueTop5.forEach((item, i) => {
  console.log(`\n${i + 1}. [${item.score}점] ${item.title || item.article.json.title}`);
  console.log(`   📅 ${item.pubDate.toLocaleString('ko-KR')}`);
  console.log(`   🔑 ${item.keywords.slice(0, 3).join(', ')}`);
});
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// ============================================================
// 9. LLM 입력 데이터 구성 (제목-only 금지)
// ============================================================
const groundedArticles = uniqueTop5.map((item, i) => ({
  id: i + 1,
  title: item.title || `제목없음-${i + 1}`,
  url: item.article.json.link || item.article.json.guid || item.article.json.url || '',
  published_at: isNaN(item.pubDate.getTime()) ? null : item.pubDate.toISOString(),
  source_text: item.sourceText
}));

// ============================================================
// 10. 프롬프트 (환각 억제: 원문 근거 강제)
// ============================================================
const systemPrompt = `역할: 당신은 정보보안 뉴스 요약기다.

핵심 원칙:
1) 반드시 입력으로 주어진 source_text 안에서만 작성한다.
2) source_text에 없는 정보는 절대 쓰지 않는다.
3) 불확실하거나 근거가 없으면 "정보부족"이라고 쓴다.
4) 기사별 summary_bullets에는 추론/예측/산업 연결을 금지한다.
5) monthly_insights에서는 5개 기사 공통 패턴을 근거로 의료 환경 관점의 주의사항을 제한적으로 추론할 수 있다.
6) monthly_insights는 환자정보 보호, 진료 연속성, 의료기기/협력사 보안, 계정·접근통제 관점 중 최소 2개를 반드시 포함한다.
7) 각 문장은 한국어 평서문으로 작성한다.
8) 출력은 지정된 JSON 스키마만 따른다.`;

const userPrompt = `아래 5개 기사 데이터만 사용해 요약하라.
반드시 각 기사에 id와 title을 포함하라.
title은 입력 기사 JSON의 title 문자열을 한 글자도 바꾸지 말고 그대로 복사하라.
각 기사마다 summary_bullets는 정확히 3개로 작성하라.
각 bullet은 source_text의 사실을 재서술하고, 원문 근거 구절을 evidence_quotes에 짧게 넣어라.
근거를 찾지 못하면 해당 bullet은 "정보부족"으로 작성하고 evidence_quotes는 빈 배열로 둬라.
마지막에 monthly_insights는 정확히 3개 문장으로 작성하라.
monthly_insights는 의료 환경에서 실제 운영 시 주의해야 할 행동 중심 문장으로 작성하라.
monthly_insights에는 특정 기관명을 직접 쓰지 마라.
monthly_insights는 특정 고정 주어 표현으로 시작하지 마라.

입력 기사 JSON:
${JSON.stringify(groundedArticles, null, 2)}`;

// Structured output schema (Context7 근거: strict + additionalProperties:false)
const summarySchema = {
  type: 'json_schema',
  json_schema: {
    name: 'security_news_grounded_summary',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['articles', 'monthly_insights'],
      properties: {
        articles: {
          type: 'array',
          minItems: groundedArticles.length,
          maxItems: groundedArticles.length,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'title', 'summary_bullets', 'evidence_quotes'],
            properties: {
              id: { type: 'integer' },
              title: { type: 'string' },
              summary_bullets: {
                type: 'array',
                minItems: 3,
                maxItems: 3,
                items: { type: 'string' }
              },
              evidence_quotes: {
                type: 'array',
                minItems: 3,
                maxItems: 3,
                items: {
                  type: 'array',
                  items: { type: 'string' }
                }
              }
            }
          }
        },
        monthly_insights: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'string' }
        }
      }
    }
  }
};

const payload = {
  model: 'exaone',
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ],
  temperature: 0,
  top_p: 0.1,
  max_tokens: 1400,
  article_urls: articleUrls,
  article_titles: groundedArticles.map((a) => a.title),
  article_title_map: Object.fromEntries(groundedArticles.map((a) => [String(a.id), a.title])),
  metadata: {
    total_articles: rssArticles.length,
    filtered_count: filteredArticles.length,
    excluded_count: rssArticles.length - filteredArticles.length,
    top5_scores: uniqueTop5.map(item => item.score),
    grounded_input_chars: groundedArticles.map(a => a.source_text.length),
    generated_at: new Date().toISOString(),
    version: '5.2-grounded-json'
  }
};

if (USE_JSON_SCHEMA) {
  payload.response_format = summarySchema;
}

return [{ json: payload }];
