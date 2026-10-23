package controllers

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
)

// ResearchController is the gateway to the CaseLedger pipeline service
// (hybrid retrieval -> multi-hop reasoning -> prediction -> citation verification).
type ResearchController struct {
	pipelineURL string
	client      *http.Client
}

func NewResearchController() *ResearchController {
	url := os.Getenv("PIPELINE_URL")
	if url == "" {
		url = "http://127.0.0.1:9000"
	}
	// Local LLM inference can take a few minutes per request
	return &ResearchController{pipelineURL: url, client: &http.Client{Timeout: 10 * time.Minute}}
}

func (rc *ResearchController) forward(c *gin.Context, method, path string, body io.Reader) {
	req, err := http.NewRequestWithContext(c.Request.Context(), method, rc.pipelineURL+path, body)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := rc.client.Do(req)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "CaseLedger pipeline service is unreachable: " + err.Error()})
		return
	}
	defer resp.Body.Close()

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Failed to read pipeline response"})
		return
	}
	c.Data(resp.StatusCode, "application/json", data)
}

// Research runs the full verified research pipeline for a case.
func (rc *ResearchController) Research(c *gin.Context) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request body"})
		return
	}
	rc.forward(c, http.MethodPost, "/api/research", bytes.NewReader(body))
}

// Health reports the status of the pipeline, verifier and local LLM.
func (rc *ResearchController) Health(c *gin.Context) {
	rc.forward(c, http.MethodGet, "/api/health", nil)
}

// Stats reports knowledge-base statistics.
func (rc *ResearchController) Stats(c *gin.Context) {
	rc.forward(c, http.MethodGet, "/api/stats", nil)
}
