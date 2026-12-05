# TechHaven Computer Shop

TechHaven is a computer-shop coursework website built with **Node.js, Express, Handlebars, MongoDB, Nginx, Elasticsearch and Docker Compose**. This README is written for the lecturer/evaluator and explains how to build, run, access and assess the submitted project.

## 1. Project requirements and implemented features

### Core application features

- Homepage with product sections, category sections and a homepage product-search entry point.
- Product catalogue with product-name search, category filter, brand filter, minimum/maximum price filters, sorting and pagination.
- Responsive homepage and product catalogue layout for desktop, tablet and mobile screen widths.
- Customer registration, email/password login and logout.
- Customer profile editing and management of multiple delivery addresses, including a default address.
- Password setup, forgot-password and password-reset flows using one-time links sent by email when SMTP is configured.
- Optional Google sign-in when valid Google OAuth credentials are configured.
- A single administrator role, assigned to the verified account whose email matches `ADMIN_EMAIL`.

### Optional / extra implementation features

The following optional technical features are included and can be demonstrated during evaluation:

- **Docker Compose deployment:** starts the application and its supporting services together.
- **Nginx reverse proxy:** provides one browser-facing entry point and routes application and search requests.
- **Backend horizontal scaling configuration:** the Compose file configures two Express backend replicas. MongoDB-backed sessions allow replicas to share session state.
- **Elasticsearch product search:** a separate search service indexes the supplied product JSON data and supports relevance-based full-text search across product name, brand, category, description and tags.
- **RabbitMQ event queue:** account-registration events are published asynchronously through an event service and consumed by a separate notification worker.
- **GitHub Actions CI workflow:** validates JavaScript syntax and builds the backend Docker image on pushes and pull requests to `main` or `master`.
- **Administrator order-list interface:** provides newest-first sorting, pagination and date-range filters for stored order documents.

> **Scope note:** the shopping cart, checkout, payment processing, order creation and customer order-history workflow are not implemented in this submission. The administrator order page and `Order` database model are prepared, but the page will be empty until order records are created by a future checkout implementation. The notification worker currently logs queued events; it does not send customer emails.

## 2. Requirements before running

Install:

- Docker Desktop, or Docker Engine with the Docker Compose plugin.
- A machine with at least **4 GB RAM allocated to Docker** (more is recommended because Elasticsearch runs as a separate service).
- A modern browser such as Chrome, Firefox, Safari or Edge.

No local Node.js installation, `npm install`, or manual MongoDB/Elasticsearch/RabbitMQ installation is required for the Docker-based evaluation path.

## 3. Build and run the project

