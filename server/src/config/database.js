import mongoose from 'mongoose';
import { env } from './env.js';

let connectPromise;
export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) connectPromise = null;
  if (!env.mongoUri) {
    const error = new Error('MongoDB is not configured. Set MONGODB_URI.');
    error.status = 503; error.code = 'DATABASE_NOT_CONFIGURED'; throw error;
  }
  if (!connectPromise) {
    connectPromise = mongoose.connect(env.mongoUri, {
      dbName: 'finslayy', maxPoolSize: 10, minPoolSize: 0,
      serverSelectionTimeoutMS: 10000, socketTimeoutMS: 45000,
      autoIndex: true
    }).then(() => mongoose.connection).catch(error => {
      connectPromise = null;
      throw error;
    });
  }
  return connectPromise;
}
