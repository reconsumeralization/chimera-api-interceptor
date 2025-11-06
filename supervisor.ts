import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from '@google/generative-ai';
import { StdioServerParameters, stdio_client, ClientSession } from 'mcp';
import * as path from 'path';

// --- Configuration ---
const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) throw new Error("GEMINI_API_KEY environment variable not set.");

const genAI = new GoogleGenerativeAI(API_KEY);

const model = genAI.getGenerativeModel({
  model: "gemini-1.5-flash-latest",
  // System instructions tell the model its role and how to behave.
  systemInstruction: "You are an expert developer assistant. Your role is to analyze user requests and file changes, and then use the available tools to provide a helpful response or perform an action. Be proactive.",
});

// --- Cell Definitions as MCP Server Parameters ---
const parserCellParams = new StdioServerParameters({
    command: "node",
    args: [path.resolve(process.cwd(), "dist/cells/parser.mcp.js")],
});

const formatterCellParams = new StdioServerParameters({
    command: "node",
    args: [path.resolve(process.cwd(), "dist/cells/formatter.mcp.js")],
});

async function main() {
    console.log("[Supervisor] Booting Odyssey Nexus Microkernel...");

    // Connect to all cells using the MCP stdio_client
    async with stdio_client(parserCellParams) as [parserRead, parserWrite],
               stdio_client(formatterCellParams) as [formatterRead, formatterWrite] {
        
        // Create an MCP client session for each cell
        async with ClientSession(parserRead, parserWrite) as parserSession,
                   ClientSession(formatterRead, formatterWrite) as formatterSession {
            
            console.log("[Supervisor] All cells are online. Initializing Gemini session...");

            // The tools array now simply passes the MCP sessions to the Gemini model.
            // The SDK will handle discovering the functions (e.g., 'parse_and_diff') from each tool.
            const chat = model.startChat({
                tools: [parserSession, formatterSession],
            });

            console.log("✅ Odyssey Nexus is operational. Ready for prompts.");
            console.log("----------------------------------------------------");

            // --- Example Workflow ---
            const prompt = `
                A user just modified the file 'src/api.ts'. The new content is: "export function newApi(){return 1;}".
                First, please parse this file to check for semantic changes.
                Second, format the code.
                Finally, report a summary of what you did.
            `;
            
            console.log(`[User Prompt] ${prompt.trim()}`);
            
            const result = await chat.sendMessage(prompt);
            const response = result.response;
            
            // The SDK's automatic function calling handles the back-and-forth.
            // We just print the final, user-friendly text response.
            console.log("----------------------------------------------------");
            console.log("[Final Response]", response.text());
        }
    }
}

main().catch(console.error);