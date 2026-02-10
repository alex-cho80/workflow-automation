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

function stripCodeFence(value) {
  return String(value || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

function safeJsonParse(value) {
  if (typeof value !== 'string') return null;
  const stripped = stripCodeFence(value);
  if (!stripped) return null;

  try {
    return JSON.parse(stripped);
  } catch (_) {
    return null;
  }
}

function tryParseJsonFragments(value) {
  if (typeof value !== 'string') return null;
  const text = stripCodeFence(value);
  if (!text) return null;

  const direct = safeJsonParse(text);
  if (direct) return direct;

  // 문자열 내부 JSON 블록을 브레이스 매칭으로 추출
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;

    let depth = 0;
    let inString = false;
    let escape = false;

    for (let j = i; j < text.length; j++) {
      const ch = text[j];

      if (inString) {
        if (escape) {
          escape = false;
        } else if (ch === '\\') {
          escape = true;
        } else if (ch === '"') {
          inString = false;
        }
      } else {
        if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            const candidate = text.slice(i, j + 1);
            const parsed = safeJsonParse(candidate);
            if (parsed) return parsed;
            break;
          }
        }
      }
    }
  }

  return null;
}

function deepFindStructuredObject(node, depth = 0, maxDepth = 10) {
  if (!node || depth > maxDepth) return null;

  if (typeof node === 'object' && !Array.isArray(node)) {
    if (Array.isArray(node.articles)) {
      return node;
    }

    for (const key of Object.keys(node)) {
      const found = deepFindStructuredObject(node[key], depth + 1, maxDepth);
      if (found) return found;
    }
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = deepFindStructuredObject(item, depth + 1, maxDepth);
      if (found) return found;
    }
  }

  return null;
}

function collectStringCandidates(node, out = [], depth = 0, maxDepth = 10) {
  if (depth > maxDepth || node == null) return out;

  if (typeof node === 'string') {
    const t = node.trim();
    if (t) out.push(t);
    return out;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectStringCandidates(item, out, depth + 1, maxDepth);
    }
    return out;
  }

  if (typeof node === 'object') {
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (typeof value === 'string') {
        const t = value.trim();
        if (t) out.push(t);
      } else {
        collectStringCandidates(value, out, depth + 1, maxDepth);
      }
    }
  }

  return out;
}

function extractTextFromKnownShapes(response) {
  const texts = [];

  const message = response?.choices?.[0]?.message;
  if (message) {
    if (typeof message.content === 'string') {
      texts.push(message.content);
    }
    if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (typeof part === 'string') texts.push(part);
        if (part && typeof part.text === 'string') texts.push(part.text);
        if (part && typeof part.content === 'string') texts.push(part.content);
      }
    }
  }

  // Responses API: output[].content[].text
  if (Array.isArray(response?.output)) {
    for (const item of response.output) {
      if (typeof item?.output_text === 'string') {
        texts.push(item.output_text);
      }
      if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string') texts.push(c.text);
        }
      }
    }
  }

  if (typeof response?.output_text === 'string') texts.push(response.output_text);
  if (typeof response?.response === 'string') texts.push(response.response);
  if (typeof response?.text === 'string') texts.push(response.text);
  if (typeof response?.result === 'string') texts.push(response.result);

  return texts.filter(Boolean);
}

