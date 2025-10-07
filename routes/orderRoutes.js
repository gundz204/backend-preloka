const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const {
  createOrder,
  midtransNotification,
  confirmOrderReceived,
  withdrawBalance,
  getUserOrders,
  getSellerOrders, // optional tambahan kalau mau tampilkan pesanan untuk seller
} = require("../controllers/orderController");

const router = express.Router();

/**
 * ======================== BUYER ROUTES ========================
 */

// Create new order (multi-seller checkout)
router.post("/", protect, createOrder);

// Get all orders of current buyer
router.get("/", protect, getUserOrders);

// Confirm order received (per seller order)
router.patch("/:orderId/confirm", protect, confirmOrderReceived);


/**
 * ======================== SELLER ROUTES ========================
 */

// (Opsional) Get all orders for seller dashboard
// router.get("/seller/orders", protect, getSellerOrders);

// Withdraw seller balance
router.post("/withdraw", protect, withdrawBalance);


/**
 * ======================== MIDTRANS CALLBACK ========================
 */

// Midtrans callback notification (public endpoint, no auth)
router.post("/midtrans-notification", midtransNotification);

module.exports = router;
