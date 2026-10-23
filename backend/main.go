package main

import (
	"context"
	"log"
	"os"
	"time"

	"caseledger/backend/routes"

	"github.com/joho/godotenv"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func main() {
	// All service configuration lives in config/env/ at the repo root
	if err := godotenv.Load("../config/env/backend.env"); err != nil {
		log.Println("Warning: ../config/env/backend.env not found, using process environment")
	}

	// Create upload directory if it doesn't exist
	if err := os.MkdirAll("./data", 0755); err != nil {
		log.Fatalf("Failed to create upload directory: %v", err)
	}

	// Connect to MongoDB
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	client, err := mongo.Connect(ctx, options.Client().ApplyURI(getenv("MONGODB_URI", "mongodb://127.0.0.1:27017")))
	if err != nil {
		log.Fatalf("Failed to connect to MongoDB: %v", err)
	}
	defer client.Disconnect(context.Background())

	// Ping MongoDB; research routes do not need it, so keep serving if it is down
	if err := client.Ping(ctx, nil); err != nil {
		log.Printf("Warning: MongoDB unreachable (%v) - auth/admin routes will fail until it is started", err)
	}

	db := client.Database(getenv("MONGODB_DB", "caseledger"))

	// Setup router with all routes
	router := routes.SetupRouter(db)

	// Start server
	if err := router.Run(":" + getenv("PORT", "8000")); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}
