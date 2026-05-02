const express = require('express');
const scheduler = require('./scheduler');
const { Log, configureLogger } = require('../logging_middleware/index');

const app = express();
app.use(express.json());

app.use((req, res, next) => {
    const authToken = req.headers['authorization'];
    if (authToken) {
        configureLogger(authToken);
    }
    
    Log('backend', 'info', 'route', `Incoming request: ${req.method} ${req.url}`);
    next();
});

app.post('/schedule', async (req, res) => {
    const startTime = Date.now();
    try {
        const authToken = req.headers['authorization'];
        if (!authToken) {
            Log('backend', 'warn', 'auth', 'Authorization header is missing');
            return res.status(401).json({ error: 'Authorization header is required' });
        }
        
        Log('backend', 'info', 'controller', 'Starting schedule calculation');
        const result = await scheduler.calculateSchedule(authToken);
        const responseTime = Date.now() - startTime;
        
        Log('backend', 'info', 'controller', `Schedule calculated successfully in ${responseTime}ms`);
        
        res.json({
            ...result,
            responseTimeMs: responseTime
        });
    } catch (error) {
        Log('backend', 'error', 'handler', `Error calculating schedule: ${error.message}`);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    // Note: without auth token, this log might not be sent to test server
    Log('backend', 'info', 'utils', `Server started on port ${PORT}`);
    console.log(`Server started on port ${PORT}`);
});