1. Extract the submitted project archive.
2. Open Terminal/PowerShell and change directory to the folder containing `docker-compose.yml`.
3. (Recommended before assessment) Copy `.env.example` to `.env` and configure the secrets and email settings described in [Section 7](#7-environment-configuration). The application can start without `.env`, but account password setup/reset emails require working SMTP credentials.
4. Build the images and start all services:

   ```bash
   docker compose up -d --build
   ```

5. Check that the services are running:

   ```bash
   docker compose ps
   ```

6. Open the application at **http://localhost:3000**.

Useful commands:

```bash
# Follow logs from all services
docker compose logs -f

# Follow logs from one service
docker compose logs -f backend

# Rebuild and restart after changing source code
docker compose up -d --build

# Stop the application while preserving database/index/queue volumes
docker compose down

# Stop the application and delete all persisted Docker volumes/data
docker compose down -v
```

**Important:** `docker compose down -v` permanently deletes the local MongoDB, RabbitMQ and Elasticsearch data. Do not use it if you want to preserve accounts or other data created during assessment.

## 4. Evaluation URLs and service access

| Purpose | URL / address | Notes |
|---|---|---|
| Homepage | http://localhost:3000 | Main TechHaven landing page |
| Product catalogue | http://localhost:3000/products | Search, filters, sorting and pagination |
| Customer registration | http://localhost:3000/register | Create a customer account |
| Customer login | http://localhost:3000/login | Sign in to an existing account |
| Customer profile | http://localhost:3000/profile | Requires customer login |
| Administrator order list | http://localhost:3000/admin/orders | Requires administrator login |
| Backend health check | http://localhost:3000/health | Returns backend health/database status JSON |

Nginx is the public entry point. MongoDB, RabbitMQ, Elasticsearch, the event service and the search service are internal Compose-network services and are not exposed as public browser pages by the default configuration.

## 5. Evaluation accounts and pre-loaded data

### Pre-loaded accounts

**There are no pre-created customer or administrator accounts in the submitted database.** The MongoDB volume starts empty on the first run. Therefore, no pre-loaded username/password can be supplied without inventing credentials.

### Create a customer account for assessment

1. Open http://localhost:3000/register.
2. Register with an email address you can access, your full name and a delivery address.
3. Set the account password using the one-time link sent to that email address.
4. Open http://localhost:3000/login and sign in with the registered email and password.
5. Open the profile page to demonstrate profile and delivery-address management.

A password must contain at least 8 characters and match its confirmation.

### Administrator account setup

The default administrator email configured by Docker Compose is `admin@example.com`. **This is a role-assignment email, not a pre-created account, and it has no pre-set password.** To create the administrator account for evaluation:

1. Configure working SMTP credentials in `.env` and set `ADMIN_EMAIL` to the email address that will be used as the administrator account. Use an inbox that the evaluator/team can access.
2. Restart the application so the environment configuration is applied:

   ```bash
   docker compose up -d --force-recreate backend
   ```

3. Register a new account using exactly the email address configured as `ADMIN_EMAIL`.
4. Open the one-time password setup link delivered to that inbox and set a password.
5. Log in using that email and password. Once the password is successfully set for the verified `ADMIN_EMAIL` account, the application assigns the `admin` role.
6. Open http://localhost:3000/admin/orders.

There is **no default administrator password**. The administrator password is chosen during the one-time password setup process. Do not publish SMTP passwords or other secrets in the submitted README or source repository.

### Product data

The project includes a product dataset at `data/products.json`, so the catalogue can be evaluated without manually entering products. The source dataset stores prices in **USD** (`price_usd` and `discount_price_usd`); the interface formats those prices as USD. Homepage “New Products” and “Best Sellers” are demonstration groupings based on available product fields, not verified creation dates or actual sales history.

## 6. Suggested lecturer evaluation walkthrough

1. Start the application using the commands in Section 3 and confirm that the homepage loads.
2. Use the homepage search field to search for a product and open the product catalogue.
3. On `/products`, test product-name search, category, brand, minimum price, maximum price, sort order and pagination. Combine more than one filter to verify that they work together; use Reset Filters to clear the selections.
4. Register a customer account and sign in. Open the profile page, update profile details and add/edit/set-default/delete a delivery address.
5. If SMTP is configured, test password setup and forgot-password/reset-password using the configured mailbox.
6. If Google OAuth credentials are configured, test Google sign-in. This is optional and is not available until valid provider credentials and callback URL are supplied.
7. Configure and create the administrator account as described above, then open `/admin/orders` and test the available date filters and pagination. The list will be empty until order documents exist because checkout/order creation is outside the current implementation scope.
8. To inspect the deployment and optional services, run `docker compose ps` and `docker compose logs -f event-service notification-worker search-service`.

## 7. Environment configuration

The repository includes `.env.example`. Copy it to `.env` in the project root and replace the example values as appropriate. Docker Compose reads this file when creating containers.

Important variables:

| Variable | Purpose | Evaluation guidance |
|---|---|---|
| `APP_PORT` | Host port for the website | Defaults to `3000`; use another free port if needed |
| `SESSION_SECRET` | Signs session cookies | Replace the example/default with a long random secret |
| `ADMIN_EMAIL` | Email address that receives the administrator role after password setup | Set to the administrator's accessible email inbox |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | SMTP server connection | Required for password setup/reset email delivery |
| `SMTP_USER`, `SMTP_PASS` | SMTP authentication | Use an app password where the mail provider requires one |
| `MAIL_FROM` | Sender shown on account emails | Set to an address permitted by the SMTP provider |
| `APP_URL` | Base URL used to generate account links | For local evaluation, use `http://localhost:3000` |
| `COOKIE_SECURE` | Secure-cookie setting | Keep `false` for local HTTP; use `true` behind HTTPS |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth credentials | Optional; leave empty to disable Google sign-in |
| `GOOGLE_CALLBACK_URL` | Google OAuth callback | For local evaluation, use `http://localhost:3000/auth/google/callback` |
| `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | RabbitMQ credentials used by internal services | Change the demo password before sharing/deployment |

The default Compose configuration is intended for local coursework demonstration, not production deployment. Do not expose it directly to the public internet without HTTPS, strong secrets, secure database credentials, backups and appropriate production hardening.

## 8. Architecture and services

| Compose service | Responsibility |
|---|---|
| `frontend` | Nginx reverse proxy and public entry point on port 3000 by default |
| `backend` | Express + Handlebars web application; configured for two replicas |
| `mongodb` | Persistent account, session and order database |
| `search-service` | Product-search microservice and Elasticsearch adapter |
| `elasticsearch` | Full-text product index |
| `event-service` | Receives application events and publishes them to RabbitMQ |
| `rabbitmq` | Asynchronous message broker with a persistent data volume |
| `notification-worker` | Consumes queued events independently from web requests and logs them |

The Express application uses MongoDB-backed sessions rather than process-local session state. Nginx resolves the backend service through Docker DNS so backend replicas can receive requests. The Compose file configures two backend replicas by default. To request a different number of replicas, use:

```bash
docker compose up -d --scale backend=3
```

The account-registration event path is decoupled from the web request: the backend publishes a `customer.registered` event to the event service, the event service queues it, and the notification worker consumes and logs it. The worker is a demonstration adapter; it does not currently deliver email notifications.

## 9. Search and product catalogue notes

The product page sends search requests through Nginx at `/api/search`. Nginx forwards those requests to the search microservice. The service indexes `data/products.json` in Elasticsearch when it starts and supports relevance-based matching across product name, brand, category, description and tags. The product page also provides catalogue filters, sorting and pagination.

When the product dataset is changed, recreate/rebuild the search service so it can re-index the data. For example:

```bash
docker compose up -d --build --force-recreate search-service
```

The project currently has no reliable product creation timestamps or sales records. Therefore, “New Products” and “Best Sellers” on the homepage are demonstration selections derived from the available dataset, not actual time-based or sales-based reports.

## 10. CI/CD

The workflow at `.github/workflows/ci.yml` runs on pushes and pull requests targeting `main` or `master`. It installs dependencies, checks JavaScript syntax and builds the backend Docker image. The workflow runs on GitHub after the project is pushed to a repository with GitHub Actions enabled. A successful local check does not imply that a remote GitHub Actions run has already completed; the workflow result can be reviewed in the repository's **Actions** tab.

## 11. Known limitations

- Shopping cart, checkout, payment processing, order creation and customer order history are not implemented.
- The administrator order list queries real `Order` documents, but no orders are generated by the current application flow.
- The notification worker consumes and logs events; it does not send customer email notifications.
- Password setup/reset email and Google sign-in require valid SMTP/OAuth credentials and cannot be used until those credentials are configured.
- Homepage “New Products” and “Best Sellers” are demonstration selections because the dataset does not contain reliable creation timestamps or sales history.
- Product prices in the supplied dataset are USD.
- The Docker Compose setup is intended for local assessment and demonstration, not production internet deployment.
