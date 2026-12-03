const { neon } = require('@neondatabase/serverless');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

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
