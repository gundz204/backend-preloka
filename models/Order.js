// models/Order.js
const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // optional: for single-seller orders; for grouped orders leave undefined
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    // array of OrderItem ObjectIds
    items: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "OrderItem",
        required: true,
      },
    ],
    totalPrice: {
      type: Number,
      required: true,
      min: [0, "Total price must be positive"],
    },
    status: {
      type: String,
      enum: [
        "pending",
        "paid",
        "cancelled",
        "failed",
        "completed",
        "reviewed",
        "delivered",
        "onDelivery",
      ],
      default: "pending",
    },
    snapToken: { type: String, default: null },
    redirectUrl: { type: String, default: null },
    isGrouped: { type: Boolean, default: false }, // true = order gabungan
    split: { type: Boolean, default: false },    // true = sudah dipisah per seller
    fromGroup: { type: mongoose.Schema.Types.ObjectId, ref: "Order" }, // referensi order gabungan
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
