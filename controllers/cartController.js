const Cart = require("../models/Cart");
const Product = require("../models/Product");

exports.addToCart = async (req, res) => {
  try {
    const { productId, qty } = req.body;
    const userId = req.user._id; // Ambil user dari token

    if (!productId || !qty) {
      return res.status(400).json({ msg: "Semua field wajib diisi." });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ msg: "Produk tidak ditemukan." });
    }

    const existingCartItem = await Cart.findOne({ userId, productId });

    if (existingCartItem) {
      existingCartItem.qty += qty;
      await existingCartItem.save();
      return res.status(200).json({
        msg: "Jumlah produk di cart diperbarui.",
        cart: existingCartItem,
      });
    }

    const newCartItem = await Cart.create({ userId, productId, qty });
    res.status(201).json({
      msg: "Produk berhasil ditambahkan ke cart.",
      cart: newCartItem,
    });
  } catch (error) {
    res.status(500).json({ msg: "Gagal menambahkan ke cart.", error: error.message });
  }
};

exports.getCartByUser = async (req, res) => {
  try {
    const userId = req.user._id;
    const cartItems = await Cart.find({ userId }).populate("productId");
    res.status(200).json(cartItems);
  } catch (error) {
    res.status(500).json({ msg: "Gagal mengambil data cart.", error: error.message });
  }
};

exports.updateCartQty = async (req, res) => {
  try {
    const { qty } = req.body;
    const cartItem = await Cart.findById(req.params.id);

    if (!cartItem) {
      return res.status(404).json({ msg: "Item cart tidak ditemukan." });
    }

    cartItem.qty = qty;
    await cartItem.save();

    res.status(200).json({ msg: "Qty cart diperbarui.", cart: cartItem });
  } catch (error) {
    res.status(500).json({ msg: "Gagal update qty.", error: error.message });
  }
};

exports.deleteCartItem = async (req, res) => {
  try {
    const cartItem = await Cart.findById(req.params.id);

    if (!cartItem) {
      return res.status(404).json({ msg: "Item cart tidak ditemukan." });
    }

    await cartItem.deleteOne();
    res.status(200).json({ msg: "Item berhasil dihapus dari cart." });
  } catch (error) {
    res.status(500).json({ msg: "Gagal menghapus item.", error: error.message });
  }
};
