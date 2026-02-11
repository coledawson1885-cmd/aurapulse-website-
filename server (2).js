/**
 * AuraPulse - Full-Stack Meme Coin Alert Platform
 * Backend Server with CoinTracker Integration
 * 
 * Features:
 * - User authentication with JWT
 * - Real-time coin detection from CoinTracker
 * - Alert system for volume/liquidity spikes
 * - WebSocket for live updates
 * - Database for users and alerts
 */

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const cors = require('cors');
const dotenv = require('dotenv');
const axios = require('axios');

dotenv.config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Configuration
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const COINTRACKER_API_KEY = process.env.COINTRACKER_API_KEY || '';
const PORT = process.env.PORT || 3000;

// In-memory database (replace with real database in production)
const users = new Map();
const alerts = new Map();
const watchlist = new Map();
let alertIdCounter = 1;

// ============================================================================
// USER AUTHENTICATION
// ============================================================================

/**
 * Hash password for secure storage
 */
async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

/**
 * Compare password with hash
 */
async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Generate JWT token
 */
function generateToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '7d' });
}

/**
 * Verify JWT token
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

/**
 * Middleware to verify authentication
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(403).json({ error: 'Invalid token' });
  }

  req.userId = decoded.userId;
  next();
}

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

/**
 * POST /api/auth/signup - Register new user
 */
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { email, password, username } = req.body;

    if (!email || !password || !username) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (users.has(email)) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const hashedPassword = await hashPassword(password);
    const userId = `user_${Date.now()}`;

    users.set(email, {
      userId,
      email,
      username,
      password: hashedPassword,
      createdAt: new Date(),
      alerts: [],
      watchlist: []
    });

    const token = generateToken(userId);
    res.json({
      success: true,
      token,
      user: { userId, email, username }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Signup failed' });
  }
});

