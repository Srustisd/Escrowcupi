import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:3000",
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const SUPPORTED_STOCKS = ['GOOG', 'TSLA', 'AMZN', 'META', 'NVDA'];

// Database setup
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const db = new sqlite3.Database(join(__dirname, 'stock_broker.db'));

// Promisify database methods
const dbGet = promisify(db.get.bind(db));
const dbAll = promisify(db.all.bind(db));

// Custom dbRun that properly handles lastID
const dbRun = (sql, params) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) {
        reject(err);
      } else {
        resolve({ lastID: this.lastID, changes: this.changes });
      }
    });
  });
};

// Initialize database
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    stock_ticker TEXT NOT NULL,
    subscribed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE(user_id, stock_ticker)
  )`);
});

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
};

// Auth Routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Check if user exists
    const existingUser = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const result = await dbRun('INSERT INTO users (email, password) VALUES (?, ?)', [email, hashedPassword]);
    const userId = result ? result.lastID : null;
    
    if (!userId) {
      return res.status(500).json({ error: 'Failed to create user' });
    }

    // Generate token
    const token = jwt.sign({ userId, email }, JWT_SECRET, { expiresIn: '24h' });

    res.json({ token, user: { id: userId, email } });
  } catch (error) {
    console.error('Registration error:', error);
    
    // Provide more specific error messages
    if (error.message && error.message.includes('UNIQUE constraint')) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }
    
    if (error.message && error.message.includes('SQLITE')) {
      return res.status(500).json({ error: 'Database error. Please try again.' });
    }
    
    res.status(500).json({ error: error.message || 'Internal server error. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Find user
    const user = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Generate token
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '24h' });

    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Stock Routes
app.get('/api/stocks/supported', (req, res) => {
  res.json({ stocks: SUPPORTED_STOCKS });
});

app.get('/api/stocks/subscriptions', authenticateToken, async (req, res) => {
  try {
    const subscriptions = await dbAll(
      'SELECT stock_ticker FROM subscriptions WHERE user_id = ?',
      [req.user.userId]
    );
    res.json({ subscriptions: subscriptions.map(s => s.stock_ticker) });
  } catch (error) {
    console.error('Get subscriptions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/stocks/subscribe', authenticateToken, async (req, res) => {
  try {
    const { stockTicker } = req.body;

    if (!stockTicker || !SUPPORTED_STOCKS.includes(stockTicker)) {
      return res.status(400).json({ error: 'Invalid stock ticker' });
    }

    // Check if already subscribed
    const existing = await dbGet(
      'SELECT * FROM subscriptions WHERE user_id = ? AND stock_ticker = ?',
      [req.user.userId, stockTicker]
    );

    if (existing) {
      return res.status(400).json({ error: 'Already subscribed to this stock' });
    }

    // Subscribe
    await dbRun(
      'INSERT INTO subscriptions (user_id, stock_ticker) VALUES (?, ?)',
      [req.user.userId, stockTicker]
    );

    // Update in-memory subscriptions
    if (userSubscriptions.has(req.user.userId)) {
      const current = userSubscriptions.get(req.user.userId);
      if (!current.includes(stockTicker)) {
        userSubscriptions.set(req.user.userId, [...current, stockTicker]);
      }
    } else {
      userSubscriptions.set(req.user.userId, [stockTicker]);
    }

    // Send current price immediately
    const currentPrice = stockPrices.get(stockTicker);
    if (currentPrice) {
      io.to(`user_${req.user.userId}`).emit('stockUpdate', {
        ticker: stockTicker,
        price: parseFloat(currentPrice.toFixed(2)),
        change: parseFloat((currentPrice - basePrices[stockTicker]).toFixed(2)),
        changePercent: parseFloat(((currentPrice - basePrices[stockTicker]) / basePrices[stockTicker] * 100).toFixed(2))
      });
    }

    res.json({ message: 'Subscribed successfully', stockTicker });
  } catch (error) {
    console.error('Subscribe error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/stocks/unsubscribe', authenticateToken, async (req, res) => {
  try {
    const { stockTicker } = req.body;

    if (!stockTicker) {
      return res.status(400).json({ error: 'Stock ticker is required' });
    }

    await dbRun(
      'DELETE FROM subscriptions WHERE user_id = ? AND stock_ticker = ?',
      [req.user.userId, stockTicker]
    );

    // Update in-memory subscriptions
    if (userSubscriptions.has(req.user.userId)) {
      const current = userSubscriptions.get(req.user.userId);
      userSubscriptions.set(req.user.userId, current.filter(t => t !== stockTicker));
    }

    res.json({ message: 'Unsubscribed successfully', stockTicker });
  } catch (error) {
    console.error('Unsubscribe error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Socket.io authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error('Authentication error'));
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return next(new Error('Authentication error'));
    }
    socket.userId = decoded.userId;
    socket.email = decoded.email;
    next();
  });
});

// Store active subscriptions per user
const userSubscriptions = new Map();

// Socket.io connection handling
io.on('connection', async (socket) => {
  console.log(`User connected: ${socket.email} (${socket.userId})`);

  // Join user-specific room
  socket.join(`user_${socket.userId}`);

  // Load user's subscriptions
  const loadSubscriptions = async () => {
    try {
      const subscriptions = await dbAll(
        'SELECT stock_ticker FROM subscriptions WHERE user_id = ?',
        [socket.userId]
      );
      const tickers = subscriptions.map(s => s.stock_ticker);
      userSubscriptions.set(socket.userId, tickers);
      socket.emit('subscriptions', tickers);
    } catch (error) {
      console.error('Error loading subscriptions:', error);
    }
  };

  loadSubscriptions();

  // Listen for subscription changes
  socket.on('refreshSubscriptions', loadSubscriptions);

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.email}`);
    userSubscriptions.delete(socket.userId);
  });
});

// Stock price simulator
const stockPrices = new Map();
const basePrices = {
  'GOOG': 150.00,
  'TSLA': 250.00,
  'AMZN': 140.00,
  'META': 320.00,
  'NVDA': 480.00
};

// Initialize prices
SUPPORTED_STOCKS.forEach(ticker => {
  stockPrices.set(ticker, basePrices[ticker]);
});

// Update stock prices every second and broadcast to subscribed users
setInterval(() => {
  SUPPORTED_STOCKS.forEach(ticker => {
    const currentPrice = stockPrices.get(ticker);
    // Generate random price change (-2% to +2%)
    const changePercent = (Math.random() * 4 - 2) / 100;
    const newPrice = Math.max(0.01, currentPrice * (1 + changePercent));
    stockPrices.set(ticker, newPrice);

    // Broadcast to all users subscribed to this stock
    userSubscriptions.forEach((subscriptions, userId) => {
      if (subscriptions.includes(ticker)) {
        io.to(`user_${userId}`).emit('stockUpdate', {
          ticker,
          price: parseFloat(newPrice.toFixed(2)),
          change: parseFloat((newPrice - basePrices[ticker]).toFixed(2)),
          changePercent: parseFloat(((newPrice - basePrices[ticker]) / basePrices[ticker] * 100).toFixed(2))
        });
      }
    });
  });
}, 1000);

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

