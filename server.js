const express = require('express');
const cors = require('cors');
const app = express();
app.use('/api/auction', require('./auction-routes'));
const app = express();
app.use(cors());
app.use(express.json());

// Включаем CORS, чтобы запросы с вашего сайта на GitHub Pages проходили
const allowedOrigins = [
  'https://girlgaca636-art.github.io',  // твой ник, всё верно
  'http://localhost:3000'
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true // Разрешаем передавать данные
}));

// Позволяем серверу читать JSON из тела запроса
app.use(express.json());

// Временное хранилище ответов в памяти
let rsvps = {};

// Эндпоинт для получения списка ответов
app.get('/api/rsvp', (req, res) => {
  const clientId = req.query.client_id;
  const going = [];
  const notGoing = [];
  
  for (const id in rsvps) {
    if (rsvps[id].going) {
      going.push(rsvps[id].name);
    } else {
      notGoing.push(rsvps[id].name);
    }
  }
  
  const me = clientId && rsvps[clientId] ? { name: rsvps[clientId].name, going: rsvps[clientId].going } : null;
  
  res.json({ going, not_going: notGoing, me: me });
});

// Эндпоинт для сохранения ответа
app.post('/api/rsvp', (req, res) => {
  const { name, going, client_id } = req.body;
  
  if (!name || going === undefined || !client_id) {
    return res.status(400).json({ error: 'Missing name, going or client_id' });
  }
  
  rsvps[client_id] = { name, going };
  
  // Возвращаем обновлённый список, как и ожидает фронтенд
  const goingList = [];
  const notGoingList = [];
  for (const id in rsvps) {
    if (rsvps[id].going) {
      goingList.push(rsvps[id].name);
    } else {
      notGoingList.push(rsvps[id].name);
    }
  }
  
  res.json({ 
    going: goingList, 
    not_going: notGoingList,
    me: { name, going }
  });
});

// Используем порт, который предоставит Render, или 3000 для локальной разработки
const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
