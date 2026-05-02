const axios = require('axios');

const REGISTER_URL = 'http://20.207.122.201/evaluation-service/register';
const AUTH_URL = 'http://20.207.122.201/evaluation-service/auth';

// -------------------------------------------------------------
// STEP 1: Fill in your details below
// -------------------------------------------------------------
const myDetails = {
    email: "YOUR_EMAIL@abc.edu",
    name: "YOUR NAME",
    mobileNo: "YOUR_MOBILE",
    githubUsername: "YOUR_GITHUB_USERNAME",
    rollNo: "YOUR_ROLL_NO",
    accessCode: "YOUR_ACCESS_CODE" // The code given to you for the test
};

// -------------------------------------------------------------
// STEP 2: Run this file using `node auth_helper.js`
// -------------------------------------------------------------

async function authenticate() {
    try {
        console.log("=== Attempting to Register ===");
        let clientID = '';
        let clientSecret = '';

        try {
            const regResponse = await axios.post(REGISTER_URL, myDetails);
            console.log("✅ Registration Successful!");
            console.log("IMPORTANT: Save these credentials securely!");
            console.log(regResponse.data);
            
            clientID = regResponse.data.clientID;
            clientSecret = regResponse.data.clientSecret;
        } catch (err) {
            if (err.response && err.response.status === 400) {
                console.log("⚠️ Registration failed (You might be already registered).");
                console.log("If you are already registered, please paste your clientID and clientSecret below to proceed.");
                
                // If you already have them, hardcode them here:
                clientID = "YOUR_EXISTING_CLIENT_ID"; 
                clientSecret = "YOUR_EXISTING_CLIENT_SECRET";

                if (clientID === "YOUR_EXISTING_CLIENT_ID") {
                    console.error("❌ Please update the script with your saved clientID and clientSecret, then run again.");
                    return;
                }
            } else {
                throw err;
            }
        }

        console.log("\n=== Fetching Authorization Token ===");
        const authPayload = {
            email: myDetails.email,
            name: myDetails.name,
            rollNo: myDetails.rollNo,
            accessCode: myDetails.accessCode,
            clientID: clientID,
            clientSecret: clientSecret
        };

        const authResponse = await axios.post(AUTH_URL, authPayload);
        console.log("✅ Token Fetched Successfully!\n");
        
        const token = `${authResponse.data.token_type} ${authResponse.data.access_token}`;
        console.log("Copy the following token and use it for the other APIs:\n");
        console.log(token);
        console.log("\n---------------------------------------------------");
        console.log("Example usage for Stage 6:");
        console.log(`node notification_app_be/priority_inbox.js "${token}"`);
        
    } catch (error) {
        console.error("❌ Error occurred:");
        console.error(error.response ? error.response.data : error.message);
    }
}

authenticate();
