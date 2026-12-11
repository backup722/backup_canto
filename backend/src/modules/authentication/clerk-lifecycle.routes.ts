import express from 'express';
import { createHash } from 'node:crypto';
import type { ClerkLifecycleConfig } from '../../config/clerk-lifecycle.config.js';
import { LifecycleEventConflict, type LifecycleRepository } from './clerk-lifecycle.repository.js';

export function createClerkLifecycleRouter(config: ClerkLifecycleConfig, repository: LifecycleRepository) {
  const router = express.Router();
  if (!config.enabled) return router;
  router.post('/', express.raw({ type: 'application/json', limit: 64 * 1024, inflate: false }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      res.status(400).json({ success: false, code: 'INVALID_WEBHOOK' }); return;
    }
    const eventId = req.get('svix-id') ?? '';
    if (!/^[A-Za-z0-9_-]{1,255}$/.test(eventId)) {
      res.status(400).json({ success: false, code: 'INVALID_WEBHOOK' }); return;
    }
    let event;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(req.body);
      const { verifyWebhook } = await import('@clerk/express/webhooks');
      event = await verifyWebhook(req, { signingSecret: config.signingSecret });
    } catch {
      res.status(400).json({ success: false, code: 'INVALID_WEBHOOK_SIGNATURE' }); return;
    }
    if (event.instance_id !== config.instanceId) {
      res.status(400).json({ success: false, code: 'WEBHOOK_INSTANCE_MISMATCH' }); return;
    }
    if (!['user.created', 'user.updated', 'user.deleted'].includes(event.type)) {
      res.status(204).end(); return;
    }
    const data = event.data as { id?: unknown; deleted?: unknown };
    if (!data || typeof data.id !== 'string' || !/^user_[A-Za-z0-9_-]{1,250}$/.test(data.id) ||
        (event.type === 'user.deleted' && data.deleted !== true)) {
      res.status(400).json({ success: false, code: 'INVALID_WEBHOOK_EVENT' }); return;
    }
    try {
      await repository.apply({ issuer: config.issuer, eventId, subject: data.id,
        type: event.type as 'user.created' | 'user.updated' | 'user.deleted',
        payloadHash: createHash('sha256').update(req.body).digest('hex') });
      res.status(204).end();
    } catch (error) {
      res.status(error instanceof LifecycleEventConflict ? 409 : 503).json({ success: false,
        code: error instanceof LifecycleEventConflict ? 'WEBHOOK_EVENT_CONFLICT' : 'WEBHOOK_UNAVAILABLE' });
    }
  });
  router.use(((error, _req, res, _next) => {
    const status = (error as { status?: number }).status;
    res.status(status === 413 ? 413 : status === 415 ? 415 : 400)
      .json({ success: false, code: status === 413 ? 'WEBHOOK_TOO_LARGE' : 'INVALID_WEBHOOK' });
  }) satisfies express.ErrorRequestHandler);
  return router;
}
