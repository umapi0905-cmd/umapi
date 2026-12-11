const { neon } = require('@neondatabase/serverless');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // The initial connection diagnostic is not needed by demo participants.
  if (process.env.VERCEL_GIT_COMMIT_REF === 'demo') return res.status(404).json({ success: false });

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`SELECT 1`;

    return res.status(200).json({
      success: true,
      message: 'Neon connection successful!'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Database connection failed'
    });
  }
};
