const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
  label: { type: String, trim: true, default: 'Home' },
  recipientName: { type: String, trim: true, required: true },
  phone: { type: String, trim: true, default: '' },
  street: { type: String, trim: true, required: true },
  ward: { type: String, trim: true, default: '' },
  district: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, required: true },
  country: { type: String, trim: true, default: 'Vietnam' },
  isDefault: { type: Boolean, default: false }
}, { _id: true });

const accountSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  fullName: { type: String, required: true, trim: true },
  addresses: { type: [addressSchema], default: [] },
  passwordHash: { type: String, default: null, select: false },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  provider: { type: String, enum: ['local', 'google', 'facebook'], default: 'local' },
  providerId: { type: String, default: null },
  isActive: { type: Boolean, default: true },
  passwordResetTokenHash: { type: String, default: null, select: false },
  passwordResetExpires: { type: Date, default: null, select: false }
}, { timestamps: true });

accountSchema.index({ provider: 1, providerId: 1 }, { unique: true, partialFilterExpression: { providerId: { $type: 'string' } } });
module.exports = mongoose.model('Account', accountSchema);
