// Purpose: Registers a new user document ({ username, password }) in the MongoDB "users" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Only allow POST requests for account creation
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse username and password from request body
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }

    // Connect to the "users" collection and prevent duplicate usernames
    const { db } = await connectToDatabase();
    const users = db.collection("users");

    const existing = await users.findOne({ username });
    if (existing) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    // Insert the new user document and return its generated userId
    const result = await users.insertOne({ username, password });

    return res.status(201).json({
      userId: result.insertedId.toString(),
      username,
    });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({ error: "Failed to create account. Please try again." });
  }
}
