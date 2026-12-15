/**
 * 權限判斷。身分一律由 GAS 後端取得與判定，前端的任何隱藏或停用都不算數。
 * 部署設定：執行身分 = 擁有者（BJ_001），存取權 = 任何人（身分由本檔驗證 Google ID token 決定）。
 */

// 本次呼叫的登入者 email。由 api() 驗證 ID 憑證後設定，每次執行都會重新設定。
let AUTH_EMAIL_ = '';

function currentEmail_() {
  return AUTH_EMAIL_;
}

// 驗證 Google 登入憑證（ID token）：來源必須是本系統的 OAuth 用戶端、帳號已驗證、尚未過期
function verifyIdToken_(token) {
  if (!token) throw new Error('未登入');
  const clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
  if (!clientId) throw new Error('未設定 GOOGLE_CLIENT_ID');
  const res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true }
  );
  if (res.getResponseCode() !== 200) throw new Error('登入憑證無效，請重新登入');
  const info = JSON.parse(res.getContentText());
  if (info.aud !== clientId) throw new Error('登入憑證不是本系統發出');
  if (String(info.email_verified) !== 'true') throw new Error('此 Google 帳號的 email 尚未驗證');
  if (Number(info.exp) * 1000 < Date.now()) throw new Error('登入已過期，請重新登入');
  return String(info.email).toLowerCase();
}

// 權限表欄位：email | role | name | active（checkbox）
function roleOf_(email) {
  if (!email) return null;
  const t = rows_(CFG.SHEETS.ROLES);
  const hit = t.rows.find(r => String(r.email).toLowerCase() === email && (r.active === true || String(r.active).toUpperCase() === 'TRUE'));
  return hit ? hit.role : null;
}

function requirePerm_(action) {
  const email = currentEmail_();
  const role = roleOf_(email);
  const allowed = CFG.PERM[action] || [];
  if (!role || !allowed.includes(role)) {
    appendAudit_('拒絕存取', action + ' by ' + (email || 'unknown'));
    throw new Error('無權限執行：' + action);
  }
  return { email, role };
}

// 二次密碼設定（擁有者在編輯器手動執行一次）
// 注意：函式名稱不可以底線結尾，否則編輯器的執行選單看不到它。
// 使用方式：先在「專案設定 → 指令碼屬性」新增 TEMP_SECOND_PW = 你的密碼，
// 再執行本函式。執行後會刪除 TEMP_SECOND_PW，只保留加鹽雜湊。
function setSecondPassword() {
  const p = PropertiesService.getScriptProperties();
  const pw = p.getProperty('TEMP_SECOND_PW');
  if (!pw) throw new Error('請先在指令碼屬性新增 TEMP_SECOND_PW');
  const salt = Utilities.getUuid();
  p.setProperties({ SEC_SALT: salt, SEC_HASH: sha256Hex_(salt + pw) });
  p.deleteProperty('TEMP_SECOND_PW');
  return 'ok';
}

// 二次密碼解鎖狀態依「每個人的 email」分開記錄
function secKey_(email) {
  return 'SEC_OK:' + (email || currentEmail_());
}

function unlockSecond_(pw) {
  const p = PropertiesService.getScriptProperties();
  const salt = p.getProperty('SEC_SALT');
  const hash = p.getProperty('SEC_HASH');
  if (!salt || !hash) throw new Error('尚未設定二次密碼');
  if (sha256Hex_(salt + String(pw || '')) !== hash) {
    appendAudit_('二次密碼失敗', '');
    throw new Error('二次密碼錯誤');
  }
  CacheService.getUserCache().put(secKey_(), '1', CFG.UNLOCK_SECONDS);
  appendAudit_('二次密碼解鎖', '');
  return true;
}

function requireSecond_() {
  if (!CacheService.getUserCache().get(secKey_())) throw new Error('需先通過二次密碼');
}
