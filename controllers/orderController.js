const Order = require("../models/Order");
const User = require("../models/User");
const Product = require("../models/Product");
const snap = require("../utils/midtrans");
const { createPayout } = require("../utils/iris");
const Notification = require("../models/Notification");
const Review = require("../models/Review");

// ========================== CREATE ORDER (MULTI-SELLER) ==========================

exports.createOrder = async (req, res) => {
  try {
    const { items } = req.body; // [{ productId, quantity }]
    const buyerId = req.user._id;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ msg: "Items array is required" });
    }

    const products = await Product.find({
      _id: { $in: items.map((i) => i.productId) },
    });

    if (products.length === 0) return res.status(404).json({ msg: "No products found" });

    // Kelompokkan per seller
    const groupedBySeller = {};
    for (const item of items) {
      const product = products.find((p) => p._id.toString() === item.productId);
      if (!product) throw new Error(`Product not found: ${item.productId}`);

      const qty = Number(item.quantity);
      if (qty <= 0) throw new Error(`Invalid quantity for ${product.name}`);
      if (qty > product.stock) throw new Error(`Not enough stock for ${product.name}`);

      product.stock -= qty;
      await product.save();

      const sellerId = product.seller_id.toString();
      if (!groupedBySeller[sellerId]) groupedBySeller[sellerId] = [];

      groupedBySeller[sellerId].push({
        product: product._id,
        seller: sellerId,
        quantity: qty,
        price: product.price,
        subtotal: product.price * qty,
      });
    }

    const createdOrders = [];

    for (const sellerId in groupedBySeller) {
      const orderItems = groupedBySeller[sellerId];
      const totalPrice = orderItems.reduce((sum, i) => sum + i.subtotal, 0);

      const order = await Order.create({
        buyer: buyerId,
        seller: sellerId,
        items: orderItems,
        totalPrice,
        status: "pending",
      });

      // Midtrans transaction
      const parameter = {
        transaction_details: {
          order_id: order._id.toString(),
          gross_amount: totalPrice,
        },
        customer_details: {
          first_name: req.user.name || "User",
          email: req.user.email || "user@example.com",
        },
        item_details: orderItems.map((i) => ({
          id: i.product.toString(),
          price: i.price,
          quantity: i.quantity,
          name: products.find((p) => p._id.toString() === i.product.toString()).name,
        })),
      };

      const transaction = await snap.createTransaction(parameter);
      order.snapToken = transaction.token;
      order.redirectUrl = transaction.redirect_url;
      await order.save();
      createdOrders.push(order);

      // =================== Tambahkan notifikasi ===================
      const userNotificationsCount = await Notification.countDocuments({ user: buyerId });
      if (userNotificationsCount >= 10) {
        // hapus notifikasi paling lama
        const oldest = await Notification.find({ user: buyerId })
          .sort({ createdAt: 1 })
          .limit(1);
        if (oldest.length > 0) await Notification.findByIdAndDelete(oldest[0]._id);
      }

      // simpan notifikasi baru
      await Notification.create({
        user: buyerId,
        title: "Order berhasil dibuat",
        message: `Pesanan dengan total Rp ${totalPrice.toLocaleString(
          "id-ID"
        )} berhasil dibuat. silahkan lakukan pembayaran`,
      });
    }

    res.status(201).json({
      msg: "Orders created successfully (split by seller)",
      totalOrders: createdOrders.length,
      orders: createdOrders,
    });
  } catch (err) {
    console.error("❌ Create Order Error:", err);
    res.status(500).json({ msg: err.message });
  }
};

// ========================== MIDTRANS NOTIFICATION ==========================
exports.midtransNotification = async (req, res) => {
  try {
    const notification = await snap.transaction.notification(req.body);
    const orderId = notification.order_id;
    const transactionStatus = notification.transaction_status;
    const fraudStatus = notification.fraud_status;

    let status = "pending";
    if (transactionStatus === "capture") {
      status = fraudStatus === "challenge" ? "pending" : "paid";
    } else if (transactionStatus === "settlement") {
      status = "paid";
    } else if (["cancel", "expire"].includes(transactionStatus)) {
      status = "cancelled";
    } else if (transactionStatus === "deny") {
      status = "failed";
    }

    await Order.findByIdAndUpdate(orderId, {
      status,
      snapToken: null,
      redirectUrl: null,
    });

    res.status(200).json({ msg: "Order status updated", status });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// ========================== GET USER ORDERS ==========================
exports.getUserOrders = async (req, res) => {
  try {
    const userId = req.user._id;

    const orders = await Order.find({ buyer: userId })
      .populate("items.product", "name price images category")
      .populate("seller", "name email")
      .sort({ createdAt: -1 });

    // Tambahkan review user ke tiap item
    const ordersWithReviews = await Promise.all(
      orders.map(async (order) => {
        const itemsWithReviews = await Promise.all(
          order.items.map(async (item) => {
            // Cari review user untuk produk ini di order ini
            const review = await Review.findOne({
              order: order._id,
              product: item.product._id,
              buyer: userId,
            });

            return {
              ...item.toObject(),
              review: review || null,
              isReviewed: !!review,
            };
          })
        );

        return {
          ...order.toObject(),
          items: itemsWithReviews,
        };
      })
    );

    res.status(200).json({
      msg: "Orders fetched successfully",
      total: orders.length,
      userId,
      orders: ordersWithReviews,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

// ========================== CONFIRM ORDER RECEIVED PER SELLER ==========================
exports.confirmOrderReceived = async (req, res) => {
  try {
    const { orderId } = req.params;

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ msg: "Order not found" });
    if (order.status !== "delivered")
      return res.status(400).json({ msg: "Order is not paid yet" });

    order.status = "completed";
    order.items.forEach((item) => (item.isConfirmed = true));
    await order.save();

    // Tambahkan saldo ke seller
    const seller = await User.findById(order.seller);
    if (seller) {
      const platformFee = 0.05; // 5%
      const sellerAmount = order.totalPrice * (1 - platformFee);
      seller.balance = (seller.balance || 0) + sellerAmount;
      await seller.save();
    }

    res.status(200).json({ msg: "Order confirmed for this seller", order });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// ========================== WITHDRAW BALANCE ==========================
exports.withdrawBalance = async (req, res) => {
  try {
    const { amount, bank, accountNumber, accountName, email } = req.body;

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: "User not found" });

    const amountNum = Number(amount);
    if (isNaN(amountNum) || amountNum <= 0)
      return res.status(400).json({ msg: "Amount must be greater than 0" });
    if (amountNum > (user.balance || 0))
      return res.status(400).json({ msg: "Insufficient balance" });

    let payoutResponse;
    try {
      payoutResponse = await createPayout({
        beneficiary_name: accountName,
        beneficiary_account: accountNumber,
        beneficiary_bank: bank,
        beneficiary_email: email,
        amount: amountNum,
        notes: "Withdrawal from Preloka",
      });
    } catch (midtransErr) {
      console.error("Midtrans Iris Payout Error:", midtransErr);
      return res
        .status(500)
        .json({ msg: "Midtrans payout failed", error: midtransErr.message });
    }

    user.balance -= amountNum;
    await user.save();

    res.status(200).json({
      msg: "Withdrawal successful",
      payout: payoutResponse,
      remainingBalance: user.balance,
    });
  } catch (err) {
    console.error("Withdraw Error:", err);
    res.status(500).json({ msg: err.message });
  }
};
