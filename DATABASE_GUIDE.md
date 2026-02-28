# SQLite Foreign Key Management Guide

This guide explains how foreign keys are managed in the AnonCall application to ensure data integrity.

## 1. Enforcement
Foreign keys are NOT enabled by default in SQLite. We enable them on every connection in `server.ts`:

```typescript
const db = new Database("anoncall.db");
db.pragma('foreign_keys = ON');
```

## 2. Schema Design
We use `ON DELETE CASCADE` to ensure that when a parent record (like a User or Room) is deleted, all associated child records (Messages, Contacts, Subscriptions) are automatically removed.

### Example: Messages Table
```sql
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  -- ...
  FOREIGN KEY(room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE
);
```

## 3. Correct Operations

### Safe Insertion
Always verify the parent record exists before inserting a child record.

**Correct (Server-side):**
```typescript
const room = db.prepare("SELECT id FROM rooms WHERE id = ?").get(roomId);
if (!room) throw new Error("Room does not exist");

db.prepare("INSERT INTO messages ...").run(...);
```

### Safe Deletion
Because of `ON DELETE CASCADE`, you only need to delete the parent.

**Correct:**
```typescript
// This will automatically delete all messages in this room
db.prepare("DELETE FROM rooms WHERE id = ?").run(roomId);
```

## 4. Troubleshooting "FOREIGN KEY constraint failed"
If you see this error, check the following:
1.  **Missing Parent**: Are you trying to add a message to a `room_id` that doesn't exist?
2.  **Invalid User**: Are you trying to add a contact with a `user_id` that isn't in the `users` table?
3.  **Order of Operations**: Ensure the parent is created *before* the child.

## 5. Testing
You can test the constraints using the **"Test Database Constraints"** button in the app's Diagnostics menu. It will attempt an invalid insertion and verify that the database correctly rejects it.
