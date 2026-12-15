/**
 * 試算表結構。擁有者於 Apps Script 編輯器手動執行一次 setupSheets()。
 * 員工主檔不存出生年，只存「月-日」供生日提醒使用。
 */
function setupSheets() {
  const ss = ss_();
  const defs = {
    [CFG.SHEETS.ROLES]: ['email', 'role', 'name', 'active'],
    [CFG.SHEETS.EMP]: ['員工編號', '姓名', '事業體', '到職日', '在職狀態', '生日(MM-DD)'],
    [CFG.SHEETS.ONB]: ['id', '姓名', '事業體', '到職日', '狀態', '員工編號', '物品', '簽收完成'],
    [CFG.SHEETS.COMP]: ['id', '員工編號', '事業體', '職等', '薪資', '狀態', '附件DriveID', '附件SHA256', '簽回時間', '簽回人'],
    [CFG.SHEETS.EVT]: ['id', '員工編號', '類型', '事實', '點數', '狀態', '提報人'],
    [CFG.SHEETS.OFF]: ['id', '員工編號', '離職類型', '生效日', '狀態', '物品清單(JSON)', '主管交接'],
    [CFG.SHEETS.CERT]: ['員工編號', '姓名', '證照名稱', '到期日(YYYY-MM-DD)'],
    [CFG.SHEETS.AUDIT]: ['序號', '時間', '操作人', '動作', '內容', '前一雜湊', '雜湊'],
  };
  Object.keys(defs).forEach(name => {
    const headers = defs[name];
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  });
  // 稽核日誌一律文字格式，防止時間與內容被自動轉型
  const audit = ss.getSheetByName(CFG.SHEETS.AUDIT);
  audit.getRange(1, 1, audit.getMaxRows(), 7).setNumberFormat('@');
  return 'ok';
}
