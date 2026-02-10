const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;

const httpResponse = $input.first();
if (!httpResponse || !httpResponse.json) {
  throw new Error('HTTP Request 응답 없음');
}

const aiResponse = httpResponse.json;
let aiText = '';
if (aiResponse.choices && aiResponse.choices[0] && aiResponse.choices[0].message) {
  aiText = aiResponse.choices[0].message.content;
} else {
  aiText = JSON.stringify(aiResponse);
}

aiText = aiText.replace(/\*\*/g, '');

let articleUrls = [];
try {
  const extractData = $("extract_news").first().json;
  articleUrls = extractData.article_urls || [];
  console.log('URLs 발견:', JSON.stringify(articleUrls));
} catch (e) {
  console.log('오류:', e.message);
  articleUrls = [
    'https://news.google.com/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtdHZHZ0pMVWlnQVAB?hl=ko&gl=KR&ceid=KR%3Ako',
    'https://www.newswire.co.kr',
    'https://www.dailysecu.com',
    'https://www.etnews.com',
    'https://www.krcert.or.kr'
  ];
}

let html = '<div style="font-family: Malgun Gothic, sans-serif; color: #333;">';
html += '<h2 style="color:#007cba; font-size:16pt; font-weight:bold;">📢 ' + year + '년 ' + month + '월 보안 뉴스 TOP 5</h2>';

html += '<p style="font-size:10pt; margin-top:15px;">안녕하세요, 기획개발팀입니다. 이번 달 주요 보안 이슈를 전달드립니다.</p>';

html += '<div style="background:#fffbea; border-left:4px solid #f39c12; padding:15px; margin:15px 0; border-radius:5px;">';
html += '<p style="margin:0; font-size:9.5pt; line-height:1.7; color:#555;">';
html += '<strong style="color:#e67e22;">📌 안내사항</strong><br><br>';
html += '정보보안 관련 뉴스레터를 <strong>매월 정기적으로</strong> 발송드리고 있습니다.<br><br>';
html += '본 뉴스레터는 <strong style="color:#e67e22;">AI 기반으로 선별·구성</strong>된 자료로,<br>';
html += '일부 내용은 해석상 한계가 있을 수 있습니다.<br><br>';
html += '보다 정확하고 신뢰도 높은 정보 제공을 위해 지속적으로 지속적으로 개선해 나가겠습니다.<br>';
html += '<strong>많은 관심과 협조 부탁드립니다.</strong>';
html += '</p>';
html += '</div>';

html += '<hr style="border:2px solid #007cba; margin:20px 0;">';

const lines = aiText.split('\n');
let newsCount = 0;
let currentTitle = '';
let currentSummary = '';
let isInsightSection = false;
let insightContent = '';

