// controllers/orderController.js
const mongoose = require("mongoose");
const Order = require("../models/Order");
const OrderItem = require("../models/OrderItem");
const User = require("../models/User");
const Balance = require("../models/Balance");
const Product = require("../models/Product");
const snap = require("../utils/midtrans");
const Notification = require("../models/Notification");
const Review = require("../models/Review");
// const { createPayout } = require("../utils/iris"); // gunakan kalau diperlukan

// ========================== CREATE ORDER (GROUPED FIRST) ==========================
exports.createOrder = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const { items } = req.body;
    const buyerId = req.user._id;

    if (!items || !Array.isArray(items) || items.length === 0)
      return res.status(400).json({ msg: "Items array is required" });

    const productIds = items.map((i) => i.productId);
    const products = await Product.find({ _id: { $in: productIds } }).session(session);

    if (products.length === 0)
      return res.status(404).json({ msg: "No products found" });

    // validate & reduce stock inside transaction
    await session.withTransaction(async () => {
      // check each item, update product stock, prepare orderItemsPayload
      const orderItemsPayload = [];
      let totalPrice = 0;

      for (const item of items) {
        const product = products.find((p) => p._id.toString() === item.productId);
        if (!product) throw new Error(`Product not found: ${item.productId}`);

        const qty = Number(item.quantity);
        if (qty <= 0) throw new Error(`Invalid quantity for ${product.name}`);
        if (qty > product.stock) throw new Error(`Not enough stock for ${product.name}`);

        // reduce stock
        product.stock -= qty;
        await product.save({ session });

        const subtotal = product.price * qty;
        orderItemsPayload.push({
          product: product._id,
          seller: product.seller_id, // assume field seller_id exists in product
          quantity: qty,
          price: product.price,
          subtotal,
        });

        totalPrice += subtotal;
      }

      // create grouped order (items empty for now)
      const order = await Order.create(
        [
          {
            buyer: buyerId,
            items: [], // will fill after creating OrderItem docs
            totalPrice,
            status: "pending",
            isGrouped: true,
          },
        ],
        { session }
      );

      // order is array from insertMany-like create; pick first
      const groupedOrder = order[0];

      // create OrderItem docs referencing this grouped order
      const orderItemsDocs = orderItemsPayload.map((payload) => ({
        ...payload,
        order: groupedOrder._id,
      }));

      const createdOrderItems = await OrderItem.insertMany(orderItemsDocs, { session });

      // update order.items with the created OrderItem ids
      groupedOrder.items = createdOrderItems.map((i) => i._id);
      await groupedOrder.save({ session });

      // commit transaction implicitly by exiting withTransaction
      // but we still need to return groupedOrder & createdOrderItems to outer scope
      res.locals.groupedOrder = groupedOrder;
      res.locals.createdOrderItems = createdOrderItems;
    });

    // after successful DB transaction: create Midtrans transaction
    const groupedOrder = res.locals.groupedOrder;
    const createdOrderItems = res.locals.createdOrderItems;

    // prepare item_details by joining product names
    const productsMap = {};
    const productDocs = await Product.find({ _id: { $in: createdOrderItems.map(i => i.product) } });
    productDocs.forEach(p => (productsMap[p._id.toString()] = p));

    const parameter = {
      transaction_details: {
        order_id: groupedOrder._id.toString(),
        gross_amount: groupedOrder.totalPrice,
      },
      customer_details: {
        first_name: req.user.name || "User",
        email: req.user.email || "user@example.com",
      },
      item_details: createdOrderItems.map((i) => ({
        id: i.product.toString(),
        price: i.price,
        quantity: i.quantity,
        name: productsMap[i.product.toString()] ? productsMap[i.product.toString()].name : "Product",
      })),
    };

    const transaction = await snap.createTransaction(parameter);
    groupedOrder.snapToken = transaction.token;
    groupedOrder.redirectUrl = transaction.redirect_url;
    await groupedOrder.save();

    // handle notification (limit 10)
    const notifCount = await Notification.countDocuments({ user: buyerId });
    if (notifCount >= 10) {
      const oldest = await Notification.find({ user: buyerId }).sort({ createdAt: 1 }).limit(1);
      if (oldest.length > 0) await Notification.findByIdAndDelete(oldest[0]._id);
    }
    await Notification.create({
      user: buyerId,
      title: "Order berhasil dibuat",
      message: `Pesanan total Rp ${groupedOrder.totalPrice.toLocaleString("id-ID")} berhasil dibuat. Silakan lanjutkan pembayaran.`,
    });

    res.status(201).json({ msg: "Grouped order created successfully", order: groupedOrder });
  } catch (err) {
    console.error("❌ Create Order Error:", err);
    // if res already sent inside transaction, skip sending again
    if (!res.headersSent) res.status(500).json({ msg: err.message });
  } finally {
    session.endSession();
  }
};

