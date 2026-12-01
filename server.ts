import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './server/routes/authRoutes';
import { menuRouter } from './server/routes/menuRoutes';
import { cartRouter } from './server/routes/cartRoutes';
import { orderRouter } from './server/routes/orderRoutes';
import { tokenRouter } from './server/routes/tokenRoutes';
import { staffRouter } from './server/routes/staffRoutes';
import { adminRouter } from './server/routes/adminRoutes';
import { outletAdminRouter } from './server/routes/outletAdminRoutes';
import { notificationRouter } from './server/routes/notificationRoutes';
import { tenantRouter } from './server/routes/tenantRoutes';
import { OrderStateMachine } from './server/services/stateMachine';
import { TimeService } from './server/services/timeService';
import { InventoryService } from './server/services/inventoryService';
import { resolveUserAndSession } from './server/middleware/auth';

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Trust reverse proxy headers (Cloud Run / HTTPS iframe) so req.secure & cookies work accurately
  app.set('trust proxy', 1);

  // Global Middlewares
  app.use(express.json());
  app.use(cookieParser());

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'College Canteen Pre-Ordering & Digital Token API',
      serverTimeIST: TimeService.getCurrentTimeIST(),
      businessDate: TimeService.getBusinessDate(),
      timestamp: new Date().toISOString(),
    });
  });

  // REST API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/validate-session', (req, res, next) => {
    req.url = '/validate-session' + (req.url.startsWith('/') ? req.url : '/' + req.url);
    authRouter(req, res, next);
  });
  app.use('/api', menuRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/orders', orderRouter);
  app.use('/api/tokens', tokenRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/outlet-admin', outletAdminRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/tenants', tenantRouter);

  // API JSON Error Handler (prevents HTML 500 or unhandled promise noise on /api routes)
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    res.status(err?.status || 500).json({
      success: false,
      code: err?.code || 'INTERNAL_SERVER_ERROR',
      message: err?.message || 'An unexpected server error occurred.',
    });
  });

  // Background Worker: Run startup check + periodic checks every 30 seconds for expired/EOD tokens & daily restocks
  const runScheduledMaintenance = async () => {
    try {
      const disposedCount = await OrderStateMachine.evaluateAndExpireOrders();
      if (disposedCount > 0) {
        console.log(`[EOD/Expiry Worker] Auto-disposed ${disposedCount} expired or end-of-day token(s).`);
      }
      await InventoryService.checkAndExecuteDailyRestock();
      const alertResult = await InventoryService.evaluateAndNotifyLowStock();
      if (alertResult.notificationsCreated > 0) {
        console.log(`[Low-Stock Alert Worker] Dispatched ${alertResult.notificationsCreated} low-stock notification(s) for ${alertResult.triggeredCount} item(s).`);
      }
    } catch (e) {
      console.error('Error running background worker:', e);
    }
  };
  void runScheduledMaintenance();
  setInterval(runScheduledMaintenance, 30000);

  // Server-side route validation guard for direct browser page navigations
  app.use(async (req, res, next) => {
    const acceptHeader = req.headers.accept || '';
    if (!acceptHeader.includes('text/html')) {
      return next();
    }

    const p = req.path.toLowerCase();
    const isProtectedDashboardRoute =
      p === '/admin' || p.startsWith('/admin/') ||
      p === '/outlet-admin' || p.startsWith('/outlet-admin/') ||
      p === '/staff' || p.startsWith('/staff/');

    if (!isProtectedDashboardRoute) {
      return next();
    }

    const token = req.cookies?.canteen_session || (req.headers.authorization && req.headers.authorization.substring(7));
    if (!token) {
      return res.redirect('/login');
    }

    try {
      const result = await resolveUserAndSession(token);
      if (!result || !result.user) {
        return res.redirect('/login');
      }

      const user = result.user;

      if (p === '/admin' || p.startsWith('/admin/')) {
        if (user.role !== 'MAIN_ADMIN' && user.role !== 'ADMIN') {
          if (user.role === 'SUB_ADMIN' || user.role === 'OUTLET_ADMIN') return res.redirect('/outlet-admin');
          if (user.role === 'STAFF') return res.redirect('/staff');
          return res.redirect('/');
        }
      }

      if (p === '/outlet-admin' || p.startsWith('/outlet-admin/')) {
        if (user.role !== 'SUB_ADMIN' && user.role !== 'OUTLET_ADMIN' && user.role !== 'MAIN_ADMIN' && user.role !== 'ADMIN') {
          if (user.role === 'STAFF') return res.redirect('/staff');
          return res.redirect('/');
        }
      }

      if (p === '/staff' || p.startsWith('/staff/')) {
        if (user.role !== 'STAFF' && user.role !== 'SUB_ADMIN' && user.role !== 'OUTLET_ADMIN' && user.role !== 'MAIN_ADMIN' && user.role !== 'ADMIN') {
          return res.redirect('/');
        }
      }
    } catch (err) {
      console.error('Route guard error:', err);
    }

    return next();
  });

  // Vite Middleware for development vs Static dist for production
  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite dev server:', err);
    });

    // Prevent Vite's client script from opening a failing ws://...:24678 HMR WebSocket when HMR is disabled
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = await vitePromise;
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patchedCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled: WebSocket connection skipped */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(200).send(patchedCode);
      } catch (err) {
        return next(err);
      }
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 College Canteen API Server running at http://0.0.0.0:${PORT}`);

    // Execute daily restock check asynchronously after server is listening
    InventoryService.checkAndExecuteDailyRestock()
      .then((startupRestock) => {
        if (startupRestock.restocked) {
          console.log(`🌅 Automatic Next-Day Restock executed: ${startupRestock.itemsRestockedCount} items replenished for ${startupRestock.businessDate}.`);
        }
      })
      .catch((err) => {
        console.error('Error during startup daily restock check:', err);
      });
  });
}

startServer();