function normalizeStructuredShape(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;

  // 모델이 루트 배열로 반환하는 케이스 지원
  if (Array.isArray(candidate)) {
    candidate = { articles: candidate };
  }

  // 래핑된 형태 지원
  if (!Array.isArray(candidate.articles) && Array.isArray(candidate.data)) {
    candidate = { ...candidate, articles: candidate.data };
  }

  // articles 구조가 문자열일 경우 재시도
  if (typeof candidate.articles === 'string') {
    const reparsed = tryParseJsonFragments(candidate.articles);
    if (reparsed && Array.isArray(reparsed.articles)) {
      return normalizeStructuredShape(reparsed);
    }
  }

  if (!Array.isArray(candidate.articles)) return null;

  let insights = [];
  if (Array.isArray(candidate.monthly_insights)) {
    insights = candidate.monthly_insights;
  } else if (Array.isArray(candidate.insights)) {
    insights = candidate.insights;
  } else if (typeof candidate.monthly_insights === 'string') {
    insights = candidate.monthly_insights
      .split('\n')
      .map(v => v.replace(/^[-•]\s*/, '').trim())
      .filter(Boolean);
  }

  const articles = candidate.articles.map((a, idx) => {
    const title = String(a?.title || a?.article_title || `기사 ${idx + 1}`).trim();

    let bullets = [];
    if (Array.isArray(a?.summary_bullets)) {
      bullets = a.summary_bullets;
    } else if (Array.isArray(a?.bullets)) {
      bullets = a.bullets;
    } else if (typeof a?.summary === 'string') {
      bullets = a.summary.split(/\n|•|-/).map(s => s.trim()).filter(Boolean);
    }

    const normalizedBullets = bullets
      .map((v) => {
        if (typeof v === 'string') return v;
        if (v && typeof v === 'object') {
          if (typeof v.text === 'string') return v.text;
          if (typeof v.summary === 'string') return v.summary;
          if (typeof v.bullet === 'string') return v.bullet;
        }
        return '';
      })
      .map(v => String(v || '').trim())
      .filter(Boolean);

    return {
      id: Number(a?.id || idx + 1),
      title,
      summary_bullets: normalizedBullets
    };
  });

  return {
    articles,
    monthly_insights: insights.map(v => String(v || '').trim()).filter(Boolean)
  };
}

function normalizeFromParsedValue(parsed) {
  if (typeof parsed === 'string') {
    const reparsed = tryParseJsonFragments(parsed);
    return normalizeStructuredShape(reparsed);
  }
  return normalizeStructuredShape(parsed);
}

function getStructuredPayload(response) {
  // 1) 객체 내 직접 탐색
  const direct = deepFindStructuredObject(response);
  const normalizedDirect = normalizeStructuredShape(direct);
  if (normalizedDirect) return normalizedDirect;

  // 2) SDK parse 경로
  const parsedMessage = response?.choices?.[0]?.message?.parsed;
  const normalizedParsedMessage = normalizeStructuredShape(parsedMessage);
  if (normalizedParsedMessage) return normalizedParsedMessage;

  // 3) 알려진 텍스트 필드에서 JSON 파싱
  const knownTexts = extractTextFromKnownShapes(response);
  for (const text of knownTexts) {
    const parsed = tryParseJsonFragments(text);
    const normalized = normalizeFromParsedValue(parsed);
    if (normalized) return normalized;
  }

  // 4) 전체 객체에서 문자열 수집 후 JSON 파싱
  const allStrings = collectStringCandidates(response, []);
  for (const text of allStrings) {
    const parsed = tryParseJsonFragments(text);
    const normalized = normalizeFromParsedValue(parsed);
    if (normalized) return normalized;
  }

  return null;
}

function getBestPlainText(response) {
  const candidates = [];
  candidates.push(...extractTextFromKnownShapes(response));
  candidates.push(...collectStringCandidates(response, []));

  const unique = [...new Set(candidates.map(v => String(v || '').trim()).filter(Boolean))];
  unique.sort((a, b) => b.length - a.length);
  return unique[0] || '';
}

