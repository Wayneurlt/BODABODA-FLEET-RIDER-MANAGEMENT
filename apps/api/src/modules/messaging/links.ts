import { env } from '../../config/env';

/** The address of each web app, for links inside texts and e-mails. */
export function appUrl(app: 'owner' | 'rider' | 'admin'): string {
  const e = env();
  return { owner: e.OWNER_APP_URL, rider: e.RIDER_APP_URL, admin: e.ADMIN_APP_URL }[app];
}
