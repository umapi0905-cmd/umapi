import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({
      success: false,
      message: 'Method not allowed'
    });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);

    const horses = await sql`
      SELECT id, name, former_name, birthday,
             gender, coat_color, personality,
             features, discipline, stable_name
      FROM horses
      ORDER BY name ASC
    `;

    return res.status(200).json({
      success: true,
      horses: horses
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch horses'
    });
  }
}
