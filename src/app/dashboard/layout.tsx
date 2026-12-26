import NetworkStatus from '@/components/NetworkStatus';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <main><NetworkStatus />{children}</main>;
}
