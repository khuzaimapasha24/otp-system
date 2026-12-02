import fs from 'node:fs/promises';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import {
  BufferJSON,
  initAuthCreds,
  proto,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';

const LOCAL_AUTH_DIR = path.resolve(process.cwd(), 'auth_info');

let mongoClient = null;
let authCollection = null;

async function getAuthCollection() {
  if (authCollection) return authCollection;

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'otp_system';
  mongoClient = new MongoClient(uri, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 10000,
  });

  await mongoClient.connect();
  const db = mongoClient.db(dbName);
  authCollection = db.collection('wa_auth');
  return authCollection;
}

/**
 * Loads Baileys Auth State from MongoDB Atlas (so WhatsApp stays logged in
 * even if the free Render / HF container restarts).
 * Falls back to local ./auth_info folder if MONGODB_URI is not configured.
 */
export async function loadAuthState() {
  const collection = await getAuthCollection();

  if (!collection) {
    const { state, saveCreds } = await useMultiFileAuthState(LOCAL_AUTH_DIR);
    return {
      state,
      saveCreds,
      storageMode: 'local-file',
      clearState: async () => {
        await fs.rm(LOCAL_AUTH_DIR, { recursive: true, force: true });
      },
    };
  }

  const readData = async (id) => {
    const doc = await collection.findOne({ _id: id });
    if (!doc || !doc.data) return null;
    return JSON.parse(doc.data, BufferJSON.reviver);
  };

  const writeData = async (id, data) => {
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await collection.updateOne(
      { _id: id },
      { $set: { data: serialized, updatedAt: new Date() } },
      { upsert: true }
    );
  };

  const removeData = async (id) => {
    await collection.deleteOne({ _id: id });
  };

  const creds = (await readData('creds')) || initAuthCreds();

  return {
    storageMode: 'mongodb',
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          const keys = ids.map((id) => `${type}-${id}`);
          const docs = await collection
            .find({ _id: { $in: keys } })
            .toArray();
          const docMap = new Map(docs.map((d) => [d._id, d.data]));

          for (const id of ids) {
            const raw = docMap.get(`${type}-${id}`);
            let value = raw ? JSON.parse(raw, BufferJSON.reviver) : null;
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            result[id] = value;
          }
          return result;
        },
        set: async (data) => {
          const ops = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              if (value) {
                ops.push({
                  updateOne: {
                    filter: { _id: key },
                    update: {
                      $set: {
                        data: JSON.stringify(value, BufferJSON.replacer),
                        updatedAt: new Date(),
                      },
                    },
                    upsert: true,
                  },
                });
              } else {
                ops.push({
                  deleteOne: {
                    filter: { _id: key },
                  },
                });
              }
            }
          }
          if (ops.length > 0) {
            await collection.bulkWrite(ops, { ordered: false });
          }
        },
      },
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    },
    clearState: async () => {
      await collection.deleteMany({});
    },
  };
}

export async function closeMongoConnection() {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    authCollection = null;
  }
}
