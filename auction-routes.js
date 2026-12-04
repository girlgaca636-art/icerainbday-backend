const express = require('express');
const { Pool } = require('pg');

const router = express.Router();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false }
});

const ready = (async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auction_state (
      id INTEGER PRIMARY KEY,
      round INTEGER NOT NULL DEFAULT 1,
      lot TEXT NOT NULL DEFAULT 'gold',
      lot_name TEXT NOT NULL DEFAULT 'ЗОЛОТАЯ КОЖА',
      ends_at TIMESTAMPTZ NOT NULL,
      closed BOOLEAN NOT NULL DEFAULT FALSE,
      winner_id TEXT,
      winner_name TEXT,
      winner_amount INTEGER
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS auction_bids (
      id SERIAL PRIMARY KEY,
      round INTEGER NOT NULL,
      client_id TEXT NOT NULL,
      name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    INSERT INTO auction_state (id, round, lot, lot_name, ends_at)
    VALUES (1, 1, 'gold', 'ЗОЛОТАЯ КОЖА', NOW() + INTERVAL '24 hours')
    ON CONFLICT (id) DO NOTHING
  `);
})().catch((err) => console.error('AUCTION INIT ERROR:', err));

async function getState() {
  await ready;

  await pool.query(`
    UPDATE auction_state s
    SET closed = TRUE,
        winner_id = b.client_id,
        winner_name = b.name,
        winner_amount = b.amount
    FROM (
      SELECT client_id, name, amount
      FROM auction_bids
      WHERE round = (SELECT round FROM auction_state WHERE id = 1)
      ORDER BY amount DESC, created_at ASC
      LIMIT 1
    ) b
    WHERE s.id = 1 AND s.closed = FALSE AND s.ends_at <= NOW()
  `);

  const { rows } = await pool.query('SELECT * FROM auction_state WHERE id = 1');
  const row = rows[0];

  const topResult = await pool.query(
    `SELECT client_id, name, amount
     FROM auction_bids
     WHERE round = $1
     ORDER BY amount DESC, created_at ASC
     LIMIT 1`,
    [row.round]
  );

  const top = topResult.rows[0] || null;

  return {
    round: row.round,
    lot: row.lot,
    lot_name: row.lot_name,
    ends_at: new Date(row.ends_at).getTime(),
    closed: row.closed,
    top: top ? { id: top.client_id, name: top.name, amount: top.amount } : null,
    winner: row.winner_id
      ? { id: row.winner_id, name: row.winner_name, amount: row.winner_amount }
      : null
  };
}

router.get('/', async (req, res) => {
  try {
    res.json(await getState());
  } catch (err) {
    console.error('AUCTION GET ERROR:', err);
    res.status(500).json({ error: 'auction_unavailable' });
  }
});

router.post('/bid', async (req, res) => {
  try {
    const state = await getState();

    if (state.closed) {
      return res.status(409).json({ error: 'auction_closed', ...state });
    }

    const amount = Number(req.body && req.body.amount);
    const clientId = String((req.body && req.body.client_id) || '').slice(0, 120);
    const name = String((req.body && req.body.name) || 'Гость').slice(0, 80);

    if (!clientId || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'bad_bid' });
    }

    const min = state.top ? state.top.amount + 10 : 10;
    if (amount < min) {
      return res.status(400).json({ error: 'bid_too_low', min });
    }

    await pool.query(
      `INSERT INTO auction_bids (round, client_id, name, amount)
       VALUES ($1, $2, $3, $4)`,
      [state.round, clientId, name, Math.floor(amount)]
    );

    res.json(await getState());
  } catch (err) {
    console.error('AUCTION BID ERROR:', err);
    res.status(500).json({ error: 'bid_failed' });
  }
});

module.exports = router;
