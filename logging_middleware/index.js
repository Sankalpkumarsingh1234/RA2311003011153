const axios = require('axios');

const LOG_API_URL = 'http://20.207.122.201/evaluation-service/logs';
let authToken = '';

const configureLogger = (token) => {
    authToken = token;
};

const Log = (stack, level, pkg, message) => {
    if (!authToken) return;
    
    // Fire and forget API call
    axios.post(LOG_API_URL, {
        stack,
        level,
        package: pkg,
        message
    }, {
        headers: {
            'Authorization': authToken
        }
    }).catch(err => {
        // Silently catch error to prevent application crash on log failure
    });
};

module.exports = { Log, configureLogger };
