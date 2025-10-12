const express = require("express");
const { protect, sellerOnly } = require("../middleware/authMiddleware");
const {
  createOrder,
  midtransNotification,
  confirmOrderReceived,
  withdrawBalance,
  getUserOrders,
  getSellerOrders,
  updateOrderStatus, // optional tambahan kalau mau tampilkan pesanan untuk seller
} = require("../controllers/orderController");

const router = express.Router();

router.post("/", protect, createOrder);
router.get("/", protect, getUserOrders);
router.patch("/:orderId/confirm", protect, confirmOrderReceived);
router.post("/midtrans-notification", midtransNotification);

router.patch("/:orderId/status", protect, sellerOnly, updateOrderStatus);
router.get("/seller", protect, sellerOnly, getSellerOrders);

module.exports = router;
