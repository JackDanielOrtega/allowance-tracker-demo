// Purpose: Queries shared "help-page" guides plus ONLY the logged-in user's data, then sends them to Gemini 4 Hydrogen.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Only allow POST requests for AI chat messages
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse question and userId from request body
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (!question) {
      return res.status(400).json({ error: "Please enter a question." });
    }

    if (!userId || !ObjectId.isValid(userId)) {
      return res.status(401).json({ error: "Valid user session is required." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Missing GEMINI_API_KEY environment variable." });
    }

    const { db } = await connectToDatabase();

    // 1. Read shared app guides from the "help-page" collection
    const helpDocs = await db.collection("help-page").find({}).limit(50).toArray();

    // 2. Read ONLY this user's document from "users" (excluding password)
    const currentUser = await db.collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { password: 0 } }
    );

    if (!currentUser) {
      return res.status(404).json({ error: "User account not found." });
    }

    // 3. Read ONLY this user's records from "transactions"
    const userTransactions = await db
      .collection("transactions")
      .find({ userId })
      .sort({ date: -1, _id: -1 })
      .limit(100)
      .toArray();

    // Build the prompt context using only the guides and this user's own data
    const systemPrompt = [
      "You are the built-in AI Assistant for Allowance Tracker.",
      "Answer clearly and concisely using ONLY the App Guides and this logged-in user's data below.",
      "Never expose internal database IDs or passwords, and never guess data about other users.",
      "",
      "=== APP GUIDES (help-page) ===",
      JSON.stringify(helpDocs),
      "",
      "=== LOGGED-IN USER ===",
      JSON.stringify({ username: currentUser.username }),
      "",
      "=== USER TRANSACTIONS ===",
      JSON.stringify(userTransactions),
    ].join("\n");

    // Send the prompt and user question to the Gemini API (gemini-4-hydrogen)
    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: question }] }],
      }),
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error("Gemini API error:", geminiResponse.status, errorText);
      return res.status(502).json({ error: "AI Assistant is temporarily unavailable." });
    }

    // Extract only the visible answer text from the Gemini response
    const geminiData = (await geminiResponse.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string; thought?: boolean }>;
        };
      }>;
    };

    const answer =
      geminiData.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought && typeof part.text === "string")
        .map((part) => part.text || "")
        .join("")
        .trim() || "I could not generate a response right now. Please try again.";

    return res.status(200).json({ answer });
  } catch (error) {
    console.error("Help API error:", error);
    return res.status(500).json({ error: "Something went wrong while contacting the AI Assistant." });
  }
}
