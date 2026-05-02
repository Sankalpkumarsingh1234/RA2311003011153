const fs = require('fs');
const path = require('path');

const logFilePath = path.join(__dirname, '..', 'app.log');

const log = (level, message, ...args) => {
    const timestamp = new Date().toISOString();
    let formattedMessage = `${timestamp} [${level.toUpperCase()}] ${message}`;
    
    if (args.length > 0) {
        formattedMessage += ' ' + args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : arg).join(' ');
    }
    
    formattedMessage += '\n';

    // Append to file synchronously to ensure logs are written
    try {
        fs.appendFileSync(logFilePath, formattedMessage);
    } catch (err) {
        // Can't use console.log as per rules, so silently fail or write to a fallback file if possible
        // but fs.appendFileSync generally works.
    }
};

const logger = {
    info: (message, ...args) => log('info', message, ...args),
    error: (message, ...args) => log('error', message, ...args),
    warn: (message, ...args) => log('warn', message, ...args),
    debug: (message, ...args) => log('debug', message, ...args),
};

module.exports = logger;
