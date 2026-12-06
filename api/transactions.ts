// Purpose: Handles username-scoped CRUD (GET, POST, PUT, DELETE) on the MongoDB "transactions" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase, normalizeUsername } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // Connect to MongoDB and parse the request body if present
    const { db } = await connectToDatabase();
    const transactions = db.collection("transactions");
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    // READ: Fetch all transactions belonging strictly to the logged-in username
    if (req.method === "GET") {
      const username = normalizeUsername(req.query.username);
      if (!username) {
        return res.status(400).json({ error: "username is required." });
      }

      const docs = await transactions
        .find({ username })
        .sort({ date: -1, _id: -1 })
        .toArray();

      const items = docs.map((doc) => ({
        id: doc._id.toString(),
        username: doc.username,
        type: doc.type,
        amount: doc.amount,
        date: doc.date,
        description: doc.description,
        category: doc.category,
      }));

      return res.status(200).json({ transactions: items });
    }

    // CREATE: Insert a new expense or income record linked to username
    if (req.method === "POST") {
      const username = normalizeUsername(body.username);
      const type = body.type === "income" ? "income" : body.type === "expense" ? "expense" : "";
      const amount = Number(body.amount);
      const date = typeof body.date === "string" ? body.date.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";

      if (!username || !type || !Number.isFinite(amount) || amount <= 0 || !date || !description || !category) {
        return res.status(400).json({ error: "All transaction fields are required." });
      }

      const newDoc = { username, type, amount, date, description, category };
      const result = await transactions.insertOne(newDoc);

      return res.status(201).json({
        transaction: { id: result.insertedId.toString(), ...newDoc },
      });
    }

    // UPDATE: Edit an existing transaction only if both id and username match
    if (req.method === "PUT") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      const username = normalizeUsername(body.username);
      const type = body.type === "income" ? "income" : body.type === "expense" ? "expense" : "";
      const amount = Number(body.amount);
      const date = typeof body.date === "string" ? body.date.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";

      if (!id || !ObjectId.isValid(id) || !username) {
        return res.status(400).json({ error: "Valid transaction id and username are required." });
      }

      if (!type || !Number.isFinite(amount) || amount <= 0 || !date || !description || !category) {
        return res.status(400).json({ error: "All transaction fields are required." });
      }

      const updatedFields = { type, amount, date, description, category };
      const result = await transactions.updateOne(
        { _id: new ObjectId(id), username },
        { $set: updatedFields }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({ error: "Transaction not found." });
      }

      return res.status(200).json({
        transaction: { id, username, ...updatedFields },
      });
    }

    // DELETE: Remove a transaction only if both id and username match
    if (req.method === "DELETE") {
      const id =
        (typeof req.query.id === "string" ? req.query.id.trim() : "") ||
        (typeof body.id === "string" ? body.id.trim() : "");
      const username = normalizeUsername(req.query.username || body.username);

      if (!id || !ObjectId.isValid(id) || !username) {
        return res.status(400).json({ error: "Valid transaction id and username are required." });
      }

      const result = await transactions.deleteOne({ _id: new ObjectId(id), username });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: "Transaction not found." });
      }

      return res.status(200).json({ deletedId: id });
    }

    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    console.error("Transactions API error:", error);
    return res.status(500).json({ error: "Failed to process transaction request." });
  }
}
