package controllers

import (
	"context"

	"caseledger/backend/models"
	"caseledger/backend/services"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type UserController struct {
	UserCollection *mongo.Collection
	EmailService   *services.EmailService
}

func NewUserController(db *mongo.Database) *UserController {
	return &UserController{
		UserCollection: db.Collection("users"),
		EmailService:   services.NewEmailService(),
	}
}

func (uc *UserController) GetUserDetails(c *gin.Context) {
	// Get user ID from the URL parameter
	userID := c.Param("id")
	if userID == "" {
		c.JSON(400, gin.H{"error": "User ID is required"})
		return
	}

	// Convert string ID to ObjectID
	objectID, err := primitive.ObjectIDFromHex(userID)
	if err != nil {
		c.JSON(400, gin.H{"error": "Invalid user ID format"})
		return
	}

	// Find user in database
	var user models.User
	err = uc.UserCollection.FindOne(context.Background(), bson.M{"_id": objectID}).Decode(&user)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			c.JSON(404, gin.H{"error": "User not found"})
			return
		}
		c.JSON(500, gin.H{"error": "Failed to fetch user details"})
		return
	}

	// Return user details (excluding password)
	c.JSON(200, gin.H{
		"id":           user.ID,
		"name":         user.Name,
		"email":        user.Email,
		"role":         user.Role,
		"documentPath": user.DocumentPath,
		"approve":      user.Approve,
		"phone":        user.Phone,
		"address":      user.Address,
	})
}

func (uc *UserController) GetAllUsers(c *gin.Context) {
	// Find all users in database
	cursor, err := uc.UserCollection.Find(context.Background(), bson.M{})
	if err != nil {
		c.JSON(500, gin.H{"error": "Failed to fetch users"})
		return
	}
	defer cursor.Close(context.Background())

	// Decode all users
	var users []models.User
	if err := cursor.All(context.Background(), &users); err != nil {
		c.JSON(500, gin.H{"error": "Failed to parse users"})
		return
	}

	// Create response without passwords
	var userResponses []gin.H
	for _, user := range users {
		userResponses = append(userResponses, gin.H{
			"name":         user.Name,
			"email":        user.Email,
			"role":         user.Role,
			"documentPath": user.DocumentPath,
			"approve":      user.Approve,
			"phone":        user.Phone,
			"address":      user.Address,
		})
	}

	c.JSON(200, userResponses)
}
