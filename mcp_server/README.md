# CaseCanopy MCP Server

A Model Context Protocol (MCP) server that integrates CaseCanopy's RAG (Retrieval Augmented Generation) system and AI legal document generation agent for Claude Desktop.

## Features

This MCP server provides three powerful tools for legal assistance:

### 🔍 **search_legal_precedents**

- Search for legal precedents and case law using RAG
- Get authoritative legal advice based on Supreme Court jurisprudence
- Context-aware responses with memory tracking

### 📄 **generate_legal_document**

- Automatically generate legal documents (PIL, RTI, Complaint)
- AI agent classifies case type and generates appropriate document
- Supports multiple languages and professional formatting

### ⚖️ **get_legal_analysis_with_document**

- Combined tool providing both legal analysis AND document generation
- Comprehensive workflow: precedent search → legal advice → document creation
- Complete legal assistance in one step

## Resources

- **legal://precedents** - Access to legal precedents database
- **legal://document-types** - Information about supported document types

## Prerequisites

Before using this MCP server, ensure the following services are running:

1. **RAG System** (Port 9000)

   ```bash
   cd RAG
   python app.py
   ```

2. **AI Agent** (Port 8001)
   ```bash
   cd ai_agent
   uvicorn main:app --host 0.0.0.0 --port 8001
   ```

## Installation

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables:
   - Copy your OpenAI API key and other configs to `.env`
   - Default URLs: RAG (localhost:9000), AI Agent (localhost:8001)

## Usage with Claude Desktop

### 1. Add to Claude Desktop Configuration

Add this configuration to your Claude Desktop config file:

**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
**Linux:** `~/.config/claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "case-canopy-legal": {
      "command": "node",
      "args": ["C:/path/to/your/case-canopy/mcp_server/index.js"],
      "env": {
        "RAG_BASE_URL": "http://localhost:9000",
        "AI_AGENT_BASE_URL": "http://localhost:8001"
      }
    }
  }
}
```

### 2. Start Your Backend Services

```bash
# Terminal 1: Start RAG System
cd RAG
python app.py

# Terminal 2: Start AI Agent
cd ai_agent
uvicorn main:app --host 0.0.0.0 --port 8001
```

### 3. Restart Claude Desktop

Close and reopen Claude Desktop to load the MCP server.

## Example Usage in Claude

### Search Legal Precedents

```
Use the search_legal_precedents tool to find Supreme Court cases related to environmental pollution in industrial areas.
```

### Generate Legal Document

```
Use the generate_legal_document tool to create a complaint document for:
- Issue: Factory polluting nearby river water
- Name: Rajesh Kumar
- Location: Mumbai, Maharashtra
- Contact: +91-9876543210
```

### Complete Legal Analysis + Document

```
Use the get_legal_analysis_with_document tool for a comprehensive legal solution:
- Query: Industrial noise pollution affecting residential area
- Name: Priya Sharma
- Location: Delhi, Delhi
- Contact: +91-9123456789
```

## Document Types Supported

- **PIL (Public Interest Litigation)** - Environmental issues, constitutional rights, public welfare
- **RTI (Right to Information)** - Government transparency, information requests
- **Complaint** - Consumer issues, service deficiencies, individual grievances

## Architecture

```
Claude Desktop
      ↓
   MCP Server (index.js)
   ↙              ↘
RAG System    AI Agent
(Port 9000)   (Port 8001)
   ↓              ↓
Qdrant DB    Document Generator
(Legal Cases)   (PDF Output)
```

## Troubleshooting

1. **Connection Errors**: Ensure RAG system and AI agent are running on correct ports
2. **Authentication Issues**: Verify OpenAI API key in `.env` file
3. **Document Generation Fails**: Check if AI agent has proper templates and fonts
4. **Claude Desktop Not Loading**: Verify MCP server path in configuration

## Development

To run the MCP server standalone for testing:

```bash
npm start
```

For development with auto-reload:

```bash
npm run dev
```

## License

MIT - See main project license
