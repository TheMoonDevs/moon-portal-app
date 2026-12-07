import { Bottombar } from '@/components/global/Bottombar';
import { PageAccess } from '@/components/global/PageAccess';

const PagesLayout = ({ children }: { children: React.ReactNode }) => (
  <PageAccess isAuthRequired={true}>
    {children}
    <Bottombar visible={true} />
  </PageAccess>
);

export default PagesLayout;
