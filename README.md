# TechHaven Computer Shop

## User profile, social login, password recovery, and guest-account integration

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and configure:

- `MONGO_URI`: MongoDB connection string
- `SESSION_SECRET`: a long, random secret (required in production)
- `APP_URL`: public base URL used to build email links
- `ADMIN_EMAIL`: the email address reserved for the single administrator account

For password setup and recovery emails, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`. In development only, if SMTP is not configured, the app displays a temporary password link. Do not use that fallback in production.

### 3. Google OAuth setup

1. Create a project in Google Cloud Console.
2. Configure the OAuth consent screen.
3. Create an OAuth 2.0 Web application client.
4. Add `http://localhost:3000/auth/google/callback` as an authorized redirect URI.
5. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Set `GOOGLE_CALLBACK_URL` to the same callback URL.

The application requests the user's basic profile and email. Google sign-in requires a verified email address.

### 4. Facebook OAuth setup

1. Create an app in Meta for Developers.
2. Add Facebook Login and configure its Valid OAuth Redirect URI.
3. Add `http://localhost:3000/auth/facebook/callback` as the redirect URI.
4. Put the App ID and App Secret in `.env` as `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`.
5. Set `FACEBOOK_CALLBACK_URL` to the same callback URL.
6. Make sure the app has permission to request the user's email. Meta may require app review or test-user access depending on the app mode.

OAuth providers remain disabled until valid credentials and callback URLs are configured.

### 5. Start the application

```bash
npm run dev
```

Open `http://localhost:3000`.

## Implemented account features

- Registration with email, full name, and initial shipping address.
- Password setup using a one-time email link that expires after one hour.
- Email/password login and logout with MongoDB-backed sessions.
- Profile name and email updates.
- Add, edit, delete, and set-default delivery addresses.
- Change password after verifying the current password.
- Forgot-password and reset-password flow using hashed, one-time tokens.
- Google and Facebook sign-in routes.
- A customer can associate Google and Facebook identities with the same account when the provider returns the same email.
- Customer/admin roles. Public registration always creates a customer. The configured `ADMIN_EMAIL` is promoted to administrator only after the owner proves control of that email by completing the emailed password-setup flow.

## Guest checkout account integration

The cart and checkout flow is not implemented yet. The reusable service `services/guestAccountService.js` is the integration point for that future work.

Example usage from a future checkout controller, after validating the checkout form and before creating the order:

```js
const { findOrCreateGuestAccount } = require('../services/guestAccountService');

const { account, created, passwordSetupLink } = await findOrCreateGuestAccount({
  email: req.body.email,
  fullName: req.body.fullName,
  shippingAddress: {
    recipientName: req.body.recipientName,
    phone: req.body.phone,
    street: req.body.street,
    ward: req.body.ward,
    district: req.body.district,
    city: req.body.city,
    country: req.body.country
  },
  requestBaseUrl: `${req.protocol}://${req.get('host')}`
});

// Store account._id in the new order's userId/customerId field.
// The checkout/order implementation must still handle payment and order creation.
```

The helper finds an existing account by normalized email or creates a customer account with the checkout shipping address as its default address. It does not create an order, charge a payment method, or replace an existing customer's saved default address. A newly created account receives an emailed password-setup link; the raw link is returned only in development when SMTP is unavailable.

## Notes and configuration limits

- MongoDB must be running and reachable through `MONGO_URI`.
- SMTP and OAuth features require credentials from the respective providers.
- Configure HTTPS and a strong `SESSION_SECRET` before deployment. The session cookie is marked secure in production.
- The current account profile supports address CRUD and password changes. Email changes are saved immediately; an email-verification workflow for profile email changes has not been added.
- Guest account creation is prepared as a service, but checkout, payment, order creation, and order history still need to be implemented and connected.
