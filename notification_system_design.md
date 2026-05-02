# Stage 1

## Core Actions Identified
For a campus notification platform delivering real-time updates (Placements, Events, Results), the core actions the API should support are:
1. **Fetch Notifications**: Retrieve a paginated list of notifications for the logged-in student, with the ability to filter by read/unread status.
2. **Mark Notification as Read**: Update the status of a specific notification.
3. **Mark All as Read**: A bulk action to mark all unread notifications as read.
4. **Real-time Connection**: Establish a persistent connection for pushing live updates.

## REST API Endpoints & Contracts

### 1. Fetch Notifications
- **Endpoint**: `GET /api/v1/notifications`
- **Headers**:
  - `Authorization: Bearer <jwt_token>`
- **Query Parameters**:
  - `status` (optional): `unread` | `read` | `all` (default: `all`)
  - `limit` (optional): integer (default: 20)
  - `offset` (optional): integer (default: 0)
- **JSON Response** (200 OK):
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "type": "Placement", 
        "title": "Google Campus Drive",
        "message": "Google is visiting the campus on 25th Nov. Click here to register.",
        "isRead": false,
        "createdAt": "2023-11-20T10:00:00Z"
      }
    ],
    "pagination": {
      "total": 45,
      "limit": 20,
      "offset": 0
    }
  }
  ```

### 2. Mark Notification as Read
- **Endpoint**: `PATCH /api/v1/notifications/:id/read`
- **Headers**:
  - `Authorization: Bearer <jwt_token>`
- **JSON Request**: `{}` (Empty body, action is implied by URL)
- **JSON Response** (200 OK):
  ```json
  {
    "success": true,
    "message": "Notification marked as read successfully."
  }
  ```

### 3. Mark All Notifications as Read
- **Endpoint**: `PATCH /api/v1/notifications/read-all`
- **Headers**:
  - `Authorization: Bearer <jwt_token>`
- **JSON Request**: `{}` 
- **JSON Response** (200 OK):
  ```json
  {
    "success": true,
    "message": "All notifications marked as read."
  }
  ```

## Mechanism for Real-Time Notifications
To ensure students receive updates instantly without refreshing:
1. **WebSocket Protocol (WSS)**: Clients establish a persistent, bidirectional WebSocket connection to the server upon login (`wss://api.campus.com/v1/notifications/stream`).
2. **Message Broker Integration**: The backend utilizes a message broker like **Redis Pub/Sub** or **RabbitMQ**. When a new placement/event is created, an event is published to the broker.
3. **Push to Client**: The WebSocket server subscribes to these events and pushes the newly formatted notification JSON payload immediately to the specific connected student(s).

---

# Stage 2

## Persistent Storage Choice
**Suggestion**: **PostgreSQL** (Relational Database)
**Explanation**:
Notifications in this context have a highly structured and predictable schema. We need strong ACID compliance to ensure data integrity, especially for concurrent updates when users mark items as read. PostgreSQL is highly scalable, supports complex querying, and its advanced indexing capabilities (such as partial indexes) are extremely efficient for filtering unread notifications. 

## DB Schema

**Table: `students`**
- `id` (UUID, Primary Key)
- `name` (VARCHAR)
- `email` (VARCHAR, Unique)

**Table: `notifications`**
- `id` (UUID, Primary Key)
- `student_id` (UUID, Foreign Key -> students.id)
- `type` (VARCHAR) -- e.g., 'Placement', 'Event', 'Result'
- `title` (VARCHAR)
- `message` (TEXT)
- `is_read` (BOOLEAN, Default: false)
- `created_at` (TIMESTAMP, Default: CURRENT_TIMESTAMP)

## Handling Increasing Data Volume
**Problems at Scale**:
1. **Slow Queries**: Querying unread notifications will become extremely slow due to full table scans.
2. **Storage Bloat**: Keeping historical notifications forever increases storage costs and slows down index maintenance.
3. **Write Bottlenecks**: Broadcasting a notification to 50,000 students simultaneously causes massive write contention on the database.

**Solutions**:
1. **Indexing**: Implement B-Tree composite indexes on `(student_id, is_read, created_at)` to optimize read queries.
2. **Data Archival & TTL**: Implement an automated CRON job to archive notifications older than 6 months to a cheaper "cold" storage (like AWS S3) and delete them from the active PostgreSQL database.
3. **Batch Processing**: Use a background worker (via Kafka/RabbitMQ) to batch insert rows during massive broadcasts instead of inserting them synchronously.

## SQL Queries based on REST APIs

1. **Fetch Unread Notifications (GET)**
```sql
SELECT id, type, title, message, is_read, created_at 
FROM notifications 
WHERE student_id = 'user-uuid-here' AND is_read = false 
ORDER BY created_at DESC 
LIMIT 20 OFFSET 0;
```

2. **Mark as Read (PATCH /:id)**
```sql
UPDATE notifications 
SET is_read = true 
WHERE id = 'notification-uuid' AND student_id = 'user-uuid-here';
```

3. **Mark All as Read (PATCH /read-all)**
```sql
UPDATE notifications 
SET is_read = true 
WHERE student_id = 'user-uuid-here' AND is_read = false;
```

---

# Stage 3

## Optimizing the Slow Query
The provided query performing slowly is:
```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

**The Issue**: 
With 5,000,000 rows, if there is no index (or only an index on `studentID`), the database must fetch thousands of records for the student, filter for `isRead = false`, and then perform an expensive in-memory sort operation (`ORDER BY createdAt DESC`).

**The Solution**:
To optimize this, the previous developer should implement a **Composite Index**.

```sql
CREATE INDEX idx_notifications_student_unread_created 
ON notifications (studentID, isRead, createdAt DESC);
```

**Why this works**:
1. The index narrows down the search precisely by `studentID` and `isRead`.
2. Most importantly, by including `createdAt DESC` in the index, the resulting rows are **pre-sorted**. The database engine can simply read the first few rows directly from the B-Tree index without ever executing an expensive sorting operation.

**Advanced Optimization (Partial Index)**:
Since we almost exclusively query for *unread* notifications, we can save significant memory and disk space by creating a Partial Index:
```sql
CREATE INDEX idx_notifications_unread_only 
ON notifications (studentID, createdAt DESC)
WHERE isRead = false;
```
This partial index only stores rows where `isRead = false`, making the index much smaller, faster to traverse, and cheaper to maintain during writes.
