const express = require("express");
const router = express.Router();
const { protect, adminOnly, sellerOnly } = require("../middleware/authMiddleware");
const {
  requestWithdraw,
  getUserWithdraws,
  getAllWithdraws,
  approveWithdraw,
  rejectWithdraw,
} = require("../controllers/withdrawController");

// Seller routes
router.post("/", protect, sellerOnly,requestWithdraw);
router.get("/my", protect, sellerOnly, getUserWithdraws);

// Admin routes
router.get("/", protect, adminOnly, getAllWithdraws);
router.put("/:id/approve", protect, adminOnly, approveWithdraw);
router.put("/:id/reject", protect, adminOnly, rejectWithdraw);

module.exports = router;
