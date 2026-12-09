/**
 * Consolidated Vercel Dynamic Router — /api/challenges/:slug
 * Consolidates all 20 challenge API routes into 1 Serverless Function (Hobby & Pro safe).
 */
import * as aetherMesh from '../../lib/handlers/challenges/aether-mesh.js';
import * as astrolabeKernel from '../../lib/handlers/challenges/astrolabe-kernel.js';
import * as automatonVault from '../../lib/handlers/challenges/automaton-vault.js';
import * as blackboxTelemetry from '../../lib/handlers/challenges/blackbox-telemetry.js';
import * as chronosFoundry from '../../lib/handlers/challenges/chronos-foundry.js';
import * as dnsLabyrinth from '../../lib/handlers/challenges/dns-labyrinth.js';
import * as echoArchive from '../../lib/handlers/challenges/echo-archive.js';
import * as ellipticOracle from '../../lib/handlers/challenges/elliptic-oracle.js';
import * as enigmaForge from '../../lib/handlers/challenges/enigma-forge.js';
import * as heliosArchive from '../../lib/handlers/challenges/helios-archive.js';
import * as loomProtocol from '../../lib/handlers/challenges/loom-protocol.js';
import * as meridianDossier from '../../lib/handlers/challenges/meridian-dossier.js';
import * as merkleClock from '../../lib/handlers/challenges/merkle-clock.js';
import * as parallaxVault from '../../lib/handlers/challenges/parallax-vault.js';
import * as phantomMesh from '../../lib/handlers/challenges/phantom-mesh.js';
import * as prismGateway from '../../lib/handlers/challenges/prism-gateway.js';
import * as ring0Atlas from '../../lib/handlers/challenges/ring0-atlas.js';
import * as siliconBus from '../../lib/handlers/challenges/silicon-bus.js';
import * as solsticeRelay from '../../lib/handlers/challenges/solstice-relay.js';
import * as wasmLabyrinth from '../../lib/handlers/challenges/wasm-labyrinth.js';
import { errorResponse, handleOptions } from '../../lib/http.js';

const ROUTES = {
  'aether-mesh': aetherMesh,
  'astrolabe-kernel': astrolabeKernel,
  'automaton-vault': automatonVault,
  'blackbox-telemetry': blackboxTelemetry,
  'chronos-foundry': chronosFoundry,
  'dns-labyrinth': dnsLabyrinth,
  'echo-archive': echoArchive,
  'elliptic-oracle': ellipticOracle,
  'enigma-forge': enigmaForge,
  'helios-archive': heliosArchive,
  'loom-protocol': loomProtocol,
  'meridian-dossier': meridianDossier,
  'merkle-clock': merkleClock,
  'parallax-vault': parallaxVault,
  'phantom-mesh': phantomMesh,
  'prism-gateway': prismGateway,
  'ring0-atlas': ring0Atlas,
  'silicon-bus': siliconBus,
  'solstice-relay': solsticeRelay,
  'wasm-labyrinth': wasmLabyrinth,
};

function resolveMod(request) {
  const url = new URL(request.url);
  const seg = url.pathname.replace(/\/+$/, '').split('/').pop() || '';
  return ROUTES[seg] || null;
}

async function dispatch(method, request) {
  if (method === 'OPTIONS') return handleOptions();
  const mod = resolveMod(request);
  if (!mod) return errorResponse('Challenge endpoint not found.', 404, 'CHALLENGE_NOT_FOUND');
  const fn = mod[method];
  if (typeof fn !== 'function') return errorResponse(`Method ${method} not allowed.`, 405, 'METHOD_NOT_ALLOWED');
  return fn(request);
}

export const OPTIONS = (req) => dispatch('OPTIONS', req);
export const GET = (req) => dispatch('GET', req);
export const POST = (req) => dispatch('POST', req);