function getArticleUrls() {
  const nodeNames = ['extract_news', '1.extract_news_prd', 'extract_news_prd', '1.extract_news_prd_v5_2_grounded'];

  for (const nodeName of nodeNames) {
    try {
      const data = $(nodeName).first().json;
      if (data && Array.isArray(data.article_urls) && data.article_urls.length > 0) {
        console.log(`URLs 발견 (${nodeName}):`, JSON.stringify(data.article_urls));
        return data.article_urls;
      }
    } catch (_) {
      // ignore and continue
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

function getArticleTitles() {
  const nodeNames = ['extract_news', '1.extract_news_prd', 'extract_news_prd', '1.extract_news_prd_v5_2_grounded'];

  for (const nodeName of nodeNames) {
    try {
      const data = $(nodeName).first().json;

      if (Array.isArray(data?.article_titles) && data.article_titles.length > 0) {
        return data.article_titles.map(v => String(v || '').trim()).filter(Boolean);
      }

      if (data?.article_title_map && typeof data.article_title_map === 'object') {
        const entries = Object.entries(data.article_title_map)
          .map(([k, v]) => [Number(k), String(v || '').trim()])
          .filter(([k, v]) => Number.isInteger(k) && k > 0 && v.length > 0)
          .sort((a, b) => a[0] - b[0]);
        if (entries.length > 0) {
          return entries.map(([, v]) => v);
        }
      }

      const userPrompt = data?.messages?.find((m) => m?.role === 'user')?.content || '';
      if (typeof userPrompt === 'string' && userPrompt.length > 0) {
        // v5.2 포맷: "입력 기사 JSON:" 아래 배열에서 제목 추출
        const jsonMarker = '입력 기사 JSON:';
        const markerIndex = userPrompt.indexOf(jsonMarker);
        if (markerIndex >= 0) {
          const jsonPart = userPrompt.slice(markerIndex + jsonMarker.length).trim();
          const parsedJson = tryParseJsonFragments(jsonPart);
          if (Array.isArray(parsedJson)) {
            const titlesFromJson = parsedJson
              .map((item) => String(item?.title || '').trim())
              .filter(Boolean);
            if (titlesFromJson.length > 0) return titlesFromJson;
          }
        }

        const lines = userPrompt.split('\n');
        const parsed = [];
        for (const raw of lines) {
          const line = String(raw || '').trim();
          if (!line) continue;
          if (/^출력 형식/.test(line) || /^📌/.test(line)) break;
          const m = line.match(/^\d+[.)]\s*(.+)$/);
          if (m && m[1]) parsed.push(m[1].trim());
        }
        if (parsed.length > 0) return parsed.slice(0, 10);
      }
    } catch (_) {
      // ignore and continue
    }
  }

  return [];
}

const articleTitles = getArticleTitles();
const articleTitleMap = Object.fromEntries(articleTitles.map((t, i) => [String(i + 1), t]));

function buildFallbackInsightsFromArticles(articles) {
  const bulletTexts = (articles || [])
    .flatMap((a) => Array.isArray(a?.summary_bullets) ? a.summary_bullets : [])
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  if (bulletTexts.length === 0) return [];

  const fullText = bulletTexts.join(' ').toLowerCase();
  const themes = [
    { label: '환자정보·개인정보 보호', keys: ['개인정보', '유출', 'leak', 'breach', '민감정보'] },
    { label: '진료서비스 연속성', keys: ['공격', '해킹', '침해', 'ddos', '디도스', '랜섬웨어', '악성코드'] },
    { label: '취약점·패치 관리', keys: ['취약점', 'cve', '패치', '업데이트'] },
    { label: '사고 대응체계·보고', keys: ['대응', '조치', '통보', '개편', '본부', '강화'] },
    { label: '계정·접근통제 강화', keys: ['계정', '자격증명', 'credential', '인증'] },
    { label: '협력사·공급망 보안', keys: ['공급망', '협력사', '외주', 'third party', 'supply'] }
  ];

  const ranked = themes
    .map((t) => ({
      label: t.label,
      score: t.keys.reduce((acc, k) => acc + (fullText.includes(k) ? 1 : 0), 0)
    }))
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score);

  const topThemes = ranked.slice(0, 3).map((r) => r.label);
  const insights = [];

  if (topThemes.length > 0) {
    insights.push(`${topThemes.join(', ')} 이슈가 반복된 점을 반영해 동일 유형 시스템의 점검 주기를 단축해야 한다.`);
  }

  insights.push('진료 중단으로 이어질 수 있는 공격 시나리오를 기준으로 비상운영 절차와 복구 우선순위를 사전에 점검해야 한다.');
  insights.push('환자정보 접근 계정과 외부 연계 계정을 분리 관리하고, 이상 로그인과 권한 오남용 모니터링을 상시 강화해야 한다.');

  return insights.slice(0, 3);
}

function isMedicalContextInsight(insight) {
  const t = String(insight || '').toLowerCase();
  const medicalKeywords = ['의료', '환자', '진료', '처방', '의무기록', 'emr', 'pacs', '검사', '원무'];
  return medicalKeywords.some((k) => t.includes(k));
}

function buildMedicalInsights(modelInsights, articles) {
  const base = Array.isArray(modelInsights)
    ? modelInsights.map((v) => String(v || '').trim()).filter(Boolean)
    : [];

  const sanitizedBase = base.map((line) =>
    line
      .replace(/의료서비스\s*운영\s*조직은\s*/g, '')
      .replace(/의료서비스\s*운영\s*조직이\s*/g, '')
      .trim()
  );

  const medicalCount = sanitizedBase.filter(isMedicalContextInsight).length;
  if (sanitizedBase.length >= 3 && medicalCount >= 2) {
    return sanitizedBase.slice(0, 3);
  }

  return buildFallbackInsightsFromArticles(articles);
}

let html = '<div style="font-family: Malgun Gothic, sans-serif; color: #333;">';
html += '<h2 style="color:#007cba; font-size:16pt; font-weight:bold;">📢 ' + year + '년 ' + month + '월 보안 뉴스 TOP 5</h2>';
html += '<p style="font-size:10pt; margin-top:15px;">안녕하세요, 기획개발팀입니다. 이번 달 주요 보안 이슈를 전달드립니다.</p>';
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

if (structured && Array.isArray(structured.articles) && structured.articles.length > 0) {
  for (let i = 0; i < structured.articles.length; i++) {
    const article = structured.articles[i] || {};
    const articleId = Number(article.id);
    const mappedTitle = Number.isInteger(articleId) && articleId > 0
      ? (articleTitleMap[String(articleId)] || articleTitles[articleId - 1] || '')
      : '';
    const modelTitle = String(article.title || '').trim();
    const genericTitle = /^(기사\s*\d+|article\s*\d+)$/i.test(modelTitle);
    const title = (!genericTitle && modelTitle) || mappedTitle || articleTitles[i] || `기사 ${i + 1}`;
    const bullets = Array.isArray(article.summary_bullets) ? article.summary_bullets : [];
    const url = articleUrls[i] || 'https://www.dailysecu.com';

    html += renderArticleCard(i + 1, title, bullets, url);
    renderedArticleCount += 1;
  }
  const insightItems = buildMedicalInsights(structured.monthly_insights, structured.articles);
  html += renderInsights(insightItems);
} else {
  const aiText = getBestPlainText(aiResponse).replace(/\*\*/g, '');
  const lines = aiText.split('\n');

  let newsCount = 0;
  let currentTitle = '';
  let currentSummary = '';
  let inInsight = false;
  const insightItems = [];
  const parsedArticles = [];

  function flushArticle() {
    if (!currentTitle) return;

    const bullets = currentSummary
      .split(/\n|•|\s-\s|\r\n/)
      .map(s => s.trim())
      .filter(Boolean);

    const url = articleUrls[newsCount - 1] || 'https://www.dailysecu.com';
    html += renderArticleCard(newsCount, currentTitle, bullets, url);
    renderedArticleCount += 1;
    parsedArticles.push({ summary_bullets: bullets });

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

    if (/^(\d+[.)]\s*|기사\s*\d+\s*[:.]\s*)/.test(line)) {
      flushArticle();
      newsCount += 1;
      currentTitle = line.replace(/^(\d+[.)]\s*|기사\s*\d+\s*[:.]\s*)/, '').trim();
      continue;
    }

    if (line.includes('🔗') || line.includes('기사보기') || /^https?:\/\//.test(line)) {
      continue;
    }

    currentSummary += line + ' ';
  }

  flushArticle();
  html += renderInsights(buildMedicalInsights(insightItems, parsedArticles));
}

