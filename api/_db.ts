// Purpose: Creates and caches a single MongoDB Atlas connection shared by all API routes.
import { MongoClient, Db } from "mongodb";

// Read connection string and database name from environment variables
const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "allowance_tracker_demo";

// Cache client and db across warm serverless invocations
let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;

// Connect once and reuse the existing database instance
export async function connectToDatabase(): Promise<{ client: MongoClient; db: Db }> {
  if (!uri) {
    throw new Error("Missing MONGODB_URI environment variable.");
  }

  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);

  cachedClient = client;
  cachedDb = db;

  return { client, db };
}
