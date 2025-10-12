// models/User.js
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  username: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  phone_number: { type: String },
  address: { type: mongoose.Schema.Types.ObjectId, ref: "Address" },  // referensi ke Address
  balance: { type: mongoose.Schema.Types.ObjectId, ref: "Balance" },  // referensi ke Balance
  poin: { type: Number, default: 0 },
  role: { type: String, enum: ["admin", "user", "seller"], default: "user" },
  isVerified: { type: Boolean, default: false },
  verificationToken: { type: String },
  sellerRequest: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" }
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
