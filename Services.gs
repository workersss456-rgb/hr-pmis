/**
 * 業務動作。每個公開動作都先做權限判斷，寫入時包在鎖內，成功後寫稽核紀錄。
 */

// A｜人事確認入職，配發 [代碼][民國年]-[連號]
function onboardConfirm(id, co, hireDate) {
  requirePerm_('onboard_confirm');
  if (!CFG.CO[co]) throw new Error('事業體代碼錯誤');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(hireDate))) throw new Error('到職日格式應為 YYYY-MM-DD');
  return withLock_(() => {
    const onb = rows_(CFG.SHEETS.ONB);
    const r = onb.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到入職資料');
    if (r['狀態'] !== '待確認') throw new Error('狀態不是待確認');

    const prefix = co + rocYear_(hireDate) + '-';
    const used = onb.rows
      .map(x => String(x['員工編號'] || ''))
      .filter(no => no.startsWith(prefix))
      .map(no => parseInt(no.slice(prefix.length), 10))
      .filter(n => !isNaN(n));
    const seq = used.length ? Math.max(...used) + 1 : CFG.EMPNO_START;
    const empNo = prefix + seq;

    setCell_(onb, r._row, '事業體', co);
    setCell_(onb, r._row, '到職日', hireDate);
    setCell_(onb, r._row, '員工編號', empNo);
    setCell_(onb, r._row, '狀態', '已配號');
    appendAudit_('人事確認入職', id + ' → ' + empNo);
    return empNo;
  });
}

// B｜薪資簽回：附件必須在指定資料夾內，並記下檔案雜湊；超過天花板不可簽回
function compSign(id, attachmentId) {
  requirePerm_('comp_sign');
  requireSecond_();
  const folderId = PropertiesService.getScriptProperties().getProperty('ATTACH_FOLDER_ID');
  if (!folderId) throw new Error('未設定 ATTACH_FOLDER_ID');
  const file = DriveApp.getFileById(attachmentId);            // 找不到會丟錯
  const parents = file.getParents();
  if (!parents.hasNext() || parents.next().getId() !== folderId) {
    throw new Error('附件不在指定的受限資料夾內');
  }
  const sha = sha256BytesHex_(file.getBlob().getBytes());

  return withLock_(() => {
    const t = rows_(CFG.SHEETS.COMP);
    const r = t.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到薪資草案');
    if (!String(r['狀態']).startsWith('草案')) throw new Error('此筆不是草案');
    const ceil = CFG.CO[r['事業體']].ceiling[r['職等']];
    if (Number(r['薪資']) > ceil) throw new Error('超過職等天花板，不可簽回');

    // 同一員工舊的現行版本改為已取代，確保同時只有一筆現行
    t.rows
      .filter(x => x['員工編號'] === r['員工編號'] && x['狀態'] === '現行有效')
      .forEach(x => setCell_(t, x._row, '狀態', '已取代'));
    setCell_(t, r._row, '狀態', '現行有效');
    setCell_(t, r._row, '附件DriveID', attachmentId);
    setCell_(t, r._row, '附件SHA256', sha);
    setCell_(t, r._row, '簽回時間', new Date().toISOString());
    setCell_(t, r._row, '簽回人', currentEmail_());
    appendAudit_('薪資簽回', id + ' ' + r['員工編號'] + ' 附件 ' + attachmentId + ' SHA256 ' + sha);
    return true;
  });
}

// C｜提報在職事件：禁用詞攔截、請假排除勾選必須為真
function eventSubmit(type, emp, facts, leaveExcluded) {
  requirePerm_('event_submit');
  if (!Object.prototype.hasOwnProperty.call(CFG.POINTS, type)) throw new Error('事件類型錯誤');
  if (!emp || !facts) throw new Error('員工與事實必填');
  const bad = CFG.FORBIDDEN.find(w => String(facts).includes(w));
  if (bad) throw new Error('禁用主觀詞「' + bad + '」，請改寫為具體事實');
  if (!leaveExcluded) throw new Error('請勾選已排除依法請假、休假日');
  return withLock_(() => {
    const t = rows_(CFG.SHEETS.EVT);
    const id = 'E' + String(t.rows.length + 1).padStart(4, '0');
    t.sh.appendRow([id, emp, type, facts, CFG.POINTS[type], '待核定', currentEmail_()]);
    appendAudit_('提報事件', id + ' ' + type + ' ' + emp);
    return id;
  });
}

// C｜主管決定：核定 / 轉申訴 / 撤銷
function eventDecide(id, act) {
  requirePerm_('event_decide');
  const map = { approve: '已核定', appeal: '申訴中', revoke: '已撤銷' };
  if (!map[act]) throw new Error('動作錯誤');
  return withLock_(() => {
    const t = rows_(CFG.SHEETS.EVT);
    const r = t.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到事件');
    const st = r['狀態'];
    const ok = act === 'appeal' ? st === '待核定' : (st === '待核定' || st === '申訴中');
    if (!ok) throw new Error('目前狀態「' + st + '」不可執行此動作');
    setCell_(t, r._row, '狀態', map[act]);
    appendAudit_('事件決定', id + ' → ' + map[act]);
    return map[act];
  });
}

