const express = require("express");
const {
  addToCart,
  getCartByUser,
  updateCartQty,
  deleteCartItem,
} = require("../controllers/cartController");
const { protect } = require("../middleware/authMiddleware"); // import middleware auth

const router = express.Router();

// Semua route dilindungi dengan middleware protect
router.post("/add", protect, addToCart);
router.get("/", protect, getCartByUser);
router.put("/:id", protect, updateCartQty);
router.delete("/:id", protect, deleteCartItem);

module.exports = router;
