import { CircleAlert, Hammer, ShieldAlert, Siren, Wrench, Search, Disc3, CircleHelp, Settings2 } from 'lucide-vue-next';
import type { IncidentSeverity, IncidentStatus, MaintenanceStatus, MaintenanceType } from '@endeshapay/shared';
import type { Component } from 'vue';

type Tone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

/** Plain words for bike reports (DESIGN_SYSTEM.md §11): what riders see, never enum names. */
export function useBikeReports() {
  const incidentTypes: Array<{ value: 'ACCIDENT' | 'THEFT' | 'DAMAGE' | 'TRAFFIC_OFFENCE' | 'OTHER'; label: string; hint: string; icon: Component }> = [
    { value: 'ACCIDENT', label: 'Accident', hint: 'Crash or fall', icon: Siren },
    { value: 'DAMAGE', label: 'Damage', hint: 'Something broke', icon: Hammer },
    { value: 'THEFT', label: 'Theft', hint: 'Bike or parts stolen', icon: ShieldAlert },
    { value: 'TRAFFIC_OFFENCE', label: 'Police', hint: 'Stopped or fined', icon: CircleAlert },
    { value: 'OTHER', label: 'Other', hint: 'Anything else', icon: CircleHelp },
  ];

  const severities: Array<{ value: IncidentSeverity; label: string; tone: Tone }> = [
    { value: 'LOW', label: 'Small', tone: 'neutral' },
    { value: 'MEDIUM', label: 'Medium', tone: 'warning' },
    { value: 'HIGH', label: 'Bad', tone: 'danger' },
    { value: 'CRITICAL', label: 'Someone hurt', tone: 'danger' },
  ];

  const maintenanceTypes: Array<{ value: MaintenanceType; label: string; icon: Component }> = [
    { value: 'SERVICE', label: 'Service', icon: Settings2 },
    { value: 'REPAIR', label: 'Repair', icon: Wrench },
    { value: 'TYRES', label: 'Tyres', icon: Disc3 },
    { value: 'INSPECTION', label: 'Check-up', icon: Search },
    { value: 'OTHER', label: 'Other', icon: CircleHelp },
  ];

  /** One-tap titles for the most common jobs on a boda. */
  const commonJobs = ['Oil change', 'Brake pads', 'Chain and sprocket', 'Puncture repair', 'New tyre', 'Clutch cable', 'Battery', 'Lights'];

  const incidentStatus: Record<IncidentStatus, { label: string; tone: Tone }> = {
    OPEN: { label: 'Sent to boss', tone: 'info' },
    UNDER_REVIEW: { label: 'Boss is checking', tone: 'warning' },
    RESOLVED: { label: 'Sorted', tone: 'success' },
  };

  const maintenanceStatus: Record<MaintenanceStatus, { label: string; tone: Tone }> = {
    COMPLETED: { label: 'Done', tone: 'success' },
    SCHEDULED: { label: 'Needs doing', tone: 'warning' },
    IN_PROGRESS: { label: 'Being fixed', tone: 'info' },
    CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  };

  const incidentLabel = (t: string) => incidentTypes.find((x) => x.value === t)?.label ?? 'Problem';
  const maintenanceLabel = (t: string) => maintenanceTypes.find((x) => x.value === t)?.label ?? 'Work';

  return { incidentTypes, severities, maintenanceTypes, commonJobs, incidentStatus, maintenanceStatus, incidentLabel, maintenanceLabel };
}

/** datetime-local value for "now" on this phone, e.g. 2026-12-24T09:30 */
export function nowLocalInput(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
