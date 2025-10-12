// models/Balance.js
const mongoose = require("mongoose");

const balanceSchema = new mongoose.Schema({
  amount: { type: Number, default: 0 },
  bankName: { type: String },
  accountNumber: { type: String },
  accountHolder: { type: String }
}, { timestamps: true });

module.exports = mongoose.model("Balance", balanceSchema);
