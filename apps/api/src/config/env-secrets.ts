/**
 * Prints a fresh set of secrets, ready to paste into a .env:
 *
 *   npm run env:secrets
 *   docker run --rm bodamanager-api:latest node apps/api/dist/config/env-secrets.js   (on a server)
 *
 * Make the VAPID pair once per deployment and keep it: a new pair ends every phone's alerts.
 */
import { randomBytes } from 'node:crypto';
import { generateVapidKeys } from '../modules/push/web-push';

const secret = () => randomBytes(48).toString('base64url');
const vapid = generateVapidKeys();

console.log(
  [
    `JWT_ACCESS_SECRET=${secret()}`,
    `FILE_URL_SIGNING_SECRET=${secret()}`,
    '# Keep this pair for the life of the deployment:',
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
  ].join('\n'),
);
