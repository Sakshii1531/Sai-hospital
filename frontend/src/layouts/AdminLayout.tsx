import { adminNav } from './navigation';
import { PanelLayout } from './PanelLayout';

export function AdminLayout() {
  return <PanelLayout variant="admin" subtitle="Admin console" nav={adminNav} />;
}
