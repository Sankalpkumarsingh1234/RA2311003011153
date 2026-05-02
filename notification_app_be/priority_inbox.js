const axios = require('axios');
const fs = require('fs');
const path = require('path');

// Reusing the logger concept from Phase 1, we simulate it here to avoid strict dependency coupling if it fails.
const logFilePath = path.join(__dirname, '..', 'app.log');
const logger = {
    info: (msg, data = '') => {
        const line = `${new Date().toISOString()} [INFO] ${msg} ${JSON.stringify(data)}\n`;
        fs.appendFileSync(logFilePath, line);
    },
    error: (msg, err = '') => {
        const line = `${new Date().toISOString()} [ERROR] ${msg} ${err}\n`;
        fs.appendFileSync(logFilePath, line);
    }
};

const API_URL = 'http://20.207.122.201/evaluation-service/notifications';
const AUTH_TOKEN = process.argv[2] || ''; // Let user pass token as command line argument

const WEIGHTS = {
    'Placement': 3,
    'Result': 2,
    'Event': 1
};

// Returns positive if A has higher priority than B
// Returns negative if B has higher priority than A
function comparePriority(a, b) {
    const weightA = WEIGHTS[a.Type] || 0;
    const weightB = WEIGHTS[b.Type] || 0;

    if (weightA !== weightB) {
        return weightA - weightB; 
    }

    // If weights are equal, newer timestamp has higher priority
    const timeA = new Date(a.Timestamp).getTime();
    const timeB = new Date(b.Timestamp).getTime();
    return timeA - timeB; 
}

// Simple MinHeap implementation to efficiently maintain top 'k' items
class MinHeap {
    constructor(capacity) {
        this.capacity = capacity;
        this.heap = [];
    }

    push(item) {
        if (this.heap.length < this.capacity) {
            this.heap.push(item);
            this.bubbleUp(this.heap.length - 1);
        } else if (comparePriority(item, this.heap[0]) > 0) {
            // If new item is strictly greater priority than the minimum item (root)
            this.heap[0] = item;
            this.sinkDown(0);
        }
    }

    bubbleUp(index) {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);
            // If parent has lower priority than current, swap (since it's a MinHeap, lowest priority should be at top)
            if (comparePriority(this.heap[parentIndex], this.heap[index]) > 0) {
                [this.heap[parentIndex], this.heap[index]] = [this.heap[index], this.heap[parentIndex]];
                index = parentIndex;
            } else {
                break;
            }
        }
    }

    sinkDown(index) {
        const length = this.heap.length;
        while (true) {
            let smallest = index;
            const left = 2 * index + 1;
            const right = 2 * index + 2;

            if (left < length && comparePriority(this.heap[smallest], this.heap[left]) > 0) {
                smallest = left;
            }
            if (right < length && comparePriority(this.heap[smallest], this.heap[right]) > 0) {
                smallest = right;
            }

            if (smallest !== index) {
                [this.heap[index], this.heap[smallest]] = [this.heap[smallest], this.heap[index]];
                index = smallest;
            } else {
                break;
            }
        }
    }

    // Returns sorted array from highest priority to lowest
    getSortedTop() {
        // Sort descending
        return [...this.heap].sort((a, b) => comparePriority(b, a));
    }
}

async function fetchAndProcessNotifications() {
    try {
        if (!AUTH_TOKEN) {
            logger.error("Authorization token missing. Pass it as an argument: node priority_inbox.js <token>");
            console.log("Please provide an Authorization token.");
            return;
        }

        logger.info('Fetching notifications for Priority Inbox...');
        
        const response = await axios.get(API_URL, {
            headers: { 'Authorization': AUTH_TOKEN }
        });

        const notifications = response.data.notifications;
        logger.info(`Received ${notifications.length} notifications.`);

        // We want top 10
        const k = 10;
        const minHeap = new MinHeap(k);

        // Process stream of notifications efficiently
        for (const notification of notifications) {
            minHeap.push(notification);
        }

        const top10 = minHeap.getSortedTop();
        
        logger.info('Successfully calculated Top 10 Priority Inbox.');
        
        console.log("=== TOP 10 PRIORITY INBOX ===");
        top10.forEach((n, i) => {
            console.log(`${i + 1}. [${n.Type}] (Weight: ${WEIGHTS[n.Type]}) - ${n.Message} (Time: ${n.Timestamp})`);
        });

    } catch (error) {
        logger.error('Failed to fetch notifications', error.message);
        console.error("Error:", error.message);
    }
}

fetchAndProcessNotifications();
