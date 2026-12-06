import { useRoute } from '@/lib/route';
import { useJobs } from '@/lib/useJobs';
import { updatedLabel } from '@/lib/format';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import JobsPage from '@/pages/JobsPage';
import CompaniesPage from '@/pages/CompaniesPage';
import ApplyPage from '@/pages/ApplyPage';
import FounderPage from '@/pages/FounderPage';

export default function App() {
  const route = useRoute();
  const { payload, loading, sample, error, sync, reload, refresh } = useJobs();

  const status = sample
    ? 'Sample data'
    : !payload
      ? 'Loading roles…'
      : `${payload.count} roles · updated ${updatedLabel(payload.generated) || 'recently'}`;
  const key = route.params.toString();

  return (
    <>
      <a href="#roles" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to roles</a>
      <Header page={route.page} status={status} sample={sample} />
      {route.page === 'jobs' && (
        <JobsPage key={key} payload={payload} loading={loading} sample={sample} error={error} sync={sync}
          params={route.params} onRefresh={() => void refresh()} onRetry={() => void reload()} />
      )}
      {route.page === 'companies' && <CompaniesPage payload={payload} sync={sync} onRefresh={() => void refresh()} />}
      {route.page === 'apply' && <ApplyPage key={key} payload={payload} params={route.params} />}
      {route.page === 'founder' && <FounderPage />}
      <Footer />
    </>
  );
}
