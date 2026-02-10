const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;

const httpResponse = $input.first();
if (!httpResponse || !httpResponse.json) {
  throw new Error('HTTP Request 응답 없음');
}

const aiResponse = httpResponse.json;

function escapeHtml(input) {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonParse(value) {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const unfenced = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch (_) {
    return null;
  }
}

function extractMessageText(response) {
  const message = response?.choices?.[0]?.message;

  if (message && typeof message.content === 'string') {
    return message.content;
  }

  if (message && Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        if (part && typeof part.content === 'string') return part.content;
        return '';
      })
      .join('\n');
  }

  if (response && typeof response.output_text === 'string') {
    return response.output_text;
  }

  if (response && typeof response.response === 'string') {
    return response.response;
  }

  return '';
}

function getStructuredPayload(response) {
  const message = response?.choices?.[0]?.message;

  // SDK parse 경로
  if (message && message.parsed && typeof message.parsed === 'object') {
    return message.parsed;
  }

  // chat.completions 응답(message.content = JSON string)
  const messageText = extractMessageText(response);
  const parsed = safeJsonParse(messageText);
  if (parsed && typeof parsed === 'object') {
    return parsed;
  }

  // 게이트웨이에 따라 최상위에 바로 객체가 올 수 있음
  if (response && Array.isArray(response.articles) && Array.isArray(response.monthly_insights)) {
    return response;
  }

  return null;
}

function getArticleUrls() {
  const nodeNames = ['extract_news', '1.extract_news_prd', 'extract_news_prd'];

  for (const nodeName of nodeNames) {
    try {
      const data = $(nodeName).first().json;
      if (data && Array.isArray(data.article_urls) && data.article_urls.length > 0) {
        console.log(`URLs 발견 (${nodeName}):`, JSON.stringify(data.article_urls));
        return data.article_urls;
      }
    } catch (_) {
      // nodeName이 없거나 접근 실패 시 다음 후보 확인
    }
  }

  return [
    'https://news.google.com/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtdHZHZ0pMVWlnQVAB?hl=ko&gl=KR&ceid=KR%3Ako',
    'https://www.newswire.co.kr',
    'https://www.dailysecu.com',
    'https://www.etnews.com',
    'https://www.krcert.or.kr'
  ];
}

const articleUrls = getArticleUrls();

let html = '<div style="font-family: Malgun Gothic, sans-serif; color: #333;">';
html += '<h2 style="color:#007cba; font-size:16pt; font-weight:bold;">📢 ' + year + '년 ' + month + '월 보안 뉴스 TOP 5</h2>';
html += '<p style="font-size:10pt; margin-top:15px;">안녕하세요, 기획개발팀입니다. 이번 달 주요 보안 이슈를 전달드립니다.</p>';

html += '<div style="background:#fffbea; border-left:4px solid #f39c12; padding:15px; margin:15px 0; border-radius:5px;">';
html += '<p style="margin:0; font-size:9.5pt; line-height:1.7; color:#555;">';
html += '<strong style="color:#e67e22;">📌 안내사항</strong><br><br>';
html += '정보보안 관련 뉴스레터를 <strong>매월 정기적으로</strong> 발송드리고 있습니다.<br><br>';
html += '본 뉴스레터는 <strong style="color:#e67e22;">AI 기반으로 선별·구성</strong>된 자료로,<br>';
html += '일부 내용은 해석상 한계가 있을 수 있습니다.<br><br>';
html += '보다 정확하고 신뢰도 높은 정보 제공을 위해 지속적으로 개선해 나가겠습니다.<br>';
html += '<strong>많은 관심과 협조 부탁드립니다.</strong>';
html += '</p>';
html += '</div>';

html += '<hr style="border:2px solid #007cba; margin:20px 0;">';

function renderArticleCard(index, title, bullets, url) {
  const safeTitle = escapeHtml(title || `기사 ${index}`);
  const safeBullets = (bullets || []).map(v => String(v || '').trim()).filter(Boolean);

  let section = '';
  section += '<div style="margin:25px 0; padding:20px; background:#f9f9f9; border-left:4px solid #007cba; border-radius:4px;">';
  section += '<strong style="font-size:12pt; color:#2c3e50; display:block; margin-bottom:10px;">' + index + '. ' + safeTitle + '</strong>';

  if (safeBullets.length > 0) {
    section += '<ul style="margin:0 0 10px 0; padding:0 0 0 20px; line-height:1.8;">';
    for (const bullet of safeBullets) {
      section += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + escapeHtml(bullet) + '</li>';
    }
    section += '</ul>';
  }

  section += '<a href="' + escapeHtml(url || 'https://www.dailysecu.com') + '" target="_blank" style="color:#007cba; font-size:10pt; text-decoration:none;">🔗 기사보기</a>';
  section += '</div>';
  return section;
}

