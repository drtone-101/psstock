'use strict';
const { withData, sendError } = require('./_lib');
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    // First visit on an empty database seeds it (mutate=true only when empty is detected inside).
    let out = await withData(false, () => null);
    if (!out.snapshot.location.length) out = await withData(true, () => null);
    res.status(200).json({ snapshot: out.snapshot });
  } catch (e) { sendError(res, e); }
};
