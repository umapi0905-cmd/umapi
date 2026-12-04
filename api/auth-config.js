module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({success:false});
  try {
    const url = new URL(process.env.NEON_AUTH_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error();
    return res.status(200).json({authUrl:url.href});
  } catch {
    return res.status(503).json({success:false});
  }
};
