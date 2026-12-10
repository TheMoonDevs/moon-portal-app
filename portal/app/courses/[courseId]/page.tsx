import type { Metadata } from 'next';

import { Bottombar } from '@/components/global/Bottombar';
import { PageAccess } from '@/components/global/PageAccess';
import { CoursePage } from '@/components/screens/Courses/CoursePage';

export const metadata: Metadata = { title: 'Course - Portal' };

// People get this link in the course's email (lib/courses/sends); others can
// open any course of their company.
export default function Course({ params }: { params: { courseId: string } }) {
  return (
    <PageAccess isAuthRequired={true} hasBottombar={false}>
      <CoursePage courseId={params.courseId} />
      <Bottombar visible={false} />
    </PageAccess>
  );
}
