import { StdioServer, McpRequest, McpResponse, McpError } from 'mcp';
import Parser from 'tree-sitter';
import TypeScript from 'tree-sitter-typescript';

const parser = new Parser();
const lang = TypeScript.typescript;
parser.setLanguage(lang);

const treeCache = new Map<string, Parser.Tree>();

// This function is the "tool" that the Gemini model can call.
async function parseAndDiff(params: { path: string; content: string }): Promise<any> {
    const { path, content } = params;
    const oldTree = treeCache.get(path);
    const newTree = oldTree ? parser.parse(content, oldTree) : parser.parse(content);
    treeCache.set(path, newTree);
    
    // In a real implementation, a more sophisticated diff would occur here.
    const changes = oldTree ? [{ type: 'function_body_changed' }] : [{ type: 'file_added' }];
    
    return { status: 'success', path, changes };
}

// Create and run the MCP server.
const server = new StdioServer();
server.addMethod('parse_and_diff', parseAndDiff);
server.listen();

console.error('[ParserCell] MCP tool ready. Awaiting requests from Supervisor.');