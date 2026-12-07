import type { Metadata } from 'next';

import { Bottombar } from '@/components/global/Bottombar';
import { PageAccess } from '@/components/global/PageAccess';
import { CoursePage } from '@/components/screens/Courses/CoursePage';

export const metadata: Metadata = { title: 'Course - Portal' };

// New hires get this link on their first trial day (Portal 101, AI 101); others can
// open any course of their company.
export default function Course({ params }: { params: { courseId: string } }) {
  return (
    <PageAccess isAuthRequired={true} hasBottombar={false}>
      <CoursePage courseId={params.courseId} />
      <Bottombar visible={false} />
    </PageAccess>
  );
}
