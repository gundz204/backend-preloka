const express = require("express");
const router = express.Router();
const { 
  register, 
  login, 
  verifyEmail,
  requestSeller,
  getSellerRequests, 
  approveSeller, 
  rejectSeller,
  deleteUser,
  getUserByToken
} = require("../controllers/authController");

const { protect, adminOnly } = require("../middleware/authMiddleware");

// Auth
router.post("/register", register);
router.get("/verify/:token", verifyEmail);
router.post("/login", login);
router.post("/request-seller", protect, requestSeller);
router.get("/profile", protect, getUserByToken);

// Admin only routes
router.get("/admin/seller-requests", protect, adminOnly, getSellerRequests);
router.patch("/admin/approve-seller/:id", protect, adminOnly, approveSeller);
router.patch("/admin/reject-seller/:id", protect, adminOnly, rejectSeller);
router.delete("/admin/delete-user/:id", protect, adminOnly, deleteUser);

module.exports = router;
