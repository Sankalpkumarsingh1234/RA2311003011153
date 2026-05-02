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

**Is this query accurate?**
Yes, the query is functionally accurate for fetching a specific student's unread notifications sorted by recency.

**Why is this slow?**
With 5,000,000 rows, if there is no composite index, the database must scan a massive number of rows to find those belonging to `studentID = 1042` and `isRead = false`, and then perform an expensive in-memory sort operation to `ORDER BY createdAt DESC`.

**What would you change and what would be the likely computation cost?**
I would add a **Composite Index** on `(studentID, isRead, createdAt DESC)`. 
- **Computation Cost:** The read cost drops dramatically from `O(N)` (table scan + memory sort) to `O(log M + L)`, where `M` is the size of the index tree and `L` is the number of rows fetched. Since the index pre-sorts the rows, the database skips the sorting step entirely.

**Is adding indexes on every column effective?**
**No, this is terrible advice.** Indexes consume disk space and severely degrade write performance. Every time an `INSERT`, `UPDATE`, or `DELETE` occurs, the database must synchronously update all corresponding indexes. In a high-throughput notification system, over-indexing will cripple the database's ability to handle bulk writes.

**Query to find all students who got a placement notification in the last 7 days:**
```sql
SELECT DISTINCT studentID 
FROM notifications 
WHERE notificationType = 'Placement' 
  AND createdAt >= NOW() - INTERVAL '7 days';
```

---

# Stage 4

## Solving DB Overwhelm on Page Load
Fetching notifications on every single page load (Polling) is highly inefficient and creates an unnecessary flood of read queries to the database.

**Suggested Solutions:**
1. **Caching Layer (Redis)**: 
   - Cache the top 20 unread notifications for active students in a fast, in-memory datastore like Redis. 
   - **Tradeoffs**: Extremely fast read performance and massive reduction in DB load. However, it introduces cache invalidation complexity (the cache must be updated whenever a notification is sent or marked as read) and incurs additional RAM/infrastructure costs.
   
2. **WebSocket / Server-Sent Events (Push Model)**: 
   - Instead of the client asking the server for notifications on every page load, maintain a persistent connection. The server pushes updates to the client *only* when a new notification is generated.
   - **Tradeoffs**: Completely eliminates redundant network requests and DB polling. However, maintaining thousands of persistent WebSocket connections requires careful tuning of API Gateways/Load Balancers and increases server memory consumption.

---

# Stage 5

## Flaws in the Proposed Bulk Notification Implementation
```python
function notify_all(student_ids: array, message: string):
    for student_id in student_ids:
        send_email(student_id, message) # calls Email API
        save_to_db(student_id, message) # DB insert
        push_to_app(student_id, message)
```

**Shortcomings Observed:**
1. **Synchronous & Blocking**: The loop runs sequentially. If `send_email` takes 500ms, processing 50,000 students will take almost 7 hours, leaving the connection hanging.
2. **Lack of Fault Tolerance**: As seen in the logs, if the email API fails or rate-limits midway, the script crashes. 200 students missed the email, and retrying the whole function will send duplicates to the successful ones.
3. **Coupling**: The internal system (`save_to_db`) is tightly coupled to the external dependency (`send_email`). 

**Should saving to DB and sending email happen together?**
**No.** Database insertion is an internal, fast, and reliable process. Sending an email relies on external third-party APIs which are slow, subject to rate limits, and prone to network errors. They must be decoupled using asynchronous **Message Queues**.

**Revised Architecture & Pseudocode:**
We should use a Message Broker (like RabbitMQ or Kafka) to achieve reliability and speed. The API instantly saves to the DB and pushes an event to a queue. Background workers pull from the queue, sending emails at a controlled rate and handling retries independently without affecting the main application.

```python
# API Endpoint Handler
function notify_all(student_ids: array, message: string):
    # 1. Bulk DB Insert (Fastest way to write to SQL)
    bulk_save_to_db(student_ids, message)
    
    # 2. Push to asynchronous queues
    for student_id in student_ids:
        publish_to_queue("email_queue", student_id, message)
        publish_to_queue("push_queue", student_id, message)
    
    return "Notifications scheduled successfully"

# Independent Background Worker (Consumes "email_queue")
function email_worker():
    while job = consume_from_queue("email_queue"):
        try:
            send_email(job.student_id, job.message)
            mark_job_complete(job.id)
        except EmailAPIError:
            # Safely retry this specific email later using Exponential Backoff
            requeue_job_with_delay(job, delay=5_minutes)
```

---

# Stage 6

## Priority Inbox Strategy
To introduce a Priority Inbox that displays the top 'n' most important notifications efficiently, we must process notifications based on:
1. **Weight**: Placement (3) > Result (2) > Event (1).
2. **Recency**: Newer timestamps have higher priority if weights are equal.

**How to maintain the top 10 efficiently as new notifications come in:**
Sorting the entire list of notifications every time a new one arrives is an `O(N log N)` operation, which is inefficient. 

Instead, we maintain the top 10 using a **Min-Heap (Priority Queue)** constrained to a size of `n=10`. 
- Our Min-Heap is ordered such that the *least* important notification among the top 10 sits at the root.
- When a new notification arrives, we compare it with the root. If the new notification has a higher priority (weight + recency) than the root, we remove the root and insert the new notification. 
- This ensures we only perform `O(log n)` operations per incoming notification. Since `n` is fixed at 10, the time complexity is essentially `O(1)`, allowing us to process millions of incoming notifications seamlessly with `O(n)` memory.

*(The code implementation for this logic is provided in `notification_app_be/priority_inbox.js`)*
