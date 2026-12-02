import { Db, MongoClient } from 'mongodb';

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  // eslint-disable-next-line no-var
  var _mongoIndexesReady: boolean | undefined;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

export async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  if (!global._mongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000,
    });
    global._mongoClientPromise = client.connect();
  }

  const client = await global._mongoClientPromise;
  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'otp_system';
  const db = client.db(dbName);

  if (!global._mongoIndexesReady) {
    await Promise.all([
      db.collection('otps').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection('otps').createIndex({ phone: 1, purpose: 1 }),
      db.collection('otp_rate_limits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection('otp_rate_limits').createIndex({ phone: 1, createdAt: -1 }),
      db.collection('api_keys').createIndex({ keyHash: 1 }, { unique: true }),
      db.collection('users').createIndex({ email: 1 }, { unique: true }),
      db.collection('otp_logs').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection('otp_logs').createIndex({ createdAt: -1 }),
    ]).catch(() => {});
    global._mongoIndexesReady = true;
  }

  return db;
}
