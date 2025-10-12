const Withdraw = require("../models/Withdraw");
const User = require("../models/User");
const Balance = require("../models/Balance");

// ===============================
//  SELLER: Request Withdraw
// ===============================
exports.requestWithdraw = async (req, res) => {
  try {
    const { amount } = req.body;

    const user = await User.findById(req.user.id).populate("balance");
    if (!user) return res.status(404).json({ msg: "User not found" });
    if (!user.balance) return res.status(400).json({ msg: "User has no balance account" });

    const amountNum = Number(amount);
    if (isNaN(amountNum) || amountNum <= 0)
      return res.status(400).json({ msg: "Invalid amount" });

    if (amountNum > user.balance.amount)
      return res.status(400).json({ msg: "Insufficient balance" });

    // Kurangi saldo di Balance collection
    user.balance.amount -= amountNum;
    await user.balance.save();

    // Buat record withdraw (ambil data rekening dari Balance)
    const withdraw = await Withdraw.create({
      user: user._id,
      amount: amountNum,
      bank: user.balance.bankName,
      accountNumber: user.balance.accountNumber,
      accountName: user.balance.accountHolder,
      email: user.email,
      status: "pending",
    });

    res.status(201).json({
      msg: "Withdrawal request submitted successfully",
      withdraw,
      remainingBalance: user.balance.amount,
    });
  } catch (err) {
    console.error("Withdraw Error:", err);
    res.status(500).json({ msg: err.message });
  }
};

// ===============================
//  SELLER: Get Withdraw History
// ===============================
exports.getUserWithdraws = async (req, res) => {
  try {
    const withdraws = await Withdraw.find({ user: req.user.id }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      msg: "Withdraw history fetched successfully",
      total: withdraws.length,
      withdraws,
    });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// ===============================
//  ADMIN: Get All Withdraw Requests
// ===============================
exports.getAllWithdraws = async (req, res) => {
  try {
    const withdraws = await Withdraw.find()
      .populate("user", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      msg: "All withdraw requests fetched successfully",
      total: withdraws.length,
      withdraws,
    });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// ===============================
//  ADMIN: Approve Withdraw
// ===============================
exports.approveWithdraw = async (req, res) => {
  try {
    const { id } = req.params;
    const withdraw = await Withdraw.findById(id);
    if (!withdraw) return res.status(404).json({ msg: "Withdraw not found" });

    withdraw.status = "approved";
    await withdraw.save();

    res.status(200).json({ msg: "Withdraw approved", withdraw });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};

// ===============================
//  ADMIN: Reject Withdraw
// ===============================
exports.rejectWithdraw = async (req, res) => {
  try {
    const { id } = req.params;
    const { adminNote } = req.body;
    const withdraw = await Withdraw.findById(id);
    if (!withdraw) return res.status(404).json({ msg: "Withdraw not found" });

    // Kembalikan saldo ke Balance collection
    const user = await User.findById(withdraw.user).populate("balance");
    if (user && user.balance) {
      user.balance.amount += withdraw.amount;
      await user.balance.save();
    }

    withdraw.status = "rejected";
    withdraw.note = adminNote || "";
    await withdraw.save();

    res.status(200).json({ msg: "Withdraw rejected", withdraw });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
};
