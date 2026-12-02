import { requireAdminPage } from '@home/services/adminPageGuard';
import InicioCampusClient from './InicioCampusClient';

export default async function InicioCampusPage() {
  await requireAdminPage();
  return <InicioCampusClient />;
}
