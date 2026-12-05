const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  productId: { type: String, default: '' },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 }
}, { _id: false });

const shippingAddressSchema = new mongoose.Schema({
  recipientName: { type: String, trim: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  street: { type: String, trim: true, default: '' },
  ward: { type: String, trim: true, default: '' },
  district: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, default: '' },
  country: { type: String, trim: true, default: 'Vietnam' }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', index: true },
  buyerName: { type: String, required: true, trim: true },
  buyerEmail: { type: String, required: true, trim: true, lowercase: true },
  items: { type: [orderItemSchema], default: [] },
  totalAmount: { type: Number, required: true, min: 0 },
  currency: { type: String, enum: ['VND', 'USD'], default: 'VND' },
  discountCode: { type: String, default: '' },
  shippingAddress: { type: shippingAddressSchema, default: undefined },
  paymentMethod: { type: String, enum: ['cod', 'bank_transfer'], default: 'cod' },
  note: { type: String, default: '', maxlength: 500 },
  status: { type: String, enum: ['pending', 'confirmed', 'shipping', 'delivered', 'cancelled'], default: 'pending', index: true }
}, { timestamps: true });

orderSchema.index({ createdAt: -1 });
module.exports = mongoose.model('Order', orderSchema);