for (let i = 0; i < lines.length; i++) {
  let line = lines[i].trim();
  if (!line) continue;
  
  // 시사점 섹션 감지
  if (line.includes('📌') || line.toLowerCase().includes('시사점')) {
    // 이전 기사 저장
    if (currentTitle) {
      const url = articleUrls[newsCount - 1] || 'https://www.dailysecu.com';
      // ✅ 핵심 수정: • 기준으로 분리 → <ul><li> 변환
      let bullets = currentSummary
        .split('•')                    // • 기준으로 분리
        .map(s => s.trim())            // 공백 제거
        .filter(s => s.length > 0);    // 빈 항목 제거
      
      html += '<div style="margin:25px 0; padding:20px; background:#f9f9f9; border-left:4px solid #007cba; border-radius:4px;">';
      html += '<strong style="font-size:12pt; color:#2c3e50; display:block; margin-bottom:10px;">' + newsCount + '. ' + currentTitle + '</strong>';
      
      if (bullets.length > 0) {
        html += '<ul style="margin:0 0 10px 0; padding:0 0 0 20px; line-height:1.8;">';
        for (let k = 0; k < bullets.length; k++) {
          html += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + bullets[k] + '</li>';
        }
        html += '</ul>';
      }
      
      html += '<a href="' + url + '" target="_blank" style="color:#007cba; font-size:10pt; text-decoration:none;">🔗 기사보기</a>';
      html += '</div>';
      
      currentTitle = '';
      currentSummary = '';
    }
    
    isInsightSection = true;
    continue;
  }
  
  // 시사점 섹션 처리
  if (isInsightSection) {
    if (line.startsWith('-') || line.startsWith('•')) {
      insightContent += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + line.replace(/^[-•]\s*/, '') + '</li>';
    }
    continue;
  }
  
  // 기사 번호로 시작하는 라인
  if (/^\d+\./.test(line)) {
    // 이전 기사 저장
    if (currentTitle) {
      const url = articleUrls[newsCount - 1] || 'https://www.dailysecu.com';
      // ✅ 핵심 수정: • 기준으로 분리 → <ul><li> 변환
      let bullets = currentSummary
        .split('•')
        .map(s => s.trim())
        .filter(s => s.length > 0);
      
      html += '<div style="margin:25px 0; padding:20px; background:#f9f9f9; border-left:4px solid #007cba; border-radius:4px;">';
      html += '<strong style="font-size:12pt; color:#2c3e50; display:block; margin-bottom:10px;">' + newsCount + '. ' + currentTitle + '</strong>';
      
      if (bullets.length > 0) {
        html += '<ul style="margin:0 0 10px 0; padding:0 0 0 20px; line-height:1.8;">';
        for (let k = 0; k < bullets.length; k++) {
          html += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + bullets[k] + '</li>';
        }
        html += '</ul>';
      }
      
      html += '<a href="' + url + '" target="_blank" style="color:#007cba; font-size:10pt; text-decoration:none;">🔗 기사보기</a>';
      html += '</div>';
      
      currentSummary = '';
    }
    
    newsCount++;
    currentTitle = line.replace(/^\d+\.\s*/, '').replace(/\*\*/g, '');
  } else if (line.includes('🔗') || line.includes('보기')) {
    continue;
  } else {
    currentSummary += line + ' ';
  }
}

// 마지막 기사 출력
if (currentTitle) {
  const url = articleUrls[newsCount - 1] || 'https://www.dailysecu.com';
  // ✅ 핵심 수정: • 기준으로 분리 → <ul><li> 변환
  let bullets = currentSummary
    .split('•')
    .map(s => s.trim())
    .filter(s => s.length > 0);
  
  html += '<div style="margin:25px 0; padding:20px; background:#f9f9f9; border-left:4px solid #007cba; border-radius:4px;">';
  html += '<strong style="font-size:12pt; color:#2c3e50; display:block; margin-bottom:10px;">' + newsCount + '. ' + currentTitle + '</strong>';
  
  if (bullets.length > 0) {
    html += '<ul style="margin:0 0 10px 0; padding:0 0 0 20px; line-height:1.8;">';
    for (let k = 0; k < bullets.length; k++) {
      html += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + bullets[k] + '</li>';
    }
    html += '</ul>';
  }
  
  html += '<a href="' + url + '" target="_blank" style="color:#007cba; font-size:10pt; text-decoration:none;">🔗 기사보기</a>';
  html += '</div>';
}

// 시사점 섹션
if (insightContent) {
  html += '<hr style="border:1px solid #007cba; margin:20px 0;">';
  html += '<div style="background:#f0f8ff; border-left:4px solid #007cba; padding:15px; margin:20px 0;">';
  html += '<strong style="font-size:12pt; color:#007cba; display:block; margin-bottom:10px;">📌 이번 달 보안 시사점</strong>';
  html += '<ul style="margin:0; padding:0 0 0 20px; line-height:1.8;">';
  html += insightContent;
  html += '</ul>';
  html += '</div>';
}

html += '<hr style="border:2px solid #007cba; margin:20px 0;">';
html += '<p style="color:#7f8c8d; font-size:9pt;">기획개발팀 | itplan@smlab.co.kr</p>';
html += '</div>';

const subject = '[보안뉴스] ' + month + '월 정보보안 뉴스레터';

return [{ json: { subject: subject, html: html } }];
