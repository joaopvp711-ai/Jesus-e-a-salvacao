import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import Database from "better-sqlite3";
import webpush from "web-push";

const db = new Database("anoncall.db");
db.pragma('foreign_keys = ON');

// VAPID keys should be generated once and stored in .env
// For this demo, we'll generate them if not present or use defaults
const vapidKeys = webpush.generateVAPIDKeys();
webpush.setVapidDetails(
  'mailto:example@yourdomain.org',
  process.env.VAPID_PUBLIC_KEY || vapidKeys.publicKey,
  process.env.VAPID_PRIVATE_KEY || vapidKeys.privateKey
);

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT UNIQUE,
    google_id TEXT UNIQUE,
    user_code TEXT UNIQUE NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(contact_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, contact_id)
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    is_private INTEGER DEFAULT 0,
    is_direct INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    content TEXT NOT NULL,
    type TEXT DEFAULT 'text',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(room_id) REFERENCES rooms(id) ON DELETE CASCADE,
    FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    user_id TEXT PRIMARY KEY,
    subscription_json TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Migration: Ensure is_direct column exists
try {
  db.prepare("ALTER TABLE rooms ADD COLUMN is_direct INTEGER DEFAULT 0").run();
} catch (e) {}

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: 1e8, // 100MB
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  // API Routes
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  function generateUserCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed confusing chars like I, O, 0, 1
    let code = '';
    for (let i = 0; i < 6; i++) {
      if (i === 3) code += '-';
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  app.get("/api/auth/google/url", (req, res) => {
    const baseUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      access_type: 'offline',
      prompt: 'consent'
    });
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
    res.json({ url });
  });

  app.get("/api/auth/google/callback", async (req, res) => {
    const { code, error } = req.query;
    const baseUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const redirectUri = `${baseUrl}/api/auth/google/callback`;

    if (error) {
      console.error("Google OAuth error:", error);
      return res.send(`
        <html>
          <body style="background: #050505; color: white; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: '${error}' }, '*');
                window.close();
              }
            </script>
            <div style="text-align: center;">
              <h2>Authentication Failed</h2>
              <p>${error}</p>
              <button onclick="window.close()" style="background: #ef4444; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">Close Window</button>
            </div>
          </body>
        </html>
      `);
    }

    try {
      // Exchange code for tokens
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: code as string,
          client_id: process.env.GOOGLE_CLIENT_ID || '',
          client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      const tokens = await tokenResponse.json();
      if (tokens.error) throw new Error(tokens.error_description || tokens.error);

      // Get user info
      const userResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      const googleUser = await userResponse.json();

      // Register or login user
      let user = db.prepare("SELECT * FROM users WHERE google_id = ? OR email = ?").get(googleUser.sub, googleUser.email);
      
      if (!user) {
        const id = uuidv4();
        const userCode = generateUserCode();
        db.prepare("INSERT INTO users (id, username, email, google_id, user_code) VALUES (?, ?, ?, ?, ?)")
          .run(id, googleUser.name || googleUser.email.split('@')[0], googleUser.email, googleUser.sub, userCode);
        user = { id, username: googleUser.name, email: googleUser.email, google_id: googleUser.sub, user_code: userCode };
      }

      // Send success message to parent window and close popup
      res.send(`
        <html>
          <body style="background: #050505; color: white; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ 
                  type: 'OAUTH_AUTH_SUCCESS', 
                  user: ${JSON.stringify(user)} 
                }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <div style="text-align: center;">
              <h2 style="color: #10b981;">Authentication Successful!</h2>
              <p>You can close this window now.</p>
            </div>
          </body>
        </html>
      `);
    } catch (err: any) {
      console.error("OAuth Callback Error:", err);
      res.send(`
        <html>
          <body style="background: #050505; color: white; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: '${err.message}' }, '*');
                window.close();
              }
            </script>
            <div style="text-align: center;">
              <h2 style="color: #ef4444;">Authentication Error</h2>
              <p>${err.message}</p>
              <button onclick="window.close()" style="background: #ef4444; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer;">Close Window</button>
            </div>
          </body>
        </html>
      `);
    }
  });

  app.post("/api/users/register", (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: "Username required" });

    let userCode = generateUserCode();
    let attempts = 0;
    while (attempts < 10) {
      try {
        const id = uuidv4();
        db.prepare("INSERT INTO users (id, username, user_code) VALUES (?, ?, ?)").run(id, username, userCode);
        return res.json({ id, username, user_code: userCode });
      } catch (e: any) {
        if (e.message.includes("UNIQUE constraint failed: users.user_code")) {
          userCode = generateUserCode();
          attempts++;
        } else {
          throw e;
        }
      }
    }
    res.status(500).json({ error: "Failed to generate unique code" });
  });

  app.get("/api/users/search/:code", (req, res) => {
    const { code } = req.params;
    const user = db.prepare("SELECT id, username, user_code FROM users WHERE user_code = ?").get(code);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  });

  app.get("/api/contacts/:userId", (req, res) => {
    const { userId } = req.params;
    const contacts = db.prepare(`
      SELECT u.id as contact_id, u.username as contact_name, u.user_code as contact_code 
      FROM contacts c 
      JOIN users u ON c.contact_id = u.id 
      WHERE c.user_id = ?
    `).all(userId);
    res.json(contacts);
  });

  app.post("/api/contacts/add", (req, res) => {
    const { userId, contactId } = req.body;
    try {
      // Check if both users exist
      const user1 = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
      const user2 = db.prepare("SELECT id FROM users WHERE id = ?").get(contactId);
      
      if (!user1 || !user2) {
        return res.status(404).json({ error: "One or both users not found" });
      }

      db.prepare("INSERT INTO contacts (id, user_id, contact_id) VALUES (?, ?, ?)").run(uuidv4(), userId, contactId);
      res.json({ success: true });
    } catch (e: any) {
      if (e.message.includes("UNIQUE constraint failed")) {
        return res.status(400).json({ error: "Contact already added" });
      }
      if (e.message.includes("FOREIGN KEY constraint failed")) {
        return res.status(400).json({ error: "Invalid user or contact ID" });
      }
      console.error("Add contact error:", e.message);
      res.status(500).json({ error: "Failed to add contact" });
    }
  });

  app.post("/api/rooms/direct", (req, res) => {
    const { user1Id, user2Id, user2Name } = req.body;
    
    // Deterministic ID for 1-on-1 chats
    const roomId = [user1Id, user2Id].sort().join("_");
    
    const existing = db.prepare("SELECT * FROM rooms WHERE id = ?").get(roomId);
    if (existing) {
      return res.json(existing);
    }
    
    db.prepare("INSERT INTO rooms (id, name, is_private, is_direct) VALUES (?, ?, 1, 1)")
      .run(roomId, `Chat with ${user2Name}`);
    
    res.json({ id: roomId, name: `Chat with ${user2Name}`, is_private: 1, is_direct: 1 });
  });

  app.get("/api/rooms/public", (req, res) => {
    const rooms = db.prepare("SELECT * FROM rooms WHERE is_private = 0 ORDER BY created_at DESC").all();
    res.json(rooms);
  });

  app.get("/api/notifications/vapid-public-key", (req, res) => {
    res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || vapidKeys.publicKey });
  });

  app.post("/api/notifications/subscribe", (req, res) => {
    const { userId, subscription } = req.body;
    try {
      // Check if user exists
      const user = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      db.prepare("INSERT OR REPLACE INTO subscriptions (user_id, subscription_json) VALUES (?, ?)")
        .run(userId, JSON.stringify(subscription));
      res.status(201).json({});
    } catch (e: any) {
      console.error("Subscription error:", e.message);
      res.status(500).json({ error: "Failed to subscribe" });
    }
  });

  app.post("/api/rooms", (req, res) => {
    const { name, isPrivate } = req.body;
    const id = uuidv4();
    db.prepare("INSERT INTO rooms (id, name, is_private) VALUES (?, ?, ?)").run(id, name, isPrivate ? 1 : 0);
    res.json({ id, name, isPrivate });
  });

  app.post("/api/debug/test-db", (req, res) => {
    try {
      // Test 1: Invalid insertion (non-existent room)
      try {
        db.prepare("INSERT INTO messages (id, room_id, sender_id, sender_name, content) VALUES (?, ?, ?, ?, ?)")
          .run(uuidv4(), "non-existent-room", "non-existent-user", "Test", "Test Content");
        return res.status(500).json({ error: "Database failed to enforce foreign key constraint" });
      } catch (e: any) {
        if (!e.message.includes("FOREIGN KEY constraint failed")) {
          throw e;
        }
      }

      // Test 2: Valid insertion and cascade delete
      const userId = uuidv4();
      const roomId = uuidv4();
      db.prepare("INSERT INTO users (id, username, user_code) VALUES (?, ?, ?)").run(userId, "Test User", "TST-001");
      db.prepare("INSERT INTO rooms (id, name) VALUES (?, ?)").run(roomId, "Test Room");
      db.prepare("INSERT INTO messages (id, room_id, sender_id, sender_name, content) VALUES (?, ?, ?, ?, ?)")
        .run(uuidv4(), roomId, userId, "Test User", "Test Content");
      
      // Cascade delete
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      const msg = db.prepare("SELECT * FROM messages WHERE sender_id = ?").get(userId);
      if (msg) return res.status(500).json({ error: "Cascade delete failed" });

      db.prepare("DELETE FROM rooms WHERE id = ?").run(roomId);

      res.json({ success: true, message: "Database constraints and cascade delete verified" });
    } catch (err: any) {
      console.error("Database test error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  async function sendPushNotification(userId: string, payload: any) {
    const sub = db.prepare("SELECT subscription_json FROM subscriptions WHERE user_id = ?").get(userId);
    if (!sub) return;

    try {
      const pushSubscription = JSON.parse(sub.subscription_json);
      await webpush.sendNotification(pushSubscription, JSON.stringify(payload));
    } catch (err: any) {
      console.error(`Push error for user ${userId}:`, err.statusCode, err.message);
      // If the subscription is no longer valid (410 Gone, 404 Not Found, or 403 Forbidden), remove it
      if (err.statusCode === 410 || err.statusCode === 404 || err.statusCode === 403) {
        console.log(`Removing invalid subscription for user ${userId} due to status code ${err.statusCode}`);
        db.prepare("DELETE FROM subscriptions WHERE user_id = ?").run(userId);
      }
    }
  }

  // Socket.io Logic
  const onlineUsers = new Map<string, string>(); // socketId -> userId

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("register-user", (userId) => {
      onlineUsers.set(socket.id, userId);
      io.emit("online-users", Array.from(new Set(onlineUsers.values())));
    });

    socket.on("join-room", ({ roomId, username }) => {
      socket.join(roomId);
      socket.to(roomId).emit("user-joined", { userId: socket.id, username });
      
      // Send message history
      const messages = db.prepare("SELECT * FROM messages WHERE room_id = ? ORDER BY created_at ASC LIMIT 50").all(roomId);
      socket.emit("message-history", messages);
    });

    socket.on("send-message", (data) => {
      const { roomId, content, senderName, type } = data;
      const senderUserId = onlineUsers.get(socket.id);
      
      if (!senderUserId) {
        console.error("User not registered for socket:", socket.id);
        return;
      }

      // Verify room exists
      const room = db.prepare("SELECT * FROM rooms WHERE id = ?").get(roomId);
      if (!room) {
        console.error("Room not found:", roomId);
        return;
      }

      const messageId = uuidv4();
      try {
        db.prepare("INSERT INTO messages (id, room_id, sender_id, sender_name, content, type) VALUES (?, ?, ?, ?, ?, ?)")
          .run(messageId, roomId, senderUserId, senderName, content, type || 'text');
        
        io.to(roomId).emit("new-message", {
          id: messageId,
          room_id: roomId,
          sender_id: senderUserId,
          sender_name: senderName,
          content,
          type: type || 'text',
          created_at: new Date().toISOString()
        });

        // Notify other users in the room
        if (room.is_direct) {
          // Find the other user in a direct chat
          const userIds = roomId.split("_");
          const recipientUserId = userIds.find(id => id !== senderUserId);
          
          if (recipientUserId) {
            sendPushNotification(recipientUserId, {
              title: `New message from ${senderName}`,
              body: type === 'audio' ? 'Sent a voice message' : content.substring(0, 100),
              url: `/`
            });
          }
        }
      } catch (err: any) {
        console.error("Failed to insert message:", err.message);
      }
    });

    // WebRTC Signaling
    socket.on("call-user", ({ to, offer, fromName, type }) => {
      // Use socket.to(to) to broadcast to the room EXCEPT the sender
      socket.to(to).emit("incoming-call", { from: socket.id, offer, fromName, type });

      // Push notification for calls
      const recipientUserId = onlineUsers.get(to); // This assumes 'to' is a socket ID
      // Wait, in direct calls 'to' is the room ID? No, in App.tsx startCall(activeRoom!.id, ...)
      // Actually, in server.ts: socket.to(to).emit(...) where 'to' is roomId.
      // We need to notify the specific user.
      
      const room = db.prepare("SELECT * FROM rooms WHERE id = ?").get(to);
      if (room && room.is_direct) {
        const userIds = to.split("_");
        const senderUserId = onlineUsers.get(socket.id);
        const targetUserId = userIds.find(id => id !== senderUserId);
        
        if (targetUserId) {
          sendPushNotification(targetUserId, {
            title: `Incoming ${type} call`,
            body: `${fromName} is calling you...`,
            url: `/`,
            actions: [
              { action: 'answer', title: 'Answer' },
              { action: 'decline', title: 'Decline' }
            ]
          });
        }
      }
    });

    socket.on("answer-call", ({ to, answer }) => {
      // Send directly to the specific user who called
      io.to(to).emit("call-answered", { from: socket.id, answer });
    });

    socket.on("ice-candidate", ({ to, candidate }) => {
      io.to(to).emit("ice-candidate", { from: socket.id, candidate });
    });

    socket.on("end-call", ({ to }) => {
      io.to(to).emit("call-ended", { from: socket.id });
    });

    socket.on("disconnect", () => {
      console.log("User disconnected:", socket.id);
      onlineUsers.delete(socket.id);
      io.emit("online-users", Array.from(new Set(onlineUsers.values())));
      io.emit("user-disconnected", socket.id);
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
