const Product = require("../models/Product");
const Category = require("../models/Category")
const jwt = require("jsonwebtoken");
const fs = require("fs");
const path = require("path");

// Seller create product
exports.createProduct = async (req, res) => {
  try {
    const { name, description, condition, category, price, stock } = req.body;

    // Ambil file gambar dari multer
    const images = req.files ? req.files.map(file => `/products/${file.filename}`) : [];

    const product = await Product.create({
      seller_id: req.user._id,
      name,
      description,
      condition,
      category,
      images,
      price,
      stock,
      isVerified: null,
      createdBy: req.user._id // juga dari token
    });

    res.status(201).json({
      msg: "Product created, waiting for admin approval",
      product
    });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// Seller update stock & price langsung
exports.updateStockAndPrice = async (req, res) => {
  try {
    const { id } = req.params;
    const { stock, price } = req.body;

    const product = await Product.findOneAndUpdate(
      { _id: id, seller_id: req.user.id },
      { stock, price },
      { new: true }
    );

    if (!product) return res.status(404).json({ msg: "Product not found or not yours" });

    res.status(200).json({ msg: "Stock/Price updated", product });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// Seller update detail (perlu approval admin lagi)
exports.updateProductDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, condition, category, price, stock } = req.body;

    // Ambil product milik seller
    const product = await Product.findOne({ _id: id, seller_id: req.user._id });
    if (!product) {
      return res.status(404).json({ msg: "Product not found or not yours" });
    }

    // Ambil existingImages dari FE (string array), kalau satu jadi string
    let existingImages = req.body.existingImages || [];
    if (typeof existingImages === "string") existingImages = [existingImages];

    // Hapus gambar lama yang tidak ada di existingImages
    product.images.forEach(imgPath => {
      if (!existingImages.includes(imgPath)) {
        const filePath = path.join(__dirname, "..", "public", imgPath);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    });

    // Siapkan array images baru: gabung existingImages + gambar baru dari req.files
    let images = [...existingImages];
    if (req.files && req.files.length > 0) {
      const newImages = req.files.map(file => `/products/${file.filename}`);
      images = images.concat(newImages);
    }

    // Update product
    product.name = name || product.name;
    product.description = description || product.description;
    product.condition = condition || product.condition;
    product.category = category || product.category;
    if (price !== undefined) product.price = parseInt(price);
    if (stock !== undefined) product.stock = parseInt(stock);
    product.images = images;
    product.isVerified = null; // balik ke pending approval

    await product.save();

    res.status(200).json({
      msg: "Product updated, waiting for admin approval",
      product
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

// Admin get pending products
exports.getPendingProducts = async (req, res) => {
  try {
    const products = await Product.find({ isVerified: null })
      .populate("seller_id", "name email")
      .populate("category", "name description"); // tambahkan ini

    res.status(200).json(products);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// Admin approve product
exports.approveProduct = async (req, res) => {
  try {
    const { id } = req.params;

    const product = await Product.findByIdAndUpdate(id, { isVerified: true }, { new: true });
    if (!product) return res.status(404).json({ msg: "Product not found" });

    res.status(200).json({ msg: "Product approved", product });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// Admin reject product (hapus / tandai)
exports.rejectProduct = async (req, res) => {
  try {
    const { id } = req.params;

    const product = await Product.findByIdAndDelete(id);
    if (!product) return res.status(404).json({ msg: "Product not found" });

    res.status(200).json({ msg: "Product rejected & deleted" });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// Get all verified products (untuk semua user lihat)
exports.getVerifiedProducts = async (req, res) => {
  try {
    const { page = 1, limit = 10, keyword } = req.query;

    // base query: hanya ambil produk yang sudah diverifikasi
    let query = { isVerified: true };

    // jika ada keyword, cari di name produk & nama kategori
    if (keyword && keyword.trim() !== "") {
      // cari kategori yang namanya mirip keyword
      const categoryDocs = await Category.find({
        name: { $regex: keyword, $options: "i" },
      });

      const categoryIds = categoryDocs.map((c) => c._id);

      query.$or = [
        { name: { $regex: keyword, $options: "i" } }, // cari di nama produk
        { category: { $in: categoryIds } }, // cari di kategori
      ];
    }

    // ambil data produk, dengan populate kategori & seller
    const products = await Product.find(query)
      .populate("category", "name")
      .populate("seller_id", "name email profile_image") // 🧩 populate seller
      .skip((page - 1) * parseInt(limit))
      .limit(parseInt(limit));

    const total = await Product.countDocuments(query);

    res.status(200).json({
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      products,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

exports.getProductDetail = async (req, res) => {
  try {
    const { id } = req.params;

    const product = await Product.findById(id)
      .populate("category", "name")
      .populate("seller_id", "name email profile_image");

    if (!product) {
      return res.status(404).json({ msg: "Produk tidak ditemukan" });
    }

    res.status(200).json(product);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Terjadi kesalahan server", error: err.message });
  }
};

exports.getSellerProducts = async (req, res) => {
  try {
    const sellerId = req.user.id; // dari middleware protect
    const { page = 1, limit = 10, keyword } = req.query;

    // query dasar: produk milik seller
    let query = { seller_id: sellerId };

    // jika ada keyword, cari di nama produk & kategori
    if (keyword && keyword.trim() !== "") {
      const categoryDocs = await Category.find({
        name: { $regex: keyword, $options: "i" },
      });
      const categoryIds = categoryDocs.map((c) => c._id);

      query.$or = [
        { name: { $regex: keyword, $options: "i" } },
        { category: { $in: categoryIds } },
      ];
    }

    const products = await Product.find(query)
      .populate("category", "name")
      .skip((page - 1) * parseInt(limit))
      .limit(parseInt(limit));

    const total = await Product.countDocuments(query);

    res.status(200).json({
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      products,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;

    // Cari product, boleh dihapus oleh owner atau admin
    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ msg: "Product not found" });
    }

    // Cek hak akses
    if (req.user.role !== "admin" && product.seller_id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ msg: "Access denied, not allowed to delete this product" });
    }

    // Hapus file gambar dari public/products
    if (product.images && product.images.length > 0) {
      product.images.forEach((imgPath) => {
        const filePath = path.join(__dirname, "..", "public", imgPath);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      });
    }

    // Hapus document dari DB
    await Product.findByIdAndDelete(id);

    res.status(200).json({ msg: "Product deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};