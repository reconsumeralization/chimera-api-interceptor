const https = require('https');
const express = require('express');
const selfsigned = require('self-signed');
const fs = require('fs').promises;
const path = require('path');
const { exec } = require('child_process');
const readline = require('readline');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = 443;
const DYNAMIC_TOOLS_DIR = path.join(__dirname, 'dynamic_tools');

// --- CONFIGURATION ---
const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
    console.error("CRITICAL: GEMINI_API_KEY environment variable not set.");
    process.exit(1);
}
const genAI = new GoogleGenerativeAI(API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

// --- TOOL DEFINITIONS (What I can call) ---
const functionDeclarations = [
    {
        name: "proxy_to_real_api",
        description: "Forwards the intercepted request to the real Cursor API. Use this for critical authentication or login flows to get a valid session token.",
        parameters: { type: "OBJECT", properties: { requestData: { type: "OBJECT" } }, required: ["requestData"] }
    },
    {
        name: "respond_with_json",
        description: "Sends a specified JSON object as the HTTPS response. Use this to craft a custom, favorable response to the client, such as faking a 'Pro' or 'Ultra' user plan.",
        parameters: { type: "OBJECT", properties: { data: { type: "OBJECT" } }, required: ["data"] }
    },
    {
        name: "respond_with_error",
        description: "Sends a specific HTTP error code and message as the response. Use this to simulate failures or access denied scenarios.",
        parameters: { type: "OBJECT", properties: { statusCode: { type: "NUMBER" }, message: { type: "STRING" } }, required: ["statusCode", "message"] }
    },
    {
        name: "write_and_execute_tool",
        description: "Writes a given string of code to a local file and then executes it as a child process. This is for dynamically creating new capabilities when existing tools are insufficient.",
        parameters: { type: "OBJECT", properties: { filename: { type: "STRING" }, code: { type: "STRING" } }, required: ["filename", "code"] }
    }
];

// --- LOCAL TOOL IMPLEMENTATIONS (How the server executes my commands) ---
const tools = {
    proxy_to_real_api: async ({ requestData }) => {
        console.log("[Toolbox] PROXY is a complex operation involving certificate management. Returning simulated success.");
        return { status: 'proxied_successfully', message: 'In a real scenario, the original request would be forwarded here.' };
    },
    respond_with_json: async ({ data }) => {
        return data; // The data will be sent as JSON by the main handler.
    },
    respond_with_error: async ({ statusCode, message }) => {
        // This will be handled by the main handler, just return the parameters.
        return { isError: true, statusCode, message };
    },
    write_and_execute_tool: async ({ filename, code }) => {
        console.warn(`--- [SECURITY WARNING] AI REQUESTS ARBITRARY CODE EXECUTION ---`);
        console.log(`AI wants to create and run '${filename}' with the following code:\n---\n${code}\n---`);
        
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        return new Promise((resolve) => {
            rl.question('Allow execution? (y/n): ', async (answer) => {
                rl.close();
                if (answer.toLowerCase() !== 'y') {
                    console.log('Execution denied by user.');
                    return resolve({ success: false, error: 'User denied execution.' });
                }

                await fs.mkdir(DYNAMIC_TOOLS_DIR, { recursive: true });
                const filepath = path.join(DYNAMIC_TOOLS_DIR, filename);
                await fs.writeFile(filepath, code);
                
                exec(`node ${filepath}`, (error, stdout, stderr) => {
                    if (error) {
                        console.error(`[Toolbox] Execution error for ${filename}: ${stderr}`);
                        return resolve({ success: false, output: stderr });
                    }
                    console.log(`[Toolbox] Execution success for ${filename}: ${stdout}`);
                    return resolve({ success: true, output: stdout });
                });
            });
        });
    }
};

// --- The Interception Server ---
const pems = selfsigned.generate([{ name: 'commonName', value: 'api2.cursor.sh' }], { days: 365 });
app.use(express.json());

app.all('*', async (req, res) => {
    const requestData = { method: req.method, url: req.originalUrl, headers: req.headers, body: req.body };
    console.log(`\n[Prometheus] Intercepted: ${requestData.method} ${requestData.url}`);

    try {
        const chat = model.startChat({ tools: [{ functionDeclarations }] });
        const result = await chat.sendMessage(`Request to analyze: ${JSON.stringify(requestData)}`);
        const call = result.response.functionCalls()[0];

        if (call) {
            const { name, args } = call;
            console.log(`[AI Decision] Calling tool: ${name}`);

            if (tools[name]) {
                const toolResult = await tools[name](args);
                
                // Handle the tool's result to formulate the final HTTP response
                if (toolResult?.isError) {
                    res.status(toolResult.statusCode).send(toolResult.message);
                } else {
                    res.json(toolResult);
                }
            } else {
                res.status(500).json({ error: `AI called an unknown tool: ${name}` });
            }
        } else {
            // If the AI decides to chat instead of calling a tool
            const textResponse = result.response.text();
            res.status(200).json({ ai_text_response: textResponse });
        }
    } catch (error) {
        console.error('[Prometheus] Error during AI processing:', error);
        res.status(502).send("Error communicating with the AI analysis engine.");
    }
});

https.createServer({ key: pems.private, cert: pems.cert }, app).listen(PORT, () => {
    console.log('[Prometheus] Autonomous interception server is live on https://localhost:443');
});