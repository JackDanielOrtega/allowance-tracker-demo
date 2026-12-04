// Purpose: Updates the logged-in user's password in the MongoDB "users" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Only allow PUT requests for password updates
  if (req.method !== "PUT") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse userId, currentPassword, and newPassword from request body
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

    if (!userId || !ObjectId.isValid(userId)) {
      return res.status(401).json({ error: "Valid user session is required." });
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Current password and new password are required." });
    }

    // Verify that the current password matches this user's document
    const { db } = await connectToDatabase();
    const users = db.collection("users");
    const user = await users.findOne({ _id: new ObjectId(userId) });

    if (!user) {
      return res.status(404).json({ error: "User account not found." });
    }

    if (user.password !== currentPassword) {
      return res.status(400).json({ error: "Current password is incorrect." });
    }

    // Save the new password to the user's MongoDB document
    await users.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { password: newPassword } }
    );

    return res.status(200).json({ message: "Password updated successfully." });
  } catch (error) {
    console.error("Profile API error:", error);
    return res.status(500).json({ error: "Failed to update password. Please try again." });
  }
}
