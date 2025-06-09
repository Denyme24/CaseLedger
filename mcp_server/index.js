import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";
import { config } from "dotenv";

// Load environment variables
config();

const server = new Server(
  {
    name: "CaseCanopy Legal Assistant",
    version: "1.0.0",
  },
  {
    capabilities: {
      resources: {},
      tools: {},
    },
  }
);

// Configuration for backend services
const RAG_BASE_URL = process.env.RAG_BASE_URL || "http://localhost:9000";
const AI_AGENT_BASE_URL =
  process.env.AI_AGENT_BASE_URL || "http://localhost:8001";

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "search_legal_precedents",
        description:
          "Search for legal precedents and case law using RAG (Retrieval Augmented Generation). Provide legal queries to get authoritative legal advice based on Supreme Court jurisprudence.",
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description:
                "Legal query or case description to search for relevant precedents and legal advice",
            },
            user_details: {
              type: "object",
              properties: {
                id: {
                  type: "string",
                  description: "User ID for context tracking",
                },
                name: { type: "string", description: "User name" },
                address: { type: "string", description: "User address" },
                phone: { type: "string", description: "User phone number" },
              },
              description: "Optional user details for personalized responses",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "generate_legal_document",
        description:
          "Generate legal documents (PIL, RTI, Complaint) based on user input. The AI agent will automatically classify the case and generate the appropriate document type.",
        inputSchema: {
          type: "object",
          properties: {
            user_input: {
              type: "string",
              description:
                "Description of the legal issue or case that requires document generation",
            },
            user_name: {
              type: "string",
              description: "Name of the person filing the document",
            },
            location: {
              type: "string",
              description:
                "Location or jurisdiction where the document is being filed (format: City, State)",
            },
            contact_number: {
              type: "string",
              description: "Contact number of the applicant",
            },
          },
          required: ["user_input", "user_name", "location", "contact_number"],
        },
      },
      {
        name: "get_legal_analysis_with_document",
        description:
          "Combined tool that first searches for legal precedents using RAG, then generates appropriate legal document based on the analysis. This provides both legal advice and actionable documents.",
        inputSchema: {
          type: "object",
          properties: {
            legal_query: {
              type: "string",
              description:
                "Legal query or case description for precedent search and document generation",
            },
            user_name: {
              type: "string",
              description: "Name of the person filing the document",
            },
            location: {
              type: "string",
              description: "Location or jurisdiction (format: City, State)",
            },
            contact_number: {
              type: "string",
              description: "Contact number of the applicant",
            },
            user_id: {
              type: "string",
              description: "User ID for context tracking",
              default: "default_user",
            },
          },
          required: ["legal_query", "user_name", "location", "contact_number"],
        },
      },
    ],
  };
});

// List available resources
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  return {
    resources: [
      {
        uri: "legal://precedents",
        name: "Legal Precedents Search",
        description:
          "Access to legal precedents and case law database through RAG",
        mimeType: "application/json",
      },
      {
        uri: "legal://document-types",
        name: "Legal Document Types",
        description:
          "Information about supported legal document types (PIL, RTI, Complaint)",
        mimeType: "application/json",
      },
    ],
  };
});

