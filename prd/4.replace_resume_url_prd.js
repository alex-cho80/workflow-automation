try {
  const inputData = $input.first().json;
  const approvalHtml = inputData.approval_html;
  
  // $execution.resumeUrl 가져오기
  const resumeUrl = $execution.resumeUrl;
  
  // URL 유효성 검사
  if (!resumeUrl || resumeUrl === '') {
    throw new Error('Resume URL이 생성되지 않았습니다. Wait 노드가 다음에 있는지 확인하세요.');
  }
  
  // PLACEHOLDER를 실제 URL로 치환
  const finalHtml = approvalHtml.replace(/RESUME_URL_PLACEHOLDER/g, resumeUrl);
  
  // 치환 확인
  if (finalHtml.includes('RESUME_URL_PLACEHOLDER')) {
    console.warn('일부 PLACEHOLDER가 치환되지 않았습니다.');
  }
  
  console.log('✅ Resume URL 치환 완료:', resumeUrl);
  
  return [{
    json: {
      approval_subject: inputData.approval_subject,
      approval_html: finalHtml,
      newsletter_subject: inputData.newsletter_subject,
      newsletter_html: inputData.newsletter_html,
      requested_at: inputData.requested_at,
      resume_url: resumeUrl
    }
  }];
  
} catch (error) {
  console.error('❌ Resume URL 치환 오류:', error.message);
  throw error;
}