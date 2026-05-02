const express = require('express');
const scheduler = require('./scheduler');
const logger = require('../logging_middleware/index');

const app = express();
app.use(express.json());


app.use((req, res, next) => {
    logger.info(`Incoming request: ${req.method} ${req.url}`, req.body);
    next();
});

app.post('/schedule', async (req, res) => {
    const startTime = Date.now();
    try {
        const authToken = req.headers['authorization'];
        if (!authToken) {
            return res.status(401).json({ error: 'Authorization header is required' });
        }
        
        const result = await scheduler.calculateSchedule(authToken);
        const responseTime = Date.now() - startTime;

        logger.info('Schedule calculated successfully', { responseTime, result });


        res.json({
            ...result,
            responseTimeMs: responseTime
        });
    } catch (error) {
        logger.error('Error calculating schedule', error.message);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    logger.info(`Server started on port ${PORT}`);
});