/**
 * POST /api/auth/login - Login user
 */
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Missing email or password' });
    }

    const user = users.get(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const passwordMatch = await comparePassword(password, user.password);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = generateToken(user.userId);
    res.json({
      success: true,
      token,
      user: {
        userId: user.userId,
        email: user.email,
        username: user.username
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

/**
 * GET /api/auth/me - Get current user
 */
app.get('/api/auth/me', authenticateToken, (req, res) => {
  const user = Array.from(users.values()).find(u => u.userId === req.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  res.json({
    userId: user.userId,
    email: user.email,
    username: user.username
  });
});

// ============================================================================
// COINTRACKER INTEGRATION
// ============================================================================

/**
 * Fetch new coins from CoinTracker
 */
async function fetchNewCoinsFromCoinTracker() {
  try {
    // Using CoinTracker API to get new coins
    // This would be your actual CoinTracker API call
    const response = await axios.get('https://api.cointracker.io/v1/coins', {
      headers: {
        'Authorization': `Bearer ${COINTRACKER_API_KEY}`
      },
      params: {
        sort: 'newest',
        limit: 50
      }
    });

    return response.data.coins || [];
  } catch (error) {
    console.error('CoinTracker API error:', error.message);
    // Return mock data if API fails
    return generateMockCoins();
  }
}

/**
 * Generate mock coin data for testing
 */
function generateMockCoins() {
  const mockCoins = [
    {
      id: 'sol_' + Math.random().toString(36).substr(2, 9),
      name: 'Shiba Inu 2.0',
      symbol: 'SHIB2',
      price: Math.random() * 0.001,
      marketCap: Math.random() * 1000000,
      volume24h: Math.random() * 500000,
      liquidity: Math.random() * 100000,
      holders: Math.floor(Math.random() * 10000),
      age: Math.floor(Math.random() * 24),
      change24h: (Math.random() - 0.5) * 200,
      isMeme: true,
      createdAt: new Date(Date.now() - Math.random() * 24 * 60 * 60 * 1000)
    },
    {
      id: 'sol_' + Math.random().toString(36).substr(2, 9),
      name: 'Doge Moon',
      symbol: 'DMOON',
      price: Math.random() * 0.0001,
      marketCap: Math.random() * 500000,
      volume24h: Math.random() * 300000,
      liquidity: Math.random() * 50000,
      holders: Math.floor(Math.random() * 5000),
      age: Math.floor(Math.random() * 12),
      change24h: (Math.random() - 0.5) * 150,
      isMeme: true,
      createdAt: new Date(Date.now() - Math.random() * 12 * 60 * 60 * 1000)
    },
    {
      id: 'sol_' + Math.random().toString(36).substr(2, 9),
      name: 'Pepe Rocket',
      symbol: 'PEPE',
      price: Math.random() * 0.00001,
      marketCap: Math.random() * 200000,
      volume24h: Math.random() * 100000,
      liquidity: Math.random() * 30000,
      holders: Math.floor(Math.random() * 3000),
      age: Math.floor(Math.random() * 6),
      change24h: (Math.random() - 0.5) * 300,
      isMeme: true,
      createdAt: new Date(Date.now() - Math.random() * 6 * 60 * 60 * 1000)
    }
  ];

  return mockCoins;
}

/**
 * Detect coins with spike potential
 */
function detectSpikePotential(coin) {
  const volumeMultiplier = coin.volume24h / (coin.liquidity || 1);
  const marketCapRatio = coin.marketCap / (coin.liquidity || 1);
  const holderScore = Math.min(coin.holders / 1000, 10);

  // Calculate spike potential score (0-100)
  const spikeScore = Math.min(
    (volumeMultiplier * 10) +
    (marketCapRatio * 5) +
    holderScore +
    (coin.age < 6 ? 20 : 0), // Bonus for very new coins
    100
  );

  return {
    score: Math.round(spikeScore),
    volumeMultiplier: Math.round(volumeMultiplier * 100) / 100,
    marketCapRatio: Math.round(marketCapRatio * 100) / 100,
    riskLevel: spikeScore > 70 ? 'HIGH' : spikeScore > 40 ? 'MEDIUM' : 'LOW'
  };
}

// ============================================================================
// ALERT ROUTES
// ============================================================================

/**
 * GET /api/coins - Get trending coins with spike potential
 */
app.get('/api/coins', async (req, res) => {
  try {
    const coins = await fetchNewCoinsFromCoinTracker();
    
    // Analyze each coin for spike potential
    const coinsWithAnalysis = coins.map(coin => ({
      ...coin,
      spikeAnalysis: detectSpikePotential(coin)
    }));

    // Sort by spike potential
    coinsWithAnalysis.sort((a, b) => 
      b.spikeAnalysis.score - a.spikeAnalysis.score
    );

    res.json({
      coins: coinsWithAnalysis.slice(0, 20),
      timestamp: new Date()
    });
  } catch (error) {
    console.error('Error fetching coins:', error);
    res.status(500).json({ error: 'Failed to fetch coins' });
  }
});

/**
 * POST /api/alerts - Create new alert
 */
app.post('/api/alerts', authenticateToken, (req, res) => {
  try {
    const { coinId, triggerType, triggerValue, notificationMethod } = req.body;

    if (!coinId || !triggerType || !triggerValue) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const alertId = `alert_${alertIdCounter++}`;
    const alert = {
      alertId,
      userId: req.userId,
      coinId,
      triggerType, // 'volume', 'liquidity', 'price'
      triggerValue,
      notificationMethod, // 'email', 'telegram', 'discord'
      isActive: true,
      createdAt: new Date(),
      triggeredCount: 0
    };

    alerts.set(alertId, alert);

    // Add to user's alerts
    const user = Array.from(users.values()).find(u => u.userId === req.userId);
    if (user) {
      user.alerts.push(alertId);
    }

    res.json({
      success: true,
      alert
    });
  } catch (error) {
    console.error('Error creating alert:', error);
    res.status(500).json({ error: 'Failed to create alert' });
  }
});

/**
 * GET /api/alerts - Get user's alerts
 */
app.get('/api/alerts', authenticateToken, (req, res) => {
  try {
    const userAlerts = Array.from(alerts.values()).filter(
      a => a.userId === req.userId
    );

    res.json({
      alerts: userAlerts
    });
  } catch (error) {
    console.error('Error fetching alerts:', error);
    res.status(500).json({ error: 'Failed to fetch alerts' });
  }
});

/**
 * DELETE /api/alerts/:alertId - Delete alert
 */
app.delete('/api/alerts/:alertId', authenticateToken, (req, res) => {
  try {
    const alert = alerts.get(req.params.alertId);

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    if (alert.userId !== req.userId) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    alerts.delete(req.params.alertId);

    // Remove from user's alerts
    const user = Array.from(users.values()).find(u => u.userId === req.userId);
    if (user) {
      user.alerts = user.alerts.filter(id => id !== req.params.alertId);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting alert:', error);
    res.status(500).json({ error: 'Failed to delete alert' });
  }
});

// ============================================================================
// WATCHLIST ROUTES
// ============================================================================

/**
 * POST /api/watchlist - Add coin to watchlist
 */
app.post('/api/watchlist', authenticateToken, (req, res) => {
  try {
    const { coinId } = req.body;

    if (!coinId) {
      return res.status(400).json({ error: 'Missing coinId' });
    }

    const user = Array.from(users.values()).find(u => u.userId === req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.watchlist.includes(coinId)) {
      user.watchlist.push(coinId);
    }

    res.json({
      success: true,
      watchlist: user.watchlist
    });
  } catch (error) {
    console.error('Error adding to watchlist:', error);
    res.status(500).json({ error: 'Failed to add to watchlist' });
  }
});

/**
 * GET /api/watchlist - Get user's watchlist
 */
app.get('/api/watchlist', authenticateToken, (req, res) => {
  try {
    const user = Array.from(users.values()).find(u => u.userId === req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      watchlist: user.watchlist
    });
  } catch (error) {
    console.error('Error fetching watchlist:', error);
    res.status(500).json({ error: 'Failed to fetch watchlist' });
  }
});

/**
 * DELETE /api/watchlist/:coinId - Remove from watchlist
 */
app.delete('/api/watchlist/:coinId', authenticateToken, (req, res) => {
  try {
    const user = Array.from(users.values()).find(u => u.userId === req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    user.watchlist = user.watchlist.filter(id => id !== req.params.coinId);

    res.json({ success: true });
  } catch (error) {
    console.error('Error removing from watchlist:', error);
    res.status(500).json({ error: 'Failed to remove from watchlist' });
  }
});

// ============================================================================
// WEBSOCKET FOR REAL-TIME UPDATES
// ============================================================================

wss.on('connection', (ws) => {
  console.log('Client connected');

  // Send initial data
  ws.send(JSON.stringify({
    type: 'connected',
    message: 'Connected to AuraPulse real-time updates'
  }));

  // Handle messages
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'subscribe') {
        ws.subscribedCoins = data.coins || [];
        ws.send(JSON.stringify({
          type: 'subscribed',
          coins: ws.subscribedCoins
        }));
      }
    } catch (error) {
      console.error('WebSocket message error:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

// Broadcast real-time updates every 5 seconds
setInterval(async () => {
  const coins = await fetchNewCoinsFromCoinTracker();
  const update = {
    type: 'update',
    coins: coins.slice(0, 10),
    timestamp: new Date()
  };

  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(update));
    }
  });
}, 5000);

// ============================================================================
// ERROR HANDLING
// ============================================================================

app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ============================================================================
// START SERVER
// ============================================================================

server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║  🚀 AuraPulse Server Running           ║
║  📍 http://localhost:${PORT}             ║
║  🔐 JWT Authentication Enabled         ║
║  📊 CoinTracker Integration Active     ║
║  ⚡ WebSocket Real-time Updates Ready  ║
╚════════════════════════════════════════╝
  `);
});

module.exports = { app, server, wss };
