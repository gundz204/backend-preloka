const Review = require("../models/Review");
const Order = require("../models/Order");
const Item = require("../models/OrderItem");
const Product = require("../models/Product");

// ========================== CREATE REVIEW ==========================
exports.createReview = async (req, res) => {
  try {
    const { orderId, productId, rating, comment } = req.body;
    const buyer = req.user?._id;

    // Validasi input
    if (!orderId || !productId || !rating) {
      return res
        .status(400)
        .json({ msg: "Order ID, Product ID, dan rating wajib diisi" });
    }

    // Pastikan order ada
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ msg: "Order tidak ditemukan" });

    // Cari item yang sesuai di database
    const item = await Item.findOne({
      order: orderId,
      product: productId,
    });

    if (!item) {
      return res
        .status(404)
        .json({ msg: "Item dengan produk ini tidak ditemukan di order" });
    }

    // Cek apakah produk sudah dikonfirmasi
    if (!item.isConfirmed) {
      return res
        .status(400)
        .json({ msg: "Konfirmasi penerimaan produk sebelum memberikan review" });
    }

    // Cek apakah sudah direview
    if (item.isReviewed) {
      return res.status(400).json({
        msg: "Anda sudah memberikan review untuk produk ini",
      });
    }

    // Cek apakah review sudah ada
    const existingReview = await Review.findOne({
      order: orderId,
      product: productId,
      buyer: buyer,
    });

    if (existingReview) {
      return res.status(400).json({
        msg: "Anda sudah memberikan review untuk produk ini di order ini",
      });
    }

    // Buat review baru
    const review = await Review.create({
      order: orderId,
      product: productId,
      buyer,
      rating,
      comment,
    });

    // Update status item agar tidak bisa direview ulang
    item.isReviewed = true;
    await item.save();

    res.status(201).json({
      msg: "Review berhasil dikirim",
      review,
    });
  } catch (err) {
    console.error("Error saat membuat review:", err);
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