// D｜提報離職：物品清單從入職紀錄帶入
function offboardRequest(emp, type, date) {
  requirePerm_('offboard_request');
  if (!emp || !type || !date) throw new Error('員工、類型、生效日必填');
  return withLock_(() => {
    const onb = rows_(CFG.SHEETS.ONB);
    const on = onb.rows.find(x => x['員工編號'] === emp);
    const items = on && on['物品'] ? String(on['物品']).split('、').map(n => ({ n: n, ret: false })) : [];
    const t = rows_(CFG.SHEETS.OFF);
    const id = 'F' + String(t.rows.length + 1).padStart(4, '0');
    t.sh.appendRow([id, emp, type, date, '待確認離職', JSON.stringify(items), false]);
    appendAudit_('提報離職', id + ' ' + emp);
    return id;
  });
}

// D｜更新物品回收與主管交接
function offboardUpdate(id, itemName, ret, supervisorOk) {
  requirePerm_('offboard_request');
  return withLock_(() => {
    const t = rows_(CFG.SHEETS.OFF);
    const r = t.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到離職紀錄');
    if (r['狀態'] !== '待確認離職') throw new Error('此紀錄已結案');
    if (itemName !== undefined) {
      const items = JSON.parse(r['物品清單(JSON)'] || '[]');
      const it = items.find(x => x.n === itemName);
      if (!it) throw new Error('找不到物品');
      it.ret = !!ret;
      setCell_(t, r._row, '物品清單(JSON)', JSON.stringify(items));
    }
    if (supervisorOk !== undefined) setCell_(t, r._row, '主管交接', !!supervisorOk);
    appendAudit_('離職更新', id + ' ' + (itemName || '') + ' ret=' + ret + ' sup=' + supervisorOk);
    return true;
  });
}

// D｜結案：所有物品已回收且主管已交接，才能轉為離職
function offboardClose(id) {
  requirePerm_('offboard_close');
  return withLock_(() => {
    const t = rows_(CFG.SHEETS.OFF);
    const r = t.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到離職紀錄');
    if (r['狀態'] !== '待確認離職') throw new Error('此紀錄已結案');
    const items = JSON.parse(r['物品清單(JSON)'] || '[]');
    if (items.some(x => !x.ret)) throw new Error('仍有未回收物品');
    if (!(r['主管交接'] === true || String(r['主管交接']).toUpperCase() === 'TRUE')) throw new Error('主管尚未確認交接');
    setCell_(t, r._row, '狀態', '離職');
    appendAudit_('離職結案', id + ' ' + r['員工編號']);
    return true;
  });
}

// ---------- 讀取 ----------

// 前端首頁與各模組的資料來源。依角色篩選，沒有權限的區塊不會回傳。
function dashboard() {
  const email = currentEmail_();
  const role = roleOf_(email);
  const out = { email: email, role: role, ceilings: CFG.CO, secOk: false };
  if (!role) return out;
  const can = a => (CFG.PERM[a] || []).includes(role);
  const secOk = !!CacheService.getUserCache().get(secKey_());
  out.secOk = secOk;
  const plain = t => t.rows.map(r => {
    const o = {};
    t.headers.forEach(h => { o[h] = r[h]; });
    return o;
  });
  if (can('list_onboard')) out.onboard = plain(rows_(CFG.SHEETS.ONB));
  if (can('list_comp') && secOk) out.comp = plain(rows_(CFG.SHEETS.COMP));
  if (can('list_event')) {
    const ev = plain(rows_(CFG.SHEETS.EVT));
    out.events = can('list_points') ? ev : ev.map(e => Object.assign({}, e, { '點數': null }));
  }
  if (can('list_off')) out.offs = plain(rows_(CFG.SHEETS.OFF));
  if (can('list_emp')) {
    out.emp = plain(rows_(CFG.SHEETS.EMP));
    out.certs = plain(rows_(CFG.SHEETS.CERT));
  }
  if (can('audit_read')) out.audit = plain(rows_(CFG.SHEETS.AUDIT)).slice(-200);
  return out;
}

// A｜入職結案：物品簽收完成後標記結案
function onboardClose(id) {
  requirePerm_('onboard_close');
  return withLock_(() => {
    const t = rows_(CFG.SHEETS.ONB);
    const r = t.rows.find(x => x.id === id);
    if (!r) throw new Error('找不到入職資料');
    if (r['狀態'] !== '已配號') throw new Error('狀態不是已配號，不能結案');
    setCell_(t, r._row, '狀態', '已結案');
    setCell_(t, r._row, '簽收完成', true);
    appendAudit_('入職結案', id + ' ' + r['員工編號']);
    return true;
  });
}
