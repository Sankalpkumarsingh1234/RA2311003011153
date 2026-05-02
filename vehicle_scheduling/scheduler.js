const axios = require('axios');
const { Log } = require('../logging_middleware/index');

const DEPOT_API_URL = 'http://20.207.122.201/evaluation-service/depots';
const TASK_API_URL = 'http://20.207.122.201/evaluation-service/vehicles';
let AUTH_TOKEN = '';

function solveKnapsack(budget, tasks) {
    const n = tasks.length;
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

        Log('backend', 'info', 'service', 'Fetching depots from Evaluation API');
        const depotResponse = await axios.get(DEPOT_API_URL, { headers });
        const depots = depotResponse.data; 

        Log('backend', 'info', 'service', 'Fetching tasks from Evaluation API');
        const taskResponse = await axios.get(TASK_API_URL, { headers });
        const tasks = taskResponse.data.vehicles; 

        const results = [];

        Log('backend', 'info', 'service', `Calculating optimal schedule for ${depots.length} depots`);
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
        Log('backend', 'error', 'service', `Error in scheduler logic: ${error.message}`);
        throw error;
    }
}

module.exports = {
    calculateSchedule,
    solveKnapsack
};
