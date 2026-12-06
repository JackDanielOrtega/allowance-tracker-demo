// Purpose: Queries shared "help-page" guides plus ONLY the logged-in user's data in parallel, pre-calculates totals, and sends them to Gemini 4 Hydrogen.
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

    // Run all 3 MongoDB queries in parallel to cut down database wait time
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

    // Pre-calculate all-time totals on the server so the AI responds faster and accurately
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

    // Keep the prompt lightweight by sending only the 20 most recent records plus the full summary
    const recentTransactions = allUserTx.slice(0, 20);

    // Build the prompt context: prioritize app guides & user data, and always provide a brief helpful reply
    const systemPrompt = [
      "You are the built-in AI Assistant for Allowance Tracker.",
      "Always give a direct, helpful, and concise answer (2-4 sentences unless more detail is requested).",
      "Prioritize the App Guides and this logged-in user's summary and recent transactions below.",
      "For general greetings, budgeting tips, or app questions not explicitly listed in the guides, still answer helpfully.",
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
