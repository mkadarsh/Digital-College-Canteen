# College Canteen Pre-Ordering & Digital Token System

A production-grade, full-stack MVP web application designed for college canteens. It facilitates daily meal pre-ordering before strict cutoffs, live inventory snack/drink orders, atomic daily digital token generation with cryptographically signed QR codes, a tablet-friendly kitchen preparation Kanban, and a counter verification scanner with strict double-claim protection.

---

## Key Features & Architecture

### 1. Student Experience (Mobile-First)
- **Time-Enforced Meal Pre-Ordering:** Enforces an authoritative server-side **10:30 AM IST** cutoff for lunch meals (Thali, Biryani). Displays real-time countdowns and prevents order submission post-cutoff.
- **Live Inventory for Snacks & Beverages:** Real-time stock decrements with "Low Stock" and "SOLD OUT" badges to prevent overselling.
- **Atomic Daily Digital Tokens:** Sequential daily counters with distinct prefixes (`M-101` for Meals, `S-101` for Snacks, `D-101` for Drinks). Counters reset automatically at midnight IST.
- **Cryptographically Signed QR Codes:** Generated via HMAC SHA-256 signatures to prevent tampering or falsification.
- **Live Order Tracking Timeline:** Real-time timeline status (`PLACED` → `PREPARING` → `READY_FOR_PICKUP` → `CLAIMED`) with student pickup notifications.

### 2. Kitchen Staff Dashboard (Tablet-Friendly Kanban)
- **3-Column Live Queue:** `New Orders`, `In Cooking & Prep`, and `Ready at Counter`.
- **One-Touch Actions:** `[Start Preparing]` and `[Mark Ready for Pickup]`.
- **Order Timing Badges:** Elapsed time tracking for efficient batch cooking.

### 3. Counter Staff Pickup Screen
- **Dual Verification Methods:**
  - **Method 1:** Integrated HTML5 Camera QR Code Scanner.
  - **Method 2:** Manual Alphanumeric Token Entry (e.g., `M-101`).
- **Atomic Double-Claim Protection:** Once claimed, any subsequent scan or entry immediately returns `ALREADY CLAIMED` with timestamp and staff actor info.

### 4. Admin Portal & Analytics
- **Recharts Data Visualizations:** Hourly order volume bar chart, category distribution donut chart, and 7-day revenue trajectory.
- **Menu & Price Management:** Add/edit dishes, update pricing, and toggle item availability.
- **Inventory & Threshold Alerts:** Adjust stock with required audit log reasons.
- **Cutoff Rules Engine:** Adjust category operating windows and pre-order modes.
- **Immutable Security Audit Trail:** Log all price changes, stock adjustments, and staff claims.

---

## ⚡ Instant Demo Login Credentials

You can switch personas immediately using the **Top Demo Role Bar** in the UI, or sign in manually with these pre-seeded accounts:

| Role | Email | Password | Default Landing Page |
|---|---|---|---|
| **Student** | `aarav@campus.edu` | `password123` | Today's Menu & Cart (`/`) |
| **Kitchen Staff** | `suresh@canteen.edu` | `password123` | Kitchen Kanban (`/staff/kitchen`) |
| **Admin** | `sharma@canteen.edu` | `password123` | Analytics & Control (`/admin/dashboard`) |

---

## 🧪 Automated Test Suite

Run the full automated test suite covering business rule validation, race conditions, atomic token sequences, state machine constraints, and double-claim protection:

```bash
npm test
```

### Verified Test Cases:
1. **Meal Cutoff Rule:** Pre-order allowed before 10:30 AM IST, strictly rejected at or after 10:30 AM IST.
2. **Atomic Inventory & Concurrency:** With stock = 1, two simultaneous orders result in exactly 1 success and 1 `INSUFFICIENT_STOCK` rejection without negative inventory.
3. **Token Generation Concurrency:** Concurrent orders receive distinct sequence tokens.
4. **Daily Reset:** Token sequences reset to `101` on new business dates.
5. **Order State Transitions:** `PLACED` → `PREPARING` → `READY` → `CLAIMED` enforced; invalid backward transitions (e.g. `CLAIMED` → `PREPARING`) are rejected.
6. **Double-Claim Protection:** First verification claims order; second scan returns `TOKEN_ALREADY_CLAIMED`.
7. **Payment Isolation:** Failed payments do not generate valid pickup tokens.

---

## 🚀 Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Run automated tests
npm test

# 3. Start development server (Port 3000)
npm run dev

# 4. Build for production
npm run build
```

---

## 🛠️ Tech Stack

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, Recharts, Canvas-Confetti, HTML5-QRCode.
- **Backend:** Node.js, Express, TypeScript, Zod, JWT, Bcrypt, Esbuild.
- **State & Sync:** Mutex-synchronized JSON persistence with atomic transactions.
- **Time Engine:** Server-authoritative `Asia/Kolkata` (IST) business clock with simulation support for testing.
