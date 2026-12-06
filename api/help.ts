// Purpose: Queries "help-page" guides and the logged-in user's data in parallel, mirrors the user's language/style, and retries transient Gemini API errors.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "./_db";

// Helper to pause briefly before retrying a temporary Gemini API error
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Helper to call Gemini with 1 automatic retry on rate-limit (429) or busy-server (503) responses
async function requestGemini(endpoint: string, apiKey: string, payload: object): Promise<Response> {
  let response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 429 || response.status === 503) {
    await wait(1200);
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });
  }

  return response;
}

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

    // Run all 3 MongoDB queries in parallel to reduce wait time
    const [helpDocs, currentUser, allUserTx] = await Promise.all([
      db.collection("help-page").find({}, { projection: { _id: 0 } }).limit(20).toArray(),
      db.collection("users").findOne({ _id: new ObjectId(userId) }, { projection: { _id: 0, username: 1 } }),
      db.collection("transactions")
        .find({ userId }, { projection: { _id: 0, userId: 0 } })
        .sort({ date: -1, _id: -1 })
        .toArray(),
    ]);

    if (!currentUser) {
      return res.status(404).json({ error: "User account not found." });
    }

    // Pre-calculate all-time totals on the server for speed and exact math
    let totalAllowance = 0;
    let totalExpenses = 0;
    for (const tx of allUserTx) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        totalAllowance += amt;
      } else {
        totalExpenses += amt;
      }
    }

    const summary = {
      availableBalance: totalAllowance - totalExpenses,
      totalAllowance,
      totalExpenses,
      transactionCount: allUserTx.length,
    };

    // Keep the prompt compact by sending only the 20 most recent records plus the summary
    const recentTransactions = allUserTx.slice(0, 20);

    // Define AI behavior: match any language and tone/style while staying accurate and helpful
    const systemPrompt = [
      "You are the built-in AI Assistant for Allowance Tracker.",
      "Always respond in the exact same language as the user's message (English, Tagalog, Hiligaynon, Bisaya, Spanish, or any other language).",
      "Match the user's tone and speaking style (for example: formal, casual, playful, or slang like gangsta), while keeping it friendly and safe (no profanity or slurs).",
      "Always provide a direct, helpful, and concise answer (2-4 sentences unless the user asks for more detail).",
      "Prioritize the App Guides and this logged-in user's summary and recent transactions below, and still answer general greetings, budgeting tips, or app questions helpfully.",
      "Use Philippine Peso (₱) for amounts. Never mention internal database IDs, passwords, or other users.",
      "",
      "=== APP GUIDES (help-page) ===",
      JSON.stringify(helpDocs),
      "",
      "=== LOGGED-IN USER ===",
      JSON.stringify({ username: currentUser.username, summary }),
      "",
      "=== RECENT TRANSACTIONS (up to 20 latest) ===",
      JSON.stringify(recentTransactions),
    ].join("\n");

    // Send the prompt and user question to the Gemini API (gemini-4-hydrogen)
    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiResponse = await requestGemini(endpoint, apiKey, {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: question }] }],
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error("Gemini API error:", geminiResponse.status, errorText);

      if (geminiResponse.status === 429) {
        return res.status(429).json({
          error: "Too many messages right now. Please wait a few seconds and try again.",
        });
      }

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
        .trim() || "I couldn't catch that properly—try rephrasing your question and I'll help right away.";

    return res.status(200).json({ answer });
  } catch (error) {
    console.error("Help API error:", error);
    return res.status(500).json({ error: "Something went wrong while contacting the AI Assistant." });
  }
}