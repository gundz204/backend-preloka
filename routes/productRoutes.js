const express = require("express");
const router = express.Router();
const {
    createProduct,
    updateStockAndPrice,
    updateProductDetail,
    getPendingProducts,
    approveProduct,
    rejectProduct,
    getVerifiedProducts,
    getProductDetail,
    getSellerProducts,
    sellerOrAdmin,
    deleteProduct
} = require("../controllers/productController");
const upload = require("../middleware/uploadMiddleware");
const { protect, sellerOnly, adminOnly } = require("../middleware/authMiddleware");

// Seller only
router.post(
    "/",
    protect,
    sellerOnly,
    upload.array("images", 5),
    createProduct
);
router.put("/:id/stock-price", protect, sellerOnly, updateStockAndPrice);
router.put("/:id/update", protect, sellerOnly, upload.array("images", 5), updateProductDetail);
router.delete("/:id", protect, sellerOnly, deleteProduct);

// Admin only
router.get("/admin/pending", protect, adminOnly, getPendingProducts);
router.patch("/admin/approve/:id", protect, adminOnly, approveProduct);
router.patch("/admin/reject/:id", protect, adminOnly, rejectProduct);

//seller only
router.get("/seller", protect, sellerOnly, getSellerProducts)

// Public
router.get("/", getVerifiedProducts);
router.get("/seller", getVerifiedProducts);
router.get("/:id", getProductDetail);

module.exports = router;
