'use strict';
const { withData, sendError } = require('./_lib');
const ALLOWED = new Set(['createDocument', 'updateDraft', 'sendDocument', 'receiveDocument', 'confirmDocument', 'cancelDocument',
  'exportJSON', 'exportCSV', 'importJSON', 'importCSV']);
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body || {};
  if (!ALLOWED.has(body.name)) return res.status(400).json({ error: 'คำสั่งไม่ถูกต้อง' });
  if (!Array.isArray(body.args) || typeof body.user_id !== 'string') return res.status(400).json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' });
  try {
    const out = await withData(true, (svc, store, C) => {
      const user = svc.getUser(body.user_id);
      if (!user) throw new C.AppError('ไม่พบผู้ใช้ กรุณาเลือกผู้ใช้ใหม่');
      return svc[body.name](user, ...body.args);
    });
    res.status(200).json(out);
  } catch (e) { sendError(res, e); }
};
