const mongoose = require('mongoose');

const socialIdentitySchema = new mongoose.Schema({
  provider: { type: String, enum: ['google', 'facebook'], required: true },
  providerId: { type: String, required: true },
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true }
}, { timestamps: true });

socialIdentitySchema.index({ provider: 1, providerId: 1 }, { unique: true });
module.exports = mongoose.model('SocialIdentity', socialIdentitySchema);
