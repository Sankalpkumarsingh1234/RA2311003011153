const axios = require('axios');
const path = require('path');
const { Log, configureLogger } = require('../logging_middleware/index');

const API_URL = 'http://20.207.122.201/evaluation-service/notifications';
const AUTH_TOKEN = process.argv[2] || ''; 

// Configure the remote logger
if (AUTH_TOKEN) {
    configureLogger(AUTH_TOKEN);
}

const WEIGHTS = {
    'Placement': 3,
    'Result': 2,
    'Event': 1
};

function comparePriority(a, b) {
    const weightA = WEIGHTS[a.Type] || 0;
    const weightB = WEIGHTS[b.Type] || 0;

    if (weightA !== weightB) {
        return weightA - weightB; 
    }

    const timeA = new Date(a.Timestamp).getTime();
    const timeB = new Date(b.Timestamp).getTime();
    return timeA - timeB; 
}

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
            this.heap[0] = item;
            this.sinkDown(0);
        }
    }

    bubbleUp(index) {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);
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

    getSortedTop() {
        return [...this.heap].sort((a, b) => comparePriority(b, a));
    }
}

async function fetchAndProcessNotifications() {
    try {
        if (!AUTH_TOKEN) {
            Log('backend', 'error', 'api', "Authorization token missing.");
            console.log("Please provide an Authorization token.");
            return;
        }

        Log('backend', 'info', 'service', 'Fetching notifications for Priority Inbox');
        
        const response = await axios.get(API_URL, {
            headers: { 'Authorization': AUTH_TOKEN }
        });

        const notifications = response.data.notifications;
        Log('backend', 'info', 'service', `Received ${notifications.length} notifications.`);

        const k = 10;
        const minHeap = new MinHeap(k);

        for (const notification of notifications) {
            minHeap.push(notification);
        }

        const top10 = minHeap.getSortedTop();
        
        Log('backend', 'info', 'service', 'Successfully calculated Top 10 Priority Inbox.');
        
        console.log("=== TOP 10 PRIORITY INBOX ===");
        top10.forEach((n, i) => {
            console.log(`${i + 1}. [${n.Type}] (Weight: ${WEIGHTS[n.Type]}) - ${n.Message} (Time: ${n.Timestamp})`);
        });

    } catch (error) {
        Log('backend', 'error', 'api', `Failed to fetch notifications: ${error.message}`);
        console.error("Error:", error.message);
    }
}

fetchAndProcessNotifications();
