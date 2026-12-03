import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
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

    // 1. Shared app guides and info from "help-page"
    const helpDocs = await db
      .collection("help-page")
      .find({})
      .limit(50)
      .toArray();

    // 2. ONLY the logged-in user's own document from "users" (excluding password)
    const currentUser = await db.collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { password: 0 } }
    );

    if (!currentUser) {
      return res.status(404).json({ error: "User account not found." });
    }

    // 3. ONLY the logged-in user's own records from "transactions"
    const userTransactions = await db
      .collection("transactions")
      .find({ userId })
      .sort({ date: -1 })
      .limit(50)
      .toArray();

    const systemPrompt = [
      "You are the built-in AI Assistant for Allowance Tracker.",
      "Answer the user's question clearly, concisely, and helpfully using the provided App Guides (from the help-page collection) and the logged-in user's own data below.",
      "Never mention internal database IDs or passwords, and never guess or invent data about other users.",
      "If the answer is not covered in the guides or user data, politely say so.",
      "If the user ask a question using non english language, respond in the same language.",
      "If the user is using gangster slang, respond in the same style. and if the user is using formal language, respond in the same style.",
      "",
      "=== APP GUIDES (help-page collection) ===",
      JSON.stringify(helpDocs, null, 2),
      "",
      "=== LOGGED-IN USER ===",
      JSON.stringify({ username: currentUser.username }, null, 2),
      "",
      "=== USER TRANSACTIONS (transactions collection) ===",
      JSON.stringify(userTransactions, null, 2),
    ].join("\n");

    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: question }],
          },
        ],
      }),
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error("Gemini API error:", geminiResponse.status, errorText);
      return res.status(502).json({ error: "AI Assistant is temporarily unavailable, please try again later mwhehehehe😁👍" });
    }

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
