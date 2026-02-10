// ============================================================
// 정보보안 뉴스 필터링 + 가중치 시스템 (최종 완성 v2.1)
// 작성일: 2026-02-09
// 개선: 키워드 중복 방지, 서술형 강제, 의료 특화, 블렛 줄바꿈
// ============================================================

const rssArticles = $input.all() || [];

if (rssArticles.length === 0) {
  throw new Error('RSS 데이터가 없습니다. RSS 노드 연결을 확인하세요.');
}

// ============================================================
// 1. 키워드 가중치 정의 (한글/영어 통합)
// ============================================================
const keywordWeights = [
  // 최상위 우선순위 (8점) - 긴급 보안 이슈
  ["랜섬웨어", 8], ["랜섬", 8], ["ransom", 8], ["ransomware", 8],
  ["제로데이", 8], ["0-day", 8], ["zero-day", 8], ["zeroday", 8],
  
  // 높은 우선순위 (6-7점) - 중요 보안 사고
  ["유출", 7], ["개인정보", 7], ["leak", 7], ["data breach", 7],
  ["피싱", 6], ["phish", 6], ["phishing", 6],
  ["공급망", 6], ["supply", 6], ["supply chain", 6],
  ["APT", 6], ["apt공격", 6], ["해킹", 6], ["hacking", 6],
  
  // 중간 우선순위 (4-5점) - 일반 보안 이슈
  ["침해", 5], ["사이버 공격", 5], ["cyber attack", 5],
  ["악성코드", 5], ["malware", 5], ["바이러스", 5],
  ["취약점", 4], ["cve", 4], ["vulnerability", 4],
  ["계정", 4], ["자격증명", 4], ["credential", 4],
  ["DDoS", 4], ["디도스", 4],
  
  // 낮은 우선순위 (2-3점) - 보안 관련 일반
  ["사이버", 3], ["보안사고", 3], ["security", 3],
  ["패치", 3], ["업데이트", 3], ["patch", 3],
  ["클라우드", 2], ["cloud", 2],
  ["microsoft", 2], ["google", 2], ["apple", 2]
];

// ============================================================
// 2. 제외 키워드 (금융/투자/암호화폐 뉴스 차단)
// ============================================================
const excludeKeywords = [
  '가격', '시세', '전망', '상승', '하락', '투자',
  '매수', '매도', '거래량', '시가총액', '주식', '증권',
  'ETF', '비트코인', '코인', '순유출', '비중 감축',
  '달러 유출', '알트코인', '이더리움', '리플',
  '날씨', '스포츠', '연예', '배당', '수익률', 
  '포트폴리오', '자산운용', '블록체인 투자', '토큰', 'NFT 가격',
  '날씨', '기온', '강수', '태풍', '폭염', '한파', '축구', '야구', 
  '농구', '배구', '골프', '올림픽', '월드컵', '스포츠', '경기', 
  '선수', '감독', '연예', '가수', '배우', '드라마', '영화', '음악', '예능', '방송',
  '인수합병', 'M&A', '지분 인수', '투자 유치', '상장', 'IPO', '기업공개', '밸류에이션',
  '매출', '영업이익', '순이익', '실적', '분기 실적', '어닝 시즌', '재무제표',
  '채용', '구인', '입사', '퇴사', '이직', '인사발령', '승진', '임원', '사장', 'CEO 교체',
  '부동산', '아파트', '재개발', '분양', '자동차'
];

