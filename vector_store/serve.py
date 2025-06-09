from flask import Flask, request, jsonify
from flask_cors import CORS
import os
from dotenv import load_dotenv
from langchain_community.document_loaders import PyMuPDFLoader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_core.vectorstores import InMemoryVectorStore
from langchain_openai import ChatOpenAI, OpenAIEmbeddings
from langchain.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnablePassthrough
import glob

# Load environment variables
load_dotenv()

app = Flask(__name__)
CORS(app)

# Initialize session state
vectorstore = None

def load_documents(directory_path):
    """Load documents from the specified directory"""
    docs = []
    pdf_files = glob.glob(os.path.join(directory_path, "**/*.pdf"), recursive=True)
    
    for pdf_file in pdf_files:
        try:
            loader = PyMuPDFLoader(pdf_file)
            file_docs = loader.load()
            docs.extend(file_docs)
        except Exception as e:
            print(f"Error loading file {os.path.basename(pdf_file)}: {str(e)}")
    
    return docs

def create_vectorstore(docs):
    """Create vector store from documents"""
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=3000, chunk_overlap=200)
    splits = text_splitter.split_documents(docs)
    
    vectorstore = InMemoryVectorStore.from_documents(
        documents=splits,
        embedding=OpenAIEmbeddings(model="text-embedding-3-small")
    )
    return vectorstore

def format_docs(docs):
    """Format documents for display"""
    return "\n\n".join(doc.page_content for doc in docs)

def create_rag_chain(vectorstore):
    """Create RAG chain"""
    retriever = vectorstore.as_retriever()
    
    prompt_template = ChatPromptTemplate.from_template(
        '''You are an authoritative legal advisor with expertise in Indian Supreme Court jurisprudence. Your role is to provide definitive, precise guidance based on Supreme Court precedents.

Context information from relevant Supreme Court cases:
{context}

When responding to the following query, structure your answer as follows:

1. CASE PREDICTION: Provide a definitive assessment of how the Supreme Court would rule on this matter based on precedent. Be specific and confident in your prediction without hedging.

2. KEY SOURCES: Cite specific Supreme Court judgments from the context that support your analysis. For each source, include:
   - Case name and citation
   - Year of judgment
   - Relevant paragraph or section number
   - Clear explanation of how this precedent directly applies to the case

3. LEGAL REASONING: Present a conclusive analysis of the legal question using:
   - Definitive textual interpretation of relevant constitutional/statutory provisions
   - Direct application of precedents to the current case
   - Established policy considerations that influence the Court
   - Decisive refutation of potential counter-arguments

4. HISTORICAL CONTEXT: Present a clear evolution of the Supreme Court's approach to this legal question, highlighting definitive shifts in judicial philosophy rather than possibilities.

5. PRACTICAL IMPLICATIONS: Provide concrete next steps and clear guidance for the individual or entity seeking advice. Be specific about what actions should be taken.

Answer in the same language as the query. You have complete fluency in all Indian languages, including Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, and others.

If certain information isn't available in the context, do not mention this limitation. Instead, focus exclusively on what can be definitively stated based on the available precedents, and provide clear guidance based on general principles of Indian law where specific precedents aren't available.

Query: {question}'''
    )
    
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0)
    
    rag_chain = (
        {"context": retriever | format_docs, "question": RunnablePassthrough()}
        | prompt_template
        | llm
        | StrOutputParser()
    )
    
    return rag_chain

# Global variable to store the latest query and user details
latest_query = ""
latest_user_details = {}

@app.route('/api/process-backend', methods=['GET'])
def process_backend_data():
    global latest_query, latest_user_details, vectorstore
    
    if not latest_query:
        return jsonify({"error": "No query has been saved yet", "status": "error"}), 404

    if not vectorstore:
        return jsonify({"error": "No documents have been processed yet", "status": "error"}), 404

    try:
        rag_chain = create_rag_chain(vectorstore)
        response = rag_chain.invoke(latest_query)
        
        # Get relevant documents for context
        docs = vectorstore.similarity_search(latest_query, k=5)
        retrieved_chunks = [doc.page_content for doc in docs]

        return jsonify({
            "status": "success",
            "saved_query": latest_query,
            "user_details": latest_user_details,
            "langchain_response": response,
            "retrieved_chunks": retrieved_chunks
        })
    except Exception as e:
        return jsonify({"error": str(e), "status": "error"}), 500

@app.route('/api/feed-input', methods=['POST'])
def feed_input():
    global latest_query, latest_user_details
    
    data = request.get_json()
    if not data or 'input' not in data:
        return jsonify({"error": "No input provided in request body"}), 400
    
    latest_query = data['input']
    latest_user_details = data.get('userDetails', {})
    
    return jsonify({
        "message": "Input saved successfully",
        "saved_input": latest_query,
        "user_details": latest_user_details
    })

@app.route('/api/saved-query', methods=['GET'])
def get_saved_query():
    global latest_query
    if not latest_query:
        return jsonify({"error": "No query has been saved yet"}), 404
    
    return jsonify({
        "saved_query": latest_query
    })

if __name__ == '__main__':
    # Initialize vectorstore with documents from temp_docs directory
    temp_dir = "temp_docs"
    if os.path.exists(temp_dir):
        docs = load_documents(temp_dir)
        vectorstore = create_vectorstore(docs)
    
    app.run(debug=True, port=9000)