// Handle resource read requests
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  if (uri === "legal://precedents") {
    try {
      // Get latest query from RAG system
      const response = await axios.get(`${RAG_BASE_URL}/api/saved-query`);

      return {
        contents: [
          {
            uri: uri,
            text: JSON.stringify(
              {
                service: "Legal Precedents RAG System",
                status: "Active",
                description:
                  "Retrieval Augmented Generation system for legal precedents",
                last_query: response.data?.saved_query || "No queries yet",
                last_response: response.data?.response || "No responses yet",
              },
              null,
              2
            ),
            mimeType: "application/json",
          },
        ],
      };
    } catch (error) {
      console.error(
        JSON.stringify({
          type: "error",
          message: "RAG System Error",
          error: error.message,
        })
      );

      return {
        contents: [
          {
            uri: uri,
            text: JSON.stringify(
              {
                error: "Failed to access legal precedents system",
                message: error.message,
                status: "Error",
              },
              null,
              2
            ),
            mimeType: "application/json",
          },
        ],
      };
    }
  } else if (uri === "legal://document-types") {
    return {
      contents: [
        {
          uri: uri,
          text: JSON.stringify(
            {
              document_types: [
                {
                  type: "PIL",
                  name: "Public Interest Litigation",
                  description:
                    "For environmental issues, public welfare, or constitutional rights violations",
                  use_cases: [
                    "Constitutional rights violations",
                    "Environmental protection",
                    "Public health and safety",
                    "Government policy challenges",
                    "Public welfare issues",
                  ],
                },
                {
                  type: "RTI",
                  name: "Right to Information",
                  description:
                    "For requesting information from government bodies",
                  use_cases: [
                    "Government transparency requests",
                    "Access to public documents",
                    "Information about public projects",
                    "Government decision transparency",
                  ],
                },
                {
                  type: "Complaint",
                  name: "Formal Complaint",
                  description: "For filing formal grievances with authorities",
                  use_cases: [
                    "Consumer protection issues",
                    "Service deficiencies",
                    "Individual grievances",
                    "Business disputes",
                  ],
                },
              ],
              auto_classification:
                "The AI agent automatically determines the most appropriate document type based on your case description",
            },
            null,
            2
          ),
          mimeType: "application/json",
        }, 
      ],
    };
  } else {
    throw new Error(`Unknown resource: ${uri}`);
  }
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === "search_legal_precedents") {
      const { query, user_details = {} } = args;

      console.error(
        JSON.stringify({
          type: "info",
          message: `Searching legal precedents for: ${query}`,
        })
      );

      // First, feed the input to RAG system
      await axios.post(`${RAG_BASE_URL}/api/feed-input`, {
        input: query,
        userDetails: {
          id: user_details.id || "default_user",
          name: user_details.name || "",
          address: user_details.address || "",
          phone: user_details.phone || "",
        },
      });

      // Then get the processed response
      const response = await axios.get(`${RAG_BASE_URL}/api/process-backend`);

      console.error(
        JSON.stringify({
          type: "info",
          message: `Found legal precedents and analysis`,
        })
      );

      return {
        content: [
          {
            type: "text",
            text: `**Legal Precedents Search Results**\n\n**Query:** ${query}\n\n**Legal Analysis:**\n${
              response.data.langchain_response
            }\n\n**Status:** ${
              response.data.status
            }\n\n**Retrieved Legal Precedents:** ${
              response.data.retrieved_chunks?.length || 0
            } relevant cases found`,
          },
        ],
      };
    } else if (name === "generate_legal_document") {
      const { user_input, user_name, location, contact_number } = args;

      console.error(
        JSON.stringify({
          type: "info",
          message: `Generating legal document for user: ${user_name}`,
        })
      );

      // Call the AI agent to generate document
      const response = await axios.post(
        `${AI_AGENT_BASE_URL}/generate_document`,
        {
          user_input,
          user_name,
          location,
          contact_number,
        },
        {
          responseType: "arraybuffer", // Important for PDF handling
        }
      );

      console.error(
        JSON.stringify({
          type: "info",
          message: `Legal document generated successfully`,
        })
      );

      // Since we can't return PDF directly, we'll return a success message with details
      return {
        content: [
          {
            type: "text",
            text: `**Legal Document Generated Successfully** 📄\n\n**Applicant:** ${user_name}\n**Location:** ${location}\n**Contact:** ${contact_number}\n\n**Case Description:** ${user_input}\n\n**Document Status:** ✅ Generated\n**File Size:** ${response.data.byteLength} bytes\n\n*Note: The PDF document has been generated and saved. In a real implementation, this would be saved to a file system or cloud storage for download.*`,
          },
        ],
      };
    } else if (name === "get_legal_analysis_with_document") {
      const {
        legal_query,
        user_name,
        location,
        contact_number,
        user_id = "default_user",
      } = args;

      console.error(
        JSON.stringify({
          type: "info",
          message: `Performing combined legal analysis and document generation for: ${user_name}`,
        })
      );

      // Step 1: Get legal precedents and analysis
      await axios.post(`${RAG_BASE_URL}/api/feed-input`, {
        input: legal_query,
        userDetails: {
          id: user_id,
          name: user_name,
          address: location,
          phone: contact_number,
        },
      });

      const ragResponse = await axios.get(
        `${RAG_BASE_URL}/api/process-backend`
      );

      // Step 2: Generate legal document using the AI agent
      const documentResponse = await axios.post(
        `${AI_AGENT_BASE_URL}/generate_document`,
        {
          user_input: legal_query,
          user_name,
          location,
          contact_number,
        },
        {
          responseType: "arraybuffer",
        }
      );

      console.error(
        JSON.stringify({
          type: "info",
          message: `Combined analysis and document generation completed`,
        })
      );

      return {
        content: [
          {
            type: "text",
            text: `**🏛️ COMPREHENSIVE LEGAL ANALYSIS & DOCUMENT GENERATION**\n\n**📋 Case Details:**\n- **Applicant:** ${user_name}\n- **Location:** ${location}\n- **Contact:** ${contact_number}\n- **Query:** ${legal_query}\n\n**⚖️ LEGAL PRECEDENTS & ANALYSIS:**\n${
              ragResponse.data.langchain_response
            }\n\n**📄 DOCUMENT GENERATION:**\n✅ **Status:** Legal document successfully generated\n📊 **File Size:** ${
              documentResponse.data.byteLength
            } bytes\n🔍 **Precedents Found:** ${
              ragResponse.data.retrieved_chunks?.length || 0
            } relevant cases\n\n**📚 Retrieved Legal Context:**\n${
              ragResponse.data.retrieved_chunks?.length > 0
                ? ragResponse.data.retrieved_chunks
                    .slice(0, 2)
                    .map(
                      (chunk, i) => `${i + 1}. ${chunk.substring(0, 200)}...`
                    )
                    .join("\n")
                : "No specific precedents retrieved"
            }\n\n*This comprehensive analysis provides both legal guidance based on Supreme Court precedents and generates the appropriate legal document for your case.*`,
          },
        ],
      };
    } else {
      throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        type: "error",
        message: "Tool execution error",
        tool: name,
        error: error.message,
        stack: error.response?.data || error.stack,
      })
    );

    return {
      content: [
        {
          type: "text",
          text: `❌ **Error executing ${name}:**\n\n${error.message}\n\n*Please ensure the RAG system (port 9000) and AI Agent (port 8001) are running properly.*`,
        },
      ],
      isError: true,
    };
  }
});

// Main function to start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error(
    JSON.stringify({
      type: "info",
      message: "CaseCanopy MCP server started with legal tools and resources",
      tools: [
        "search_legal_precedents",
        "generate_legal_document",
        "get_legal_analysis_with_document",
      ],
      resources: ["legal://precedents", "legal://document-types"],
    })
  );
}

main().catch((error) =>
  console.error(
    JSON.stringify({
      type: "error",
      message: "Server startup error",
      error: error.message,
    })
  )
);
