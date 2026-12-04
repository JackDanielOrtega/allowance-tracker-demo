// Purpose: Verifies a user's username and password against the MongoDB "users" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Only allow POST requests for login
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse credentials from request body
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }

    // Look up matching user document in MongoDB
    const { db } = await connectToDatabase();
    const user = await db.collection("users").findOne({ username, password });

    if (!user) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    // Return userId and username for localStorage session tracking
    return res.status(200).json({
      userId: user._id.toString(),
      username: user.username,
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ error: "Failed to log in. Please try again." });
  }
}