if (renderedArticleCount === 0) {
  html += '<div style="margin:25px 0; padding:20px; background:#fff3cd; border-left:4px solid #f39c12; border-radius:4px;">';
  html += '<strong style="font-size:11pt; color:#856404;">기사 제목/요약을 파싱하지 못했습니다.</strong>';
  html += '<p style="font-size:10pt; color:#856404; margin-top:8px;">raw 응답 키 구조를 확인해 파서를 맞춰야 합니다.</p>';
  html += '</div>';
  const preview = JSON.stringify(aiResponse);
  console.log('⚠️ newsletter_form_v3 parse-failed renderedArticleCount=0');
  console.log('⚠️ newsletter_form_v3 raw keys:', Object.keys(aiResponse || {}).join(', '));
  console.log('⚠️ newsletter_form_v3 raw preview:', preview.slice(0, 1500));
} else {
  console.log('✅ newsletter_form_v3 renderedArticleCount=', renderedArticleCount);
  console.log('ℹ️ newsletter_form_v3 articleTitlesCount=', articleTitles.length);
}

html += '<hr style="border:2px solid #007cba; margin:20px 0;">';
html += '<p style="color:#7f8c8d; font-size:9pt;">기획개발팀 | itplan@smlab.co.kr</p>';
html += '</div>';

const subject = '[보안뉴스] ' + month + '월 정보보안 뉴스레터';

return [{ json: { subject, html } }];
