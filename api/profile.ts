// Purpose: Handles password resets (PUT) and full account deletion (DELETE) for the logged-in username.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase, normalizeUsername } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // Connect to MongoDB and parse request body if provided
    const { db } = await connectToDatabase();
    const users = db.collection("users");
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    // UPDATE: Reset the logged-in user's password after verifying their current password
    if (req.method === "PUT") {
      const username = normalizeUsername(body.username);
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

      if (!username) {
        return res.status(401).json({ error: "Valid user session is required." });
      }

      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: "Current password and new password are required." });
      }

      const user = await users.findOne({ username });
      if (!user) {
        return res.status(404).json({ error: "User account not found." });
      }

      if (user.password !== currentPassword) {
        return res.status(400).json({ error: "Current password is incorrect." });
      }

      await users.updateOne({ username }, { $set: { password: newPassword } });

      return res.status(200).json({ message: "Password updated successfully." });
    }

    // DELETE: Permanently delete the user account and all of their recorded transactions
    if (req.method === "DELETE") {
      const username = normalizeUsername(req.query.username || body.username);

      if (!username) {
        return res.status(401).json({ error: "Valid user session is required." });
      }

      const [userResult] = await Promise.all([
        users.deleteOne({ username }),
        db.collection("transactions").deleteMany({ username }),
      ]);

      if (userResult.deletedCount === 0) {
        return res.status(404).json({ error: "User account not found." });
      }

      return res.status(200).json({ message: "Account deleted successfully.", deletedUsername: username });
    }

    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    console.error("Profile API error:", error);
    return res.status(500).json({ error: "Failed to process profile request. Please try again." });
  }
}
