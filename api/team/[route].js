/**
 * Consolidated Vercel Dynamic Router — /api/team/:route
 * Consolidates all 5 team routes into 1 Serverless Function (Hobby & Pro safe).
 */
import * as announcements from '../../lib/handlers/team/announcements.js';
import * as challenges from '../../lib/handlers/team/challenges.js';
import * as hint from '../../lib/handlers/team/hint.js';
import * as me from '../../lib/handlers/team/me.js';
import * as submit from '../../lib/handlers/team/submit.js';
import * as state from '../../lib/handlers/team/state.js';
import { errorResponse, handleOptions } from '../../lib/http.js';

const ROUTES = {
  announcements,
  challenges,
  hint,
  me,
  submit,
  state,
};

function resolveMod(request) {
  const url = new URL(request.url);
  const seg = url.pathname.replace(/\/+$/, '').split('/').pop() || '';
  return ROUTES[seg] || null;
}

async function dispatch(method, request) {
  if (method === 'OPTIONS') return handleOptions();
  const mod = resolveMod(request);
  if (!mod) return errorResponse('Team API route not found.', 404, 'ROUTE_NOT_FOUND');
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