// ========================== MIDTRANS NOTIFICATION ==========================
exports.midtransNotification = async (req, res) => {
  const session = await mongoose.startSession();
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

    // find order (grouped or single)
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ msg: "Order not found" });
    }

    // update status
    order.status = status;
    order.snapToken = null;
    order.redirectUrl = null;
    await order.save();

    // If grouped order just got paid, split per seller
    if (status === "paid" && order.isGrouped && !order.split) {
      // load items with product & seller
      const items = await OrderItem.find({ order: order._id }).populate("product").lean();

      // group items by seller id
      const groupedBySeller = {};
      for (const it of items) {
        const sellerId = it.seller.toString();
        if (!groupedBySeller[sellerId]) groupedBySeller[sellerId] = [];
        groupedBySeller[sellerId].push(it);
      }

      // split in transaction
      await session.withTransaction(async () => {
        const createdOrders = [];
        for (const sellerId of Object.keys(groupedBySeller)) {
          const sellerItems = groupedBySeller[sellerId];
          const totalPrice = sellerItems.reduce((sum, si) => sum + si.subtotal, 0);

          // create new order per seller
          const newOrder = await Order.create(
            [
              {
                buyer: order.buyer,
                seller: sellerId,
                items: [], // fill after create OrderItem
                totalPrice,
                status: "paid",
                fromGroup: order._id,
              },
            ],
            { session }
          );

          const sellerOrder = newOrder[0];

          // create new OrderItem docs referencing this new sellerOrder
          const orderItemsForInsert = sellerItems.map((si) => ({
            order: sellerOrder._id,
            product: si.product._id,
            seller: si.seller,
            quantity: si.quantity,
            price: si.price,
            subtotal: si.subtotal,
            isConfirmed: si.isConfirmed || false,
            isReviewed: si.isReviewed || false,
          }));

          const createdItems = await OrderItem.insertMany(orderItemsForInsert, { session });

          sellerOrder.items = createdItems.map((ci) => ci._id);
          await sellerOrder.save({ session });

          createdOrders.push(sellerOrder);
        }

        // mark original grouped order as split and remove it + its items
        // Option A: delete grouped order and its OrderItem docs
        await OrderItem.deleteMany({ order: order._id }, { session });
        await Order.findByIdAndDelete(order._id, { session });

        // Optionally: you could keep grouped order and set split=true and maybe keep references
        // Here we delete to match earlier behavior
      });

      // done splitting
    }

    return res.status(200).json({ msg: "Order status updated", status });
  } catch (err) {
    console.error("❌ Midtrans Notification Error:", err);
    res.status(500).json({ msg: err.message });
  } finally {
    session.endSession();
  }
};

// ========================== GET USER ORDERS ==========================
exports.getUserOrders = async (req, res) => {
  try {
    const userId = req.user._id;

    // populate items (OrderItem) and inside populate product
    const orders = await Order.find({ buyer: userId })
      .populate({
        path: "items",
        populate: {
          path: "product",
          select: "name price images category",
        },
      })
      .populate("seller", "name email")
      .sort({ createdAt: -1 });

    // add review data per item
    const ordersWithReviews = await Promise.all(
      orders.map(async (order) => {
        const itemsWithReviews = await Promise.all(
          order.items.map(async (item) => {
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
    console.error("❌ Get User Orders Error:", err);
    res.status(500).json({ msg: err.message });
  }
};

// ========================== CONFIRM ORDER RECEIVED PER SELLER ==========================
exports.confirmOrderReceived = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const { orderId } = req.params;

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ msg: "Order not found" });
    if (order.status !== "delivered")
      return res.status(400).json({ msg: "Order is not delivered yet" });

    await session.withTransaction(async () => {
      // 1️⃣ Update order status
      order.status = "completed";
      await order.save({ session });

      // 2️⃣ Update all OrderItems isConfirmed
      await OrderItem.updateMany(
        { order: order._id },
        { $set: { isConfirmed: true } },
        { session }
      );

      // 3️⃣ Credit seller's balance if seller exists
      if (order.seller) {
        // Ambil seller beserta balance id
        const seller = await User.findById(order.seller).select("balance").session(session);
        if (seller && seller.balance) {
          const platformFee = 0.05; // 5%
          const sellerAmount = order.totalPrice * (1 - platformFee);

          // Update balance document
          await Balance.findByIdAndUpdate(
            seller.balance,
            { $inc: { amount: sellerAmount } },
            { session }
          );
        }
      }
    });

    // Return updated order dengan populate
    const updatedOrder = await Order.findById(orderId)
      .populate({
        path: "items",
        populate: { path: "product", select: "name price images" },
      })
      .populate("seller", "name email balance");

    res.status(200).json({
      msg: "Order confirmed and seller balance updated",
      order: updatedOrder,
    });
  } catch (err) {
    console.error("❌ Confirm Order Error:", err);
    res.status(500).json({ msg: err.message });
  } finally {
    session.endSession();
  }
};

// ========================== UPDATE ORDER STATUS (seller updates) ==========================
exports.updateOrderStatus = async (req, res) => {
  try {
    const sellerId = req.user._id;
    const { orderId } = req.params;
    const { status } = req.body;

    if (!status) return res.status(400).json({ msg: "Status baru diperlukan" });

    const allowedStatus = ["onDelivery", "delivered"];
    if (!allowedStatus.includes(status))
      return res.status(400).json({ msg: "Status tidak valid, hanya 'onDelivery' atau 'delivered'" });

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ msg: "Order not found" });

    if (!order.seller || order.seller.toString() !== sellerId.toString()) {
      return res.status(403).json({ msg: "Anda tidak punya akses untuk mengubah status order ini" });
    }

    order.status = status;
    await order.save();

    res.status(200).json({ msg: "Order status updated successfully", order });
  } catch (err) {
    console.error("❌ Update Order Status Error:", err);
    res.status(500).json({ msg: "Internal server error", error: err.message });
  }
};

// ========================== GET SELLER ORDERS ==========================
exports.getSellerOrders = async (req, res) => {
  try {
    const sellerId = req.user._id;

    // find orders where seller == sellerId
    const orders = await Order.find({ seller: sellerId })
      .populate("buyer", "name email address")
      .populate("seller", "name email")
      .populate({
        path: "items",
        populate: { path: "product", select: "name price images description" },
      })
      .sort({ createdAt: -1 });

    res.status(200).json({ orders });
  } catch (err) {
    console.error("❌ Get Seller Orders Error:", err);
    res.status(500).json({ msg: "Internal server error", error: err.message });
  }
};
