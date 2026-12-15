/**
 * 設定與共用工具。本檔不含任何真實資料或密碼。
 * 試算表 ID、二次密碼雜湊、附件資料夾 ID 放在 Script Properties。
 */
const CFG = {
  SHEETS: {
    ROLES: '權限表',
    EMP: '員工主檔',
    ONB: '入職',
    COMP: '薪資版本',
    EVT: '在職事件',
    OFF: '離職',
    AUDIT: '稽核日誌',
    CERT: '證照',
  },
  // 職等天花板為占位值，正式數字需由王均守提供
  CO: {
    TC: { name: '太綺水電', ceiling: { '職等甲': 60000, '職等乙': 45000 } },
    BJ: { name: '匠人本紀', ceiling: { '職等甲': 55000, '職等乙': 42000 } },
  },
  FORBIDDEN: ['不符預期', '仍有落差', '能力不足', '表現不佳'],
  POINTS: { '嘉獎': 1, '小功': 3, '大功': 9, '申誡': -1, '警告': -3, '小過': -3, '大過': -9 },
  EMPNO_START: 1,          // 員工連號起始值：待確認（前端原型暫用 19）
  UNLOCK_SECONDS: 900,     // 二次密碼解鎖 15 分鐘
  // 每個動作允許的角色。角色由「權限表」工作表決定，不寫死在程式裡。
  PERM: {
    onboard_confirm:  ['人事', '專案經理'],
    comp_sign:        ['人事', '專案經理'],
    comp_read:        ['人事', '專案經理', '發起人'],   // 另需二次密碼
    event_submit:     ['人事', '專案經理', '主管'],
    event_decide:     ['發起人'],
    offboard_request: ['人事', '主管'],
    offboard_close:   ['人事'],
    audit_read:       ['人事', '發起人'],
    list_onboard:     ['人事', '專案經理'],
    list_comp:        ['人事', '專案經理', '發起人'],   // 另需二次密碼已解鎖
    list_event:       ['人事', '專案經理', '主管', '發起人'],
    list_points:      ['人事', '發起人'],              // 點數只給這兩個角色看
    list_off:         ['人事', '主管'],
    list_emp:         ['人事'],                        // 員工主檔、證照、生日
    onboard_close:    ['人事', '專案經理'],
  },
};

function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('未設定 SPREADSHEET_ID（Script Properties）');
  return SpreadsheetApp.openById(id);
}

function bytesToHex_(digest) {
  return digest.map(b => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, '0')).join('');
}

function sha256Hex_(text) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function sha256BytesHex_(bytes) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
}

// 寫入一律經過這裡，避免巢狀鎖死。ScriptLock 不可重入，所以用深度計數。
let LOCK_DEPTH_ = 0;
function withLock_(fn) {
  if (LOCK_DEPTH_ > 0) return fn();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  LOCK_DEPTH_++;
  try { return fn(); }
  finally { LOCK_DEPTH_--; lock.releaseLock(); }
}

// 以表頭名稱讀取工作表，回傳每列物件與其列號（_row）
function rows_(name) {
  const sh = ss_().getSheetByName(name);
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  const rows = values.slice(1).map((r, i) => {
    const obj = { _row: i + 2 };
    headers.forEach((h, j) => { obj[h] = r[j]; });
    return obj;
  });
  return { sh, headers, rows };
}

function setCell_(t, row, header, value) {
  const col = t.headers.indexOf(header) + 1;
  if (col < 1) throw new Error('找不到欄位：' + header);
  t.sh.getRange(row, col).setValue(value);
}

function rocYear_(isoDate) {
  return parseInt(String(isoDate).slice(0, 4), 10) - 1911;
}
