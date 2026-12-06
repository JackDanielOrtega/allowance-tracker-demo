// Purpose: Creates a new user account ({ username, password }) in the MongoDB "users" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase, normalizeUsername } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Restrict this endpoint to POST requests
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse and normalize the submitted username and password
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const username = normalizeUsername(body.username);
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }

    // Check if a user with the same normalized username already exists
    const { db } = await connectToDatabase();
    const users = db.collection("users");

    const existing = await users.findOne({ username });
    if (existing) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    // Insert the new user record and return the saved username for the browser session
    await users.insertOne({ username, password });

    return res.status(201).json({ username });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({ error: "Failed to create account. Please try again." });
  }
}
