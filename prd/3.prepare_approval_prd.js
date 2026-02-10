const now = new Date();
const subject = $input.first().json.subject;
const htmlContent = $input.first().json.html;

// 안전한 HTML 이스케이프 함수 (XSS 방지)
function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const approvalEmailTemplate = `
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="x-apple-disable-message-reformatting">
  <!--[if mso]>
  <style type="text/css">
    table {border-collapse: collapse;}
    .btn a {padding: 16px 60px !important;}
  </style>
  <![endif]-->
  <style>
    body { 
      font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', Arial, sans-serif; 
      margin: 0; 
      padding: 20px; 
      background: #f5f5f5;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    .container { 
      max-width: 900px; 
      margin: 0 auto; 
      background: white; 
      border-radius: 10px; 
      overflow: hidden; 
      box-shadow: 0 2px 10px rgba(0,0,0,0.1); 
    }
    .header { 
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); 
      color: white; 
      padding: 30px; 
      text-align: center; 
    }
    .header h1 { 
      margin: 0; 
      font-size: 24px; 
    }
    .preview { 
      padding: 30px; 
      border-bottom: 2px dashed #e0e0e0; 
      background: #fafafa; 
    }
    .preview-label { 
      color: #666; 
      font-size: 14px; 
      margin-bottom: 15px; 
      font-weight: bold; 
    }
    .button-container { 
      padding: 40px 20px; 
      text-align: center; 
      background: white; 
    }
    .footer { 
      padding: 20px; 
      background: #f8f9fa; 
      text-align: center; 
      font-size: 12px; 
      color: #6c757d; 
    }
    .info-box { 
      background: #e7f3ff; 
      border-left: 4px solid #007cba; 
      padding: 15px; 
      margin: 20px 30px; 
      font-size: 14px;
    }
    @media only screen and (max-width: 600px) {
      .container { 
        width: 100% !important; 
        border-radius: 0 !important; 
      }
      .button-container { 
        padding: 30px 15px !important; 
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📧 보안 뉴스레터 승인 요청</h1>
      <p style="margin: 10px 0 0 0; opacity: 0.9;">아래 내용을 검토 후 승인해주세요</p>
    </div>
    
    <div class="preview">
      <div class="preview-label">📰 발송될 뉴스레터 미리보기:</div>
      <div style="background: white; padding: 20px; border-radius: 5px; border: 1px solid #e0e0e0; max-height: 500px; overflow-y: auto;">
        ${htmlContent}
      </div>
    </div>
    
    <div class="button-container">
      <p style="color: #495057; margin-bottom: 30px; font-size: 16px; font-weight: 500;">
        내용 확인 후 아래 버튼을 클릭하세요
      </p>
      
      <!-- 승인 버튼 (Outlook 호환) -->
      <table cellpadding="0" cellspacing="0" border="0" align="center" style="margin: 0 auto 20px auto;">
        <tr>
          <td align="center" style="background-color: #28a745; border-radius: 8px; box-shadow: 0 4px 12px rgba(40,167,69,0.3);">
            <!--[if mso]>
            <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="RESUME_URL_PLACEHOLDER?action=approve" style="height:54px;v-text-anchor:middle;width:200px;" arcsize="15%" strokecolor="#28a745" fillcolor="#28a745">
            <w:anchorlock/>
            <center style="color:#ffffff;font-family:sans-serif;font-size:18px;font-weight:bold;">✅ 승인 및 발송</center>
            </v:roundrect>
            <![endif]-->
            <a href="RESUME_URL_PLACEHOLDER?action=approve" target="_blank" rel="noopener" style="display: block; padding: 16px 60px; color: #ffffff; text-decoration: none; font-size: 18px; font-weight: bold; mso-hide: all;">
              ✅ 승인 및 발송
            </a>
          </td>
        </tr>
      </table>
      
      <p style="text-align: center; color: #999; font-size: 14px; margin: 15px 0;">또는</p>
      
      <!-- 거부 버튼 (Outlook 호환) -->
      <table cellpadding="0" cellspacing="0" border="0" align="center" style="margin: 0 auto;">
        <tr>
          <td align="center" style="background-color: #dc3545; border-radius: 8px; box-shadow: 0 4px 12px rgba(220,53,69,0.3);">
            <!--[if mso]>
            <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="RESUME_URL_PLACEHOLDER?action=reject" style="height:54px;v-text-anchor:middle;width:200px;" arcsize="15%" strokecolor="#dc3545" fillcolor="#dc3545">
            <w:anchorlock/>
            <center style="color:#ffffff;font-family:sans-serif;font-size:18px;font-weight:bold;">❌ 발송 거부</center>
            </v:roundrect>
            <![endif]-->
            <a href="RESUME_URL_PLACEHOLDER?action=reject" target="_blank" rel="noopener" style="display: block; padding: 16px 60px; color: #ffffff; text-decoration: none; font-size: 18px; font-weight: bold; mso-hide: all;">
              ❌ 발송 거부
            </a>
          </td>
        </tr>
      </table>
    </div>
    
    <div class="info-box">
      <strong>ℹ️ 안내사항</strong><br>
      • 승인 링크는 <strong>24시간</strong> 동안 유효합니다<br>
      • 클릭 시 즉시 처리되며 되돌릴 수 없습니다<br>
      • 발송 대상: 기획개발팀 전체 (itplan@smlab.co.kr)<br>
      • 24시간 내 미응답 시 자동 취소됩니다
    </div>
    
    <div class="footer">
      <p><strong>요청 시간:</strong> ${now.toLocaleString('ko-KR', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      })}</p>
      <p><strong>제목:</strong> ${escapeHtml(subject)}</p>
      <p style="margin-top: 15px; color: #999; font-size: 11px;">
        이 이메일은 자동으로 생성되었습니다 | 기획개발팀<br>
        본 메일은 발신 전용이므로 회신되지 않습니다
      </p>
    </div>
  </div>
</body>
</html>
`;

return [{
  json: {
    approval_subject: '[승인 필요] ' + subject,
    approval_html: approvalEmailTemplate,
    newsletter_subject: subject,
    newsletter_html: htmlContent,
    requested_at: now.toISOString(),
    requester: 'system'
  }
}];