import type { OrganizationDto } from '@bodamanager/shared';

/**
 * Current organisation profile, settings and plan usage. The last copy is shown instantly from
 * the device cache; the first load() of the session still fetches a fresh one, and later calls
 * reuse it unless forced.
 */
export function useOrg() {
  const org = useState<OrganizationDto | null>('owner-org', () => readOwnerCache<OrganizationDto>('org'));
  const fresh = useState('owner-org-fresh', () => false);
  const loading = useState('owner-org-loading', () => false);
  const api = useApi();

  async function load(force = false) {
    if (org.value && fresh.value && !force) return org.value;
    loading.value = true;
    try {
      org.value = await api.get<OrganizationDto>('/org');
      fresh.value = true;
      writeOwnerCache('org', org.value);
    } finally {
      loading.value = false;
    }
    return org.value;
  }

  return { org, loading, load };
}
