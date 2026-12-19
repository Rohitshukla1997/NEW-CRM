import mongoose, { type Connection } from "mongoose";

interface GlobalMongoCache {
  coreConn: Connection | null;
  corePromise: Promise<Connection> | null;
}

const globalForMongo = globalThis as unknown as {
  __mongoCache?: GlobalMongoCache;
};

const cache: GlobalMongoCache =
  globalForMongo.__mongoCache ??
  (globalForMongo.__mongoCache = {
    coreConn: null,
    corePromise: null,
  });

export async function getCoreConnection(): Promise<Connection> {
  if (cache.coreConn && cache.coreConn.readyState === 1) {
    return cache.coreConn;
  }

  const uri = process.env.MONGODB_URI_CORE;
  if (!uri) {
    throw new Error("MONGODB_URI_CORE is not configured in .env");
  }

  if (!cache.corePromise) {
    cache.corePromise = mongoose
      .createConnection(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
      })
      .asPromise()
      .then((conn) => {
        cache.coreConn = conn;
        return conn;
      })
      .catch((err) => {
        cache.corePromise = null;
        throw err;
      });
  }

  return cache.corePromise;
}
