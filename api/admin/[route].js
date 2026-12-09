/**
 * Consolidated Vercel Dynamic Router — /api/admin/:route
 * Consolidates all 5 admin routes into 1 Serverless Function (Hobby & Pro safe).
 */
import * as analytics from '../../lib/handlers/admin/analytics.js';
import * as announcements from '../../lib/handlers/admin/announcements.js';
import * as challenges from '../../lib/handlers/admin/challenges.js';
import * as event from '../../lib/handlers/admin/event.js';
import * as teams from '../../lib/handlers/admin/teams.js';
import { errorResponse, handleOptions } from '../../lib/http.js';

const ROUTES = {
  analytics,
  announcements,
  challenges,
  event,
  teams,
};

function resolveMod(request) {
  const url = new URL(request.url);
  const seg = url.pathname.replace(/\/+$/, '').split('/').pop() || '';
  return ROUTES[seg] || null;
}

async function dispatch(method, request) {
  if (method === 'OPTIONS') return handleOptions();
  const mod = resolveMod(request);
  if (!mod) return errorResponse('Admin API route not found.', 404, 'ROUTE_NOT_FOUND');
  const fn = mod[method];
  if (typeof fn !== 'function') return errorResponse(`Method ${method} not allowed.`, 405, 'METHOD_NOT_ALLOWED');
  return fn(request);
}

export const OPTIONS = (req) => dispatch('OPTIONS', req);
export const GET = (req) => dispatch('GET', req);
export const POST = (req) => dispatch('POST', req);
export const PATCH = (req) => dispatch('PATCH', req);
export const PUT = (req) => dispatch('PUT', req);
export const DELETE = (req) => dispatch('DELETE', req);
