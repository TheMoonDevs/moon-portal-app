import { Suspense } from 'react';

import { PagesArea } from '@/components/screens/Pages/PagesArea';

/** Every page the person can open, as a tree, with the open page beside it. */
const Pages = () => (
  <Suspense>
    <PagesArea />
  </Suspense>
);

export default Pages;
