/**
 * 進入點。前端頁面已搬到 GitHub Pages（見 hr-pmis-web），這裡只提供 API。
 * 前端以 POST（Content-Type: text/plain）送出 JSON {action, args}，回傳 JSON {ok, result|error}。
 * 所有權限判斷都在後端的各動作內完成，這裡只負責分派與回傳。
 */
function doGet() {
  // 健康檢查：瀏覽器直接開 /exec 時看到這段即代表部署成功
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'hr-pmis' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let out;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = { ok: true, result: api(body.action, body.args) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function api(action, args) {
  args = args || {};
  // 每次呼叫都先驗證 Google 登入憑證，之後的權限判斷都以這個 email 為準
  AUTH_EMAIL_ = verifyIdToken_(args.idToken);
  switch (action) {
    case 'whoami':
      return { email: currentEmail_(), role: roleOf_(currentEmail_()) };
    case 'unlockSecond':
      return unlockSecond_(args.pw);
    case 'onboardConfirm':
      return onboardConfirm(args.id, args.co, args.hireDate);
    case 'compSign':
      return compSign(args.id, args.attachmentId);
    case 'eventSubmit':
      return eventSubmit(args.type, args.emp, args.facts, args.leaveExcluded);
    case 'eventDecide':
      return eventDecide(args.id, args.act);
    case 'offboardRequest':
      return offboardRequest(args.emp, args.type, args.date);
    case 'offboardUpdate':
      return offboardUpdate(args.id, args.itemName, args.ret, args.supervisorOk);
    case 'offboardClose':
      return offboardClose(args.id);
    case 'dashboard':
      return dashboard();
    case 'onboardClose':
      return onboardClose(args.id);
    case 'verifyAudit':
      requirePerm_('audit_read');
      return verifyAudit_();
    default:
      throw new Error('未知動作：' + action);
  }
}
