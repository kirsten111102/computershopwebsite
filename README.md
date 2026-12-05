# TechHaven Computer Shop

TechHaven is an online computer-hardware shop built with **Node.js, Express, Handlebars, MongoDB, Nginx, Elasticsearch, RabbitMQ and Docker Compose**. This README is written for the evaluator: it explains how to build, run and log in, which accounts and data to use, and which optional features are implemented.

| | |
|---|---|
| Team members | `Hồ Lê Trung Tín - 520H0585; Nguyễn Quốc Thắng - 520H0578` |
| Hosted URL | None. The project runs locally at **http://localhost:3000** |

---

## 1. Quick start

```bash
cd computershopwebsite          # the folder that contains docker-compose.yml
docker compose up -d --build    # first build takes a few minutes
docker compose ps               # wait until every service is "healthy" / "running"
```

Then open **http://localhost:3000**. No `.env` file, `npm install` or local database is needed (see [Section 3](#3-build-and-run)). To log in you first need to create the test accounts in [Section 5](#5-login-information-and-test-accounts), which takes about two minutes.

---

## 2. Requirements

- Docker Desktop, or Docker Engine with the Docker Compose v2 plugin (`docker compose`, not `docker-compose`).
- At least **4 GB of RAM allocated to Docker**. Elasticsearch runs as its own container and needs the memory.
- Free port **3000** on the host (or set `APP_PORT`, see [Section 9](#9-configuration-reference)).
- A modern browser (Chrome, Firefox, Safari or Edge).

Docker pulls the base images (Node 22, MongoDB 7, Nginx, RabbitMQ, Elasticsearch 8.17), so the first build needs an internet connection.

---

## 3. Build and run

1. Extract the submitted archive and open a terminal in the folder that contains `docker-compose.yml`.
2. *(Optional)* Create a `.env` file next to `docker-compose.yml` to override defaults. Docker Compose reads it automatically. The project starts without one, using the defaults in `docker-compose.yml`. Template:

   ```env
   APP_PORT=3000
   APP_URL=http://localhost:3000
   SESSION_SECRET=replace-with-a-long-random-string
   ADMIN_EMAIL=admin@example.com
   COOKIE_SECURE=false

   # Email for password-setup / reset links (optional, see Section 5)
   SMTP_HOST=
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=
   SMTP_PASS=
   MAIL_FROM=TechHaven <no-reply@example.com>

   # Google sign-in (optional)
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

   RABBITMQ_USER=shop
   RABBITMQ_PASSWORD=change-me
   ```

3. Build and start every service:

   ```bash
   docker compose up -d --build
   ```

4. Check the services. The first start can take **1 to 3 minutes** because Elasticsearch must become healthy and the search service then indexes the products:

   ```bash
   docker compose ps
   ```

5. Open **http://localhost:3000**.

Useful commands:

```bash
docker compose logs -f                 # logs from all services
docker compose logs -f backend         # logs from one service
docker compose down                    # stop, keep the database / index / queue data
docker compose down -v                 # stop AND delete all stored data (accounts, orders, index)
```

> `docker compose down -v` permanently deletes every account and order created during the evaluation.

---

## 4. Pages and URLs

| Page | URL | Access |
|---|---|---|
| Homepage | http://localhost:3000/ | Public |
| Product catalogue | http://localhost:3000/products | Public |
| Cart | http://localhost:3000/cart | Public (guests can fill a cart) |
| Register | http://localhost:3000/register | Public |
| Log in | http://localhost:3000/login | Public |
| Forgot password | http://localhost:3000/forgot-password | Public |
| Checkout | http://localhost:3000/checkout | Customer login required |
| My orders / order detail | http://localhost:3000/orders | Customer login required |
| Profile and addresses | http://localhost:3000/profile | Customer login required |
| Admin order management | http://localhost:3000/admin/orders | Administrator only |
| Health check | http://localhost:3000/health | Public (JSON) |

Nginx is the only public entry point. MongoDB, RabbitMQ, Elasticsearch and the internal services are not published to the host.

---

## 5. Login information and test accounts

**The database starts empty: no accounts are pre-created.** Passwords are only ever stored as bcrypt hashes and normally set through an emailed one-time link. Because the evaluator may not have an SMTP server, use the steps below. They need no email setup and give you two fixed accounts.

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@techhaven.test` | `Admin12345` |
| Customer | `customer@techhaven.test` | `Customer12345` |

These accounts exist only after you complete steps 1 to 3.

**Step 1. Register both accounts.** Open http://localhost:3000/register and create one account for each email above. Any name, street and city will do. (After registering, the page says the password link was sent by email. With no SMTP configured, nothing is sent, which is why step 2 is needed.)

**Step 2. Set the passwords.** Run these two commands in the project folder. They work in macOS/Linux terminals, PowerShell and Windows CMD.

```bash
docker compose exec backend node -e "const m=require('mongoose'),b=require('bcryptjs'),A=require('./models/Account');(async()=>{await m.connect(process.env.MONGO_URI);const r=await A.updateOne({email:'admin@techhaven.test'},{passwordHash:await b.hash('Admin12345',12),role:'admin'});console.log(r.matchedCount?'Password set.':'No account with that email - register it first.');process.exit(0)})()"
```

```bash
docker compose exec backend node -e "const m=require('mongoose'),b=require('bcryptjs'),A=require('./models/Account');(async()=>{await m.connect(process.env.MONGO_URI);const r=await A.updateOne({email:'customer@techhaven.test'},{passwordHash:await b.hash('Customer12345',12)});console.log(r.matchedCount?'Password set.':'No account with that email - register it first.');process.exit(0)})()"
```

Each command prints `Password set.` on success. The first one also gives the account the `admin` role.

**Step 3. Log in** at http://localhost:3000/login. The administrator is taken to `/admin/orders`; the customer is returned to the shop.

### Alternative: the normal email flow

If you configure working SMTP settings in `.env` (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`), register with a real inbox and open the one-time link you receive (valid for 1 hour). Passwords need at least 8 characters. To get an administrator this way, register using exactly the address set as `ADMIN_EMAIL`. The account receives the `admin` role when its password is first set from the link. After editing `.env`, apply it with `docker compose up -d --force-recreate backend`.

### Optional: Google sign-in

Google sign-in is enabled only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set and the Google OAuth client allows the callback URL `http://localhost:3000/auth/google/callback`. Without them, `/auth/google` returns a "not configured" message. It is not needed for evaluation.

### Pre-loaded data

- **Products:** 350 products in 16 categories (laptops, CPUs, GPUs, monitors, storage, and more) are loaded from `data/products.json`. Prices are in **USD**. 18 products are marked out of stock, so you can see the out-of-stock behaviour.
- **Orders:** none are pre-loaded. Place orders as the customer account (see Section 7) and they appear in the customer's order history and in the administrator's order list.

---

## 6. Implemented features

### Core shop features

- **Homepage** with "New Products", "Best Sellers" and category sections, and a search box that leads into the catalogue.
- **Product catalogue** with name search, category filter, brand filter, minimum and maximum price, sorting (name or price, ascending or descending) and pagination (12 per page). Filters combine, and there is a Reset option.
- **Responsive layout** for desktop, tablet and mobile widths.
- **Customer accounts:** registration, login and logout, profile editing, password change, and an address book with several delivery addresses and a default address.
- **Forgot-password / set-password** through one-time links that expire after 1 hour.
- **Shopping cart** stored in the session, so guests can shop before logging in, and the cart is kept when they log in. Quantity is capped by stock and by a maximum of 10 per product. Prices and stock are always re-read from the catalogue on the server, never taken from the browser.
- **Checkout** (login required): choose a saved delivery address or enter a new one (it is then saved to the address book), choose **Cash on delivery** or **Bank transfer**, add an optional note, and place the order.
- **Order history:** customers see their own orders (10 per page) and an order detail page with items, address, payment method and status. A customer cannot open another customer's order.
- **Administrator order list** (`/admin/orders`): all orders, newest first, 20 per page, with date filters (today, yesterday, this week, this month, custom range).
- **Role-based access:** only accounts with the `admin` role can open `/admin`. Public registration can never create an administrator.

### Bonus features (from the assignment's bonus list)

**Claimed:**

| Bonus feature | How to see it |
|---|---|
| **Microservices architecture with asynchronous communication.** Besides the front end (Nginx) and database (MongoDB), there are separate `backend`, `search-service`, `event-service` and `notification-worker` services connected through a RabbitMQ queue. Registering an account publishes a `customer.registered` event that is queued and processed independently by the worker | `docker compose ps`, then `docker compose logs -f notification-worker` and register a new account. Details and evidence: `Bonus/Bonus_Features.md` |
| **Elasticsearch product search** as a separate service: relevance ranking, typo tolerance (fuzzy matching) and combined filters | Type in the search box on `/products`; results update as you type. Details and evidence: `Bonus/Bonus_Features.md` |

**Not implemented:** CI/CD pipeline, AI-related features.

### Other additional features (not on the bonus list)

- **Docker Compose deployment:** 8 services started with one command, with health checks and startup ordering (`docker compose ps`).
- **Nginx reverse proxy** as the single public entry point (`deploy/nginx.conf`).
- **Horizontal scaling:** 2 backend replicas behind Nginx, with sessions stored in MongoDB. Try `docker compose up -d --scale backend=3`.
- **Google OAuth sign-in** (needs your own Google credentials, see Section 5).
- **Password setup / reset by email** with hashed one-time tokens (needs SMTP settings, see Section 5).
- **Administrator order management** with date-range filters and pagination (`/admin/orders`).

---

## 7. Suggested evaluation walkthrough

1. Start the project ([Section 3](#3-build-and-run)) and create the two test accounts ([Section 5](#5-login-information-and-test-accounts)).
2. On the homepage, use the search box, then on `/products` try search, category, brand, price range, sorting and pagination together.
3. As a guest, add products to the cart, change quantities and remove an item. Try an out-of-stock product (the button is disabled or the cart refuses it).
4. Click **Checkout**. You are asked to log in, and the cart is kept. Log in as `customer@techhaven.test`.
5. Complete checkout with a saved address and again with a new address. You land on the order detail page, and the order appears under **My orders**.
6. Open **Profile**: edit details, add, edit, set-default and delete addresses, and change the password.
7. Log out and log in as `admin@techhaven.test`. Open `/admin/orders`, find the new order, and try the date filters.
8. Watch the asynchronous pipeline: run `docker compose logs -f notification-worker`, register another account in a second browser tab, and look for an `[ASYNC NOTIFICATION]` line.
9. Check scaling: `docker compose ps` lists two backend replicas.

---

## 8. Architecture

| Compose service | Role |
|---|---|
| `frontend` | Nginx reverse proxy, published on port 3000 |
| `backend` (x2) | Express + Handlebars web application |
| `mongodb` | Accounts, orders and sessions |
| `search-service` | Search API in front of Elasticsearch. Indexes `data/products.json` at startup |
| `elasticsearch` | Full-text product index |
| `event-service` | Receives application events over HTTP and publishes them to RabbitMQ |
| `rabbitmq` | Message broker with a persistent volume |
| `notification-worker` | Consumes queued events independently of web requests and logs them |

The product catalogue itself is read from `data/products.json`. MongoDB holds accounts, sessions and orders.

**Project layout**

```
index.js              app setup, sessions, Google strategy, homepage, admin orders
routers/              AccountRouter, ShopRouter, ProductRouter
controllers/          Account, Shop (cart / checkout / orders), Product
services/             cartService, catalogService
models/               Account, Order, Product, SocialIdentity
views/                Handlebars templates
public/               CSS, client-side search script, images
deploy/               nginx.conf, search-service, event-service, notification-worker
data/products.json    product dataset
```

### Running without Docker (optional)

Needs Node.js 22 and a local MongoDB. Create a `.env` with `MONGO_URI=mongodb://127.0.0.1:27017/computershop` and a `SESSION_SECRET`, then run `npm install` and `npm start`, and open http://localhost:3000. Elasticsearch search, RabbitMQ events and Nginx are not available in this mode. The catalogue still works through its built-in server-side filtering, but live search shows an "unavailable" message. Docker is the recommended way to evaluate.

---

## 9. Configuration reference

| Variable | Purpose | Default |
|---|---|---|
| `APP_PORT` | Host port for the website | `3000` |
| `APP_URL` | Base URL used in emailed links | `http://localhost:3000` |
| `SESSION_SECRET` | Signs session cookies. Set your own long random value | built-in placeholder |
| `ADMIN_EMAIL` | Email that becomes administrator when its password is set from an emailed link | `admin@example.com` |
| `COOKIE_SECURE` | `true` only behind HTTPS | `false` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Outgoing email | empty / `587` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Google sign-in | empty |
| `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | Credentials shared by RabbitMQ and the event services | `shop` / `shop-dev-password` |

If you change `APP_PORT`, also change `APP_URL` and `GOOGLE_CALLBACK_URL` to match. This setup is for local demonstration only. It is not hardened for the public internet.

---

## 10. Notes and known limitations

- **No real payment processing.** The payment method (cash on delivery or bank transfer) is recorded on the order only.
- **Order status stays `pending`.** There is no screen to change an order's status, and the administrator area only lists orders. Product stock is not reduced when an order is placed.
- **Email is optional.** Password links are only delivered when SMTP is configured. Without it, use the steps in Section 5.
- **The notification worker only logs events.** It does not send customer emails. `customer.registered` is the only event type published.
- **Changing the product data.** The search index is created once and kept in the `elasticsearch-data` volume. After editing `data/products.json`, delete the index and restart the search service so it re-indexes:

  ```bash
  docker compose exec elasticsearch curl -X DELETE http://localhost:9200/techhaven-products-v2
  docker compose up -d --build --force-recreate search-service
  ```

- **Live search results do not include stock.** An out-of-stock product can show an enabled "Add to cart" button in live search results. The server still refuses to add it and shows a message.
- **"New Products" and "Best Sellers"** on the homepage are demonstration selections. The dataset has no creation dates or sales history, so they are based on product ID and review count.
- **Product REST endpoints** under `/products/api` use a separate MongoDB `Product` collection that the shop pages do not use. They are not protected by login and should not be exposed publicly.