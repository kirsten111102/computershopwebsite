const crypto = require('crypto');
const Account = require('../models/Account');
const sendMail = require('../utils/mailer');

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Checkout integration point:
 * Find the customer by email or create an account for a guest purchaser.
 * The returned account._id should be stored as Order.userId.
 * This service intentionally does not create an order or process payment.
 */
async function findOrCreateGuestAccount({ email, fullName, shippingAddress, requestBaseUrl }) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !String(fullName || '').trim()) {
    throw new Error('A valid email and full name are required for guest checkout.');
  }

  let account = await Account.findOne({ email: normalizedEmail });
  let created = false;
  let passwordSetupLink = null;

  if (!account) {
    if (!shippingAddress?.street || !shippingAddress?.city) {
      throw new Error('A street address and city are required for guest checkout.');
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    try {
      account = await Account.create({
        email: normalizedEmail,
        fullName: String(fullName).trim(),
        role: 'customer',
        provider: 'local',
        addresses: [{
          label: 'Checkout',
          recipientName: String(shippingAddress.recipientName || fullName).trim(),
          phone: String(shippingAddress.phone || '').trim(),
          street: String(shippingAddress.street).trim(),
          ward: String(shippingAddress.ward || '').trim(),
          district: String(shippingAddress.district || '').trim(),
          city: String(shippingAddress.city).trim(),
          country: String(shippingAddress.country || 'Vietnam').trim(),
          isDefault: true
        }],
        passwordResetTokenHash: hashToken(rawToken),
        passwordResetExpires: Date.now() + 24 * 60 * 60 * 1000
      });
      created = true;
    } catch (error) {
      // A concurrent checkout may have created the same email account first.
      if (error.code !== 11000) throw error;
      account = await Account.findOne({ email: normalizedEmail });
    }

    if (created) {
      const base = String(requestBaseUrl || process.env.APP_URL || '').replace(/\/$/, '');
      if (base) {
        const link = `${base}/set-password/${rawToken}`;
        const sent = await sendMail({
          to: account.email,
          subject: 'Your TechHaven account is ready',
          text: `An account was created for your guest purchase. Set a password to access your order history (link valid for 24 hours): ${link}`
        });
        if (!sent && process.env.NODE_ENV !== 'production') passwordSetupLink = link;
      }
    }
  } else if (shippingAddress?.street && shippingAddress?.city) {
    // Keep an existing customer's saved default address intact. Add the checkout
    // address only when it is not already represented in their address book.
    const sameAddress = account.addresses.some((address) =>
      address.street.toLowerCase() === String(shippingAddress.street).trim().toLowerCase() &&
      address.city.toLowerCase() === String(shippingAddress.city).trim().toLowerCase()
    );
    if (!sameAddress) {
      account.addresses.push({
        label: 'Checkout',
        recipientName: String(shippingAddress.recipientName || fullName).trim(),
        phone: String(shippingAddress.phone || '').trim(),
        street: String(shippingAddress.street).trim(),
        ward: String(shippingAddress.ward || '').trim(),
        district: String(shippingAddress.district || '').trim(),
        city: String(shippingAddress.city).trim(),
        country: String(shippingAddress.country || 'Vietnam').trim(),
        isDefault: account.addresses.length === 0
      });
      await account.save();
    }
  }

  return { account, created, passwordSetupLink };
}

module.exports = { findOrCreateGuestAccount };
