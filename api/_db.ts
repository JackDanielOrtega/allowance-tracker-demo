// Purpose: Manages a cached MongoDB Atlas connection and shared username normalization helper for all API routes.
import { MongoClient, Db } from "mongodb";

// Read MongoDB connection string and database name from environment variables
const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "allowance_tracker_demo";

// Cache client and database handles across warm Vercel serverless invocations
let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;

// Connect once to MongoDB Atlas and reuse the existing connection on subsequent requests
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

// Normalize usernames: trim outer spaces, allow single spaces in the middle, and lowercase to prevent duplicates
export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}
