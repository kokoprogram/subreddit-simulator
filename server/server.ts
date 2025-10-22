import express from 'express';
import session from 'express-session';
import morgan from 'morgan';
import path from 'path';
import apiRoutes from './routes/api.js';

const app = express();
const PORT = process.env.PORT || 3000;
const sessionSecret = process.env.SESSION_SECRET || 'subreddit-sim-secret';

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false
    }
  })
);

app.use('/frontend', express.static(path.resolve('frontend')));
app.use(express.static(path.resolve('public')));
app.use(express.static(path.resolve('.'), { index: false }));

app.use('/api', apiRoutes);

app.get('/', (_req, res) => {
  res.sendFile(path.resolve('public/index.html'));
});

app.listen(PORT, () => {
  console.log(`Subreddit simulator listening on port ${PORT}`);
});
