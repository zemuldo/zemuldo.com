const mongoose = require('mongoose');
const logger = require('../tools/logger');
const tags = require('./data/meta_tags');

require('dotenv').config();

function connectionString (){
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  else if (process.env.NODE_ENV === 'production') return `mongodb://${process.env.MONGODB_USER}:${process.env.MONGODB_PASSWORD}@${process.env.MONGODB_HOST}/${process.env.MONGODB_DATABASE}`;
  else return `mongodb://${process.env.MONGODB_HOST}/${process.env.MONGODB_DATABASE}`;
}

// Track connection state
let isConnected = false;

async function connectWithRetry() {
  try {
    await mongoose.connect(connectionString(), {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
    });
  } catch (err) {
    logger.error(`MongoDB connection failed: ${err.message}`, true);
    logger.info('App will continue without database. Retrying connection in 30 seconds...');
    setTimeout(connectWithRetry, 30000);
  }
}

// Start connection attempt (non-blocking)
connectWithRetry();

const db = mongoose.connection;

db.on('error', (e)=> {
  logger.error(`MongoDB error: ${e.message}`, true);
  isConnected = false;
  // Don't exit - let the app continue running
});

db.on('disconnected', () => {
  logger.warn('MongoDB disconnected. Attempting to reconnect...');
  isConnected = false;
});

db.on('reconnected', () => {
  logger.info('MongoDB reconnected');
  isConnected = true;
});

db.once('open', async function() {
  logger.info('DB Connected Successfully');
  isConnected = true;
  logger.info('Seeding tags');
  process.emit('db-connected');

  try {
    const Tag = require('./models/tag');
    const posService = require('./services/post');
    await Promise.all(tags.map(async (t) => {
      const tag = new Tag({...t, _id: t.value});
      return tag.save().catch(_e => false);
    }));
    await posService.buildTopTags();
  } catch (seedError) {
    logger.error(`Failed to seed tags: ${seedError.message}`, true);
  }
});

// Export connection status checker
mongoose.isConnected = () => isConnected;

module.exports = mongoose;