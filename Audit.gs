/**
 * 稽核鏈：每列的雜湊 = SHA-256(前一列雜湊 + 本列內容)。
 * 「稽核日誌」工作表的所有欄位必須設為純文字格式（@），避免 Sheets 自動轉型或執行公式。
 * 欄位：序號 | 時間 | 操作人 | 動作 | 內容 | 前一雜湊 | 雜湊
 */

function auditBody_(seq, time, actor, action, detail) {
  return JSON.stringify([seq, time, actor, action, detail]);
}

function appendAudit_(action, detail) {
  withLock_(() => {
    const sh = ss_().getSheetByName(CFG.SHEETS.AUDIT);
    const n = Math.max(sh.getLastRow() - 1, 0);
    const prev = n > 0 ? String(sh.getRange(n + 1, 7).getValue()) : 'GENESIS';
    const seq = n + 1;
    const time = new Date().toISOString();
    const actor = currentEmail_() || 'system';
    const act = String(action);
    const det = String(detail || '');
    const hash = sha256Hex_(prev + auditBody_(seq, time, actor, act, det));
    sh.appendRow([seq, time, actor, act, det, prev, hash]);
  });
}

function verifyAudit_() {
  const values = ss_().getSheetByName(CFG.SHEETS.AUDIT).getDataRange().getValues().slice(1);
  let prev = 'GENESIS';
  for (let i = 0; i < values.length; i++) {
    const [seq, time, actor, action, detail, pv, hash] = values[i];
    const expect = sha256Hex_(prev + auditBody_(Number(seq), String(time), String(actor), String(action), String(detail)));
    if (String(pv) !== prev || Number(seq) !== i + 1 || expect !== String(hash)) {
      return { ok: false, badSeq: i + 1, count: values.length };
    }
    prev = String(hash);
  }
  return { ok: true, count: values.length };
}
