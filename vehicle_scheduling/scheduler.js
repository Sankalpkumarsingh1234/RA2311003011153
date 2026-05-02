const axios = require('axios');
const logger = require('../logging_middleware/index');

const DEPOT_API_URL = 'http://20.207.122.201/evaluation-service/depots';
const TASK_API_URL = 'http://20.207.122.201/evaluation-service/vehicles';
let AUTH_TOKEN = ''; // Need to be provided by user, or passed in headers

/**
 * 0/1 Knapsack problem solver
 * @param {number} budget - Available mechanic-hours (capacity)
 * @param {Array} tasks - List of vehicle tasks (items)
 * @returns {Object} - Object containing maxScore, totalTime, and selectedTasks
 */
function solveKnapsack(budget, tasks) {
    const n = tasks.length;
    // DP table: dp[i][w] stores max score using first i items and weight limit w
    const dp = Array(n + 1).fill(null).map(() => Array(budget + 1).fill(0));

    for (let i = 1; i <= n; i++) {
        const task = tasks[i - 1];
        const weight = task.Duration;
        const value = task.Impact;

        for (let w = 1; w <= budget; w++) {
            if (weight <= w) {
                dp[i][w] = Math.max(
                    dp[i - 1][w],
                    dp[i - 1][w - weight] + value
                );
            } else {
                dp[i][w] = dp[i - 1][w];
            }
        }
    }

    // Backtrack to find selected tasks
    let maxScore = dp[n][budget];
    let w = budget;
    const selectedTasks = [];
    let totalTime = 0;

    for (let i = n; i > 0 && maxScore > 0; i--) {
        if (maxScore !== dp[i - 1][w]) {
            const task = tasks[i - 1];
            selectedTasks.push(task.TaskID);
            maxScore -= task.Impact;
            w -= task.Duration;
            totalTime += task.Duration;
        }
    }

    return {
        maxScore: dp[n][budget],
        totalTime,
        selectedTaskIDs: selectedTasks.reverse()
    };
}

async function calculateSchedule(authToken) {
    try {
        const token = authToken || AUTH_TOKEN;
        const headers = {
            'Authorization': token
        };

        logger.info('Fetching depots...');
        const depotResponse = await axios.get(DEPOT_API_URL, { headers });
        const depots = depotResponse.data; 

        logger.info('Fetching tasks...');
        const taskResponse = await axios.get(TASK_API_URL, { headers });
        const tasks = taskResponse.data.vehicles; 

        const results = [];

        // Assuming each depot is a separate scenario
        for (const depot of depots) {
            const budget = depot.MechanicHours;
            const depotId = depot.ID;
            
            const schedule = solveKnapsack(budget, tasks);
            
            results.push({
                depotId: depotId,
                mechanicHoursBudget: budget,
                totalTimeSpent: schedule.totalTime,
                totalImpactScore: schedule.maxScore,
                scheduledTasks: schedule.selectedTaskIDs
            });
        }

        return {
            status: 'Success',
            schedules: results
        };

    } catch (error) {
        logger.error('Error in scheduler logic', error.message);
        throw error;
    }
}

module.exports = {
    calculateSchedule,
    solveKnapsack
};