// ============================================================
// 3. 마케팅/제품 콘텐츠 감지 함수
// ============================================================
function isMarketingContent(article) {
  const title = (article.json.title || '').toLowerCase();
  
  const marketingPatterns = [
    // 제품 출시
    /솔루션\s*(출시|공개|선보|론칭)/,
    /제품\s*(출시|공개|선보|론칭)/,
    /신제품/,
    /스토리지.*출시/,
    /백업.*솔루션.*출시/,
    /(론칭|런칭|launching)/,
    /새로운\s*제품/,
    /출시.*예정/,
    
    // 행사/전시
    /참가.*전시/,
    /개최.*컨퍼런스/,
    /전시회.*참가/,
    /공급\s*개시/,
    /라인업.*확대/,
    
    // 수상/랭킹/순위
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
  
  // 예외: 보안 이슈면 통과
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
// 4. 키워드 점수 계산 함수 (중복 방지 개선)
// ============================================================
function calculateKeywordScore(article) {
  const title = (article.json.title || '').toLowerCase();
  const description = (article.json.description || article.json.content || '').toLowerCase();
  const fullText = title + ' ' + description;
  
  // 1순위: 제외 키워드 체크
  for (const keyword of excludeKeywords) {
    if (fullText.includes(keyword.toLowerCase())) {
      return { score: 0, keywords: ['제외: ' + keyword] };
    }
  }
  
  // 2순위: 마케팅 콘텐츠 체크
  if (isMarketingContent(article)) {
    return { score: 0, keywords: ['제외: 제품홍보'] };
  }
  
  // 3. 보안 키워드 점수 계산 (중복 방지)
  let score = 0;
  let matchedKeywords = [];
  const countedKeywords = new Set(); // 중복 방지
  
  for (const [keyword, weight] of keywordWeights) {
    const k = keyword.toLowerCase();
    
    // 이미 카운팅한 유사 키워드는 건너뛰기
    if (countedKeywords.has(k)) continue;
    
    if (title.includes(k)) {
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
// 5. 전체 기사 점수 계산
// ============================================================
const articlesWithScore = rssArticles.map(art => {
  const result = calculateKeywordScore(art);
  return {
    article: art,
    score: result.score,
    keywords: result.keywords,
    pubDate: new Date(art.json.pubDate || art.json.isoDate || art.json.published || 0)
  };
});

// ============================================================
// 6. 필터링 (점수 > 0인 기사만)
// ============================================================
const filteredArticles = articlesWithScore.filter(item => item.score > 0);

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(`📊 RSS 수집: ${rssArticles.length}개`);
console.log(`✅ 필터링 후: ${filteredArticles.length}개`);
console.log(`❌ 제외됨: ${rssArticles.length - filteredArticles.length}개`);
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// 제외된 기사 샘플 로그
const excluded = articlesWithScore.filter(item => item.score === 0);
if (excluded.length > 0) {
  console.log('\n🚫 제외된 기사 예시 (최대 3개):');
  excluded.slice(0, 3).forEach(item => {
    console.log(`   • ${item.article.json.title}`);
    console.log(`     사유: ${item.keywords.join(', ')}`);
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
// 8. 중복 제거 및 TOP 5 선정
// ============================================================
const uniqueTop5 = [];
const seenLinks = new Set();

for (const item of sortedArticles) {
  const link = item.article.json.link || item.article.json.guid || item.article.json.url || '';
  if (link && !seenLinks.has(link)) {
    uniqueTop5.push(item);
    seenLinks.add(link);
  }
  if (uniqueTop5.length >= 5) break;
}

// ============================================================
// 9. 결과 데이터 준비
// ============================================================
const topArticles = uniqueTop5.map(item => item.article);
const articleUrls = topArticles.map(art => 
  art.json.link || art.json.guid || art.json.url || 'https://www.boannews.com'
);

// ============================================================
// 10. 로그 출력
// ============================================================
console.log('\n🏆 선택된 TOP 5 기사:');
uniqueTop5.forEach((item, i) => {
  console.log(`\n${i+1}. [${item.score}점] ${item.article.json.title}`);
  console.log(`   📅 ${item.pubDate.toLocaleString('ko-KR')}`);
  console.log(`   🔑 ${item.keywords.slice(0, 3).join(', ')}`);
});
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// ============================================================
// 11. LLM 프롬프트 구성 (의료재단 특화 + 서술형 강화)
// ============================================================
const systemPrompt = `당신은 의료재단에서 근무하는 경력 20년차 정보보안 전문가입니다.

필수 규칙:
1. 명사형 종결어미 절대 금지 (예: "~임", "~것", "~됨" 사용 금지)
2. 기사 내용은 스토리텔링 기법을 사용하여 기사별로 5문장 이내로 요약하여 서술
3. 기사 요약과 시사점에 "의료재단" 단어는 넣지 말 것
4. 기사내용 요약은 스토리텔링 기법 사용, 즉 상황, 질문과 문제, 정보 제시, 정리 형태로 문장을 정리할 것
5. 기사 내용을 기준으로 요약할 것
6. 이번달 정보보안 시사점은 5개의 기사를 종합하여 의료재단에 미치는 영향과 주의할점 서술형 3문장으로 작성

**절대 규칙:**
1. 각 bullet은 반드시 독립된 줄에 작성
2. 불릿 시작: "• " (공백 포함)
3. 한 줄에 하나의 bullet 만 할 것
4. 불릿 사이 빈 줄 없음
5. 이번 달 정보보안 시사점 (3줄) 작성


금지 사항 (중요):
1 "### 요약 기사", "### 요약", "기사 요약" 같은 섹션 제목 절대 금지
2 "다음은 요약입니다", "아래와 같이 정리합니다" 같은 서론 절대 금지
3 첫 문장부터 바로 "1. 기사제목"으로 시작할 것
4. 기사 내용 요약은 임의대로 작성하지 말 것`;

const userPrompt = `다음 정보보안 뉴스 TOP 5를 의료재단 관점에서 아래 출력 형식으로 작성해주세요.

${topArticles.map((art, i) => `${i+1}. ${art.json.title}`).join('\n\n')}

출력 형식:
1. 기사제목
• 기사내용 상황 요약
• 기사내용 질문과 문제 요약
• 기사내용 질문과 정보제시 요약
• 기사내용 질문과 정리 요약

2. 기사제목
• 기사내용 상황 요약
• 기사내용 질문과 문제 요약
• 기사내용 질문과 정보제시 요약
• 기사내용 질문과 정리 요약

3. 기사제목
• 기사내용 상황 요약
• 기사내용 질문과 문제 요약
• 기사내용 질문과 정보제시 요약
• 기사내용 질문과 정리 요약

4. 기사제목
• 기사내용 상황 요약
• 기사내용 질문과 문제 요약
• 기사내용 질문과 정보제시 요약
• 기사내용 질문과 정리 요약

5. 기사제목
• 기사내용 상황 요약
• 기사내용 질문과 문제 요약
• 기사내용 질문과 정보제시 요약
• 기사내용 질문과 정리 요약

📌 이번 달 정보보안 시사점 (3줄):
• 시사점 1
• 시사점 2
• 시사점 3`;

// ============================================================
// 12. 최종 결과 반환
// ============================================================
return [{
  json: {
    model: "exaone",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.05,
    max_tokens: 2500,
    article_urls: articleUrls,
    metadata: {
      total_articles: rssArticles.length,
      filtered_count: filteredArticles.length,
      excluded_count: rssArticles.length - filteredArticles.length,
      top5_scores: uniqueTop5.map(item => item.score),
      generated_at: new Date().toISOString(),
      target_organization: "의료재단",
      version: "2.0"
    }
  }
}];