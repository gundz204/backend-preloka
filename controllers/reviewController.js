const Review = require("../models/Review");
const Order = require("../models/Order");
const Product = require("../models/Product");

// ========================== CREATE REVIEW ==========================
exports.createReview = async (req, res) => {
    try {
        const { orderId, productId, rating, comment } = req.body;
        const buyer = req.user._id;

        // Validasi input dasar
        if (!orderId || !productId || !rating) {
            return res.status(400).json({ msg: "Order ID, Product ID, dan rating wajib diisi" });
        }

        // Pastikan order-nya ada
        const order = await Order.findById(orderId);
        if (!order) return res.status(404).json({ msg: "Order not found" });

        // Cek apakah produk memang ada di dalam order itu
        const item = order.items.find(
            (i) => i.product.toString() === productId.toString()
        );
        if (!item)
            return res.status(404).json({ msg: "Product not found in this order" });

        // Pastikan user sudah konfirmasi order
        if (!item.isConfirmed)
            return res.status(400).json({ msg: "Confirm product before reviewing" });

        // Cek apakah review dengan kombinasi (orderId, productId, buyer) sudah ada
        const existingReview = await Review.findOne({
            order: orderId,
            product: productId,
            buyer: buyer,
        });

        if (existingReview) {
            return res.status(400).json({
                msg: "You have already reviewed this product for this order",
            });
        }

        // Simpan review baru
        const review = await Review.create({
            order: orderId,
            product: productId,
            buyer,
            rating,
            comment,
        });

        // Tandai item di order bahwa sudah direview
        item.isReviewed = true;
        await order.save();

        res.status(201).json({ msg: "Review submitted successfully", review });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: err.message });
    }
};

// ========================== GET REVIEWS BY PRODUCT ==========================
exports.getProductReviews = async (req, res) => {
    try {
        const { productId } = req.params;

        const reviews = await Review.find({ product: productId })
            .populate("buyer", "name")
            .sort({ createdAt: -1 });

        res.status(200).json({ msg: "Reviews fetched", reviews });
    } catch (err) {
        res.status(500).json({ msg: err.message });
    }
};

// ========================== GET USER REVIEWS ==========================
exports.getUserReviews = async (req, res) => {
    try {
        const reviews = await Review.find({ buyer: req.user._id })
            .populate("product", "name images")
            .sort({ createdAt: -1 });

        res.status(200).json({ msg: "User reviews fetched", reviews });
    } catch (err) {
        res.status(500).json({ msg: err.message });
    }
};
