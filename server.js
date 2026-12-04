const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();

// Данные публичные (имена, пожелания, голоса), поэтому CORS открыт:
// страница живёт на GitHub Pages и внутри Telegram Mini App.
app.use(cors());
app.use(express.json({ limit: '32kb' }));

/* ---------- хранилище: Postgres + резерв в памяти ---------- */

const useDb = Boolean(process.env.DATABASE_URL);
const pool = useDb
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
    })
  : null;

const mem = {
  rsvps: new Map(),
  wishes: new Map(),
  achievements: [],
  votes: new Map()
};

async function q(sql, params = []) {
  if (!pool) throw new Error('no database');
  const res = await pool.query(sql, params);
  return res.rows;
}

const T = {
  rsvp: 'bday_rsvp',
  wish: 'bday_wish',
  ach: 'bday_achievement',
  vote: 'bday_vote'
};

const dbErrors = [];
async function step(label, sql) {
  try {
    await q(sql);
  } catch (e) {
    console.error('DB STEP FAILED (' + label + '):', e.message);
    dbErrors.push(label + ': ' + e.message);
  }
}


async function migrateOldTables() {
  // One-time migration: older versions stored data in rsvps/wishes/achievements/votes.
  // After rename to bday_* the data looked "lost" because new tables were empty.
  const migrations = [
    {
      label: 'rsvps',
      sql: `INSERT INTO ${T.rsvp} (client_id, name, going, created_at)
            SELECT client_id, name, going, COALESCE(created_at, NOW()) FROM rsvps
            ON CONFLICT (client_id) DO NOTHING`
    },
    {
      label: 'wishes',
      sql: `INSERT INTO ${T.wish} (client_id, name, text, created_at)
            SELECT client_id, name, text, COALESCE(created_at, NOW()) FROM wishes
            ON CONFLICT (client_id) DO NOTHING`
    },
    {
      label: 'achievements',
      sql: `INSERT INTO ${T.ach} (client_id, name, ach_id, title, created_at)
            SELECT client_id, name, ach_id, title, COALESCE(created_at, NOW()) FROM achievements
            ON CONFLICT (client_id, ach_id) DO NOTHING`
    },
    {
      label: 'votes',
      sql: `INSERT INTO ${T.vote} (client_id, option_id, created_at)
            SELECT client_id, option_id, COALESCE(created_at, NOW()) FROM votes
            ON CONFLICT (client_id) DO NOTHING`
    }
  ];

  for (const m of migrations) {
    try {
      const r = await pool.query(m.sql);
      if (r.rowCount) console.log('MIGRATED ' + m.label + ': ' + r.rowCount + ' rows');
    } catch (e) {
      // Old table may not exist (fresh DB) - that's fine.
      console.log('MIGRATE SKIP (' + m.label + '): ' + e.message);
    }
  }
}
async function initDb() {
  if (!pool) {
    console.log('DATABASE_URL не задан — работаем в памяти (данные сбросятся при рестарте)');
    return;
  }
  await step('rsvp', `
    CREATE TABLE IF NOT EXISTS ${T.rsvp} (
      client_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      going BOOLEAN NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await step('rsvp columns', `ALTER TABLE ${T.rsvp} ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
  await step('wish', `
    CREATE TABLE IF NOT EXISTS ${T.wish} (
      client_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await step('ach', `
    CREATE TABLE IF NOT EXISTS ${T.ach} (
      id BIGSERIAL PRIMARY KEY,
      client_id TEXT NOT NULL,
      name TEXT,
      ach_id TEXT NOT NULL,
      title TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await step('ach index', `CREATE UNIQUE INDEX IF NOT EXISTS ${T.ach}_once ON ${T.ach} (client_id, ach_id)`);
  await step('vote', `
    CREATE TABLE IF NOT EXISTS ${T.vote} (
      client_id TEXT PRIMARY KEY,
      option_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

  await migrateOldTables();

  console.log('Таблицы проверены');
}

const dbReady = initDb().catch((err) => {
  console.error('DB INIT ERROR:', err.message);
});

/* ---------- утилиты ---------- */

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const num = (v) => Number(v) || 0;

function isoAt(row) {
  const at = row.created_at || row.createdAt || Date.now();
  const d = at instanceof Date ? at : new Date(at);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/* ---------- RSVP ---------- */

async function readRsvps() {
  if (pool) {
    try {
      return (await q(`SELECT client_id, name, going, created_at FROM ${T.rsvp} ORDER BY created_at ASC`)).map((r) => ({
        client_id: r.client_id,
        name: r.name,
        going: r.going,
        at: isoAt(r)
      }));
    } catch (e) {
      console.error('RSVP READ:', e.message);
    }
  }
  return [...mem.rsvps.values()];
}

async function writeRsvp(rec) {
  const prev = mem.rsvps.get(rec.client_id);
  mem.rsvps.set(rec.client_id, { ...rec, at: prev ? prev.at : rec.at });
  if (!pool) return;
  try {
    await q(
      `INSERT INTO ${T.rsvp} (client_id, name, going) VALUES ($1, $2, $3)
       ON CONFLICT (client_id) DO UPDATE SET name = EXCLUDED.name, going = EXCLUDED.going`,
      [rec.client_id, rec.name, rec.going]
    );
  } catch (e) {
    console.error('RSVP WRITE:', e.message);
  }
}

function rsvpPayload(rows, clientId) {
  const going = rows.filter((r) => r.going);
  const notGoing = rows.filter((r) => !r.going);
  const me = rows.find((r) => r.client_id === clientId) || null;
  return {
    going: going.map((r) => r.name),
    not_going: notGoing.map((r) => r.name),
    going_details: going.map((r) => ({ name: r.name, at: r.at })),
    not_going_details: notGoing.map((r) => ({ name: r.name, at: r.at })),
    me: me ? { name: me.name, going: me.going } : null,
    first: going[0] ? { name: going[0].name, at: going[0].at } : null,
    second: going[1] ? { name: going[1].name, at: going[1].at } : null,
    last: going.length ? { name: going[going.length - 1].name, at: going[going.length - 1].at } : null,
    total: rows.length
  };
}

app.get('/api/rsvp', async (req, res) => {
  await dbReady;
  try {
    const rows = await readRsvps();
    res.json(rsvpPayload(rows, clip(req.query.client_id, 120)));
  } catch (e) {
    res.status(500).json({ error: 'rsvp_unavailable' });
  }
});

app.post('/api/rsvp', async (req, res) => {
  await dbReady;
  const b = req.body || {};
  const name = clip(b.name, 60);
  const clientId = clip(b.client_id, 120);
  if (!name || !clientId || typeof b.going === 'undefined') {
    return res.status(400).json({ error: 'missing_fields' });
  }
  const rec = { client_id: clientId, name, going: Boolean(b.going), at: new Date().toISOString() };
  await writeRsvp(rec);
  const rows = await readRsvps();
  res.json(rsvpPayload(rows, clientId));
});

/* ---------- достижения ---------- */

app.post('/api/achievements', async (req, res) => {
  await dbReady;
  const b = req.body || {};
  const clientId = clip(b.client_id, 120);
  const achId = clip(b.id, 60);
  const title = clip(b.title, 80);
  const name = clip(b.name, 60) || 'Гость';
  if (!clientId || !achId || !title) return res.status(400).json({ error: 'missing_fields' });

  const item = { client_id: clientId, name, ach_id: achId, title, at: new Date().toISOString() };
  if (!mem.achievements.some((a) => a.client_id === clientId && a.ach_id === achId)) {
    mem.achievements.push(item);
  }
  if (pool) {
    try {
      await q(
        `INSERT INTO ${T.ach} (client_id, name, ach_id, title) VALUES ($1, $2, $3, $4)
         ON CONFLICT (client_id, ach_id) DO NOTHING`,
        [clientId, name, achId, title]
      );
    } catch (e) {
      console.error('ACH WRITE:', e.message);
    }
  }
  res.json({ ok: true });
});

app.get('/api/achievements', async (req, res) => {
  await dbReady;
  if (pool) {
    try {
      const rows = await q(
        `SELECT name, title, created_at FROM ${T.ach} ORDER BY created_at DESC LIMIT 40`
      );
      return res.json({ items: rows.map((r) => ({ name: r.name, title: r.title, at: isoAt(r) })) });
    } catch (e) {
      console.error('ACH READ:', e.message);
    }
  }
  const items = mem.achievements
    .slice()
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 40)
    .map((a) => ({ name: a.name, title: a.title, at: a.at }));
  res.json({ items });
});

/* ---------- гостевая книга ---------- */

const badWords = /(хуй|пизд|ебан|еба|бляд|сук[аи]|fuck|shit|nigg)/i;

async function readWishes() {
  if (pool) {
    try {
      return (await q(`SELECT client_id, name, text, created_at FROM ${T.wish} ORDER BY created_at ASC LIMIT 120`)).map((r) => ({
        client_id: r.client_id,
        name: r.name,
        text: r.text,
        at: isoAt(r)
      }));
    } catch (e) {
      console.error('WISH READ:', e.message);
    }
  }
  return [...mem.wishes.values()];
}

app.get('/api/wishes', async (req, res) => {
  await dbReady;
  const rows = await readWishes();
  const clientId = clip(req.query.client_id, 120);
  res.json({
    items: rows.map((r) => ({ name: r.name, text: r.text, at: r.at })),
    me: rows.find((r) => r.client_id === clientId) || null,
    total: rows.length
  });
});

app.post('/api/wishes', async (req, res) => {
  await dbReady;
  const b = req.body || {};
  const clientId = clip(b.client_id, 120);
  const name = clip(b.name, 40);
  const text = clip(b.text, 200);
  if (!clientId || !name || !text) return res.status(400).json({ error: 'missing_fields' });
  if (badWords.test(text) || badWords.test(name)) return res.status(400).json({ error: 'rude' });

  const item = { client_id: clientId, name, text, at: new Date().toISOString() };
  mem.wishes.set(clientId, item);
  if (pool) {
    try {
      await q(
        `INSERT INTO ${T.wish} (client_id, name, text) VALUES ($1, $2, $3)
         ON CONFLICT (client_id) DO UPDATE SET name = EXCLUDED.name, text = EXCLUDED.text`,
        [clientId, name, text]
      );
    } catch (e) {
      console.error('WISH WRITE:', e.message);
    }
  }
  const rows = await readWishes();
  res.json({
    items: rows.map((r) => ({ name: r.name, text: r.text, at: r.at })),
    me: item,
    total: rows.length
  });
});

/* ---------- голосование «что делаем» ---------- */

const POLL = [
  { id: 'games', title: 'НАСТОЛКИ', icon: '🎲' },
  { id: 'karaoke', title: 'КАРАОКЕ', icon: '🎤' },
  { id: 'dance', title: 'ВАЙБИТЬ', icon: '👻' },
  { id: 'movie', title: 'КИНО', icon: '🍿' }
];

async function readVotes() {
  if (pool) {
    try {
      return (await q(`SELECT client_id, option_id FROM ${T.vote}`)).map((r) => ({
        client_id: r.client_id,
        option: r.option_id
      }));
    } catch (e) {
      console.error('VOTE READ:', e.message);
    }
  }
  return [...mem.votes.entries()].map(([client_id, option]) => ({ client_id, option }));
}

app.get('/api/poll', async (req, res) => {
  await dbReady;
  const votes = await readVotes();
  const clientId = clip(req.query.client_id, 120);
  const mine = votes.find((v) => v.client_id === clientId);
  const total = votes.length;
  const options = POLL.map((o) => {
    const count = votes.filter((v) => v.option === o.id).length;
    return { ...o, votes: count, percent: total ? Math.round((count / total) * 100) : 0 };
  });
  res.json({ options, total, me: mine ? mine.option : null });
});

app.post('/api/poll', async (req, res) => {
  await dbReady;
  const b = req.body || {};
  const clientId = clip(b.client_id, 120);
  const option = clip(b.option, 40);
  if (!clientId || !POLL.some((o) => o.id === option)) return res.status(400).json({ error: 'bad_option' });

  mem.votes.set(clientId, option);
  if (pool) {
    try {
      await q(
        `INSERT INTO ${T.vote} (client_id, option_id) VALUES ($1, $2)
         ON CONFLICT (client_id) DO UPDATE SET option_id = EXCLUDED.option_id`,
        [clientId, option]
      );
    } catch (e) {
      console.error('VOTE WRITE:', e.message);
    }
  }
  res.json({ ok: true });
});

/* ---------- прочее ---------- */

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: Boolean(pool), errors: dbErrors.slice(0, 6), time: new Date().toISOString() });
});

app.use((req, res) => res.status(404).json({ error: 'not_found' }));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('Server running on port ' + port));