function renderInsights(items) {
  const safeItems = (items || []).map(v => String(v || '').trim()).filter(Boolean);
  if (safeItems.length === 0) return '';

  let section = '';
  section += '<hr style="border:1px solid #007cba; margin:20px 0;">';
  section += '<div style="background:#f0f8ff; border-left:4px solid #007cba; padding:15px; margin:20px 0;">';
  section += '<strong style="font-size:12pt; color:#007cba; display:block; margin-bottom:10px;">📌 이번 달 보안 시사점</strong>';
  section += '<ul style="margin:0; padding:0 0 0 20px; line-height:1.8;">';
  for (const item of safeItems) {
    section += '<li style="font-size:10pt; color:#555; margin-bottom:8px;">' + escapeHtml(item) + '</li>';
  }
  section += '</ul>';
  section += '</div>';
  return section;
}

let renderedArticleCount = 0;
const structured = getStructuredPayload(aiResponse);

if (structured && Array.isArray(structured.articles)) {
  for (let i = 0; i < structured.articles.length; i++) {
    const article = structured.articles[i] || {};
    const title = article.title || `기사 ${i + 1}`;
    const bullets = Array.isArray(article.summary_bullets)
      ? article.summary_bullets
      : [];
    const url = articleUrls[i] || 'https://www.dailysecu.com';

    html += renderArticleCard(i + 1, title, bullets, url);
    renderedArticleCount += 1;
  }

  html += renderInsights(Array.isArray(structured.monthly_insights) ? structured.monthly_insights : []);
} else {
  // 하위호환: 기존 텍스트 포맷
  const aiText = extractMessageText(aiResponse).replace(/\*\*/g, '');
  const lines = aiText.split('\n');

  let newsCount = 0;
  let currentTitle = '';
  let currentSummary = '';
  let inInsight = false;
  const insightItems = [];

  function flushArticle() {
    if (!currentTitle) return;

    const bullets = currentSummary
      .split('•')
      .map(s => s.trim())
      .filter(Boolean);

    const url = articleUrls[newsCount - 1] || 'https://www.dailysecu.com';
    html += renderArticleCard(newsCount, currentTitle, bullets, url);
    renderedArticleCount += 1;

    currentTitle = '';
    currentSummary = '';
  }

  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) continue;

    if (line.includes('📌') || line.toLowerCase().includes('시사점')) {
      flushArticle();
      inInsight = true;
      continue;
    }

    if (inInsight) {
      if (line.startsWith('-') || line.startsWith('•')) {
        insightItems.push(line.replace(/^[-•]\s*/, ''));
      }
      continue;
    }

    if (/^\d+\./.test(line)) {
      flushArticle();
      newsCount += 1;
      currentTitle = line.replace(/^\d+\.\s*/, '').replace(/\*\*/g, '');
      continue;
    }

    if (line.includes('🔗') || line.includes('보기')) {
      continue;
    }

    currentSummary += line + ' ';
  }

  flushArticle();
  html += renderInsights(insightItems);
}

if (renderedArticleCount === 0) {
  html += '<div style="margin:25px 0; padding:20px; background:#fff3cd; border-left:4px solid #f39c12; border-radius:4px;">';
  html += '<strong style="font-size:11pt; color:#856404;">기사 제목/요약을 파싱하지 못했습니다.</strong>';
  html += '<p style="font-size:10pt; color:#856404; margin-top:8px;">LLM 응답 포맷(특히 JSON 문자열 여부)을 확인해주세요.</p>';
  html += '</div>';
  console.log('⚠️ newsletter_form: renderedArticleCount=0, raw aiResponse:', JSON.stringify(aiResponse).slice(0, 1200));
}

html += '<hr style="border:2px solid #007cba; margin:20px 0;">';
html += '<p style="color:#7f8c8d; font-size:9pt;">기획개발팀 | itplan@smlab.co.kr</p>';
html += '</div>';

const subject = '[보안뉴스] ' + month + '월 정보보안 뉴스레터';

return [{ json: { subject, html } }];
